import { env } from '$env/dynamic/private';
import { PryselSSO } from '@prysel/sso';

/**
 * Diraco Pay's connection to the central DIRACO authentication platform (ArabicDiraco.auth).
 * All sign-in, sign-up, password and account management happens there; this site only
 * runs the authorization-code flow through the official SDK and keeps its own session.
 *
 * Server-side only: the client secret never reaches the browser.
 */

function readEnv(name: string): string {
  return (env[name] || process.env[name] || '').trim();
}

/** Public address of Diraco Pay, e.g. https://diraco.com. */
export function siteUrl(): string {
  return (readEnv('PUBLIC_SITE_URL') || readEnv('APP_URL') || 'http://localhost:3003').replace(/\/+$/, '');
}

/** Other addresses the same website answers on (PUBLIC_SITE_ALIASES, comma-separated, e.g. https://diraco.ae). */
export function siteAliases(): string[] {
  return readEnv('PUBLIC_SITE_ALIASES').split(',').map((a) => a.trim().replace(/\/+$/, '')).filter((a) => /^https?:\/\/[^/]+$/.test(a));
}

/**
 * The address a visitor is on, when it is one of ours (diraco.com or diraco.ae), so a sign-in returns to the domain it
 * started on and its cookie. Any other Host header falls back to PUBLIC_SITE_URL: a forged Host never picks a return URL.
 */
export function siteUrlFor(url: URL): string {
  const origin = url.origin;
  return siteAliases().includes(origin) ? origin : siteUrl();
}

/** The central auth site, e.g. https://auth.diraco.com. */
export function authBaseUrl(): string {
  return readEnv('AUTH_BASE_URL').replace(/\/+$/, '');
}

export function isCentralAuthConfigured(): boolean {
  return Boolean(authBaseUrl() && readEnv('AUTH_APP_ID') && readEnv('AUTH_CLIENT_SECRET'));
}

let client: PryselSSO | null = null;

export function centralAuth(): PryselSSO {
  if (client) return client;
  if (!isCentralAuthConfigured()) {
    throw new Error('Central authentication is not configured. Set AUTH_BASE_URL, AUTH_APP_ID and AUTH_CLIENT_SECRET.');
  }
  client = new PryselSSO({
    appId: readEnv('AUTH_APP_ID'),
    clientSecret: readEnv('AUTH_CLIENT_SECRET'),
    authBaseUrl: authBaseUrl(),
    apiBaseUrl: readEnv('AUTH_API_URL') || undefined,
    redirectUri: `${siteUrl()}/auth/callback`,
    scopes: 'profile email role'
  });
  return client;
}

/** Account page on the auth site, where users change their central profile and password. */
export function accountUrl(): string | null {
  return authBaseUrl() ? `${authBaseUrl()}/profile` : null;
}

/** Password recovery on the auth site. */
export function forgotPasswordUrl(): string | null {
  return authBaseUrl() ? `${authBaseUrl()}/forgot-password` : null;
}

/** Cookies are Secure whenever the site itself is served over HTTPS. */
export function secureCookies(): boolean {
  return siteUrl().startsWith('https:');
}
