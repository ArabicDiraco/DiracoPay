import { json, type RequestHandler } from '@sveltejs/kit';
import { AppBackendError, forwardAppCall } from '$lib/server/appBackend';

/**
 * The Diro app's banking: `/api/app/backend/api/v1/{path}` (Authorization: Bearer <app session>) is forwarded to the
 * Diraco Pay backend's `/api/v1/{path}` with a full-access token made on this server. See `$lib/server/appBackend`.
 */
const NO_STORE = { 'cache-control': 'no-store' };

const handler: RequestHandler = async ({ locals, params, request, url }) => {
  if (!locals.user || locals.user.loginMethod !== 'authentic') {
    return json({ error: { code: 'unauthorized', message: 'Sign in again.' } }, { status: 401, headers: { ...NO_STORE, 'www-authenticate': 'Bearer' } });
  }
  try {
    return await forwardAppCall(locals.user, params.path ?? '', request, url.search);
  } catch (e) {
    if (e instanceof AppBackendError) return json({ error: { code: e.code, message: e.message } }, { status: e.status, headers: NO_STORE });
    throw e;
  }
};

export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const PUT = handler;
export const DELETE = handler;
