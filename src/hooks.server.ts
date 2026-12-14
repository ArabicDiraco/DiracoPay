import type { Handle } from '@sveltejs/kit';
import { getSessionUser } from '$lib/server/session';
import { secureCookies } from '$lib/server/centralAuth';
import { LANG_COOKIE, siteContent } from '$lib/server/siteContent';

/** Who is signed in (through auth.diraco.com) and which display language is active, for every page. */
export const handle: Handle = async ({ event, resolve }) => {
  event.locals.user = await getSessionUser(event.cookies).catch(() => null);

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
