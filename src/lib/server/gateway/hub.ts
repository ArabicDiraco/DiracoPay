/**
 * The server side of the Wireless Gateway (DIRACO WAVE): which iPhone gateways are online, which
 * browser is paired with which gateway, the signalling between them, heartbeats, and the check that
 * opens /dashboard only while a pairing is alive.
 *
 * The server never sees files or DWP keys: those travel directly between the phone and the browser
 * over WebRTC. It relays the SDP offer and answer, compares the channel binding both ends report, and
 * keeps the bank closed unless both ends keep checking in.
 *
 * State lives in memory, so the website must run as one long-lived process (adapter-node). A restart
 * ends every pairing; phones register again and browsers pair again.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { PayUser } from '$lib/server/authFlow';
import { Mailbox, type MailItem } from './mailbox';
import type { FailureKind, FailureResult, WaveSecurity } from './policy';

export const GATEWAY_LIMITS = {
  /** A phone that has not checked in for this long is offline. */
  gatewayStaleMs: 15_000,
  /** A browser that has not checked in for this long has left. */
  browserStaleMs: 15_000,
  /** WebRTC + DWP handshake must finish within this time. */
  connectTimeoutMs: 45_000,
  /** After a page reload or a short drop, the same browser may reconnect within this time. */
  reconnectGraceMs: 20_000,
  /** After AUTHENTIC approval, how long the browser waits for the phone to turn on Wireless Gateway. */
  waitGatewayMs: 2 * 60_000,
  /** Longest a pairing lives. */
  maxPairingMs: 8 * 60 * 60_000,
  /** How often the AUTHENTIC request is polled while waiting for approval. */
  authenticPollMs: 1_500,
  longPollMs: 25_000
} as const;

/** What a paired browser may do. Banking changes are never on the list: they happen in the Diro app. */
export const BROWSER_SCOPES = [
  'wave:connect',
  'wave:device:read',
  'wave:transfer:read',
  'wave:transfer:write',
  'bank:account:read',
  'bank:statement:read'
] as const;

export type PairingState =
  | 'authenticating'
  | 'waiting_gateway'
  | 'connecting'
  | 'active'
  | 'reconnecting'
  | 'ended';

export type EndReason =
  | 'expired'
  | 'rejected'
  | 'cancelled'
  | 'no_gateway'
  | 'unreachable'
  | 'phone_offline'
  | 'browser_gone'
  | 'connection_lost'
  | 'network_lost'
  | 'stopped'
  | 'signed_out'
  | 'not_me'
  | 'key_mismatch'
  | 'locked'
  | 'blocked'
  | 'replaced'
  | 'verification_failed'
  | 'max_age';

export interface GatewayStatus {
  internet: boolean;
  localNetwork: boolean;
  backend: boolean;
  authentic: boolean;
  bank: boolean;
}

export interface GatewayRecord {
  id: string;
  userId: string;
  deviceName: string;
  appVersion: string;
  startedAt: number;
  lastBeatAt: number;
  status: GatewayStatus;
  pairingId: string | null;
  channel: 'none' | 'connecting' | 'open' | 'closed';
  rttMs: number | null;
  mailbox: Mailbox;
}

export interface BrowserInfo {
  name: string;
  ip: string;
  userAgent: string;
}

export interface PairingRecord {
  id: string;
  secretHash: Buffer;
  state: PairingState;
  createdAt: number;
  updatedAt: number;
  login: { id: string; code: string; expiresAt: number; lastPolledAt: number; claimed: boolean };
  verified: unknown | null;
  userId: string | null;
  email: string | null;
  gatewayId: string | null;
  browser: BrowserInfo;
  cb: { gateway: string | null; browser: string | null };
  fingerprints: { gateway: string | null; browser: string | null };
  /** Id of the phone's latest WebRTC offer; an answer to an older offer is refused. */
  offerId: string | null;
  lastBrowserBeatAt: number;
  browserChannel: 'none' | 'connecting' | 'open' | 'closed';
  connectStartedAt: number | null;
  waitGatewayUntil: number | null;
  reconnectUntil: number | null;
  activeAt: number | null;
  endedAt: number | null;
  endReason: EndReason | null;
  security: WaveSecurity | null;
  mailbox: Mailbox;
}

