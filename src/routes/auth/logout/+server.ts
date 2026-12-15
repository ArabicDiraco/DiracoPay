import { redirect, type RequestHandler } from '@sveltejs/kit';
import { endSession } from '$lib/server/session';
import { CUSTOMER_COOKIE, forgetBankSession } from '$lib/server/bank';
import { centralAuth, isCentralAuthConfigured, siteUrl } from '$lib/server/centralAuth';
import { AUTHENTIC_PENDING_COOKIE, clearPendingCookie, deletePendingLogin } from '$lib/server/authenticAuth';

/** Sign out here (and at legacy central auth if that was the login method), then back to the home page. */
export const POST: RequestHandler = async ({ cookies, locals }) => {
  const wasCentral = locals.user?.loginMethod === 'central';
  if (locals.user) forgetBankSession(locals.user.id);
  endSession(cookies);
  deletePendingLogin(cookies.get(AUTHENTIC_PENDING_COOKIE));
  clearPendingCookie(cookies);
  cookies.delete(CUSTOMER_COOKIE, { path: '/' });
  if (wasCentral && isCentralAuthConfigured()) {
    throw redirect(303, centralAuth().createLogoutUrl(`${siteUrl()}/`));
  }
  throw redirect(303, '/');
};
