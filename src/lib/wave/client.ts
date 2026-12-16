/**
 * The browser end of the Wireless Gateway. One instance per page lifetime; client-side navigation
 * between /gateway and /dashboard keeps the connection. After a full reload it asks the phone for a new
 * connection (allowed for 20 seconds while the pairing is still alive).
 *
 * Pairing: AUTHENTIC QR → the server finds the person's iPhone gateway → the phone sends a WebRTC offer
 * (host candidates only: same Wi-Fi or Personal Hotspot, no relay) → DWP/1 handshake on the data
 * channel → both ends report the channel binding → the server opens the bank for this browser.
 */
import { writable, type Readable } from 'svelte/store';
import { sdpFingerprint } from './crypto';
import { WaveSession, type WaveEvent } from './session';
import { TransferStore, type ByteSink, type ByteSource, type SinkFactory, type TransferInfo } from './transfer';

export type ClientPhase =
  | 'idle'
  | 'starting'
  | 'authenticating'
  | 'waiting_gateway'
  | 'connecting'
  | 'active'
  | 'reconnecting'
  | 'ended'
  | 'offline'
  | 'error';

export interface PhoneStatus {
  internet: boolean;
  localNetwork: boolean;
  backend: boolean;
  authentic: boolean;
  bank: boolean;
}

export interface GatewaySecurity {
  state: 'ok' | 'locked' | 'blocked';
  until?: string;
  caseRef?: string;
  notBefore?: string;
  endsAt?: string;
}

export interface ClientState {
  phase: ClientPhase;
  pairingId: string | null;
  qrSvg: string | null;
  displayCode: string | null;
  expiresAt: string | null;
  waitUntil: string | null;
  scanned: boolean;
  phone: { name: string; status: PhoneStatus; rttMs: number | null } | null;
  sas: string | null;
  rttMs: number | null;
  channel: 'none' | 'connecting' | 'open' | 'closed';
  endReason: string | null;
  security: GatewaySecurity | null;
  message: string | null;
  transfers: TransferInfo[];
  reconnects: number;
  connectedAt: number | null;
  online: boolean;
}

const INITIAL: ClientState = {
  phase: 'idle',
  pairingId: null,
  qrSvg: null,
  displayCode: null,
  expiresAt: null,
  waitUntil: null,
  scanned: false,
  phone: null,
  sas: null,
  rttMs: null,
  channel: 'none',
  endReason: null,
  security: null,
  message: null,
  transfers: [],
  reconnects: 0,
  connectedAt: null,
  online: true
};

interface ServerState {
  pairingId: string;
  state: 'authenticating' | 'waiting_gateway' | 'connecting' | 'active' | 'reconnecting' | 'ended';
  reason: string | null;
  scanned?: boolean;
  expiresAt: string;
  waitUntil: string | null;
  phone: { name: string; status: PhoneStatus; rttMs: number | null } | null;
  security: GatewaySecurity | null;
}

