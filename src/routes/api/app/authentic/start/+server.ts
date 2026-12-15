import { json, type RequestHandler } from '@sveltejs/kit';
import {
  AuthenticError,
  authenticAppReturnUrl,
  authenticClient,
  checkAuthenticRateLimit,
  createPendingLogin,
  isAuthenticConfigured
} from '$lib/server/authenticAuth';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

/**
 * Starts "Log in with AUTHENTIC" for the Diro iOS app (channel "app").
 * The client secret stays here. The app gets a one-time `handle` (its proof for /finish),
 * the `appLink` to open the AUTHENTIC app, the code to show, and the expiry.
 * AUTHENTIC returns the iPhone to diro://authentic/return when the person has decided.
 */
export const POST: RequestHandler = async ({ request, getClientAddress }) => {
  if (!isAuthenticConfigured()) {
    return json({ error: 'authentic_not_configured' }, { status: 503, headers: HEADERS });
  }
  let ip = 'unknown';
  try {
    ip = getClientAddress();
  } catch {
    /* behind a proxy without an address */
  }
  if (!checkAuthenticRateLimit({ ip })) {
    return json({ error: 'rate_limited' }, { status: 429, headers: HEADERS });
  }
  const userAgent = (request.headers.get('user-agent') || '').slice(0, 200);
  try {
    const created = await authenticClient().createLoginRequest({
      channel: 'app',
      returnUrl: authenticAppReturnUrl(),
      requester: { ip, userAgent }
    });
    const handle = createPendingLogin({
      id: created.id,
      channel: 'app',
      expiresAt: created.expiresAt,
      code: created.code
    });
    return json(
      {
        handle,
        requestId: created.id,
        appLink: created.appLink,
        displayCode: created.displayCode,
        expiresAt: created.expiresAt
      },
      { status: 200, headers: HEADERS }
    );
  } catch (err) {
    const code = err instanceof AuthenticError ? err.code || `http_${err.status}` : 'upstream_error';
    console.error('[api/app/authentic/start] failed:', code);
    return json({ error: 'authentic_unavailable' }, { status: 502, headers: HEADERS });
  }
};
