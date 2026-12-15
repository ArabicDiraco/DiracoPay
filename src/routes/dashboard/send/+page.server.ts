import type { PageServerLoad } from './$types';
import { bank } from '$lib/server/bank';
import type { BankBeneficiary, BankTransfer } from '$lib/bank';

/** Payments: the money that went out and the saved recipients, to look at. Sending is done in the Diro app. */
export const load: PageServerLoad = async ({ parent, locals }) => {
  const { overview } = await parent();
  const none = { beneficiaries: [] as BankBeneficiary[], transfers: [] as BankTransfer[] };
  if (!locals.user || overview?.customer.status !== 'active') return none;
  const u = locals.user, r = overview.customer.reference;
  const [beneficiaries, transfers] = await Promise.all([
    bank.beneficiaries(u, r).catch(() => [] as BankBeneficiary[]),
    bank.transfers(u, r).then((p) => p.items).catch(() => [] as BankTransfer[])
  ]);
  return { beneficiaries, transfers };
};
