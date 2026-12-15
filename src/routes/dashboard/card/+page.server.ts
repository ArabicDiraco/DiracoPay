import type { PageServerLoad } from './$types';
import { bank } from '$lib/server/bank';
import type { BankCard } from '$lib/bank';

export const load: PageServerLoad = async ({ parent, locals, depends }) => {
  depends('bank:cards');
  const { overview } = await parent();
  if (!locals.user || overview?.customer.status !== 'active') return { cards: [] as BankCard[] };
  try {
    return { cards: await bank.cards(locals.user, overview.customer.reference) };
  } catch {
    return { cards: [] as BankCard[] };
  }
};
