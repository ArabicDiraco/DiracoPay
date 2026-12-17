import type { PageServerLoad } from './$types';
import { bank, BankError, currentCustomer } from '$lib/server/bank';
import type { BillingOverview, BillingPlan, BillingQuote } from '$lib/bank';

/**
 * Plan & fees, read only: the account plan, its monthly fee and invoices. Choosing, changing or paying a plan
 * happens in the Diro app.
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
