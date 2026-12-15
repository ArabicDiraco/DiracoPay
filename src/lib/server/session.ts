import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import type { VerifiedLogin } from '@authic/login-server';
import { PryselSSOError, type PryselUser } from '@prysel/sso';
import { centralAuth, isCentralAuthConfigured, secureCookies } from './centralAuth';
import { isTooStale, needsRevalidation, toAuthenticPayUser, toPayUser, type PayUser } from './authFlow';

/**
 * Diraco Pay's encrypted HttpOnly session cookie.
 * Supports both "Log in with AUTHENTIC" (primary, verified ECDSA P-256 device approval)
 * and legacy central auth (@prysel/sso). No passwords or OAuth secrets are stored here.
 */

export const SESSION_COOKIE = 'diraco_pay_session';
const SESSION_DAYS = 30;

interface CentralSessionData {
  provider?: 'central';
  user: PryselUser;
  validatedAt: string;
  expiresAt: string;
}

interface AuthenticSessionData {
  provider: 'authentic';
  sessionId: string;
  authentic: VerifiedLogin;
  expiresAt: string;
}

type SessionData = CentralSessionData | AuthenticSessionData;

function key(): Buffer | null {
  const secret = (env.SESSION_SECRET || process.env.SESSION_SECRET || '').trim();
  return secret.length >= 32 ? createHash('sha256').update(secret).digest() : null;
}

export function isSessionConfigured(): boolean {
  return key() !== null;
}

function seal(data: SessionData): string {
  const k = key();
  if (!k) throw new Error('SESSION_SECRET is not configured (at least 32 characters).');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', k, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

function unseal(value: string): SessionData | null {
  const k = key();
  if (!k) return null;
  try {
    const raw = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', k, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const json = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    const data = JSON.parse(json) as Partial<SessionData>;
    if (data?.provider === 'authentic') {
      const a = (data as AuthenticSessionData).authentic;
      return a?.subject ? (data as AuthenticSessionData) : null;
    }
    const c = data as CentralSessionData;
    return c?.user?.id ? c : null;
  } catch {
    return null;
  }
}

function cookieOptions(maxAge: number) {
  return { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: secureCookies(), maxAge };
}

function write(cookies: Cookies, data: SessionData) {
  const maxAge = Math.max(0, Math.floor((Date.parse(data.expiresAt) - Date.now()) / 1000));
  cookies.set(SESSION_COOKIE, seal(data), cookieOptions(maxAge));
}

function authenticSessionData(verified: VerifiedLogin): AuthenticSessionData {
  const now = Date.now();
  return {
    provider: 'authentic',
    sessionId: randomBytes(24).toString('base64url'),
    authentic: {
      subject: verified.subject,
      email: verified.email ?? null,
      channel: verified.channel,
      deviceName: verified.deviceName,
      approvedAt: verified.approvedAt
    },
    expiresAt: new Date(now + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString()
  };
}

export function startAuthenticSession(cookies: Cookies, verified: VerifiedLogin) {
  write(cookies, authenticSessionData(verified));
}

/**
 * A session for the Diro iOS app: the same sealed value as the cookie, handed to the app once
 * after a verified AUTHENTIC approval, and sent back as `Authorization: Bearer <token>`.
 */
export function issueAppSessionToken(verified: VerifiedLogin): { token: string; expiresAt: string } {
  const data = authenticSessionData(verified);
  return { token: seal(data), expiresAt: data.expiresAt };
}

/** The user behind an app bearer token; only AUTHENTIC sessions are accepted as bearer tokens. */
export function getBearerUser(authorization: string | null): PayUser | null {
  const match = /^Bearer\s+([A-Za-z0-9_-]{40,4096})$/.exec((authorization || '').trim());
  if (!match) return null;
  const data = unseal(match[1]);
  if (!data || data.provider !== 'authentic' || Date.parse(data.expiresAt) <= Date.now()) return null;
  return toAuthenticPayUser(data.authentic);
}

export function startSession(cookies: Cookies, user: PryselUser) {
  const now = Date.now();
  write(cookies, {
    provider: 'central',
    user,
    validatedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString()
  });
}

export function endSession(cookies: Cookies) {
  cookies.delete(SESSION_COOKIE, { path: '/', secure: secureCookies() });
}

/**
 * The signed-in user, or null.
 * - AUTHENTIC sessions carry the verified pairwise subject, channel ("qr" | "app"), and device name.
 * - Legacy central auth sessions are periodically revalidated against auth.diraco.com.
 */
export async function getSessionUser(cookies: Cookies): Promise<PayUser | null> {
  const value = cookies.get(SESSION_COOKIE);
  if (!value) return null;
  const data = unseal(value);
  if (!data || Date.parse(data.expiresAt) <= Date.now()) {
    endSession(cookies);
    return null;
  }

  if (data.provider === 'authentic') {
    return toAuthenticPayUser(data.authentic);
  }

  if (needsRevalidation(data.validatedAt) && isCentralAuthConfigured()) {
    try {
      const { user } = await centralAuth().getUser(data.user.id);
      data.user = user;
      data.validatedAt = new Date().toISOString();
      write(cookies, data);
    } catch (err) {
      if ((err instanceof PryselSSOError && err.isAccessRevoked) || isTooStale(data.validatedAt)) {
        endSession(cookies);
        return null;
      }
    }
  }

  return toPayUser(data.user);
}