export interface SecurityEvent {
  at: number;
  type: string;
  detail: string;
}

/** Minimal view of an AUTHENTIC login request state (from @authic/login-server). */
export interface LoginState {
  status: 'pending' | 'claimed' | 'approved' | 'rejected' | 'expired' | string;
  result?: { subject?: string; email?: string | null } | null;
  /** Who declined (AUTHENTIC returns the pairwise subject for rejected requests). */
  decidedBy?: { subject?: string } | null;
}

export interface HubDeps {
  now(): number;
  security: {
    state(user: { id: string; email?: string | null }): Promise<WaveSecurity>;
    failure(input: {
      user: { id: string; email?: string | null };
      kind: FailureKind;
      pairingId: string;
      browser: BrowserInfo;
    }): Promise<FailureResult>;
  };
  authentic: {
    get(id: string): Promise<LoginState>;
    /** Verifies signature, client, request id and code; returns the verified login or throws. */
    verify(state: LoginState, pending: { id: string; code: string }): { subject: string; email?: string | null };
    /**
     * Flags the AUTHENTIC account that decided this request (after a block): until `until`, or until
     * cleared, that person can't approve Diraco Pay payments in AUTHENTIC.
     */
    report(loginRequestId: string, flag: { reason: string; reference: string; until: string }): Promise<void>;
    /** Lifts Diraco Pay's flags on this AUTHENTIC subject (once the bank says the block is over). */
    clear(subject: string): Promise<void>;
  };
  audit(type: string, data: Record<string, unknown>): void;
}

export class GatewayError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message?: string,
    public readonly security?: WaveSecurity
  ) {
    super(message ?? code);
  }
}

const newId = (prefix: string) => `${prefix}_${randomBytes(16).toString('base64url')}`;
const hashSecret = (secret: string) => createHash('sha256').update(secret).digest();

const SDP_MAX = 16 * 1024;
const OFFER_ID = /^[A-Za-z0-9_-]{16,64}$/;

function fingerprintOf(sdp: string): string | null {
  const m = /^a=fingerprint:([A-Za-z0-9-]+) ([0-9A-Fa-f:]+)\s*$/m.exec(sdp);
  return m ? `${m[1].toLowerCase()} ${m[2].toUpperCase()}` : null;
}

/** Short, stable label for a DTLS certificate, shown as the device fingerprint. */
export function shortFingerprint(fp: string | null): string | null {
  if (!fp) return null;
  const hex = createHash('sha256').update(fp).digest('hex').slice(0, 16).toUpperCase();
  return hex.match(/.{4}/g)!.join(' ');
}

export class GatewayHub {
  readonly gateways = new Map<string, GatewayRecord>();
  readonly pairings = new Map<string, PairingRecord>();
  private events = new Map<string, SecurityEvent[]>();
  private history = new Map<string, string[]>();

  constructor(private readonly deps: HubDeps) {}

  private now() {
    return this.deps.now();
  }

  // ── security events per person (shown in the Security Center) ──────────────────────────────

  note(userId: string, type: string, detail: string) {
    const list = this.events.get(userId) ?? [];
    list.unshift({ at: this.now(), type, detail });
    if (list.length > 50) list.length = 50;
    this.events.set(userId, list);
  }

  securityEvents(userId: string): SecurityEvent[] {
    return [...(this.events.get(userId) ?? [])];
  }

  // ── the phone ──────────────────────────────────────────────────────────────────────────────

  gatewayOf(userId: string): GatewayRecord | null {
    for (const g of this.gateways.values()) if (g.userId === userId) return g;
    return null;
  }

  private ownGateway(id: string, user: PayUser): GatewayRecord {
    this.sweep();
    const g = this.gateways.get(id);
    if (!g || g.userId !== user.id) throw new GatewayError(404, 'gateway_not_found', 'Start Wireless Gateway again.');
    return g;
  }

