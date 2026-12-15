import type { PageServerLoad } from './$types';
import { bank } from '$lib/server/bank';
import { isCrypto, type BankActivity, type BankCard, type BankSales, type BankStatement, type BankTransfer } from '$lib/bank';

/** Transfers that have left the account but aren't final yet: shown as pending on the personal overview. */
const IN_FLIGHT = ['created', 'pending_approval', 'compliance_review', 'processing'];

/**
 * Personal: the account summary of the chosen account (?account=, else the first money account): this month's statement,
 * its activity and its payments still in progress, plus the payer's cards. Business: sales, payments waiting for approval and cards.
 */
export const load: PageServerLoad = async ({ parent, locals, url }) => {
  const { membership, overview } = await parent();
  const none = { cards: [] as BankCard[], sales: null as BankSales | null, approvals: [] as BankTransfer[], activity: [] as BankActivity[],
    accountId: null as string | null, statement: null as BankStatement | null, pending: [] as BankTransfer[] };
  if (!locals.user || membership?.status !== 'active') return none;
  const u = locals.user, r = membership.reference;
  const business = membership.type === 'business';
  const accounts = overview?.accounts ?? [];
  const chosen = business ? null
    : accounts.find((a) => a.id === url.searchParams.get('account')) ?? accounts.find((a) => !isCrypto(a.currency)) ?? accounts[0] ?? null;
  const [cards, sales, approvals, activity, statement, pending] = await Promise.all([
    bank.cards(u, r).catch(() => [] as BankCard[]),
    business ? bank.sales(u, r).catch(() => null) : Promise.resolve(null),
    business ? bank.pendingTransfers(u, r).then((p) => p.items).catch(() => [] as BankTransfer[]) : Promise.resolve([] as BankTransfer[]),
    // personal: the chosen account's latest activity, its statement for this month and its payments in progress
    chosen ? bank.activity(u, r, { accountId: chosen.id, pageSize: 25 }).then((p) => p.items).catch(() => [] as BankActivity[]) : Promise.resolve([] as BankActivity[]),
    chosen ? bank.statement(u, r, chosen.id).catch(() => null) : Promise.resolve(null),
    chosen ? bank.transfers(u, r).then((p) => p.items.filter((t) => IN_FLIGHT.includes(t.status) && t.fromAccountNumber === chosen.number)).catch(() => [] as BankTransfer[])
      : Promise.resolve([] as BankTransfer[])
  ]);
  return { cards, sales, approvals, activity, accountId: chosen?.id ?? null, statement, pending };
};
