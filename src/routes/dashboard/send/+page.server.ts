import { fail, type Cookies } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { bank, BankError, currentCustomer } from '$lib/server/bank';
import type { BankBeneficiary } from '$lib/bank';
import type { PayUser } from '$lib/server/authFlow';
import { AuthenticError } from '$lib/server/authenticAuth';
import { needsPaymentApproval, startPaymentApproval, takeApprovedPayment, type ApprovalAction } from '$lib/server/paymentApproval';

export const load: PageServerLoad = async ({ parent, locals }) => {
  const { overview } = await parent();
  if (!locals.user || overview?.customer.status !== 'active') return { beneficiaries: [] as BankBeneficiary[] };
  try {
    return { beneficiaries: await bank.beneficiaries(locals.user, overview.customer.reference) };
  } catch {
    return { beneficiaries: [] as BankBeneficiary[] };
  }
};

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const amountOf = (f: FormData) => text(f, 'amount').replace(/\s/g, '').replace(',', '.');

/** Runs one banking step for the signed-in payer and turns backend errors into form errors. */
async function run<T>(user: PayUser | null, cookies: Cookies, tab: string, values: Record<string, string>, step: (ref: string, u: PayUser) => Promise<T>) {
  if (!user) return fail(401, { tab, message: 'Sign in first.', fields: {} as Record<string, string>, values });
  try {
    const m = await currentCustomer(user, cookies);
    if (!m) return fail(400, { tab, message: 'Open your Diraco account first.', fields: {} as Record<string, string>, values });
    return await step(m.reference, user);
  } catch (e) {
    if (e instanceof BankError) {
      return fail(e.status >= 500 ? 503 : 400, { tab, message: e.message, fields: e.fields, values });
    }
    throw e;
  }
}

/**
 * Large bank transfers and every crypto withdrawal are approved in AUTHENTIC first. The first submit
 * returns the approval to show; after the approval, the page submits again with approval=1 and the
 * transfer runs with the stored details (not the resubmitted ones), once.
 */
async function withApproval<T>(
  ctx: { request: Request; cookies: Cookies; user: PayUser; ref: string; getClientAddress: () => string },
  action: ApprovalAction,
  f: FormData,
  values: Record<string, string>,
  describe: () => Promise<{ currency: string; recipient: string } | null>,
  execute: (values: Record<string, string>) => Promise<T>
) {
  if (f.get('approval') === '1') {
    const approved = takeApprovedPayment(ctx.cookies, ctx.user, action);
    if (!approved) return fail(409, { tab: action, message: 'This approval has expired or was already used. Try again.', fields: {} as Record<string, string>, values });
    return execute(approved.values);
  }
  if (!needsPaymentApproval(action, values.amount)) return execute(values);
  const details = await describe();
  if (!details) return fail(400, { tab: action, message: 'Choose the account and recipient.', fields: {} as Record<string, string>, values });
  let ip = '';
  try { ip = ctx.getClientAddress(); } catch { /* not available */ }
  try {
    const approval = await startPaymentApproval({
      cookies: ctx.cookies,
      user: ctx.user,
      action,
      transaction: { amount: values.amount, currency: details.currency, recipient: details.recipient },
      values,
      requester: { ip, userAgent: (ctx.request.headers.get('user-agent') || '').slice(0, 200) }
    });
    return { tab: action, approval, values };
  } catch (e) {
    const code = e instanceof AuthenticError ? e.code || `http_${e.status}` : 'upstream_error';
    console.error('[send] payment approval could not start:', code);
    return fail(503, { tab: action, message: 'AUTHENTIC approval is unavailable right now. Try again in a moment.', fields: {} as Record<string, string>, values });
  }
}

const maskIban = (iban: string | null | undefined) => {
  const s = (iban || '').replace(/\s/g, '');
  return s.length > 8 ? `${s.slice(0, 4)}…${s.slice(-4)}` : s;
};

