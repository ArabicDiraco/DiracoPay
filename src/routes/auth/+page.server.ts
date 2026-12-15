import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { safeRedirectPath } from '$lib/server/authFlow';
import { isAuthenticConfigured } from '$lib/server/authenticAuth';
import { isCentralAuthConfigured } from '$lib/server/centralAuth';
import { isSessionConfigured } from '$lib/server/session';

export const load: PageServerLoad = async ({ url, locals, setHeaders }) => {
  const redirectTo = safeRedirectPath(
    url.searchParams.get('redirectTo') ?? url.searchParams.get('returnTo'),
    '/dashboard'
  );
  if (locals.user) throw redirect(303, redirectTo);

  setHeaders({ 'cache-control': 'no-store' });

  return {
    redirectTo,
    authenticConfigured: isAuthenticConfigured(),
    legacyAuthConfigured: isCentralAuthConfigured() && isSessionConfigured()
  };
};
