import { redirect, type Handle } from '@sveltejs/kit';
import { getBearerUser, getSessionUser } from '$lib/server/session';
import { secureCookies } from '$lib/server/centralAuth';
import { LANG_COOKIE, siteContent } from '$lib/server/siteContent';
import { hub } from '$lib/server/gateway';
import { PAIR_COOKIE } from '$lib/server/gateway/http';

/** Who is signed in (through auth.diraco.com) and which display language is active, for every page. */
export const handle: Handle = async ({ event, resolve }) => {
  // The Diro app sends its session as a bearer token, only to /api/app/*, so a token can never
  // stand in for the cookie on pages and forms (no CSRF surface).
  const bearer = event.url.pathname.startsWith('/api/app/') ? event.request.headers.get('authorization') : null;
  event.locals.user = bearer
    ? getBearerUser(bearer)
    : await getSessionUser(event.cookies).catch(() => null);

  // The bank on this website opens only through the Wireless Gateway: a browser paired with the
  // person's iPhone (AUTHENTIC approval + direct, encrypted local connection), while both stay online.
  const path = event.url.pathname;
  event.locals.gateway = null;
  if (path === '/dashboard' || path.startsWith('/dashboard/')) {
    const gate = hub.gate(event.locals.user, event.cookies.get(PAIR_COOKIE));
    if (!gate.ok) {
      if (event.request.method !== 'GET' && event.request.method !== 'HEAD') {
        return new Response('The Wireless Gateway is not connected.', { status: 403 });
      }
      const target = new URLSearchParams({ reason: gate.reason, returnTo: path });
      redirect(303, `/gateway?${target}`);
    }
    event.locals.gateway = { pairingId: gate.pairing.id, phone: gate.gateway.deviceName, state: gate.pairing.state };
  }

  await siteContent.ensureFresh();
  const queryLang = event.url.searchParams.get('lang');
  const cookieLang = event.cookies.get(LANG_COOKIE);
  const activeLang = siteContent.resolveLanguage(queryLang ?? cookieLang);
  event.locals.lang = activeLang;

  if (queryLang && queryLang.trim().toLowerCase() === activeLang.code) {
    event.cookies.set(LANG_COOKIE, activeLang.code, {
      path: '/',
      httpOnly: false,
      sameSite: 'lax',
      secure: secureCookies(),
      maxAge: 60 * 60 * 24 * 365
    });
  }

  return resolve(event, {
    transformPageChunk: ({ html }) =>
      html.replace('%diraco.lang%', activeLang.code).replace('%diraco.dir%', activeLang.dir)
  });
};
