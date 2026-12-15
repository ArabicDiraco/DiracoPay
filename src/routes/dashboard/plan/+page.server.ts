import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { bank, BankError, currentCustomer } from '$lib/server/bank';
import type { BillingOverview, BillingPlan, BillingQuote } from '$lib/bank';

/**
 * Plan & fees: the account plan, its monthly fee, invoices, and choosing or changing plan.
 * Every price and term comes from Diraco Pay; nothing about pricing is written here.
 * ?plan=<key> shows that plan's quote with its terms before the payer agrees.
 */
export const load: PageServerLoad = async ({ locals, cookies, url, parent }) => {
  await parent();
  let billing: BillingOverview | null = null;
  let plans: BillingPlan[] = [];
  let quote: BillingQuote | null = null;
  let loadError: string | null = null;
  if (!locals.user) return { billing, plans, quote, loadError };
  try {
    const c = await currentCustomer(locals.user, cookies);
    if (c && c.status === 'active') {
      [billing, plans] = await Promise.all([bank.billing(locals.user, c.reference), bank.billingPlans(locals.user, c.reference)]);
      const wanted = url.searchParams.get('plan');
      if (wanted) quote = await bank.billingQuote(locals.user, c.reference, wanted);
    }
  } catch (e) {
    loadError = e instanceof BankError ? e.message : 'Plans are unavailable right now.';
  }
  return { billing, plans: plans.sort((a, b) => a.sortOrder - b.sortOrder), quote, loadError };
};

async function customer(locals: App.Locals, cookies: import('@sveltejs/kit').Cookies) {
  if (!locals.user) return null;
  return currentCustomer(locals.user, cookies);
}

function failed(e: unknown) {
  if (e instanceof BankError) return fail(e.status >= 500 ? 503 : e.status === 409 ? 409 : 400, { message: e.message, code: e.code });
  throw e;
}

export const actions: Actions = {
  /** Agree to a plan (both boxes are required) at the price version the payer saw. */
  choose: async ({ request, locals, cookies }) => {
    const f = await request.formData();
    const planKey = String(f.get('plan') ?? '');
    const version = Number(f.get('pricingVersion'));
    const change = f.get('change') === '1';
    if (f.get('acceptTerms') !== 'on' || f.get('acceptAutomaticCollection') !== 'on')
      return fail(400, { message: 'Tick both boxes to agree to the plan and to automatic monthly collection.' });
    if (!planKey || !Number.isInteger(version)) return fail(400, { message: 'Choose a plan.' });
    try {
      const c = await customer(locals, cookies);
      if (!c) return fail(400, { message: 'Open your Diraco account first.' });
      await bank.choosePlan(locals.user!, c.reference, planKey, version, change);
      return { done: change ? 'Your new plan starts on your next billing date.' : 'Your plan is chosen.' };
    } catch (e) {
      return failed(e);
    }
  },
  keep: async ({ locals, cookies }) => {
    try {
      const c = await customer(locals, cookies);
      if (!c) return fail(400, { message: 'Open your Diraco account first.' });
      await bank.cancelPlanChange(locals.user!, c.reference);
      return { done: 'You keep your current plan.' };
    } catch (e) {
      return failed(e);
    }
  },
  pay: async ({ request, locals, cookies }) => {
    const id = String((await request.formData()).get('invoice') ?? '');
    try {
      const c = await customer(locals, cookies);
      if (!c) return fail(400, { message: 'Open your Diraco account first.' });
      const inv = await bank.payInvoice(locals.user!, c.reference, id);
      return { done: inv.status === 'paid' ? `${inv.amount} ${inv.currency} paid.` : 'The fee couldn’t be taken.' };
    } catch (e) {
      return failed(e);
    }
  }
};
