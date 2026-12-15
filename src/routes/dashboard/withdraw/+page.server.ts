import { fail, redirect, type Cookies } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { bank, BankError, currentCustomer } from '$lib/server/bank';
import type { PayUser } from '$lib/server/authFlow';
import type { SecurityOverview, Withdrawal, WithdrawalAddress } from '$lib/bank';

/**
 * Send crypto: the only way crypto leaves an account. The backend decides everything (the 60-minute wait for a new
 * address by its own clock, the questionnaire, the risk score, holds and reviews); this page shows it and asks.
 * Codes come from the payer's security code app. Nothing secret is kept here: the set-up key is shown once.
 */
export const load: PageServerLoad = async ({ parent, locals, cookies, url }) => {
  const { overview } = await parent();
  const empty = { security: null as SecurityOverview | null, addresses: [] as WithdrawalAddress[], withdrawals: [] as Withdrawal[], current: null as Withdrawal | null, loadError: null as string | null };
  if (!locals.user || overview?.customer.status !== 'active') return empty;
  try {
    const c = await currentCustomer(locals.user, cookies);
    if (!c) return empty;
    const [security, addresses, withdrawals] = await Promise.all([
      bank.security(locals.user, c.reference),
      bank.addresses(locals.user, c.reference),
      bank.withdrawals(locals.user, c.reference)
    ]);
    const w = url.searchParams.get('w');
    const current = w ? await bank.withdrawal(locals.user, c.reference, w) : null;
    return { ...empty, security, addresses: addresses.filter((a) => a.status !== 'removed'), withdrawals, current };
  } catch (e) {
    return { ...empty, loadError: e instanceof BankError ? e.message : 'Crypto sending is unavailable right now.' };
  }
};

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const code = (f: FormData) => text(f, 'code').replace(/\s/g, '');

async function run<T>(user: PayUser | null, cookies: Cookies, step: string, work: (ref: string, u: PayUser) => Promise<T>) {
  if (!user) return fail(401, { step, message: 'Sign in first.', fields: {} as Record<string, string> });
  try {
    const c = await currentCustomer(user, cookies);
    if (!c) return fail(400, { step, message: 'Open your Diraco account first.', fields: {} as Record<string, string> });
    return await work(c.reference, user);
  } catch (e) {
    if (e instanceof BankError) {
      const details = (e.details ?? {}) as { factors?: { code: string; detail: string }[]; warning?: string; level?: string };
      return fail(e.status >= 500 ? 503 : e.status === 409 || e.status === 423 ? e.status : 400, {
        step, message: e.message, errorCode: e.code, fields: e.fields,
        factors: Array.isArray(details.factors) ? details.factors.map((f) => f.detail) : [], warning: typeof details.warning === 'string' ? details.warning : null
      });
    }
    throw e;
  }
}

const yes = (f: FormData, k: string) => (f.get(k) === 'yes' ? true : f.get(k) === 'no' ? false : undefined);

export const actions: Actions = {
  mfaStart: ({ locals, cookies }) => run(locals.user, cookies, 'mfa', async (ref, u) => ({ step: 'mfa', setup: await bank.startMfa(u, ref) })),
  mfaConfirm: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    return run(locals.user, cookies, 'mfa', async (ref, u) => {
      await bank.confirmMfa(u, ref, code(f));
      return { step: 'mfa', done: 'Your security code app is set up.' };
    });
  },

  addAddress: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    return run(locals.user, cookies, 'address', async (ref, u) => {
      const a = await bank.addAddress(u, ref, { network: text(f, 'network'), address: text(f, 'address'), label: text(f, 'label') || 'Wallet' });
      return { step: 'address', added: a.id, done: 'Address added. Confirm it with a code from your security code app.' };
    });
  },
  verifyAddress: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    const id = text(f, 'id');
    return run(locals.user, cookies, 'address', async (ref, u) => {
      const challenge = await bank.challenge(u, ref, 'address_verify', id);
      await bank.verifyAddress(u, ref, id, challenge.id, code(f));
      return { step: 'address', done: 'Address confirmed. For your safety it can be used after the 60-minute wait.' };
    });
  },
  removeAddress: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    return run(locals.user, cookies, 'address', async (ref, u) => {
      await bank.removeAddress(u, ref, text(f, 'id'));
      return { step: 'address', done: 'Address removed.' };
    });
  },

  start: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    const result = await run(locals.user, cookies, 'send', async (ref, u) =>
      bank.startWithdrawal(u, ref, {
        accountId: text(f, 'from'), addressId: text(f, 'address'), amount: text(f, 'amount').replace(/\s/g, '').replace(',', '.'), onCall: f.get('onCall') === 'on'
      }, text(f, 'key')));
    if ('id' in result) redirect(303, `/dashboard/withdraw?w=${encodeURIComponent(result.id)}`);
    return result;
  },
  questionnaire: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    const answers: Record<string, string | boolean> = {};
    for (const k of ['owner', 'purpose', 'addressSource', 'guaranteedProfit', 'investmentWhat', 'investmentRegulated', 'businessName', 'invoiceReference', 'businessCountry', 'exchangeName', 'exchangeNetwork', 'otherDetail'])
      if (text(f, k)) answers[k] = text(f, k);
    for (const k of ['pressured', 'identityVerified', 'understandsIrreversible', 'investmentProviderVerified', 'exchangeAccountOwned']) {
      const v = yes(f, k);
      if (v !== undefined) answers[k] = v;
    }
    return run(locals.user, cookies, 'questions', async (ref, u) => ({ step: 'questions', withdrawal: await bank.answerQuestionnaire(u, ref, text(f, 'id'), answers) }));
  },
  confirm: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    const id = text(f, 'id');
    return run(locals.user, cookies, 'confirm', async (ref, u) => {
      const challenge = await bank.challenge(u, ref, 'withdrawal_confirm', id);
      const w = await bank.confirmWithdrawal(u, ref, id, { challengeId: challenge.id, code: code(f), confirmAddress: text(f, 'confirmAddress'), acceptRisk: f.get('acceptRisk') === 'on' });
      return { step: 'confirm', withdrawal: w };
    });
  },
  cancel: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    return run(locals.user, cookies, 'confirm', async (ref, u) => ({ step: 'confirm', withdrawal: await bank.cancelWithdrawal(u, ref, text(f, 'id')), done: 'Withdrawal cancelled. Nothing was sent.' }));
  },
  /** "Secure my account": locks crypto sending now; unlocking needs a code and waits, so a scammer can't undo it. */
  lock: async ({ locals, cookies }) =>
    run(locals.user, cookies, 'lock', async (ref, u) => {
      await bank.lockAccount(u, ref, 'Locked by the customer from the phone-call warning');
      return { step: 'lock', done: 'Your account is locked: no crypto can leave. Contact Arabic Diraco support on the number in the app.' };
    })
};
