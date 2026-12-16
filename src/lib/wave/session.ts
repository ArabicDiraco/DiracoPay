/**
 * One DWP/1 connection between the iPhone gateway and a browser, over any ordered, reliable message
 * channel (an RTCDataChannel in production, an in-memory pair in tests). The same class plays either
 * role; the Swift implementation in the Diro app (DiracoWave) follows the same rules.
 *
 * Order of events: both send "hello" (unauthenticated, seq 0) → both derive keys from ECDH + the
 * transcript (hellos and DTLS fingerprints) → both send "confirm" (first authenticated message) →
 * "ready" with the six-digit code and the channel binding the server compares.
 */
import type { WaveJson } from './canonical';
import {
  channelBinding,
  createSha256,
  decodePublicKey,
  deriveSessionKeys,
  ecdh,
  generateEphemeralKey,
  shortAuthString,
  transcriptHash,
  type EphemeralKey,
  type HelloSide
} from './crypto';
import { fromBase64Url, randomBytes, toBase64Url, toHex } from './encoding';
import { openFrame, sealFrame } from './frames';
import { checkOffer, kindForName, sanitizeFileName } from './policy';
import {
  Direction,
  open,
  openHello,
  ProtocolError,
  seal,
  sealHello,
  WAVE_LIMITS,
  type Body,
  type Envelope,
  type MessageType
} from './protocol';
import { TransferStore, type ByteSource, type Incoming, type Outgoing, type SinkFactory, type TransferInfo } from './transfer';

export type WaveRole = 'gateway' | 'browser';

export interface WaveChannel {
  sendText(text: string): void;
  sendBinary(data: Uint8Array): void;
  close(): void;
  /** Bytes queued in the channel and not yet sent. */
  bufferedAmount(): number;
}

/**
 * Reasons that point at an attack: wrong keys (a man in the middle or a forged peer), a forged or
 * replayed message. The server counts them as failed attempts. Malformed messages from a peer that
 * holds the keys are a bug, not an attack, and are not counted.
 */
export const SECURITY_REASONS = ['key_mismatch', 'bad_mac', 'replay', 'wrong_session'] as const;

export type WaveEvent =
  | { type: 'ready'; sas: string; channelBinding: string; peerName: string }
  | { type: 'status'; status: Record<string, boolean | number | string> }
  | { type: 'transfer'; transfer: TransferInfo }
  | { type: 'rtt'; ms: number }
  | { type: 'closed'; reason: string; security: boolean; byPeer: boolean };

export interface WaveSessionOptions {
  role: WaveRole;
  pairingId: string;
  deviceName: string;
  channel: WaveChannel;
  /** This side's DTLS fingerprint (from its local SDP). */
  localFingerprint: string;
  /** The other side's DTLS fingerprint (from the remote SDP). */
  remoteFingerprint: string;
  sinkFactory: SinkFactory;
  store?: TransferStore;
  onEvent: (event: WaveEvent) => void;
  pingIntervalMs?: number;
  timeoutMs?: number;
  handshakeTimeoutMs?: number;
  /** Fixed key for test vectors; normally a fresh key per connection. */
  ephemeral?: EphemeralKey;
  /** At most this many files are sent at the same time. */
  maxParallelSends?: number;
  now?: () => number;
}

type Phase = 'new' | 'hello' | 'confirming' | 'open' | 'closed';

export class WaveSession {
  readonly store: TransferStore;
  private phase: Phase = 'new';
  private ephemeral?: EphemeralKey;
  private nonce = toBase64Url(randomBytes(16));
  private sendDir?: Direction;
  private recvDir?: Direction;
  private confirmKey?: Uint8Array;
  private confirmSent = false;
  private peerConfirmed = false;
  private peerName = '';
  private started: Promise<void> | null = null;
  private inbound: Promise<void> = Promise.resolve();
  private outbound: Promise<void> = Promise.resolve();
  private lastReceivedAt = 0;
  private pingTimer?: ReturnType<typeof setInterval>;
  private handshakeTimer?: ReturnType<typeof setTimeout>;
  private pingCount = 0;
  private pingSent = new Map<number, number>();
  private wakers: Array<() => void> = [];
  private pumping = new Set<string>();
  private readonly now: () => number;

  constructor(private readonly options: WaveSessionOptions) {
    this.store = options.store ?? new TransferStore();
    this.now = options.now ?? (() => Date.now());
  }

  get isOpen(): boolean {
    return this.phase === 'open';
  }

