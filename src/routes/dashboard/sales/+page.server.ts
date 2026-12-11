import type { PageServerLoad } from './$types';
import { bank } from '$lib/server/bank';
import type { BankLinkPayment, BankPage, BankPaymentLink, BankSales } from '$lib/bank';

/** Sales of a business: totals, sales per day and every payment received through links and QR codes, filterable by link. */
export const load: PageServerLoad = async ({ parent, locals, url }) => {
  const { overview, membership } = await parent();
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const linkId = url.searchParams.get('link') || undefined;
  const none = { sales: null as BankSales | null, payments: null as BankPage<BankLinkPayment> | null, links: [] as BankPaymentLink[], linkId: linkId ?? null };
  if (!locals.user || overview?.customer.status !== 'active' || membership?.type !== 'business') return none;
  const u = locals.user, r = overview.customer.reference;
  const [sales, payments, links] = await Promise.all([
    bank.sales(u, r).catch(() => null),
    bank.salesPayments(u, r, page, linkId).catch(() => null),
    bank.paymentLinks(u, r).catch(() => [] as BankPaymentLink[])
  ]);
  return { sales, payments, links, linkId: linkId ?? null };
};
