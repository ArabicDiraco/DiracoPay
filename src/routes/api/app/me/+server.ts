import { json, type RequestHandler } from '@sveltejs/kit';

/** Who the Diro app is signed in as (bearer token from /api/app/authentic/finish). */
export const GET: RequestHandler = ({ locals }) => {
  if (!locals.user) {
    return json({ error: 'unauthorized' }, { status: 401, headers: { 'cache-control': 'no-store', 'www-authenticate': 'Bearer' } });
  }
  const { id, email, displayName, loginMethod, authenticChannel } = locals.user;
  return json({ id, email, displayName, loginMethod, authenticChannel }, { headers: { 'cache-control': 'no-store' } });
};