  async startGateway(user: PayUser, input: { deviceName: string; appVersion: string; status: Partial<GatewayStatus> }) {
    this.sweep();
    const security = await this.deps.security.state({ id: user.id, email: user.email });
    if (security.state !== 'ok') {
      throw new GatewayError(423, security.state, security.state === 'locked' ? 'Wireless is locked for now.' : 'Wireless is blocked.', security);
    }
    // The bank says Wireless is allowed again, so any block (and its AUTHENTIC flag) is over.
    void this.deps.authentic.clear(user.id).catch(() => undefined);
    if (!input.status.localNetwork) {
      throw new GatewayError(412, 'local_network_off', 'Turn on Local Network for Diro in Settings › Privacy & Security › Local Network.');
    }
    const old = this.gatewayOf(user.id);
    if (old) this.stopGateway(old, 'replaced');
    const now = this.now();
    const g: GatewayRecord = {
      id: newId('gw'),
      userId: user.id,
      deviceName: input.deviceName.slice(0, 60) || 'iPhone',
      appVersion: input.appVersion.slice(0, 20),
      startedAt: now,
      lastBeatAt: now,
      status: { internet: true, localNetwork: true, backend: true, authentic: true, bank: true, ...input.status },
      pairingId: null,
      channel: 'none',
      rttMs: null,
      mailbox: new Mailbox()
    };
    this.gateways.set(g.id, g);
    this.deps.audit('gateway_started', { userId: user.id, gatewayId: g.id, device: g.deviceName, app: g.appVersion });
    this.note(user.id, 'gateway_started', `Wireless Gateway turned on on ${g.deviceName}`);
    // A browser may already be waiting for this phone.
    for (const p of this.pairings.values()) {
      if (p.state === 'waiting_gateway' && p.userId === user.id) this.attach(p, g, 'new');
    }
    return { gateway: g, security };
  }

  stopGateway(g: GatewayRecord, reason: 'stopped' | 'replaced' | 'phone_offline' = 'stopped') {
    if (g.pairingId) {
      const p = this.pairings.get(g.pairingId);
      if (p && p.state !== 'ended') this.endPairing(p, reason === 'replaced' ? 'replaced' : reason);
    }
    g.mailbox.push('stopped', { reason });
    this.gateways.delete(g.id);
    this.deps.audit('gateway_stopped', { userId: g.userId, gatewayId: g.id, reason });
    this.note(g.userId, 'gateway_stopped', reason === 'phone_offline' ? `${g.deviceName} went offline` : `Wireless Gateway turned off on ${g.deviceName}`);
  }

  stopOwnGateway(id: string, user: PayUser) {
    this.stopGateway(this.ownGateway(id, user), 'stopped');
  }

  gatewayBeat(
    id: string,
    user: PayUser,
    input: { status: Partial<GatewayStatus>; channel?: { pairingId: string; state: 'connecting' | 'open' | 'closed'; rttMs?: number } }
  ) {
    const g = this.ownGateway(id, user);
    const now = this.now();
    g.lastBeatAt = now;
    g.status = { ...g.status, ...input.status, internet: true };
    if (input.channel && input.channel.pairingId === g.pairingId) {
      g.channel = input.channel.state;
      g.rttMs = typeof input.channel.rttMs === 'number' ? Math.round(input.channel.rttMs) : g.rttMs;
      const p = this.pairings.get(input.channel.pairingId);
      if (p && p.state === 'active' && input.channel.state === 'closed') {
        p.state = 'reconnecting';
        p.reconnectUntil = now + GATEWAY_LIMITS.reconnectGraceMs;
        p.updatedAt = now;
        p.mailbox.push('state', this.publicState(p));
      }
    }
    if (!g.status.localNetwork) {
      const p = g.pairingId ? this.pairings.get(g.pairingId) : null;
      if (p && p.state !== 'ended') this.endPairing(p, 'connection_lost');
    }
    return this.gatewayView(g);
  }

  gatewayEvents(id: string, user: PayUser, after: number, signal?: AbortSignal): Promise<MailItem[]> {
    const g = this.ownGateway(id, user);
    return g.mailbox.wait(after, GATEWAY_LIMITS.longPollMs, signal);
  }

