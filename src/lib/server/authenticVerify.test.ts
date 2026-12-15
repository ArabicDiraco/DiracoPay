import { generateKeyPairSync, sign } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthenticLogin, type LoginRequestState } from '@authic/login-server';
import { consumePendingLogin, createPendingLogin, resetAuthenticStoresForTests, verifyLoginApproval, type PendingAuthenticLogin } from './authenticAuth';
import { approverMatches, transactionLine } from './paymentApproval';

/**
 * Every way an AUTHENTIC approval can be wrong: bad signature, wrong client, wrong code, expired or
 * not approved, used twice, and a changed transaction line. Signed exactly as the AUTHENTIC app signs.
 */
const ID = '550e8400-e29b-41d4-a716-446655440000';
const client = new AuthenticLogin({ clientId: 'diraco-pay', clientSecret: 'test-secret' });

function device() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x as string, 'base64url'), Buffer.from(jwk.y as string, 'base64url')]).toString('base64');
  return { raw, sig: (t: string) => sign('sha256', Buffer.from(t), { key: privateKey, dsaEncoding: 'der' }).toString('base64') };
}

function approved(o: { client?: string; code?: string; tx?: string; decision?: string; signWith?: ReturnType<typeof device>; status?: LoginRequestState['status'] } = {}): LoginRequestState {
  const d = device();
  const payload = ['AUTHENTIC-APPROVAL-v1', `id=${ID}`, `client=${o.client ?? 'diraco-pay'}`, `code=${o.code ?? 'K7Q4M2'}`,
    'challenge=abc123', `transaction=${o.tx ?? 'none'}`, `decision=${o.decision ?? 'approve'}`].join('\n');
  return {
    id: ID, status: o.status ?? 'approved', channel: 'qr', expiresAt: new Date(Date.now() + 60_000).toISOString(),
    result: { subject: 'sub-1', email: 'sara@example.com', approvedAt: new Date().toISOString(), authenticator: 'AUTHENTIC', channel: 'qr',
      deviceName: 'iPhone', signedPayload: payload, signature: (o.signWith ?? d).sig(payload), devicePublicKey: d.raw }
  };
}

const pending: PendingAuthenticLogin = { id: ID, channel: 'qr', returnTo: '/dashboard', expiresAt: Date.now() + 60_000, code: 'K7Q4M2' };

describe('login approval', () => {
  beforeEach(() => resetAuthenticStoresForTests());

  it('accepts a correct approval', () => {
    expect(verifyLoginApproval(client, approved(), pending).subject).toBe('sub-1');
  });

  it('rejects a signature from another key', () => {
    expect(() => verifyLoginApproval(client, approved({ signWith: device() }), pending)).toThrow(/signature/i);
  });

  it('rejects a signature over changed text', () => {
    const s = approved();
    s.result!.signedPayload = s.result!.signedPayload.replace('challenge=abc123', 'challenge=other');
    expect(() => verifyLoginApproval(client, s, pending)).toThrow(/signature/i);
  });

  it('rejects an approval for another client', () => {
    expect(() => verifyLoginApproval(client, approved({ client: 'diraco-auth' }), pending)).toThrow(/another client/i);
  });

  it('rejects an approval of a different code than the page showed', () => {
    expect(() => verifyLoginApproval(client, approved({ code: 'ZZZ999' }), pending)).toThrow(/different code/i);
  });

  it('rejects expired, rejected and pending requests', () => {
    for (const status of ['expired', 'rejected', 'pending'] as const) {
      expect(() => verifyLoginApproval(client, approved({ status }), pending)).toThrow(/not approved/i);
    }
  });

  it('rejects a decision other than approve', () => {
    expect(() => verifyLoginApproval(client, approved({ decision: 'reject' }), pending)).toThrow(/not an approval/i);
  });

  it('rejects a login approval that carries a transaction', () => {
    expect(() => verifyLoginApproval(client, approved({ tx: '10.00 AED to X' }), pending)).toThrow(/differ/i);
  });

  it('starts a session only once per pending login (approved twice)', () => {
    const nonce = createPendingLogin({ id: ID, channel: 'qr', expiresAt: new Date(Date.now() + 60_000).toISOString(), code: 'K7Q4M2' });
    expect(consumePendingLogin(nonce)?.id).toBe(ID);
    expect(consumePendingLogin(nonce)).toBeNull();
  });
});

describe('payment approval', () => {
  const tx = { amount: '1250', currency: 'AED', recipient: 'Hans Becker DE89…3000' };

  it('formats the line exactly as AUTHENTIC signs it', () => {
    expect(transactionLine(tx)).toBe('1250.00 AED to Hans Becker DE89…3000');
  });

  it('accepts the exact transaction', () => {
    expect(client.verifyApproval(approved({ tx: '1250.00 AED to Hans Becker DE89…3000' }), { id: ID, transaction: tx }).subject).toBe('sub-1');
  });

  it('rejects a changed amount, currency or recipient', () => {
    for (const line of ['1251.00 AED to Hans Becker DE89…3000', '1250.00 EUR to Hans Becker DE89…3000', '1250.00 AED to Someone Else']) {
      expect(() => client.verifyApproval(approved({ tx: line }), { id: ID, transaction: tx })).toThrow(/differ/i);
    }
  });

  it('rejects a login approval used as a payment approval', () => {
    expect(() => client.verifyApproval(approved(), { id: ID, transaction: tx })).toThrow(/differ/i);
  });

  it('only accepts the signed-in payer as approver', () => {
    expect(approverMatches({ userId: 'sub-1', userEmail: 'sara@example.com', loginMethod: 'authentic' }, { subject: 'sub-1' })).toBe(true);
    expect(approverMatches({ userId: 'sub-1', userEmail: 'sara@example.com', loginMethod: 'authentic' }, { subject: 'sub-2', email: 'sara@example.com' })).toBe(false);
    expect(approverMatches({ userId: 'u-9', userEmail: 'sara@example.com', loginMethod: 'central' }, { subject: 'x', email: 'SARA@example.com' })).toBe(true);
    expect(approverMatches({ userId: 'u-9', userEmail: 'sara@example.com', loginMethod: 'central' }, { subject: 'x', email: 'other@example.com' })).toBe(false);
    expect(approverMatches({ userId: 'u-9', userEmail: '', loginMethod: 'central' }, { subject: 'x', email: '' })).toBe(false);
  });
});