  /** Read through a method so TypeScript does not narrow the phase across awaits. */
  private isClosed(): boolean {
    return this.phase === 'closed';
  }

  /** Sends this side's hello. Call once the channel is open. */
  start(): Promise<void> {
    if (!this.started) {
      this.started = (async () => {
        this.ephemeral = this.options.ephemeral ?? (await generateEphemeralKey());
        this.phase = 'hello';
        this.lastReceivedAt = this.now();
        this.handshakeTimer = setTimeout(
          () => this.close('handshake_timeout', false, false),
          this.options.handshakeTimeoutMs ?? 10_000
        );
        this.options.channel.sendText(
          sealHello(this.options.pairingId, {
            role: this.options.role,
            epk: toBase64Url(this.ephemeral.publicRaw),
            nonce: this.nonce,
            name: this.options.deviceName
          })
        );
      })();
    }
    return this.started;
  }

  /** Feed every text message from the channel here, in order. */
  receiveText(text: string) {
    this.enqueue(() => this.handleText(text));
  }

  /** Feed every binary message from the channel here, in order. */
  receiveBinary(data: Uint8Array) {
    this.enqueue(() => this.handleBinary(data));
  }

  /** Call when the channel's buffered amount drops (RTCDataChannel "bufferedamountlow"). */
  notifyBufferLow() {
    this.wake();
  }

  /** The channel closed underneath the session (network change, page unload). */
  channelClosed() {
    this.close('channel_closed', false, false);
  }

  end(reason = 'ended') {
    if (this.phase === 'open') {
      void this.sendMessage('session.end', { reason }).finally(() => this.close(reason, false, false));
    } else {
      this.close(reason, false, false);
    }
  }

  sendStatus(status: Record<string, boolean | number | string>) {
    if (this.phase === 'open') void this.sendMessage('status', status);
  }

  /** Hashes the file, offers it and sends it once the other side accepts. Returns the transfer id. */
  async sendFile(source: ByteSource, rawName: string): Promise<string> {
    const name = sanitizeFileName(rawName);
    const kind = name ? kindForName(name) : null;
    if (!name || !kind) throw new Error('type');
    if (source.size <= 0) throw new Error('empty');
    if (source.size > WAVE_LIMITS.maxFileBytes) throw new Error('too_large');
    const head = await source.read(0, Math.min(4096, source.size));
    if (!kind.sniff(head)) throw new Error('type');

    const tid = toBase64Url(randomBytes(16));
    const info: TransferInfo = {
      tid,
      direction: 'out',
      name,
      size: source.size,
      mime: kind.mime,
      sha256: '',
      bytes: 0,
      state: 'hashing',
      startedAt: this.now()
    };
    const outgoing: Outgoing = { info, source, offset: 0 };
    this.store.outgoing.set(tid, outgoing);
    this.emitTransfer(info);

    const hasher = createSha256();
    for (let offset = 0; offset < source.size; offset += 1024 * 1024) {
      hasher.update(await source.read(offset, Math.min(1024 * 1024, source.size - offset)));
    }
    // Cancelled while hashing: nothing to offer.
    if (info.state !== 'hashing') return tid;
    info.sha256 = toHex(hasher.digest());
    info.state = 'queued';
    this.emitTransfer(info);
    await this.offerQueued();
    return tid;
  }

  cancel(tid: string) {
    const out = this.store.outgoing.get(tid);
    const inc = this.store.incoming.get(tid);
    const t = out ?? inc;
    if (!t || !this.store.isActive(t.info)) return;
    t.info.state = 'cancelled';
    t.info.finishedAt = this.now();
    if (inc) void inc.sink.discard().catch(() => undefined);
    this.emitTransfer(t.info);
    if (this.phase === 'open') void this.sendMessage('transfer.cancel', { tid });
    this.wake();
    // A cancelled send frees a slot for the next file in the queue.
    if (out) void this.offerQueued().catch(() => undefined);
  }

  // ── internals ──────────────────────────────────────────────────────────────────────────────

  private enqueue(work: () => Promise<void>) {
    this.inbound = this.inbound
      .then(async () => {
        if (this.phase === 'closed') return;
        await this.start();
        await work();
      })
      .catch((err) => this.fail(err));
  }