  gatewaySignal(id: string, user: PayUser, input: { pairingId: string; kind: 'offer' | 'bye'; sdp?: string; offerId?: string }) {
    const g = this.ownGateway(id, user);
    const p = this.pairings.get(input.pairingId);
    if (!p || p.gatewayId !== g.id || p.state === 'ended') throw new GatewayError(409, 'pairing_gone');
    if (input.kind === 'offer') {
      if (typeof input.sdp !== 'string' || input.sdp.length > SDP_MAX) throw new GatewayError(400, 'bad_sdp');
      if (!OFFER_ID.test(input.offerId ?? '')) throw new GatewayError(400, 'bad_offer_id');
      p.fingerprints.gateway = fingerprintOf(input.sdp);
      p.cb = { gateway: null, browser: null };
      p.offerId = input.offerId!;
      g.channel = 'connecting';
      p.mailbox.push('signal', { kind: 'offer', sdp: input.sdp, offerId: p.offerId });
    } else {
      p.mailbox.push('signal', { kind: 'bye', offerId: p.offerId });
    }
  }

  gatewayConfirm(id: string, user: PayUser, input: { pairingId: string; cb: string }) {
    const g = this.ownGateway(id, user);
    const p = this.pairings.get(input.pairingId);
    if (!p || p.gatewayId !== g.id || p.state === 'ended') throw new GatewayError(409, 'pairing_gone');
    p.cb.gateway = input.cb;
    return this.checkBinding(p);
  }

  /** "This wasn't me" on the phone, or a DWP key failure the phone saw. */
  async gatewayReport(id: string, user: PayUser, input: { pairingId: string; kind: 'not_me' | 'key_mismatch' }) {
    const g = this.ownGateway(id, user);
    const p = this.pairings.get(input.pairingId);
    if (!p || p.gatewayId !== g.id) throw new GatewayError(409, 'pairing_gone');
    return this.fail(p, input.kind);
  }

  private gatewayView(g: GatewayRecord) {
    const p = g.pairingId ? this.pairings.get(g.pairingId) : null;
    return {
      gatewayId: g.id,
      cursor: g.mailbox.cursor,
      pairing: p && p.state !== 'ended' ? { id: p.id, state: p.state, browser: p.browser.name, ip: p.browser.ip } : null
    };
  }

  // ── the browser ────────────────────────────────────────────────────────────────────────────

  createPairing(browser: BrowserInfo, login: { id: string; code: string; expiresAt: number }) {
    this.sweep();
    const secret = randomBytes(24).toString('base64url');
    const now = this.now();
    const p: PairingRecord = {
      id: newId('gp'),
      secretHash: hashSecret(secret),
      state: 'authenticating',
      createdAt: now,
      updatedAt: now,
      login: { ...login, lastPolledAt: 0, claimed: false },
      verified: null,
      userId: null,
      email: null,
      gatewayId: null,
      browser: { name: browser.name.slice(0, 80), ip: browser.ip.slice(0, 64), userAgent: browser.userAgent.slice(0, 300) },
      cb: { gateway: null, browser: null },
      fingerprints: { gateway: null, browser: null },
      offerId: null,
      lastBrowserBeatAt: now,
      browserChannel: 'none',
      connectStartedAt: null,
      waitGatewayUntil: null,
      reconnectUntil: null,
      activeAt: null,
      endedAt: null,
      endReason: null,
      security: null,
      mailbox: new Mailbox()
    };
    this.pairings.set(p.id, p);
    this.deps.audit('pairing_requested', { pairingId: p.id, browser: p.browser.name, ip: p.browser.ip });
    return { pairing: p, cookie: `${p.id}.${secret}` };
  }

  /** The pairing bound to this browser's cookie, or null. */
  pairingFor(cookie: string | undefined | null): PairingRecord | null {
    if (!cookie) return null;
    const dot = cookie.indexOf('.');
    if (dot < 0) return null;
    const p = this.pairings.get(cookie.slice(0, dot));
    if (!p) return null;
    const given = hashSecret(cookie.slice(dot + 1));
    return timingSafeEqual(given, p.secretHash) ? p : null;
  }

