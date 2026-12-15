import type { PageServerLoad } from './$types';
import { bank } from '$lib/server/bank';
import type { BankMember } from '$lib/bank';

/** Team of a business account: the people who may use it and their roles, and when a payment needs a second person. */
export const load: PageServerLoad = async ({ parent, locals }) => {
  const { overview, membership } = await parent();
  const none = { members: [] as BankMember[], threshold: null as string | null };
  if (!locals.user || overview?.customer.status !== 'active' || membership?.type !== 'business') return none;
  const u = locals.user, r = overview.customer.reference;
  const [members, customer] = await Promise.all([bank.members(u, r).catch(() => [] as BankMember[]), bank.customer(u, r).catch(() => null)]);
  return { members, threshold: customer?.dualApprovalThreshold ?? null };
};
