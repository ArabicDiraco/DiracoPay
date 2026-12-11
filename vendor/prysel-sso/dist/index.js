/**
 * Error from the auth API. `status` is the HTTP status (0 when the API could not be reached);
 * `code` is the API's error code, e.g. GRANT_REVOKED, ACCOUNT_DISABLED or INVALID_CODE.
 */
export class PryselSSOError extends Error {
    constructor(message, status, code) {
        super(message);
        this.status = status;
        this.code = code;
        this.name = 'PryselSSOError';
    }
    /** True when the user's access has ended: grant revoked, account disabled or removed. */
    get isAccessRevoked() {
        return this.status === 403 || (this.status === 404 && this.code === 'USER_NOT_FOUND');
    }
}
function base64Url(bytes) {
    let binary = '';
    for (const byte of bytes)
        binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function randomString(byteLength) {
    const bytes = new Uint8Array(byteLength);
    globalThis.crypto.getRandomValues(bytes);
    return base64Url(bytes);
}
export class PryselSSO {
    constructor(config) {
        this.config = {
            scopes: 'profile email phone',
            ...config,
        };
        this.fetchImpl = config.fetch ?? ((input, init) => fetch(input, init));
    }
    get apiBaseUrl() {
        return (this.config.apiBaseUrl ?? this.config.authBaseUrl).replace(/\/+$/, '');
    }
    async post(path, body, fallbackMessage) {
        let response;
        try {
            response = await this.fetchImpl(`${this.apiBaseUrl}${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
        }
        catch {
            throw new PryselSSOError('The authentication service could not be reached', 0);
        }
        if (!response.ok) {
            const error = (await response.json().catch(() => ({})));
            throw new PryselSSOError(error.message ?? error.error ?? fallbackMessage, response.status, error.error);
        }
        return response.json();
    }
    /** Create an authorization session and return the URL to redirect the user to */
    async createAuthorizeUrl(state, options = {}) {
        const data = await this.post('/api/sso/sessions', {
            app_id: this.config.appId,
            client_secret: this.config.clientSecret,
            redirect_uri: this.config.redirectUri,
            state,
            scopes: this.config.scopes,
            ...(options.codeChallenge ? { code_challenge: options.codeChallenge, code_challenge_method: 'S256' } : {}),
        }, 'Failed to create authorization session');
        return { url: data.authorize_url, token: data.token };
    }
    /** Redirect the user to Prysel Auth for login and consent */
    async login(state) {
        const { url } = await this.createAuthorizeUrl(state);
        if (typeof window !== 'undefined') {
            window.location.href = url;
        }
    }
    /**
     * Exchange authorization code for user data (call from your callback route).
     * Pass the PKCE code verifier when the authorize URL was created with a code challenge.
     */
    async exchangeCode(code, codeVerifier) {
        return this.post('/api/sso/token', {
            code,
            app_id: this.config.appId,
            client_secret: this.config.clientSecret,
            redirect_uri: this.config.redirectUri,
            ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
        }, 'Token exchange failed');
    }
    /**
     * Current data of a user who authorized this app (server-side only).
     * Throws a PryselSSOError with `isAccessRevoked` when the grant was revoked or the account disabled.
     */
    async getUser(userId) {
        return this.post('/api/sso/userinfo', {
            app_id: this.config.appId,
            client_secret: this.config.clientSecret,
            user_id: userId,
        }, 'Failed to load user');
    }
    /**
     * URL that signs the user out of the auth site (central logout) and then sends them to `returnTo`.
     * `returnTo` must be on the same host as one of the app's registered callback URLs.
     */
    createLogoutUrl(returnTo) {
        const url = new URL('/logout', this.config.authBaseUrl);
        url.searchParams.set('app_id', this.config.appId);
        url.searchParams.set('redirect_uri', returnTo);
        return url.toString();
    }
    /** URL of the account page on the auth site, where users manage their central profile. */
    createAccountUrl() {
        return new URL('/profile', this.config.authBaseUrl).toString();
    }
    /** Random value for the `state` parameter; store it (e.g. in an HttpOnly cookie) and compare on callback. */
    static createState() {
        return randomString(32);
    }
    /** PKCE pair (RFC 7636, S256). Keep the verifier server-side; send the challenge with the authorize request. */
    static async createPkcePair() {
        const codeVerifier = randomString(32);
        const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
        return { codeVerifier, codeChallenge: base64Url(new Uint8Array(digest)) };
    }
    /** Parse callback URL search params */
    static parseCallback(url) {
        const params = new URL(url).searchParams;
        return {
            code: params.get('code') ?? undefined,
            state: params.get('state') ?? undefined,
            error: params.get('error') ?? undefined,
        };
    }
}
export default PryselSSO;