  private fail(err: unknown) {
    if (this.phase === 'closed') return;
    if (err instanceof ProtocolError) {
      const reason = this.phase === 'confirming' && err.code === 'bad_mac' ? 'key_mismatch' : err.code;
      const security = (SECURITY_REASONS as readonly string[]).includes(reason);
      this.close(reason, security, false);
    } else {
      this.close('error', false, false);
    }
  }

  private close(reason: string, security: boolean, byPeer: boolean) {
    if (this.phase === 'closed') return;
    this.phase = 'closed';
    clearInterval(this.pingTimer);
    clearTimeout(this.handshakeTimer);
    this.store.interruptAll();
    for (const t of [...this.store.outgoing.values(), ...this.store.incoming.values()]) {
      if (t.info.state === 'interrupted') this.emitTransfer(t.info);
    }
    this.wake();
    try {
      this.options.channel.close();
    } catch {
      /* already closed */
    }
    this.options.onEvent({ type: 'closed', reason, security, byPeer });
  }

  private emitTransfer(info: TransferInfo) {
    this.options.onEvent({ type: 'transfer', transfer: { ...info } });
  }

  private wake() {
    const wakers = this.wakers;
    this.wakers = [];
    for (const w of wakers) w();
  }

  private waitForProgress(): Promise<void> {
    return new Promise((resolve) => {
      this.wakers.push(resolve);
      setTimeout(resolve, 25);
    });
  }

  /** Text and frames go out in sequence-number order, so sealing is serialised. */
  private sendMessage(type: MessageType, body: Body = {}, corr = ''): Promise<void> {
    const dir = this.sendDir;
    if (!dir) return Promise.reject(new Error('not_ready'));
    const job = this.outbound.then(async () => {
      if (this.phase === 'closed') return;
      const text = await seal(dir, { sid: this.options.pairingId, type, body, corr, now: this.now() });
      if (!this.isClosed()) this.options.channel.sendText(text);
    });
    this.outbound = job.catch(() => undefined);
    return job;
  }

  private sendFrame(tid: string, index: number, last: boolean, payload: Uint8Array): Promise<void> {
    const dir = this.sendDir;
    if (!dir) return Promise.reject(new Error('not_ready'));
    const job = this.outbound.then(async () => {
      if (this.phase === 'closed') return;
      const frame = await sealFrame(dir, { tid, index, last, payload });
      if (!this.isClosed()) this.options.channel.sendBinary(frame);
    });
    this.outbound = job.catch(() => undefined);
    return job;
  }

  private async handleText(text: string) {
    if (this.phase === 'hello') {
      await this.handleHello(text);
      return;
    }
    const recv = this.recvDir;
    if (!recv) throw new ProtocolError('unexpected');
    const envelope = await open(recv, this.options.pairingId, text, this.now());
    this.lastReceivedAt = this.now();
    if (this.phase === 'confirming') {
      if (envelope.type !== 'confirm') throw new ProtocolError('unexpected', 'expected confirm');
      this.peerConfirmed = true;
      await this.maybeReady();
      return;
    }
    await this.handleMessage(envelope);
  }

  private async handleHello(text: string) {
    const peerRole: WaveRole = this.options.role === 'gateway' ? 'browser' : 'gateway';
    const hello = openHello(this.options.pairingId, text, peerRole, this.now());
    const peerKey = decodePublicKey(hello.epk);
    const ephemeral = this.ephemeral!;
    const own: HelloSide = { epk: toBase64Url(ephemeral.publicRaw), nonce: this.nonce, fp: this.options.localFingerprint };
    const peer: HelloSide = { epk: hello.epk, nonce: hello.nonce, fp: this.options.remoteFingerprint };
    const [gw, br] = this.options.role === 'gateway' ? [own, peer] : [peer, own];
    const shared = await ecdh(ephemeral, peerKey);
    const keys = await deriveSessionKeys(shared, await transcriptHash(this.options.pairingId, gw, br));
    const [sendKey, recvKey] =
      this.options.role === 'gateway' ? [keys.gatewayToBrowser, keys.browserToGateway] : [keys.browserToGateway, keys.gatewayToBrowser];
    this.sendDir = await Direction.create(sendKey);
    this.recvDir = await Direction.create(recvKey);
    this.confirmKey = keys.confirm;
    this.peerName = hello.name;
    this.phase = 'confirming';
    this.lastReceivedAt = this.now();
    await this.sendMessage('confirm', {});
    this.confirmSent = true;
    await this.maybeReady();
  }

