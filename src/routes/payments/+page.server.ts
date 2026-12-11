import type { PageServerLoad } from './$types';
import { readReceipts } from '$lib/server/store';

/** My payments: the recent receipts kept on this browser. */
export const load: PageServerLoad = async ({ cookies, setHeaders }) => {
  setHeaders({ 'cache-control': 'no-store' });
  return { receipts: readReceipts(cookies) };
};