  /** Moves a pairing forward: polls AUTHENTIC while waiting for approval. */
  async advance(p: PairingRecord) {
    this.sweep();
    if (p.state !== 'authenticating') return;
    const now = this.now();
    if (now - p.login.lastPolledAt < GATEWAY_LIMITS.authenticPollMs) return;
    p.login.lastPolledAt = now;
    let state: LoginState;
    try {
      state = await this.deps.authentic.get(p.login.id);
    } catch {
      return; // try again on the next poll
    }
    if (p.state !== 'authenticating') return;
    if (state.status === 'pending' || state.status === 'claimed') {
      if (state.status === 'claimed' && !p.login.claimed) {
        p.login.claimed = true;
        p.mailbox.push('state', this.publicState(p));
      }
      return;
    }
    if (state.status === 'rejected') {
      const subject = state.decidedBy?.subject ?? state.result?.subject ?? null;
      if (subject) {
        p.userId = subject;
        await this.fail(p, 'rejected_in_authentic');
      } else {
        this.endPairing(p, 'rejected');
      }
      return;
    }
    if (state.status !== 'approved') {
      this.endPairing(p, 'expired');
      return;
    }
    let verified: { subject: string; email?: string | null };
    try {
      verified = this.deps.authentic.verify(state, { id: p.login.id, code: p.login.code });
    } catch {
      this.endPairing(p, 'verification_failed');
      return;
    }
    p.verified = verified;
    p.userId = verified.subject;
    p.email = verified.email ?? null;
    const security = await this.deps.security.state({ id: verified.subject, email: verified.email });
    p.security = security;
    if (security.state !== 'ok') {
      this.endPairing(p, security.state === 'locked' ? 'locked' : 'blocked');
      return;
    }
    this.deps.audit('pairing_approved', { pairingId: p.id, userId: p.userId });
    const g = this.gatewayOf(verified.subject);
    if (g) {
      this.attach(p, g, 'new');
    } else {
      p.state = 'waiting_gateway';
      p.waitGatewayUntil = this.now() + GATEWAY_LIMITS.waitGatewayMs;
      p.updatedAt = this.now();
      p.mailbox.push('state', this.publicState(p));
    }
  }

  private attach(p: PairingRecord, g: GatewayRecord, attempt: 'new' | 'reconnect') {
    if (g.pairingId && g.pairingId !== p.id) {
      const previous = this.pairings.get(g.pairingId);
      if (previous && previous.state !== 'ended') this.endPairing(previous, 'replaced');
    }
    const now = this.now();
    g.pairingId = p.id;
    g.channel = 'connecting';
    p.gatewayId = g.id;
    p.state = attempt === 'new' ? 'connecting' : 'reconnecting';
    p.connectStartedAt = now;
    p.cb = { gateway: null, browser: null };
    p.updatedAt = now;
    if (attempt === 'reconnect') p.reconnectUntil = now + GATEWAY_LIMITS.reconnectGraceMs;
    g.mailbox.push('pair', {
      pairingId: p.id,
      attempt,
      browser: { name: p.browser.name, ip: p.browser.ip },
      expiresAt: new Date(p.createdAt + GATEWAY_LIMITS.maxPairingMs).toISOString()
    });
    p.mailbox.push('state', this.publicState(p));
  }

  browserEvents(p: PairingRecord, after: number, signal?: AbortSignal): Promise<MailItem[]> {
    const deadline = this.now() + GATEWAY_LIMITS.longPollMs;
    const loop = async (): Promise<MailItem[]> => {
      await this.advance(p);
      const ready = p.mailbox.since(after);
      if (ready.length || signal?.aborted || this.now() >= deadline) return ready;
      const slice = p.state === 'authenticating' ? GATEWAY_LIMITS.authenticPollMs : deadline - this.now();
      const items = await p.mailbox.wait(after, Math.max(50, Math.min(slice, deadline - this.now())), signal);
      return items.length ? items : loop();
    };
    return loop();
  }