const ICE_GATHER_MS = 3000;
const HEARTBEAT_MS = 5000;

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api/gateway/${path}`, {
    ...init,
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json' }
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!res.ok) throw Object.assign(new Error(body.message || body.error || `http_${res.status}`), { status: res.status, body });
  return body;
}

function waitForIce(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      pc.removeEventListener('icegatheringstatechange', check);
      clearTimeout(timer);
      resolve();
    };
    const check = () => pc.iceGatheringState === 'complete' && done();
    const timer = setTimeout(done, ICE_GATHER_MS);
    pc.addEventListener('icegatheringstatechange', check);
  });
}

/** Reads a File piece by piece (never the whole file at once). */
export function fileSource(file: File): ByteSource {
  return { size: file.size, read: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()) };
}

const OPFS_DIR = 'diraco-wave';

/** Received files go to the browser's private storage (OPFS) when it can, else to memory. */
const sinkFactory: SinkFactory = async ({ tid, mime }) => {
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(OPFS_DIR, { create: true });
    const handle = await dir.getFileHandle(tid, { create: true });
    const writable = await (handle as FileSystemFileHandle & { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
    const sink: ByteSink = {
      write: async (chunk) => {
        await writable.write(chunk as unknown as BufferSource);
      },
      finish: async () => {
        await writable.close();
        const file = await handle.getFile();
        return new Blob([file], { type: mime });
      },
      discard: async () => {
        await writable.abort().catch(() => undefined);
        await dir.removeEntry(tid).catch(() => undefined);
      }
    };
    return sink;
  } catch {
    const parts: BlobPart[] = [];
    return {
      write: async (chunk) => {
        parts.push(chunk.slice());
      },
      finish: async () => new Blob(parts, { type: mime }),
      discard: async () => {
        parts.length = 0;
      }
    };
  }
};

/** Deletes received files left in the browser's private storage. */
async function clearPrivateStorage() {
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(OPFS_DIR, { recursive: true });
  } catch {
    /* nothing stored, or not supported */
  }
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : /iPhone|iPad/.test(ua) ? 'iOS' : 'computer';
  return `${browser} on ${os}`;
}

export class GatewayClient {
  private readonly state = writable<ClientState>({ ...INITIAL });
  readonly store: Readable<ClientState> = { subscribe: this.state.subscribe };
  private snapshot: ClientState = { ...INITIAL };
  private cursor = 0;
  private polling: AbortController | null = null;
  private pc: RTCPeerConnection | null = null;
  private session: WaveSession | null = null;
  private transfers = new TransferStore();
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private results = new Map<string, Blob>();
  private activating = false;
  private onActive: ((redirect: string) => void) | null = null;
  private onEnded: ((reason: string) => void) | null = null;

  constructor() {
    this.state.subscribe((s) => (this.snapshot = s));
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.patch({ online: true });
        if (this.networkLost) void this.endAfterNetworkLoss();
      });
      window.addEventListener('offline', () => this.loseNetwork());
      window.addEventListener('pagehide', () => {
        // Leaving or reloading: the next page asks for a new connection itself.
        this.unloading = true;
        this.session?.channelClosed();
      });
    }
  }

  /**
   * The network of this computer dropped while paired. Nothing is trusted after that: the channel to
   * the phone closes, the bank is hidden ("Your network isn't working"), and when the network is
   * back this pairing is ended so the person connects again with a fresh AUTHENTIC approval.
   */
  private networkLost = false;
  private unloading = false;

  private loseNetwork() {
    if (!this.isPaired()) {
      this.patch({ online: false });
      return;
    }
    this.networkLost = true;
    this.teardownPeer();
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    this.patch({ online: false, phase: 'offline', channel: 'closed', message: 'Your network isn’t working.' });
  }

  private async endAfterNetworkLoss() {
    if (!this.networkLost) return;
    this.networkLost = false;
    await api('end', { method: 'POST', body: JSON.stringify({ reason: 'network_lost' }) }).catch(() => undefined);
    this.patch({ endReason: 'network_lost' });
    this.finish('network_lost');
  }

  get current(): ClientState {
    return this.snapshot;
  }

  /** Called when the pairing becomes active (the page navigates to the bank). */
  whenActive(cb: (redirect: string) => void) {
    this.onActive = cb;
  }

  /** Called when the pairing ends while the bank is open. */
  whenEnded(cb: ((reason: string) => void) | null) {
    this.onEnded = cb;
  }

  private patch(p: Partial<ClientState>) {
    this.state.update((s) => ({ ...s, ...p }));
  }

  private isPaired() {
    return ['active', 'reconnecting', 'connecting'].includes(this.snapshot.phase);
  }

  /** Shows a new AUTHENTIC code and waits for approval. */
  async startPairing() {
    this.teardownPeer();
    this.stopPolling();
    this.transfers = new TransferStore();
    this.cursor = 0;
    this.patch({ ...INITIAL, phase: 'starting', online: navigator.onLine });
    try {
      const res = await api<ServerState & { qrSvg: string; displayCode: string }>('pair', { method: 'POST', body: '{}' });
      this.patch({ pairingId: res.pairingId, qrSvg: res.qrSvg, displayCode: res.displayCode });
      this.applyServerState(res);
      void this.poll();
    } catch (err) {
      const e = err as Error & { status?: number; body?: { security?: GatewaySecurity } };
      this.patch({
        phase: navigator.onLine ? 'error' : 'offline',
        message: e.status === 429 ? 'Too many attempts. Wait a minute and try again.' : e.status === 503 ? 'Pairing is not available on this server.' : 'Could not start pairing. Check your internet connection.'
      });
    }
  }

  /** On a page that may already be paired (after a reload): pick the pairing up again. */
  async resume(): Promise<boolean> {
    if (this.polling) return this.isPaired();
    try {
      const res = await api<{ state: ServerState; cursor: number }>('state', { method: 'GET' });
      // A code that was on screen before the reload is not shown again: the page asks for a new one
      // (the pair endpoint ends the old pairing).
      if (res.state.state === 'authenticating') return false;
      // Only events from now on: older offers belong to connections that are gone.
      this.cursor = res.cursor;
      this.patch({ pairingId: res.state.pairingId });
      this.applyServerState(res.state);
      if (res.state.state === 'active' || res.state.state === 'reconnecting') {
        if (!this.session?.isOpen) {
          this.patch({ phase: 'reconnecting' });
          await api('reconnect', { method: 'POST', body: '{}' }).catch(() => undefined);
        }
        this.startHeartbeat();
      }
      if (res.state.state !== 'ended') void this.poll();
      return res.state.state !== 'ended';
    } catch {
      return false;
    }
  }

  async cancel() {
    await api('end', { method: 'POST', body: JSON.stringify({ reason: 'cancelled' }) }).catch(() => undefined);
    this.finish('cancelled');
  }

  async signOut() {
    await api('end', { method: 'POST', body: JSON.stringify({ reason: 'signed_out' }) }).catch(() => undefined);
    this.finish('signed_out');
  }

  async sendFiles(files: FileList | File[]) {
    const results: { name: string; error?: string }[] = [];
    for (const file of Array.from(files)) {
      if (!this.session?.isOpen) {
        results.push({ name: file.name, error: 'not_connected' });
        continue;
      }
      try {
        await this.session.sendFile(fileSource(file), file.name);
        results.push({ name: file.name });
      } catch (err) {
        results.push({ name: file.name, error: (err as Error).message });
      }
    }
    return results;
  }

  cancelTransfer(tid: string) {
    this.session?.cancel(tid);
  }

  /** The received file (verified) as a Blob, for downloading. */
  received(tid: string): Blob | undefined {
    return this.results.get(tid);
  }

  // ── internals ────────────────────────────────────────────────────────────────────────────

  private stopPolling() {
    this.polling?.abort();
    this.polling = null;
  }

  private async poll() {
    this.stopPolling();
    const ctrl = new AbortController();
    this.polling = ctrl;
    let failures = 0;
    while (!ctrl.signal.aborted) {
      try {
        const res = await fetch(`/api/gateway/events?after=${this.cursor}`, { signal: ctrl.signal, credentials: 'same-origin' });
        if (res.status === 404) {
          this.finish('expired');
          return;
        }
        if (!res.ok) throw new Error(`http_${res.status}`);
        const body = (await res.json()) as { events: { seq: number; type: string; data: Record<string, unknown> }[]; cursor: number; state: ServerState };
        failures = 0;
        if (this.networkLost) {
          await this.endAfterNetworkLoss();
          return;
        }
        if (!this.snapshot.online) this.patch({ online: true });
        for (const ev of body.events) {
          this.cursor = Math.max(this.cursor, ev.seq);
          if (ev.type === 'signal') await this.onSignal(ev.data);
        }
        this.cursor = Math.max(this.cursor, body.cursor);
        this.applyServerState(body.state);
        if (body.state.state === 'ended') return;
      } catch (err) {
        if (ctrl.signal.aborted) return;
        failures++;
        if (failures >= 3) {
          if (this.isPaired()) this.loseNetwork();
          else this.patch({ online: false, message: 'Your network isn’t working.' });
        }
        await new Promise((r) => setTimeout(r, Math.min(5000, 500 * failures)));
      }
    }
  }

  private applyServerState(s: ServerState) {
    const phase: ClientPhase = s.state === 'ended' ? 'ended' : s.state;
    this.patch({
      phase: phase === 'active' && !this.session?.isOpen ? 'reconnecting' : phase,
      expiresAt: s.expiresAt,
      waitUntil: s.waitUntil,
      scanned: !!s.scanned,
      phone: s.phone,
      endReason: s.reason,
      security: s.security
    });
    if (s.state === 'active' && this.session?.isOpen) {
      this.patch({ phase: 'active' });
      void this.activate();
    }
    if (s.state === 'ended') this.finish(s.reason ?? 'ended');
  }

  private async activate() {
    if (this.activating || this.snapshot.connectedAt) return;
    this.activating = true;
    try {
      const res = await api<{ redirect: string }>('activate', { method: 'POST', body: '{}' });
      this.patch({ connectedAt: Date.now() });
      this.startHeartbeat();
      this.onActive?.(res.redirect);
    } catch {
      /* the next state event retries */
    } finally {
      this.activating = false;
    }
  }

  private finish(reason: string) {
    const wasPaired = this.snapshot.connectedAt !== null;
    this.stopPolling();
    this.teardownPeer();
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    void this.transfers.discardInterrupted();
    for (const url of this.results.keys()) this.results.delete(url);
    void clearPrivateStorage();
    this.patch({ phase: 'ended', endReason: this.snapshot.endReason ?? reason, channel: 'none', sas: null, connectedAt: null });
    if (wasPaired) this.onEnded?.(this.snapshot.endReason ?? reason);
  }

  private startHeartbeat() {
    if (this.heartbeat) return;
    const beat = async () => {
      try {
        const s = await api<ServerState>('heartbeat', {
          method: 'POST',
          body: JSON.stringify({ channel: this.session?.isOpen ? 'open' : 'closed', rttMs: this.snapshot.rttMs ?? undefined })
        });
        this.patch({ phone: s.phone, online: true });
        if (s.state === 'ended') this.applyServerState(s);
      } catch (err) {
        const status = (err as { status?: number }).status;
        if (status === 404) this.finish('expired');
        else this.patch({ online: navigator.onLine, message: 'Your network isn’t working.' });
      }
    };
    void beat();
    this.heartbeat = setInterval(beat, HEARTBEAT_MS);
  }

  private teardownPeer() {
    this.session?.end('closed');
    this.session = null;
    this.pc?.close();
    this.pc = null;
  }

  private async onSignal(data: Record<string, unknown>) {
    if (data.kind === 'bye') {
      this.teardownPeer();
      this.patch({ channel: 'closed' });
      return;
    }
    if (data.kind !== 'offer' || typeof data.sdp !== 'string' || typeof data.offerId !== 'string') return;
    const offerId = data.offerId;
    this.teardownPeer();
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    this.patch({ channel: 'connecting', phase: this.snapshot.connectedAt ? 'reconnecting' : 'connecting' });
    pc.ondatachannel = (ev) => this.attachChannel(pc, ev.channel);
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return;
      if (pc.connectionState === 'failed') {
        this.patch({ channel: 'closed', message: 'Could not reach your iPhone on this network.' });
      }
    };
    await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await waitForIce(pc);
    if (pc !== this.pc || !pc.localDescription) return;
    // A newer offer may have replaced this one meanwhile: the server then refuses this answer.
    await api('signal', { method: 'POST', body: JSON.stringify({ kind: 'answer', sdp: pc.localDescription.sdp, offerId }) }).catch(
      (err: { status?: number }) => {
        if (err.status !== 409) throw err;
      }
    );
  }

  private attachChannel(pc: RTCPeerConnection, dc: RTCDataChannel) {
    if (dc.label !== 'dwp/1') {
      dc.close();
      return;
    }
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = 256 * 1024;
    const local = pc.localDescription?.sdp ?? '';
    const remote = pc.remoteDescription?.sdp ?? '';
    const session = new WaveSession({
      role: 'browser',
      pairingId: this.snapshot.pairingId ?? '',
      deviceName: deviceLabel(),
      localFingerprint: sdpFingerprint(local),
      remoteFingerprint: sdpFingerprint(remote),
      store: this.transfers,
      sinkFactory,
      channel: {
        sendText: (t) => dc.send(t),
        sendBinary: (d) => dc.send(d as unknown as ArrayBuffer),
        close: () => dc.close(),
        bufferedAmount: () => dc.bufferedAmount
      },
      onEvent: (e) => void this.onWave(session, e)
    });
    this.session = session;
    dc.onmessage = (ev) => {
      if (typeof ev.data === 'string') session.receiveText(ev.data);
      else session.receiveBinary(new Uint8Array(ev.data as ArrayBuffer));
    };
    dc.onbufferedamountlow = () => session.notifyBufferLow();
    dc.onclose = () => session.channelClosed();
    const start = () => void session.start();
    if (dc.readyState === 'open') start();
    else dc.onopen = start;
  }

  private async onWave(session: WaveSession, e: WaveEvent) {
    if (session !== this.session && e.type !== 'closed') return;
    switch (e.type) {
      case 'ready':
        this.patch({ sas: e.sas, channel: 'open', reconnects: this.snapshot.connectedAt ? this.snapshot.reconnects + 1 : this.snapshot.reconnects });
        try {
          const s = await api<ServerState>('confirm', { method: 'POST', body: JSON.stringify({ cb: e.channelBinding }) });
          this.applyServerState(s);
        } catch {
          /* state events follow */
        }
        return;
      case 'rtt':
        this.patch({ rttMs: e.ms });
        return;
      case 'status':
        return;
      case 'transfer': {
        const list = this.snapshot.transfers.filter((t) => t.tid !== e.transfer.tid);
        list.unshift(e.transfer);
        this.patch({ transfers: list.slice(0, 100) });
        if (e.transfer.state === 'done' && e.transfer.direction === 'in') {
          const blob = session.received(e.transfer.tid);
          if (blob) this.results.set(e.transfer.tid, blob);
        }
        if (['done', 'failed', 'rejected', 'cancelled'].includes(e.transfer.state)) {
          void api('transfer-log', {
            method: 'POST',
            body: JSON.stringify({ direction: e.transfer.direction, mime: e.transfer.mime, size: e.transfer.size, sha256: e.transfer.sha256, state: e.transfer.state })
          }).catch(() => undefined);
        }
        return;
      }
      case 'closed':
        if (session !== this.session) return;
        this.session = null;
        this.patch({ channel: 'closed', sas: e.security ? null : this.snapshot.sas });
        if (e.security) {
          await api('report', { method: 'POST', body: '{}' }).catch(() => undefined);
        } else if (this.snapshot.connectedAt && !e.byPeer && !this.unloading) {
          // Short drop while the bank is open: ask the phone for a new connection (20 s grace).
          this.patch({ phase: 'reconnecting' });
          await api('reconnect', { method: 'POST', body: '{}' }).catch(() => undefined);
        }
        return;
    }
  }
}

let instance: GatewayClient | null = null;

/** The page's one gateway client (browser only). */
export function gatewayClient(): GatewayClient {
  instance ??= new GatewayClient();
  return instance;
}
