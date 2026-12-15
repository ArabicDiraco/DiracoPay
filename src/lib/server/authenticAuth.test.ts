import { generateKeyPairSync, sign } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthenticLogin, type LoginRequestState } from '@authic/login-server';
import {
  checkAuthenticRateLimit,
  consumePendingLogin,
  createPendingLogin,
  getPendingLogin,
  resetAuthenticStoresForTests
} from './authenticAuth';
import { getSessionUser, startAuthenticSession } from './session';

function makeDeviceKey() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const x = Buffer.from(jwk.x as string, 'base64url');
  const y = Buffer.from(jwk.y as string, 'base64url');
  const uncompressed = Buffer.concat([Buffer.from([0x04]), x, y]).toString('base64');
  return {
    publicKeyBase64: uncompressed,
    signPayload: (payload: string) =>
      sign('sha256', Buffer.from(payload, 'utf8'), { key: privateKey, dsaEncoding: 'der' }).toString('base64')
  };
}

function makeApprovedState(opts: {
  id: string;
  clientId: string;
  channel?: 'qr' | 'app';
  transactionLine?: string;
  email?: string;
}): LoginRequestState {
  const { publicKeyBase64, signPayload } = makeDeviceKey();
  const payload = [
    'AUTHENTIC-APPROVAL-v1',
    `id=${opts.id}`,
    `client=${opts.clientId}`,
    'code=K7Q4M2',
    'challenge=test-challenge-hex',
    `transaction=${opts.transactionLine ?? 'none'}`,
    'decision=approve'
  ].join('\n');

  return {
    id: opts.id,
    status: 'approved',
    channel: opts.channel ?? 'qr',
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    result: {
      subject: 'sub-diraco-pay-user-1',
      email: opts.email ?? 'omar@diraco.com',
      approvedAt: new Date().toISOString(),
      authenticator: 'AUTHENTIC',
      channel: opts.channel ?? 'qr',
      deviceName: 'iPhone 16 Pro',
      signedPayload: payload,
      signature: signPayload(payload),
      devicePublicKey: publicKeyBase64
    }
  };
}

function makeCookies(): Cookies {
  const jar = new Map<string, string>();
  return {
    get: (name: string) => jar.get(name),
    getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
    set: (name: string, value: string) => {
      jar.set(name, value);
    },
    delete: (name: string) => {
      jar.delete(name);
    },
    serialize: (name: string, value: string) => `${name}=${value}`
  };
}

describe('authenticAuth pending store & rate limiting', () => {
  beforeEach(() => {
    resetAuthenticStoresForTests();
  });

  it('binds a pending login to a single-use nonce and sanitizes returnTo', () => {
    const nonce = createPendingLogin({
      id: '550e8400-e29b-41d4-a716-446655440000',
      channel: 'qr',
      returnTo: 'https://evil.example/steal',
      expiresAt: new Date(Date.now() + 120_000).toISOString()
    });

    const found = getPendingLogin(nonce);
    expect(found?.id).toBe('550e8400-e29b-41d4-a716-446655440000');
    expect(found?.returnTo).toBe('/dashboard');

    const consumed = consumePendingLogin(nonce);
    expect(consumed?.id).toBe('550e8400-e29b-41d4-a716-446655440000');
    expect(consumePendingLogin(nonce)).toBeNull();
  });

  it('rate-limits excessive /authentic/start requests per session and per IP', () => {
    const now = Date.now();
    for (let i = 0; i < 6; i++) {
      expect(checkAuthenticRateLimit({ ip: '198.51.100.1', sessionKey: 'sess-a' }, now)).toBe(true);
    }
    expect(checkAuthenticRateLimit({ ip: '198.51.100.1', sessionKey: 'sess-a' }, now)).toBe(false);

    for (let i = 0; i < 6; i++) {
      expect(checkAuthenticRateLimit({ ip: '198.51.100.1', sessionKey: `sess-b-${i}` }, now)).toBe(true);
    }
    expect(checkAuthenticRateLimit({ ip: '198.51.100.1', sessionKey: 'sess-c' }, now)).toBe(false);
  });
});

describe('@authic/login-server verification & Diraco Pay session', () => {
  it('verifies ECDSA P-256 approvals and rejects tampered client or transaction details', () => {
    const client = new AuthenticLogin({ clientId: 'diraco-pay', clientSecret: 'test-secret' });
    const reqId = '550e8400-e29b-41d4-a716-446655440000';

    const valid = makeApprovedState({ id: reqId, clientId: 'diraco-pay', channel: 'qr' });
    const verified = client.verifyApproval(valid, { id: reqId });
    expect(verified.subject).toBe('sub-diraco-pay-user-1');
    expect(verified.channel).toBe('qr');

    const wrongClient = makeApprovedState({ id: reqId, clientId: 'other-app' });
    expect(() => client.verifyApproval(wrongClient, { id: reqId })).toThrow(/another client/i);

    const paymentState = makeApprovedState({
      id: reqId,
      clientId: 'diraco-pay',
      transactionLine: '125.50 EUR to Arabic Diraco'
    });
    expect(() =>
      client.verifyApproval(paymentState, {
        id: reqId,
        transaction: { amount: 999.99, currency: 'EUR', recipient: 'Arabic Diraco' }
      })
    ).toThrow(/Approved details differ/i);
  });

  it('seals and restores an AUTHENTIC session with channel and device metadata', async () => {
    const prevSecret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = 'a'.repeat(48);
    try {
      const cookies = makeCookies();
      startAuthenticSession(cookies, {
        subject: 'sub-diraco-pay-user-1',
        email: 'omar@diraco.com',
        channel: 'app',
        deviceName: 'iPhone 16 Pro',
        approvedAt: new Date().toISOString()
      });

      const user = await getSessionUser(cookies);
      expect(user).toEqual({
        id: 'sub-diraco-pay-user-1',
        email: 'omar@diraco.com',
        displayName: 'omar',
        avatarUrl: null,
        loginMethod: 'authentic',
        authenticChannel: 'app',
        deviceName: 'iPhone 16 Pro'
      });
    } finally {
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
    }
  });
});
