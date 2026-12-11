export interface PryselSSOConfig {
    appId: string;
    clientSecret: string;
    authBaseUrl: string;
    redirectUri: string;
    scopes?: string;
    /**
     * Base URL of the auth API when it is served apart from the auth site.
     * Defaults to `authBaseUrl`, where the site proxies `/api` to the API.
     */
    apiBaseUrl?: string;
    /** Custom fetch, e.g. a framework's server fetch. Defaults to the global fetch. */
    fetch?: typeof fetch;
}
export interface PryselUser {
    id: string;
    email: string;
    name?: string | null;
    username?: string | null;
    nickname?: string | null;
    picture?: string | null;
    mobile?: string | null;
    role?: string | null;
    emailVerified?: boolean;
}
export interface AuthorizeSession {
    session_id: string;
    token: string;
    authorize_url: string;
    expires_at: string;
}
export interface AuthorizeOptions {
    /** RFC 7636 S256 code challenge; see `PryselSSO.createPkcePair()`. */
    codeChallenge?: string;
}
/**
 * Error from the auth API. `status` is the HTTP status (0 when the API could not be reached);
 * `code` is the API's error code, e.g. GRANT_REVOKED, ACCOUNT_DISABLED or INVALID_CODE.
 */
export declare class PryselSSOError extends Error {
    readonly status: number;
    readonly code?: string | undefined;
    constructor(message: string, status: number, code?: string | undefined);
    /** True when the user's access has ended: grant revoked, account disabled or removed. */
    get isAccessRevoked(): boolean;
}
export declare class PryselSSO {
    private readonly config;
    private readonly fetchImpl;
    constructor(config: PryselSSOConfig);
    private get apiBaseUrl();
    private post;
    /** Create an authorization session and return the URL to redirect the user to */
    createAuthorizeUrl(state?: string, options?: AuthorizeOptions): Promise<{
        url: string;
        token: string;
    }>;
    /** Redirect the user to Prysel Auth for login and consent */
    login(state?: string): Promise<void>;
    /**
     * Exchange authorization code for user data (call from your callback route).
     * Pass the PKCE code verifier when the authorize URL was created with a code challenge.
     */
    exchangeCode(code: string, codeVerifier?: string): Promise<{
        user: PryselUser;
        scopes: string;
    }>;
    /**
     * Current data of a user who authorized this app (server-side only).
     * Throws a PryselSSOError with `isAccessRevoked` when the grant was revoked or the account disabled.
     */
    getUser(userId: string): Promise<{
        user: PryselUser;
        scopes: string;
    }>;
    /**
     * URL that signs the user out of the auth site (central logout) and then sends them to `returnTo`.
     * `returnTo` must be on the same host as one of the app's registered callback URLs.
     */
    createLogoutUrl(returnTo: string): string;
    /** URL of the account page on the auth site, where users manage their central profile. */
    createAccountUrl(): string;
    /** Random value for the `state` parameter; store it (e.g. in an HttpOnly cookie) and compare on callback. */
    static createState(): string;
    /** PKCE pair (RFC 7636, S256). Keep the verifier server-side; send the challenge with the authorize request. */
    static createPkcePair(): Promise<{
        codeVerifier: string;
        codeChallenge: string;
    }>;
    /** Parse callback URL search params */
    static parseCallback(url: string): {
        code?: string;
        state?: string;
        error?: string;
    };
}
export default PryselSSO;
