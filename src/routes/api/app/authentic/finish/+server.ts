import { json, type RequestHandler } from '@sveltejs/kit';
import {
  AuthenticError,
  authenticClient,
  consumePendingLogin,
  deletePendingLogin,
  getPendingLogin,
  isAuthenticConfigured,
  verifyLoginApproval
} from '$lib/server/authenticAuth';
import { issueAppSessionToken } from '$lib/server/session';
import { liftAuthenticFlagIfReleased } from '$lib/server/gateway';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

/**
 * Called by the Diro app with its `handle`, after diro://authentic/return or while waiting.
 * The query parameters of the return link are only a hint: this asks AUTHENTIC for the request,
 * verifies the signed approval (signature, client, request id, code, no transaction) and only then
 * hands out a session token, once.
 */
export const POST: RequestHandler = async ({ request }) => {
  if (!isAuthenticConfigured()) {
    return json({ status: 'expired', error: 'authentic_not_configured' }, { status: 503, headers: HEADERS });
  }
  const raw = await request.text();
  if (raw.length > 1024) return json({ error: 'payload_too_large' }, { status: 413, headers: HEADERS });
  let handle = '';
  try {
    const body = JSON.parse(raw || '{}') as { handle?: unknown };
    handle = typeof body.handle === 'string' ? body.handle : '';
  } catch {
    return json({ error: 'invalid_json' }, { status: 400, headers: HEADERS });
  }

  const pending = getPendingLogin(handle);
  if (!pending || pending.channel !== 'app') {
    return json({ status: 'expired' }, { status: 404, headers: HEADERS });
  }

  try {
    const client = authenticClient();
    const state = await client.getLoginRequest(pending.id);
    if (state.status === 'pending' || state.status === 'claimed') {
      return json({ status: state.status }, { status: 200, headers: HEADERS });
    }
    if (state.status !== 'approved') {
      deletePendingLogin(handle);
      return json({ status: state.status }, { status: 200, headers: HEADERS });
    }
    const verified = verifyLoginApproval(client, state, pending);
    if (!consumePendingLogin(handle)) {
      return json({ status: 'expired' }, { status: 404, headers: HEADERS });
    }
    const session = issueAppSessionToken(verified);
    liftAuthenticFlagIfReleased({ id: verified.subject, email: verified.email });
    return json(
      {
        status: 'approved',
        token: session.token,
        tokenType: 'Bearer',
        expiresAt: session.expiresAt,
        user: { id: verified.subject, email: verified.email ?? null }
      },
      { status: 200, headers: HEADERS }
    );
  } catch (err) {
    if (err instanceof AuthenticError && err.status === 400) {
      deletePendingLogin(handle);
      console.warn('[api/app/authentic/finish] verification failed:', err.code || 'bad_approval');
      return json({ status: 'rejected', error: err.code || 'verification_failed' }, { status: 400, headers: HEADERS });
    }
    const code = err instanceof AuthenticError ? err.code || `http_${err.status}` : 'upstream_error';
    console.error('[api/app/authentic/finish] upstream error:', code);
    return json({ error: 'authentic_unavailable' }, { status: 502, headers: HEADERS });
  }
};
