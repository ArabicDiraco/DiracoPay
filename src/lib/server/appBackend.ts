import type { PayUser } from '$lib/server/authFlow';
import { backend } from '$lib/server/store';

/**
 * The Diro app's way to the Diraco Pay backend.
 *
 * The backend stays private: the app talks only to this site. It sends its own session (the bearer token it got from
 * "Log in with AUTHENTIC", `/api/app/authentic/finish`). This server swaps that session for a short-lived backend token
 * with full access (POST /api/v1/diraco-pay/session with the service key, `access: "full"`), keeps it in memory, and
 * forwards the call. The backend token and the service key never reach the phone.
 *
 * Only the app's own parts of the backend can be reached, and the backend still checks that the person is a member of
 * the customer they ask about:
 *   banking/customers                     list your customers, open one
 *   banking/customers/{ref}/…             accounts, activity, transfers, cards, beneficiaries, billing, …
 *   diro/accounts/{ref}/…                 receive money: pay link, payments, requests
 *   users/me/security/revoke-all          sign out everywhere
 * Staff routes (banking/ops, diro/admin) and everything else answer 404.
 */

const TIMEOUT_MS = 20000;
const MAX_BODY = 256 * 1024;
const MAX_CACHED = 5000;
const tokens = new Map<string, { token: string; expiresAt: number }>();

const SEGMENT = '[A-Za-z0-9._-]{1,64}';
const ROUTES: { pattern: RegExp; methods: string[] }[] = [
  { pattern: /^banking\/customers$/, methods: ['GET', 'POST'] },
  { pattern: new RegExp(`^banking\\/customers\\/${SEGMENT}(\\/${SEGMENT})*$`), methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'] },
  { pattern: new RegExp(`^diro\\/accounts\\/${SEGMENT}(\\/${SEGMENT})*$`), methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'] },
  { pattern: /^users\/me\/security\/revoke-all$/, methods: ['POST'] }
];

/** Whether the app may make this call through here. `path` is what follows `/api/v1/`. */
export function appRouteAllowed(path: string, method: string): boolean {
  if (path.split('/').some((s) => s === '.' || s === '..')) return false;
  return ROUTES.some((r) => r.pattern.test(path) && r.methods.includes(method.toUpperCase()));
}

export class AppBackendError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function token(user: PayUser, fresh: boolean): Promise<string> {
  const cached = tokens.get(user.id);
  if (!fresh && cached && cached.expiresAt - Date.now() > 60_000) return cached.token;
  const api = backend();
  if (!api) throw new AppBackendError(503, 'not_connected', 'Banking is not connected on this server yet.');
  let res: Response;
  try {
    res = await fetch(`${api.url}/api/v1/diraco-pay/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', 'X-Diraco-Pay-Key': api.key },
      // Full access: changes to money and settings are made only in the Diro app, and only after AUTHENTIC.
      body: JSON.stringify({ centralUserId: user.id, email: user.email, name: user.displayName, access: 'full' }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch {
    throw new AppBackendError(503, 'unreachable', 'Diraco Pay can’t be reached right now. Please try again in a moment.');
  }
  if (res.status === 403) throw new AppBackendError(403, 'account_blocked', 'This account can’t use banking right now.');
  if (!res.ok) throw new AppBackendError(503, 'unavailable', 'Banking is unavailable right now.');
  const body = (await res.json()) as { accessToken: string; expiresAtUtc: string };
  if (tokens.size >= MAX_CACHED) tokens.delete(tokens.keys().next().value as string);
  tokens.set(user.id, { token: body.accessToken, expiresAt: Date.parse(body.expiresAtUtc) || Date.now() + 10 * 60_000 });
  return body.accessToken;
}

/** Forget the person's backend token, so the next call asks for a new one. */
export function forgetAppBackendSession(userId: string) {
  tokens.delete(userId);
}

const PASS_REQUEST = ['accept', 'content-type', 'idempotency-key'];
const PASS_RESPONSE = ['content-type', 'content-disposition', 'retry-after'];

/** Forwards one call of the signed-in app user to the backend and returns the backend's answer as it is. */
export async function forwardAppCall(user: PayUser, path: string, request: Request, search: string): Promise<Response> {
  const method = request.method.toUpperCase();
  if (!appRouteAllowed(path, method)) throw new AppBackendError(404, 'not_found', 'Not found.');
  const api = backend();
  if (!api) throw new AppBackendError(503, 'not_connected', 'Banking is not connected on this server yet.');

  let body: ArrayBuffer | undefined;
  if (method !== 'GET' && method !== 'DELETE') {
    body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY) throw new AppBackendError(413, 'payload_too_large', 'The request is too large.');
  }
  const headers: Record<string, string> = {};
  for (const name of PASS_REQUEST) {
    const value = request.headers.get(name);
    if (value && value.length <= 200) headers[name] = value;
  }

  const send = async (fresh: boolean) => {
    const t = await token(user, fresh);
    try {
      return await fetch(`${api.url}/api/v1/${path}${search}`, {
        method,
        headers: { ...headers, authorization: `Bearer ${t}` },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
    } catch {
      throw new AppBackendError(503, 'unreachable', 'Diraco Pay can’t be reached right now. Please try again in a moment.');
    }
  };
  let res = await send(false);
  // The backend token ran out early (or the backend restarted with new keys): once more with a new one.
  if (res.status === 401) res = await send(true);

  const out = new Headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  for (const name of PASS_RESPONSE) {
    const value = res.headers.get(name);
    if (value) out.set(name, value);
  }
  // A 401 here would sign the app out; the app's own session is still fine, so the backend's refusal is a 502.
  const status = res.status === 401 ? 502 : res.status;
  return new Response(res.status === 204 ? null : await res.arrayBuffer(), { status, headers: out });
}
