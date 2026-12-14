import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { secureCookies } from '$lib/server/centralAuth';
import { LANG_COOKIE, siteContent } from '$lib/server/siteContent';

export const POST: RequestHandler = async ({ request, cookies }) => {
  const body = (await request.json().catch(() => ({}))) as { lang?: string };
  const resolved = siteContent.resolveLanguage(body.lang);
  cookies.set(LANG_COOKIE, resolved.code, {
    path: '/',
    httpOnly: false,
    sameSite: 'lax',
    secure: secureCookies(),
    maxAge: 60 * 60 * 24 * 365
  });
  return json({ lang: resolved });
};
