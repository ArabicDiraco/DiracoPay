import { timingSafeEqual } from 'node:crypto';
import type { VerifiedLogin } from '@authic/login-server';
import type { PryselUser } from '@prysel/sso';

/** How long a signed-in user is trusted before the central account is checked again. */
export const REVALIDATE_AFTER_MS = 5 * 60 * 1000;

/** Cookie (path /auth) that carries state and PKCE verifier through the sign-in round trip. */
export const FLOW_COOKIE = 'diraco_pay_auth_flow';

/** Lifetime of the cookie that carries state and PKCE verifier through the sign-in round trip. */
export const FLOW_COOKIE_MAX_AGE = 15 * 60;

export interface AuthFlow {
  state: string;
  codeVerifier: string;
  redirectTo: string;
}

/**
 * Only same-site paths are allowed after sign-in or sign-out, so the flow cannot be used
 * as an open redirect: "/x" is fine, "//evil.com", "/\\evil.com" and full URLs are not.
 */
export function safeRedirectPath(value: string | null | undefined, fallback = '/'): string {
  if (!value || typeof value !== 'string') return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  if (/[\u0000-\u001f]/.test(value)) return fallback;
  if (
    value === '/login' ||
    value.startsWith('/login?') ||
    value === '/auth' ||
    value.startsWith('/auth?') ||
    value.startsWith('/auth/') ||
    value.startsWith('/authentic/start') ||
    value.startsWith('/authentic/status') ||
    value.startsWith('/authentic/return')
  ) {
    return fallback;
  }
  return value;
}

export function encodeFlow(flow: AuthFlow): string {
  return Buffer.from(JSON.stringify(flow), 'utf8').toString('base64url');
}

export function decodeFlow(value: string | undefined): AuthFlow | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<AuthFlow>;
    if (typeof parsed.state !== 'string' || typeof parsed.codeVerifier !== 'string') return null;
    return {
      state: parsed.state,
      codeVerifier: parsed.codeVerifier,
      redirectTo: safeRedirectPath(parsed.redirectTo)
    };
  } catch {
    return null;
  }
}

/** Constant-time comparison of the state sent to the auth site and the one that came back. */
export function statesMatch(expected: string, received: string | undefined): boolean {
  if (!expected || !received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Longest a session may run on the last known profile while the auth platform cannot be reached. */
export const MAX_UNVERIFIED_MS = 24 * 60 * 60 * 1000;

export function isTooStale(validatedAtIso: string, now = Date.now()): boolean {
  const validatedAt = Date.parse(validatedAtIso);
  return Number.isNaN(validatedAt) || now - validatedAt >= MAX_UNVERIFIED_MS;
}

export function needsRevalidation(validatedAtIso: string, now = Date.now()): boolean {
  const validatedAt = Date.parse(validatedAtIso);
  return Number.isNaN(validatedAt) || now - validatedAt >= REVALIDATE_AFTER_MS;
}

/** The signed-in payer as Diraco Pay sees it (via AUTHENTIC or legacy central auth). */
export interface PayUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  loginMethod?: 'authentic' | 'central';
  authenticChannel?: 'qr' | 'app';
  deviceName?: string;
}

export function toPayUser(user: PryselUser): PayUser {
  const username = user.username || user.nickname || user.email.split('@')[0] || user.id;
  return {
    id: user.id,
    email: user.email,
    displayName: user.name || username,
    avatarUrl: user.picture || null,
    loginMethod: 'central'
  };
}

export function toAuthenticPayUser(verified: VerifiedLogin): PayUser {
  const email = (verified.email || '').trim();
  const displayName = email ? email.split('@')[0] || email : 'DIRACO Member';
  return {
    id: verified.subject,
    email,
    displayName,
    avatarUrl: null,
    loginMethod: 'authentic',
    authenticChannel: verified.channel,
    deviceName: verified.deviceName
  };
}

export type AuthErrorReason = 'unavailable' | 'expired' | 'failed' | 'blocked';

/** User-facing sign-in errors. They name no internal detail of the auth platform. */
export const authErrors: Record<AuthErrorReason, { status: number; title: string; message: string }> = {
  unavailable: {
    status: 503,
    title: 'Sign-in is unavailable',
    message: 'The DIRACO sign-in service (auth.diraco.com) is not reachable right now. Please try again in a few minutes.'
  },
  expired: {
    status: 400,
    title: 'Sign-in expired',
    message: 'This sign-in link has expired or is not valid. Please sign in again.'
  },
  failed: {
    status: 401,
    title: 'Sign-in not completed',
    message: 'Sign-in was not completed. Please try again.'
  },
  blocked: {
    status: 403,
    title: 'Account cannot sign in',
    message: 'This account cannot sign in. Please contact support if you think this is a mistake.'
  }
};

export function authErrorPath(reason: AuthErrorReason): string {
  return `/auth/error?reason=${reason}`;
}