export const actions: Actions = {
  /** To another Diraco account, in the same currency. */
  diraco: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    const values = { from: text(f, 'from'), to: text(f, 'to').toUpperCase(), amount: amountOf(f), description: text(f, 'description') };
    return run(locals.user, cookies, 'diraco', values, async (ref, u) => ({
      tab: 'diraco',
      transfer: await bank.transfer(u, ref, { type: 'internal', fromAccountId: values.from, toAccountNumber: values.to, amount: values.amount, description: values.description || undefined }, text(f, 'key'))
    }));
  },

  /** To a bank account outside Diraco, through a saved beneficiary. */
  bank: async ({ request, locals, cookies, getClientAddress }) => {
    const f = await request.formData();
    const values = { from: text(f, 'from'), beneficiary: text(f, 'beneficiary'), amount: amountOf(f), description: text(f, 'description') };
    return run(locals.user, cookies, 'bank', values, async (ref, u) =>
      withApproval({ request, cookies, user: u, ref, getClientAddress }, 'bank', f, values,
        async () => {
          const [accounts, beneficiaries] = await Promise.all([bank.accounts(u, ref), bank.beneficiaries(u, ref)]);
          const from = accounts.find((a) => a.id === values.from);
          const b = beneficiaries.find((x) => x.id === values.beneficiary);
          return from && b ? { currency: from.currency, recipient: `${b.name} ${maskIban(b.iban ?? b.accountNumber)}`.trim() } : null;
        },
        async (v) => ({
          tab: 'bank',
          transfer: await bank.transfer(u, ref, { type: 'external', fromAccountId: v.from, beneficiaryId: v.beneficiary, amount: v.amount, description: v.description || undefined }, text(f, 'key'))
        }))
    );
  },

  /** Saves a bank beneficiary (IBAN). */
  beneficiary: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    const values = { name: text(f, 'name'), iban: text(f, 'iban'), bic: text(f, 'bic'), bankName: text(f, 'bankName'), currency: text(f, 'currency') || 'AED' };
    return run(locals.user, cookies, 'bank', values, async (ref, u) => {
      const b = await bank.addBeneficiary(u, ref, { type: 'external', ...values });
      return { tab: 'bank', saved: b.name, savedId: b.id };
    });
  },

  /** Crypto to an outside wallet address. */
  crypto: async ({ request, locals, cookies, getClientAddress }) => {
    const f = await request.formData();
    const values = { from: text(f, 'from'), address: text(f, 'address'), network: text(f, 'network'), amount: amountOf(f) };
    return run(locals.user, cookies, 'crypto', values, async (ref, u) =>
      withApproval({ request, cookies, user: u, ref, getClientAddress }, 'crypto', f, values,
        async () => {
          const from = (await bank.accounts(u, ref)).find((a) => a.id === values.from);
          return from && values.address ? { currency: from.currency, recipient: `${values.address}${values.network ? ` (${values.network})` : ''}` } : null;
        },
        async (v) => ({
          tab: 'crypto',
          transfer: await bank.transfer(u, ref, { type: 'crypto', fromAccountId: v.from, toAddress: v.address, network: v.network || undefined, amount: v.amount }, text(f, 'key'))
        }))
    );
  },

  /** Exchange, step 1: a price that holds for a short time. */
  quote: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    const values = { from: text(f, 'from'), to: text(f, 'to'), amount: amountOf(f) };
    return run(locals.user, cookies, 'exchange', values, async (ref, u) => {
      const accounts = await bank.accounts(u, ref);
      const from = accounts.find((a) => a.id === values.from);
      const to = accounts.find((a) => a.id === values.to);
      if (!from || !to) return fail(400, { tab: 'exchange', message: 'Choose both accounts.', fields: {} as Record<string, string>, values });
      if (from.currency === to.currency) return fail(400, { tab: 'exchange', message: 'Choose two different currencies.', fields: {} as Record<string, string>, values });
      return { tab: 'exchange', quote: await bank.quote(u, ref, from.currency, to.currency, values.amount), values };
    });
  },

  /** Exchange, step 2: carries out the quote between two of the payer's own accounts. */
  exchange: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    const values = { from: text(f, 'from'), to: text(f, 'to'), amount: amountOf(f), quote: text(f, 'quote') };
    return run(locals.user, cookies, 'exchange', values, async (ref, u) => {
      const to = (await bank.accounts(u, ref)).find((a) => a.id === values.to);
      if (!to) return fail(400, { tab: 'exchange', message: 'Choose the account to receive the money.', fields: {} as Record<string, string>, values });
      return {
        tab: 'exchange',
        transfer: await bank.transfer(u, ref, { type: 'fx', fromAccountId: values.from, toAccountNumber: to.number, amount: values.amount, quoteId: values.quote }, text(f, 'key'))
      };
    });
  }
};
