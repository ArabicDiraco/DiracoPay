import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { safeRedirectPath } from '$lib/server/authFlow';
import { isAuthenticConfigured } from '$lib/server/authenticAuth';
import { hub } from '$lib/server/gateway';
import { PAIR_COOKIE } from '$lib/server/gateway/http';

/** Pairing page for the Wireless Gateway; a browser that is already paired goes straight on. */
export const load: PageServerLoad = async ({ url, locals, cookies, setHeaders }) => {
  setHeaders({ 'cache-control': 'no-store' });
  const returnTo = safeRedirectPath(url.searchParams.get('returnTo'), '/dashboard');
  const gate = hub.gate(locals.user, cookies.get(PAIR_COOKIE));
  if (gate.ok && gate.pairing.state === 'active') redirect(303, returnTo.startsWith('/dashboard') ? returnTo : '/dashboard');
  return {
    returnTo: returnTo.startsWith('/dashboard') ? returnTo : '/dashboard',
    reason: url.searchParams.get('reason'),
    authenticConfigured: isAuthenticConfigured()
  };
};
