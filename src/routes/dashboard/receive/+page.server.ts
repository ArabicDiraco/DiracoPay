import type { PageServerLoad } from './$types';
import { bank } from '$lib/server/bank';
import type { BankReceive } from '$lib/bank';

/** How to receive on the chosen account: its account number, or its crypto addresses per network. */
export const load: PageServerLoad = async ({ parent, locals, url }) => {
  const { overview } = await parent();
  if (!locals.user || overview?.customer.status !== 'active') return { receive: null as BankReceive | null, accountId: null };
  const accounts = overview.accounts;
  const accountId = accounts.find((a) => a.id === url.searchParams.get('account'))?.id ?? accounts[0]?.id ?? null;
  if (!accountId) return { receive: null, accountId: null };
  try {
    return { receive: await bank.receive(locals.user, overview.customer.reference, accountId), accountId };
  } catch {
    return { receive: null, accountId };
  }
};