  browserSignal(p: PairingRecord, input: { kind: 'answer' | 'bye'; sdp?: string; offerId?: string }) {
    const g = p.gatewayId ? this.gateways.get(p.gatewayId) : null;
    if (!g || p.state === 'ended') throw new GatewayError(409, 'pairing_gone');
    if (input.kind === 'answer') {
      if (typeof input.sdp !== 'string' || input.sdp.length > SDP_MAX) throw new GatewayError(400, 'bad_sdp');
      // Two offers can cross (a reload asks for a new connection while one is under way): only the
      // newest one is answered.
      if (!p.offerId || input.offerId !== p.offerId) throw new GatewayError(409, 'stale_offer');
      p.fingerprints.browser = fingerprintOf(input.sdp);
      p.browserChannel = 'connecting';
      g.mailbox.push('signal', { pairingId: p.id, kind: 'answer', sdp: input.sdp, offerId: p.offerId });
    } else {
      g.mailbox.push('signal', { pairingId: p.id, kind: 'bye', offerId: p.offerId });
    }
  }

  browserConfirm(p: PairingRecord, cb: string) {
    if (p.state === 'ended') throw new GatewayError(409, 'pairing_gone');
    p.cb.browser = cb;
    return this.checkBinding(p);
  }

  browserBeat(p: PairingRecord, input: { channel: 'connecting' | 'open' | 'closed'; rttMs?: number }) {
    const now = this.now();
    p.lastBrowserBeatAt = now;
    p.browserChannel = input.channel;
    if (p.state === 'active' && input.channel === 'closed') {
      p.state = 'reconnecting';
      p.reconnectUntil = now + GATEWAY_LIMITS.reconnectGraceMs;
      p.mailbox.push('state', this.publicState(p));
    }
    this.sweep();
    return this.publicState(p);
  }

  /** The page was reloaded or the channel dropped: ask the phone for a fresh connection. */
  browserReconnect(p: PairingRecord, user: PayUser | null) {
    this.sweep();
    if (p.state !== 'active' && p.state !== 'reconnecting') throw new GatewayError(409, 'pairing_gone');
    if (!user || user.id !== p.userId) throw new GatewayError(403, 'wrong_user');
    const g = p.gatewayId ? this.gateways.get(p.gatewayId) : null;
    if (!g) {
      this.endPairing(p, 'phone_offline');
      throw new GatewayError(409, 'pairing_gone');
    }
    p.lastBrowserBeatAt = this.now();
    this.attach(p, g, 'reconnect');
    return this.publicState(p);
  }

  browserEnd(p: PairingRecord, reason: 'cancelled' | 'signed_out' | 'network_lost' = 'cancelled') {
    if (p.state !== 'ended') this.endPairing(p, reason);
  }

  async browserReport(p: PairingRecord) {
    if (p.state === 'ended' || !p.userId) return this.publicState(p);
    return this.fail(p, 'key_mismatch');
  }

  /** Both ends reported the same channel binding: the pairing is live. Different values: failed attempt. */
  private async checkBinding(p: PairingRecord) {
    const { gateway, browser } = p.cb;
    if (!gateway || !browser) return this.publicState(p);
    const a = Buffer.from(gateway);
    const b = Buffer.from(browser);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return this.fail(p, 'key_mismatch');
    const g = p.gatewayId ? this.gateways.get(p.gatewayId) : null;
    if (!g) {
      this.endPairing(p, 'phone_offline');
      return this.publicState(p);
    }
    const first = p.activeAt === null;
    p.state = 'active';
    p.activeAt = p.activeAt ?? this.now();
    p.reconnectUntil = null;
    p.updatedAt = this.now();
    g.channel = 'open';
    p.browserChannel = 'open';
    p.mailbox.push('state', this.publicState(p));
    g.mailbox.push('active', { pairingId: p.id });
    if (first && p.userId) {
      this.deps.audit('pairing_active', { pairingId: p.id, userId: p.userId, gatewayId: g.id, browser: p.browser.name, ip: p.browser.ip });
      this.note(p.userId, 'paired', `${p.browser.name} (${p.browser.ip}) connected through ${g.deviceName}`);
      this.remember(p.userId, p.id);
    }
    return this.publicState(p);
  }

