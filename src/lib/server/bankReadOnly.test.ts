import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('$env/dynamic/private', () => ({ env: process.env }));
import { bank, forgetBankSession } from './bank';
import type { PayUser } from './authFlow';

/** The website shows the bank and changes nothing: its session asks for read access, and every banking call is a GET. */
describe('bank client is read-only', () => {
  const saved = { key: process.env.DIRACO_PAY_API_KEY, url: process.env.DIRACO_PAY_API_URL };
  const user = { id: 'u-read-only', email: 'sara@example.com', displayName: 'Sara' } as PayUser;
  let calls: { url: string; method: string; body?: string }[];

  beforeEach(() => {
    process.env.DIRACO_PAY_API_KEY = 'k'.repeat(40);
    process.env.DIRACO_PAY_API_URL = 'http://bank.test';
    calls = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: (init.method ?? 'GET').toUpperCase(), body: init.body as string | undefined });
      const json = url.endsWith('/diraco-pay/session')
        ? { accessToken: 't'.repeat(40), expiresAtUtc: new Date(Date.now() + 600_000).toISOString() }
        : url.includes('/transfers') ? { items: [], total: 0, page: 1, pageSize: 50 } : [];
      return new Response(JSON.stringify(json), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    forgetBankSession(user.id);
    for (const [k, v] of [['DIRACO_PAY_API_KEY', saved.key], ['DIRACO_PAY_API_URL', saved.url]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('asks the backend for a read-only session and only reads', async () => {
    await bank.beneficiaries(user, 'C-1');
    await bank.transfers(user, 'C-1');
    const session = calls.find((c) => c.url.endsWith('/diraco-pay/session'));
    expect(JSON.parse(session?.body ?? '{}').access).toBe('read');
    const banking = calls.filter((c) => c.url.includes('/api/v1/banking'));
    expect(banking.length).toBe(2);
    expect(banking.every((c) => c.method === 'GET')).toBe(true);
  });

  it('offers no way to move money or change settings', () => {
    const names = Object.keys(bank);
    for (const write of ['transfer', 'quote', 'orderCard', 'cardAction', 'openAccount', 'register', 'testDeposit', 'addBeneficiary', 'addMember', 'removeMember', 'updateMember', 'decide', 'createLink', 'cancelLink', 'refundSale']) {
      expect(names).not.toContain(write);
    }
  });
});
