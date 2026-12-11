import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { readReceipts, TEST_MODE } from '$lib/server/store';

/** Every dashboard page needs a signed-in payer; signed-out visitors go to sign-in first. */
export const load: LayoutServerLoad = async ({ locals, cookies, url }) => {
  if (!locals.user) redirect(303, `/login?redirectTo=${encodeURIComponent(url.pathname)}`);
  return { receipts: await readReceipts(cookies, locals.user), testMode: TEST_MODE };
};
