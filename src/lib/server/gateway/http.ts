/** Request helpers shared by the gateway API routes. */
import { json, type RequestEvent } from '@sveltejs/kit';
import { authenticBaseUrl, isAuthenticConfigured } from '$lib/server/authenticAuth';
import { backend } from '$lib/server/store';
import { GatewayError } from './hub';

export const NO_STORE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
export const PAIR_COOKIE = 'diraco_gw';

export function fail(err: unknown) {
  if (err instanceof GatewayError) {
    return json({ error: err.code, message: err.message, security: err.security ?? null }, { status: err.status, headers: NO_STORE });
  }
  console.error('[wave] unexpected error:', (err as Error)?.message ?? err);
  return json({ error: 'unavailable' }, { status: 503, headers: NO_STORE });
}

/** Reads a small JSON object body; refuses anything else. */
export async function body(event: RequestEvent, max = 32 * 1024): Promise<Record<string, unknown>> {
  const text = await event.request.text();
  if (text.length > max) throw new GatewayError(413, 'too_large');
  if (!text.trim()) return {};
  try {
    const value = JSON.parse(text);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new GatewayError(400, 'invalid_json');
  }
}

export const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
export const bool = (v: unknown) => v === true;

export function clientIp(event: RequestEvent): string {
  try {
    return event.getClientAddress();
  } catch {
    return event.request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  }
}

/** "Chrome on macOS" from a user agent (only for display to the account holder). */
export function browserName(ua: string): string {
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X|Macintosh/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : 'unknown system';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Browser';
  return `${browser} on ${os}`;
}

const reach = new Map<string, { ok: boolean; at: number }>();

async function reachable(name: string, url: string | null): Promise<boolean> {
  if (!url) return false;
  const cached = reach.get(name);
  if (cached && Date.now() - cached.at < 10_000) return cached.ok;
  let ok = false;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    ok = res.ok;
  } catch {
    ok = false;
  }
  reach.set(name, { ok, at: Date.now() });
  return ok;
}

/** What the phone's connectivity monitor needs to know besides "the website answered". */
export async function serviceAvailability() {
  const api = backend();
  const [bank, authentic] = await Promise.all([
    reachable('bank', api ? `${api.url}/health` : null),
    reachable('authentic', isAuthenticConfigured() ? `${authenticBaseUrl()}/health` : null)
  ]);
  return { backend: true, bank, authentic };
}
