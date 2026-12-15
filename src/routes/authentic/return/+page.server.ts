import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Mobile web return route after AUTHENTIC sends the user back from the iOS app. */
export const load: PageServerLoad = async ({ locals, setHeaders }) => {
  if (locals.user) throw redirect(303, '/dashboard');
  setHeaders({ 'cache-control': 'no-store' });
  return {};
};