  private async fail(p: PairingRecord, kind: FailureKind) {
    const userId = p.userId;
    if (!userId) {
      this.endPairing(p, kind === 'rejected_in_authentic' ? 'rejected' : kind);
      return this.publicState(p);
    }
    let result: FailureResult | null = null;
    try {
      result = await this.deps.security.failure({ user: { id: userId, email: p.email }, kind, pairingId: p.id, browser: p.browser });
    } catch {
      result = null;
    }
    p.security = result?.security ?? null;
    const reason: EndReason = kind === 'rejected_in_authentic' ? 'rejected' : kind;
    this.deps.audit('pairing_failed', { pairingId: p.id, userId, kind, security: result?.security.state ?? 'unknown' });
    const label =
      kind === 'not_me' ? `“This wasn’t me” for ${p.browser.name} (${p.browser.ip})` : kind === 'key_mismatch' ? `Keys did not match for ${p.browser.name} (${p.browser.ip})` : `Pairing declined in AUTHENTIC for ${p.browser.name} (${p.browser.ip})`;
    this.note(userId, 'failed_attempt', label);
    if (p.state !== 'ended') this.endPairing(p, reason);
    if (result?.security.state === 'locked') this.note(userId, 'locked', 'Wireless locked for 1 hour');
    if (result?.security.state === 'blocked') {
      this.note(userId, 'blocked', `Wireless blocked; fraud case ${result.security.caseRef}`);
      if (result.newlyBlocked) {
        await this.deps.authentic
          .report(p.login.id, { reason: 'wireless_blocked', reference: result.security.caseRef, until: result.security.endsAt })
          .catch(() => undefined);
        // Every pairing of this person ends; the phone's gateway stops.
        for (const other of this.pairings.values()) if (other.userId === userId && other.state !== 'ended') this.endPairing(other, 'blocked');
        const g = this.gatewayOf(userId);
        if (g) {
          g.mailbox.push('security', { ...result.security });
          this.stopGateway(g, 'stopped');
        }
      }
    }
    return this.publicState(p);
  }

  private endPairing(p: PairingRecord, reason: EndReason) {
    if (p.state === 'ended') return;
    const now = this.now();
    p.state = 'ended';
    p.endReason = reason;
    p.endedAt = now;
    p.updatedAt = now;
    const g = p.gatewayId ? this.gateways.get(p.gatewayId) : null;
    if (g && g.pairingId === p.id) {
      g.pairingId = null;
      g.channel = 'none';
      g.mailbox.push('ended', { pairingId: p.id, reason });
    }
    p.mailbox.push('state', this.publicState(p));
    this.deps.audit('pairing_ended', { pairingId: p.id, userId: p.userId, reason });
    if (p.userId && p.activeAt) this.note(p.userId, 'disconnected', `${p.browser.name} disconnected (${reason.replace('_', ' ')})`);
  }

  private remember(userId: string, pairingId: string) {
    const list = this.history.get(userId) ?? [];
    list.unshift(pairingId);
    this.history.set(userId, list.slice(0, 10));
  }

  /** Ends what went quiet or ran out of time. Cheap; called on every gateway request. */
  sweep() {
    const now = this.now();
    for (const g of [...this.gateways.values()]) {
      if (now - g.lastBeatAt > GATEWAY_LIMITS.gatewayStaleMs) this.stopGateway(g, 'phone_offline');
    }
    for (const p of [...this.pairings.values()]) {
      if (p.state === 'ended') {
        if (now - (p.endedAt ?? now) > 60 * 60_000) this.pairings.delete(p.id);
        continue;
      }
      if (now - p.createdAt > GATEWAY_LIMITS.maxPairingMs) this.endPairing(p, 'max_age');
      else if (p.state === 'authenticating' && now > p.login.expiresAt + 5_000) this.endPairing(p, 'expired');
      else if (p.state === 'waiting_gateway' && now > (p.waitGatewayUntil ?? 0)) this.endPairing(p, 'no_gateway');
      else if (p.state === 'connecting' && now - (p.connectStartedAt ?? now) > GATEWAY_LIMITS.connectTimeoutMs) this.endPairing(p, 'unreachable');
      else if (p.state === 'reconnecting' && now > (p.reconnectUntil ?? 0)) this.endPairing(p, 'connection_lost');
      else if ((p.state === 'active' || p.state === 'reconnecting') && now - p.lastBrowserBeatAt > GATEWAY_LIMITS.browserStaleMs) {
        this.endPairing(p, 'browser_gone');
      } else if ((p.state === 'active' || p.state === 'reconnecting' || p.state === 'connecting') && p.gatewayId && !this.gateways.has(p.gatewayId)) {
        this.endPairing(p, 'phone_offline');
      }
    }
  }

