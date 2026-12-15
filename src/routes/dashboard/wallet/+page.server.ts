import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Crypto wallets, to look at. Sending crypto is done in the Diro app. */
export const load: PageServerLoad = async ({ locals, url }) => {
  if (!locals.user) redirect(303, `/auth?redirectTo=${encodeURIComponent(url.pathname)}`);
  return {};
};
