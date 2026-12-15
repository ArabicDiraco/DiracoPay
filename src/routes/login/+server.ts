import { redirect, type RequestHandler } from '@sveltejs/kit';
import { safeRedirectPath } from '$lib/server/authFlow';

/** Keeps legacy /login links working by forwarding to /auth. */
export const GET: RequestHandler = async ({ url }) => {
  const target = url.searchParams.get('redirectTo') ?? url.searchParams.get('returnTo');
  if (target) {
    const safe = safeRedirectPath(target, '/dashboard');
    throw redirect(303, `/auth?redirectTo=${encodeURIComponent(safe)}`);
  }
  throw redirect(303, '/auth');
};