  private async maybeReady() {
    if (this.phase !== 'confirming' || !this.confirmSent || !this.peerConfirmed || !this.confirmKey) return;
    this.phase = 'open';
    clearTimeout(this.handshakeTimer);
    const [sas, cb] = await Promise.all([shortAuthString(this.confirmKey), channelBinding(this.confirmKey)]);
    this.options.onEvent({ type: 'ready', sas, channelBinding: cb, peerName: this.peerName });
    this.pingTimer = setInterval(() => this.tick(), this.options.pingIntervalMs ?? WAVE_LIMITS.pingIntervalMs);
    // Files interrupted by an earlier connection resume first.
    for (const t of this.store.outgoing.values()) if (t.info.state === 'interrupted') t.info.state = 'queued';
    await this.offerQueued();
  }

  private tick() {
    if (this.phase !== 'open') return;
    if (this.now() - this.lastReceivedAt > (this.options.timeoutMs ?? WAVE_LIMITS.timeoutMs)) {
      this.close('timeout', false, false);
      return;
    }
    const n = ++this.pingCount;
    this.pingSent.set(n, this.now());
    if (this.pingSent.size > 8) this.pingSent.delete(this.pingSent.keys().next().value as number);
    void this.sendMessage('ping', { n }).catch(() => undefined);
  }

  private async handleMessage(e: Envelope) {
    const b = e.body;
    switch (e.type) {
      case 'ping':
        if (typeof b.n !== 'number') throw new ProtocolError('malformed');
        await this.sendMessage('pong', { n: b.n }, e.id);
        return;
      case 'pong': {
        const sentAt = typeof b.n === 'number' ? this.pingSent.get(b.n) : undefined;
        if (sentAt !== undefined) {
          this.pingSent.delete(b.n as number);
          this.options.onEvent({ type: 'rtt', ms: this.now() - sentAt });
        }
        return;
      }
      case 'status': {
        const status: Record<string, boolean | number | string> = {};
        for (const [k, v] of Object.entries(b)) {
          if (typeof v === 'boolean' || typeof v === 'number' || (typeof v === 'string' && v.length <= 200)) status[k] = v;
        }
        this.options.onEvent({ type: 'status', status });
        return;
      }
      case 'session.end':
        this.close(typeof b.reason === 'string' ? b.reason.slice(0, 40) : 'ended', false, true);
        return;
      case 'error':
        return;
      case 'confirm':
      case 'hello':
        throw new ProtocolError('unexpected');
      case 'transfer.offer':
        await this.onOffer(b);
        return;
      case 'transfer.accept':
        this.onAccept(b);
        return;
      case 'transfer.reject':
      case 'transfer.failed':
      case 'transfer.cancel': {
        const t = this.findTransfer(b.tid);
        if (!t || !this.store.isActive(t.info)) return;
        t.info.state = e.type === 'transfer.reject' ? 'rejected' : e.type === 'transfer.failed' ? 'failed' : 'cancelled';
        t.info.reason = typeof b.reason === 'string' ? b.reason.slice(0, 40) : undefined;
        t.info.finishedAt = this.now();
        if ('sink' in t) await t.sink.discard().catch(() => undefined);
        this.emitTransfer(t.info);
        this.wake();
        await this.offerQueued();
        return;
      }
      case 'transfer.ack': {
        const t = this.store.outgoing.get(String(b.tid));
        if (!t || typeof b.bytes !== 'number' || b.bytes < t.info.bytes || b.bytes > t.offset) {
          throw new ProtocolError('malformed', 'ack');
        }
        t.info.bytes = b.bytes;
        this.emitTransfer(t.info);
        this.wake();
        return;
      }
      case 'transfer.end':
        await this.onEnd(b);
        return;
      case 'transfer.verified': {
        const t = this.store.outgoing.get(String(b.tid));
        if (!t) throw new ProtocolError('unexpected', 'verified');
        if (!this.store.isActive(t.info)) return; // cancelled here while the receiver was verifying
        if (t.info.state !== 'verifying') throw new ProtocolError('unexpected', 'verified');
        const ok = b.sha256 === t.info.sha256;
        t.info.state = ok ? 'done' : 'failed';
        t.info.reason = ok ? undefined : 'integrity';
        t.info.bytes = ok ? t.info.size : t.info.bytes;
        t.info.finishedAt = this.now();
        t.info.throughput = Math.round(t.info.size / Math.max(0.001, (t.info.finishedAt - t.info.startedAt) / 1000));
        this.emitTransfer(t.info);
        await this.offerQueued();
        return;
      }
    }
  }

