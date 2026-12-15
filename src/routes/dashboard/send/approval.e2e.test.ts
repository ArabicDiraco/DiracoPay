/**
 * End to end against a running Development AUTHENTIC API (as in the AUTHENTIC repo's sdk/node e2e test):
 *   AUTHENTIC_E2E_BASE=http://127.0.0.1:5080 AUTHENTIC_E2E_LOG=/path/to/api.log \
 *   AUTHENTIC_E2E_IPHONE=/path/to/authenticatie/sdk/node/example/dev-iphone.mjs pnpm vitest run approval.e2e
 * The bank backend is replaced by a stub that records transfers; AUTHENTIC is real.
 */
import { execFileSync } from 'node:child_process';
import type { Cookies } from '@sveltejs/kit';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const base = process.env.AUTHENTIC_E2E_BASE;
const log = process.env.AUTHENTIC_E2E_LOG;
const iphone = process.env.AUTHENTIC_E2E_IPHONE;
const run = base && log && iphone ? describe : describe.skip;

const transfers: Record<string, unknown>[] = [];
vi.mock('$lib/server/bank', () => ({
  BankError: class BankError extends Error { status = 400; fields = {}; },
  currentCustomer: async () => ({ reference: 'CUST-1' }),
  bank: {
    accounts: async () => [{ id: 'acc-aed', currency: 'AED' }, { id: 'acc-usdc', currency: 'USDC' }],
    beneficiaries: async () => [{ id: 'ben-1', type: 'external', name: 'Hans Becker', iban: 'DE89370400440532013000', accountNumber: null }],
    transfer: async (_u: unknown, _ref: string, body: Record<string, unknown>) => {
      transfers.push(body);
      return { id: `t${transfers.length}`, status: 'completed', ...body };
    }
  }
}));

function jar(): Cookies {
  const m = new Map<string, string>();
  return {
    get: (n: string) => m.get(n), getAll: () => [...m].map(([name, value]) => ({ name, value })),
    set: (n: string, v: string) => void m.set(n, v), delete: (n: string) => void m.delete(n), serialize: (n: string, v: string) => `${n}=${v}`
  } as unknown as Cookies;
}

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return new Request('http://localhost:3003/dashboard/send?/bank', { method: 'POST', body: f, headers: { 'user-agent': 'vitest' } });
};

const approveOnIphone = (appLink: string, email: string, reject = false) =>
  JSON.parse(execFileSync('node', [iphone!, appLink, '--email', email, ...(reject ? ['--reject'] : [])], {
    env: { ...process.env, AUTHENTIC_BASE: base, AUTHENTIC_LOG: log }
  }).toString());

run('AUTHENTIC payment approval on Send (real AUTHENTIC API)', () => {
  let actions: typeof import('./+page.server').actions;
  let status: typeof import('./approval/+server').GET;

  beforeAll(async () => {
    Object.assign(process.env, {
      AUTHENTIC_BASE: base, AUTHENTIC_CLIENT_ID: 'diraco-pay', AUTHENTIC_CLIENT_SECRET: 'dev-only-diraco-pay-secret',
      SESSION_SECRET: 'x'.repeat(40), AUTHENTIC_PAYMENT_THRESHOLD: '1000'
    });
    actions = (await import('./+page.server')).actions;
    status = (await import('./approval/+server')).GET;
  });

  const event = (request: Request, cookies: Cookies, user: Record<string, unknown>) =>
    ({ request, cookies, locals: { user }, getClientAddress: () => '198.51.100.7' }) as never;

  it('asks for approval, sends the approved details once, and refuses a second use', async () => {
    const email = `pay-${Date.now()}@example.com`;
    const user = { id: 'central-1', email, displayName: 'Sara', avatarUrl: null, loginMethod: 'central' };
    const cookies = jar();
    transfers.length = 0;

    const first = (await actions.bank(event(form({ from: 'acc-aed', beneficiary: 'ben-1', amount: '1250', key: 'k1' }), cookies, user))) as { approval: { appLink: string; line: string } };
    expect(first.approval.line).toBe('1250.00 AED to Hans Becker DE89…3000');
    expect(transfers).toHaveLength(0);

    const phone = approveOnIphone(first.approval.appLink, email);
    expect(phone.transaction).toBe('1250.00 AED to Hans Becker DE89…3000');

    const s = await (await status(event(new Request('http://x'), cookies, user))).json();
    expect(s.status).toBe('approved');

    // The browser resubmits with a different amount: the stored, approved one is used.
    await actions.bank(event(form({ approval: '1', from: 'acc-aed', beneficiary: 'ben-1', amount: '99999', key: 'k1' }), cookies, user));
    expect(transfers).toHaveLength(1);
    expect(transfers[0]).toMatchObject({ type: 'external', amount: '1250', beneficiaryId: 'ben-1' });

    const again = (await actions.bank(event(form({ approval: '1', key: 'k1' }), cookies, user))) as { status: number };
    expect(again.status).toBe(409);
    expect(transfers).toHaveLength(1);
  });

  it('sends nothing when the payment is declined in AUTHENTIC', async () => {
    const email = `decline-${Date.now()}@example.com`;
    const user = { id: 'central-2', email, displayName: 'Sara', avatarUrl: null, loginMethod: 'central' };
    const cookies = jar();
    transfers.length = 0;
    const first = (await actions.bank(event(form({ from: 'acc-aed', beneficiary: 'ben-1', amount: '5000', key: 'k2' }), cookies, user))) as { approval: { appLink: string } };
    approveOnIphone(first.approval.appLink, email, true);
    expect((await (await status(event(new Request('http://x'), cookies, user))).json()).status).toBe('rejected');
    const after = (await actions.bank(event(form({ approval: '1', key: 'k2' }), cookies, user))) as { status: number };
    expect(after.status).toBe(409);
    expect(transfers).toHaveLength(0);
  });

  it('refuses an approval from another AUTHENTIC user', async () => {
    const user = { id: 'central-3', email: `owner-${Date.now()}@example.com`, displayName: 'Sara', avatarUrl: null, loginMethod: 'central' };
    const cookies = jar();
    transfers.length = 0;
    const first = (await actions.bank(event(form({ from: 'acc-aed', beneficiary: 'ben-1', amount: '2000', key: 'k3' }), cookies, user))) as { approval: { appLink: string } };
    approveOnIphone(first.approval.appLink, `someone-else-${Date.now()}@example.com`);
    const s = await (await status(event(new Request('http://x'), cookies, user))).json();
    expect(s).toMatchObject({ status: 'rejected', error: 'wrong_approver' });
    expect(transfers).toHaveLength(0);
  });

  it('lets small bank payments through without approval', async () => {
    const user = { id: 'central-4', email: 'small@example.com', displayName: 'Sara', avatarUrl: null, loginMethod: 'central' };
    transfers.length = 0;
    await actions.bank(event(form({ from: 'acc-aed', beneficiary: 'ben-1', amount: '50', key: 'k4' }), jar(), user));
    expect(transfers).toHaveLength(1);
  });
});
