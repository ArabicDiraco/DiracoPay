import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { bank, BankError, currentCustomer } from '$lib/server/bank';
import { MONEY, type BankActivity, type BankCard, type BankSales, type BankTransfer } from '$lib/bank';

/** Personal: the payer's cards, for the card on the overview. Business: sales, payments waiting for approval and cards. */
export const load: PageServerLoad = async ({ parent, locals }) => {
  const { membership } = await parent();
  const none = { cards: [] as BankCard[], sales: null as BankSales | null, approvals: [] as BankTransfer[], activity: [] as BankActivity[] };
  if (!locals.user || membership?.status !== 'active') return none;
  const u = locals.user, r = membership.reference;
  const business = membership.type === 'business';
  const [cards, sales, approvals, activity] = await Promise.all([
    bank.cards(u, r).catch(() => [] as BankCard[]),
    membership.type === 'business' ? bank.sales(u, r).catch(() => null) : Promise.resolve(null),
    business ? bank.pendingTransfers(u, r).then((p) => p.items).catch(() => [] as BankTransfer[]) : Promise.resolve([] as BankTransfer[]),
    // personal desktop: the activity table and this month's card spend
    business ? Promise.resolve([] as BankActivity[]) : bank.activity(u, r, { pageSize: 100 }).then((p) => p.items).catch(() => [] as BankActivity[])
  ]);
  return { cards, sales, approvals, activity };
};

export const actions: Actions = {
  /** Business: approve or reject a payment someone else made that needs a second approval. */
  decide: async ({ request, locals, cookies }) => {
    if (!locals.user) return fail(401, { message: 'Sign in first.' });
    const f = await request.formData();
    const decision = f.get('decision') === 'reject' ? 'reject' : 'approve';
    try {
      const m = await currentCustomer(locals.user, cookies);
      if (!m) return fail(400, { message: 'Open your Diraco account first.' });
      const t = await bank.decide(locals.user, m.reference, String(f.get('id') ?? ''), decision);
      return { decided: `${t.reference} ${decision === 'approve' ? 'is approved' : 'is rejected'}.` };
    } catch (e) {
      if (e instanceof BankError) return fail(e.status >= 500 ? 503 : 400, { message: e.message });
      throw e;
    }
  },

  /** Opens the payer's personal Diraco account. It starts pending until the verification is decided. */
  open: async ({ request, locals }) => {
    if (!locals.user) return fail(401, { message: 'Sign in first.' });
    const f = await request.formData();
    const values = {
      legalName: String(f.get('legalName') ?? '').trim(),
      dateOfBirth: String(f.get('dateOfBirth') ?? '').trim(),
      countryCode: String(f.get('countryCode') ?? '').trim().toUpperCase(),
      currency: String(f.get('currency') ?? 'AED'),
      phone: String(f.get('phone') ?? '').trim()
    };
    if (!(MONEY as readonly string[]).includes(values.currency)) values.currency = 'AED';
    try {
      await bank.register(locals.user, { ...values, phone: values.phone || undefined });
      return { opened: true };
    } catch (e) {
      if (e instanceof BankError) return fail(e.status === 400 ? 400 : 503, { values, message: e.message, fields: e.fields });
      throw e;
    }
  }
};