  private findTransfer(tid: WaveJson | undefined): Outgoing | Incoming | undefined {
    if (typeof tid !== 'string') return undefined;
    return this.store.outgoing.get(tid) ?? this.store.incoming.get(tid);
  }

  private async offerQueued() {
    if (this.phase !== 'open') return;
    const parallel = this.options.maxParallelSends ?? 2;
    const running = [...this.store.outgoing.values()].filter((t) => ['offered', 'sending', 'verifying'].includes(t.info.state));
    let slots = parallel - running.length;
    for (const t of this.store.outgoing.values()) {
      if (slots <= 0) break;
      if (t.info.state !== 'queued') continue;
      t.info.state = 'offered';
      slots--;
      this.emitTransfer(t.info);
      await this.sendMessage('transfer.offer', {
        tid: t.info.tid,
        name: t.info.name,
        size: t.info.size,
        mime: t.info.mime,
        sha256: t.info.sha256,
        chunk: WAVE_LIMITS.chunkBytes
      });
    }
  }

  private async onOffer(b: Body) {
    const { tid, name, size, mime, sha256, chunk } = b;
    if (
      typeof tid !== 'string' ||
      typeof name !== 'string' ||
      typeof size !== 'number' ||
      typeof mime !== 'string' ||
      typeof sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(sha256) ||
      chunk !== WAVE_LIMITS.chunkBytes
    ) {
      throw new ProtocolError('malformed', 'offer');
    }
    if (fromBase64Url(tid).length !== 16) throw new ProtocolError('malformed', 'tid');

    const existing = this.store.incoming.get(tid);
    if (existing) {
      // Resume after a reconnect: same file, continue where the data stops.
      if (existing.info.state !== 'interrupted' || existing.info.sha256 !== sha256 || existing.info.size !== size) {
        await this.sendMessage('transfer.reject', { tid, reason: 'declined' });
        return;
      }
      existing.info.state = 'receiving';
      this.emitTransfer(existing.info);
      await this.sendMessage('transfer.accept', { tid, have: existing.info.bytes });
      return;
    }

    if (this.store.receivedHashes.has(sha256)) {
      await this.sendMessage('transfer.reject', { tid, reason: 'duplicate' });
      return;
    }
    const check = checkOffer({ name, size, mime }, this.store.quotaLeft());
    if (!check.ok || !check.name) {
      await this.sendMessage('transfer.reject', { tid, reason: check.problem ?? 'declined' });
      return;
    }
    const info: TransferInfo = {
      tid,
      direction: 'in',
      name: check.name,
      size,
      mime,
      sha256,
      bytes: 0,
      state: 'receiving',
      startedAt: this.now()
    };
    let sink;
    try {
      sink = await this.options.sinkFactory({ tid, name: check.name, size, mime });
    } catch {
      await this.sendMessage('transfer.reject', { tid, reason: 'quota' });
      return;
    }
    this.store.incoming.set(tid, { info, sink, hasher: createSha256(), head: new Uint8Array(0), sinceAck: 0 });
    this.emitTransfer(info);
    await this.sendMessage('transfer.accept', { tid, have: 0 });
  }

  private onAccept(b: Body) {
    const t = this.store.outgoing.get(String(b.tid));
    if (!t) throw new ProtocolError('unexpected', 'accept');
    if (!this.store.isActive(t.info)) return; // cancelled here while the accept was on its way
    if (t.info.state !== 'offered') throw new ProtocolError('unexpected', 'accept');
    const have = b.have;
    if (typeof have !== 'number' || have < 0 || have > t.info.size || (have % WAVE_LIMITS.chunkBytes !== 0 && have !== t.info.size)) {
      throw new ProtocolError('malformed', 'have');
    }
    t.offset = have;
    t.info.bytes = have;
    t.info.state = 'sending';
    this.emitTransfer(t.info);
    void this.pump(t);
  }