  /** Whether this browser may see the bank right now. */
  gate(user: PayUser | null, cookie: string | undefined | null): { ok: true; pairing: PairingRecord; gateway: GatewayRecord } | { ok: false; reason: string } {
    this.sweep();
    const p = this.pairingFor(cookie);
    if (!p) return { ok: false, reason: 'not_paired' };
    if (p.state === 'ended') return { ok: false, reason: p.endReason ?? 'ended' };
    if (p.state !== 'active' && p.state !== 'reconnecting') return { ok: false, reason: 'not_paired' };
    if (!user || user.id !== p.userId) return { ok: false, reason: 'not_paired' };
    const g = p.gatewayId ? this.gateways.get(p.gatewayId) : null;
    if (!g) return { ok: false, reason: 'phone_offline' };
    if (!g.status.internet || !g.status.localNetwork) return { ok: false, reason: 'phone_offline' };
    return { ok: true, pairing: p, gateway: g };
  }

  publicState(p: PairingRecord) {
    const g = p.gatewayId ? this.gateways.get(p.gatewayId) : null;
    return {
      pairingId: p.id,
      state: p.state,
      reason: p.endReason,
      code: p.login.code,
      scanned: p.login.claimed,
      expiresAt: new Date(p.login.expiresAt).toISOString(),
      waitUntil: p.waitGatewayUntil ? new Date(p.waitGatewayUntil).toISOString() : null,
      reconnectUntil: p.reconnectUntil ? new Date(p.reconnectUntil).toISOString() : null,
      phone: g ? { name: g.deviceName, status: g.status, rttMs: g.rttMs } : null,
      security: p.security
    };
  }

  /** Devices, sessions and permissions for the Security Center. */
  overview(userId: string, currentPairingId: string | null) {
    const g = this.gatewayOf(userId);
    const ids = new Set([...(this.history.get(userId) ?? []), ...(currentPairingId ? [currentPairingId] : [])]);
    const sessions = [...ids]
      .map((id) => this.pairings.get(id))
      .filter((p): p is PairingRecord => !!p && p.userId === userId)
      .map((p) => ({
        id: p.id,
        current: p.id === currentPairingId,
        browser: p.browser.name,
        ip: p.browser.ip,
        state: p.state,
        endReason: p.endReason,
        createdAt: new Date(p.createdAt).toISOString(),
        activeAt: p.activeAt ? new Date(p.activeAt).toISOString() : null,
        lastSeenAt: new Date(Math.max(p.lastBrowserBeatAt, p.updatedAt)).toISOString(),
        fingerprint: shortFingerprint(p.fingerprints.browser),
        scopes: [...BROWSER_SCOPES]
      }));
    return {
      gateway: g
        ? {
            id: g.id,
            device: g.deviceName,
            app: g.appVersion,
            startedAt: new Date(g.startedAt).toISOString(),
            lastSeenAt: new Date(g.lastBeatAt).toISOString(),
            status: g.status,
            channel: g.channel,
            rttMs: g.rttMs,
            fingerprint: currentPairingId ? shortFingerprint(this.pairings.get(currentPairingId)?.fingerprints.gateway ?? null) : null
          }
        : null,
      sessions,
      events: this.securityEvents(userId)
    };
  }

  /** Ends one of this person's browser sessions from the Security Center. */
  revoke(userId: string, pairingId: string) {
    const p = this.pairings.get(pairingId);
    if (!p || p.userId !== userId) throw new GatewayError(404, 'not_found');
    this.endPairing(p, 'stopped');
  }
}
