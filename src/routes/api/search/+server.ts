import { json, type RequestHandler } from '@sveltejs/kit';
import { suggest } from '$lib/search';
import { readReceipts } from '$lib/server/store';

/** Suggestions for the navbar search while someone types. Includes the payer's own receipts, so never cached. */
export const GET: RequestHandler = async ({ url, cookies }) => {
  const data = suggest(url.searchParams.get('q') ?? '', readReceipts(cookies));
  return json(data, { headers: { 'cache-control': 'private, no-store' } });
};