  private async pump(t: Outgoing) {
    const tid = t.info.tid;
    if (this.pumping.has(tid)) return;
    this.pumping.add(tid);
    try {
      while (t.info.state === 'sending' && this.phase === 'open' && t.offset < t.info.size) {
        const inFlight = t.offset - t.info.bytes;
        if (inFlight >= WAVE_LIMITS.windowBytes || this.options.channel.bufferedAmount() > WAVE_LIMITS.highWaterBytes) {
          await this.waitForProgress();
          continue;
        }
        const length = Math.min(WAVE_LIMITS.chunkBytes, t.info.size - t.offset);
        const payload = await t.source.read(t.offset, length);
        if (payload.length !== length) throw new Error('short_read');
        const index = t.offset / WAVE_LIMITS.chunkBytes;
        const last = t.offset + length === t.info.size;
        t.offset += length;
        await this.sendFrame(tid, index, last, payload);
      }
      if (t.info.state === 'sending' && this.phase === 'open' && t.offset === t.info.size) {
        t.info.state = 'verifying';
        this.emitTransfer(t.info);
        await this.sendMessage('transfer.end', { tid, chunks: Math.ceil(t.info.size / WAVE_LIMITS.chunkBytes) });
      }
    } catch {
      if (t.info.state === 'sending') {
        t.info.state = 'failed';
        t.info.reason = 'read_error';
        this.emitTransfer(t.info);
        if (this.phase === 'open') void this.sendMessage('transfer.cancel', { tid }).catch(() => undefined);
      }
    } finally {
      this.pumping.delete(tid);
    }
  }

  private async handleBinary(data: Uint8Array) {
    const recv = this.recvDir;
    if (this.phase !== 'open' || !recv) throw new ProtocolError('unexpected', 'frame before ready');
    const frame = await openFrame(recv, data);
    this.lastReceivedAt = this.now();
    const t = this.store.incoming.get(frame.tid);
    if (!t) throw new ProtocolError('unexpected', 'unknown transfer');
    if (t.info.state === 'cancelled' || t.info.state === 'failed') return; // in flight when cancelled
    if (t.info.state !== 'receiving') throw new ProtocolError('unexpected', 'not receiving');
    const expectedIndex = t.info.bytes / WAVE_LIMITS.chunkBytes;
    const end = t.info.bytes + frame.payload.length;
    const last = end === t.info.size;
    if (
      frame.index !== expectedIndex ||
      end > t.info.size ||
      frame.last !== last ||
      (!last && frame.payload.length !== WAVE_LIMITS.chunkBytes) ||
      frame.payload.length === 0
    ) {
      throw new ProtocolError('bad_frame', 'chunk order');
    }
    await t.sink.write(frame.payload);
    t.hasher.update(frame.payload);
    if (t.head.length < 4096) {
      const head = new Uint8Array(Math.min(4096, t.head.length + frame.payload.length));
      head.set(t.head);
      head.set(frame.payload.subarray(0, head.length - t.head.length), t.head.length);
      t.head = head;
    }
    t.info.bytes = end;
    t.sinceAck++;
    if (t.sinceAck >= WAVE_LIMITS.ackEveryChunks || last) {
      t.sinceAck = 0;
      this.emitTransfer(t.info);
      await this.sendMessage('transfer.ack', { tid: frame.tid, bytes: end });
    }
  }

  private async onEnd(b: Body) {
    const t = this.store.incoming.get(String(b.tid));
    if (!t || t.info.state !== 'receiving') {
      if (t && (t.info.state === 'cancelled' || t.info.state === 'failed')) return;
      throw new ProtocolError('unexpected', 'end');
    }
    const tid = t.info.tid;
    const failWith = async (reason: string) => {
      t.info.state = 'failed';
      t.info.reason = reason;
      t.info.finishedAt = this.now();
      await t.sink.discard().catch(() => undefined);
      this.emitTransfer(t.info);
      await this.sendMessage('transfer.failed', { tid, reason });
    };
    if (t.info.bytes !== t.info.size) return failWith('incomplete');
    t.info.state = 'verifying';
    this.emitTransfer(t.info);
    const digest = toHex(t.hasher.digest());
    if (digest !== t.info.sha256) return failWith('integrity');
    const kind = kindForName(t.info.name);
    if (!kind || !kind.sniff(t.head)) return failWith('type');
    try {
      t.result = await t.sink.finish();
    } catch {
      return failWith('io');
    }
    this.store.receivedHashes.add(digest);
    t.info.state = 'done';
    t.info.finishedAt = this.now();
    t.info.throughput = Math.round(t.info.size / Math.max(0.001, (t.info.finishedAt - t.info.startedAt) / 1000));
    this.emitTransfer(t.info);
    await this.sendMessage('transfer.verified', { tid, sha256: digest });
  }

  /** The received file once verified (browser: a Blob to download). */
  received(tid: string): Blob | null | undefined {
    return this.store.incoming.get(tid)?.result;
  }
}
