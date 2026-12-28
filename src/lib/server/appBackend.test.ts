import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('$env/dynamic/private', () => ({ env: process.env }));
import { appRouteAllowed, AppBackendError, forgetAppBackendSession, forwardAppCall } from './appBackend';
import type { PayUser } from './authFlow';

describe('appRouteAllowed', () => {
  it('lets the app reach its own banking and receiving', () => {
    expect(appRouteAllowed('banking/customers', 'GET')).toBe(true);
    expect(appRouteAllowed('banking/customers', 'POST')).toBe(true);
    expect(appRouteAllowed('banking/customers/C-H7UUQZ58/overview', 'GET')).toBe(true);
    expect(appRouteAllowed('banking/customers/C-1/transfers', 'POST')).toBe(true);
    expect(appRouteAllowed('banking/customers/C-1/cards/1b2c/freeze', 'POST')).toBe(true);
    expect(appRouteAllowed('banking/customers/C-1/beneficiaries/9a', 'DELETE')).toBe(true);
    expect(appRouteAllowed('diro/accounts/C-1/pay-link', 'GET')).toBe(true);
    expect(appRouteAllowed('diro/accounts/C-1/payments.csv', 'GET')).toBe(true);
    expect(appRouteAllowed('users/me/security/revoke-all', 'POST')).toBe(true);
  });
  it('keeps staff routes and everything else out', () => {
    for (const p of ['banking/ops/customers', 'diro/admin/payments', 'diraco-pay/session', 'cms/news', 'users/me', 'banking/sandbox',
      'banking/customers/../ops/customers', 'banking/customers/C-1/../../ops', 'banking/customers/C%2F1', '']) {
      expect(appRouteAllowed(p, 'GET'), p).toBe(false);
    }
    expect(appRouteAllowed('users/me/security/revoke-all', 'GET')).toBe(false);
    expect(appRouteAllowed('banking/customers', 'DELETE')).toBe(false);
  });
});

describe('forwardAppCall', () => {
  const saved = { key: process.env.DIRACO_PAY_API_KEY, url: process.env.DIRACO_PAY_API_URL };
  const user = { id: 'auth-sub-1', email: 'sara@example.com', displayName: 'Sara', loginMethod: 'authentic' } as PayUser;
  let calls: { url: string; method: string; headers: Record<string, string>; body?: string }[];
  let expireFirst = false;

  beforeEach(() => {
    process.env.DIRACO_PAY_API_KEY = 'k'.repeat(40);
    process.env.DIRACO_PAY_API_URL = 'http://bank.test';
    calls = [];
    expireFirst = false;
    let sessions = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      const body = init.body instanceof ArrayBuffer ? new TextDecoder().decode(init.body) : (init.body as string | undefined);
      calls.push({ url, method: (init.method ?? 'GET').toUpperCase(), headers: init.headers as Record<string, string>, body });
      if (url.endsWith('/diraco-pay/session')) {
        sessions += 1;
        return Response.json({ accessToken: `token-${sessions}`, expiresAtUtc: new Date(Date.now() + 600_000).toISOString() });
      }
      if (expireFirst && (init.headers as Record<string, string>).authorization === 'Bearer token-1') return new Response('', { status: 401 });
      return Response.json({ id: 'tr-1', status: 'processing' }, { status: 201 });
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    forgetAppBackendSession(user.id);
    for (const [k, v] of [['DIRACO_PAY_API_KEY', saved.key], ['DIRACO_PAY_API_URL', saved.url]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const post = (body: object) => new Request('http://pay.test/x', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'idempotency-key': 'b7e2c1d0-0000-4000-8000-000000000001', cookie: 'secret=1' }
  });

  it('asks for a full-access session and forwards the call with its own token', async () => {
    const res = await forwardAppCall(user, 'banking/customers/C-1/transfers', post({ amount: '10.00' }), '');
    expect(res.status).toBe(201);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const session = calls.find((c) => c.url.endsWith('/diraco-pay/session'))!;
    expect(JSON.parse(session.body!)).toMatchObject({ centralUserId: 'auth-sub-1', access: 'full' });
    expect(session.headers['X-Diraco-Pay-Key']).toBe('k'.repeat(40));
    const call = calls.find((c) => c.url === 'http://bank.test/api/v1/banking/customers/C-1/transfers')!;
    expect(call.method).toBe('POST');
    expect(call.headers.authorization).toBe('Bearer token-1');
    expect(call.headers['idempotency-key']).toBe('b7e2c1d0-0000-4000-8000-000000000001');
    expect(call.headers.cookie).toBeUndefined();
    expect(call.headers['X-Diraco-Pay-Key']).toBeUndefined();
    expect(JSON.parse(call.body!)).toEqual({ amount: '10.00' });
  });

  it('keeps the query string and reuses the token', async () => {
    await forwardAppCall(user, 'banking/customers/C-1/activity', new Request('http://pay.test/x'), '?page=2&pageSize=50');
    await forwardAppCall(user, 'banking/customers/C-1/overview', new Request('http://pay.test/x'), '');
    expect(calls.filter((c) => c.url.endsWith('/diraco-pay/session')).length).toBe(1);
    expect(calls.some((c) => c.url === 'http://bank.test/api/v1/banking/customers/C-1/activity?page=2&pageSize=50')).toBe(true);
  });

  it('gets a new token once when the backend says the old one ran out', async () => {
    expireFirst = true;
    const res = await forwardAppCall(user, 'banking/customers/C-1/overview', new Request('http://pay.test/x'), '');
    expect(res.status).toBe(201);
    expect(calls.filter((c) => c.url.endsWith('/diraco-pay/session')).length).toBe(2);
  });

  it('refuses staff routes before calling the backend', async () => {
    await expect(forwardAppCall(user, 'banking/ops/customers', new Request('http://pay.test/x'), '')).rejects.toBeInstanceOf(AppBackendError);
    expect(calls.length).toBe(0);
  });
});
