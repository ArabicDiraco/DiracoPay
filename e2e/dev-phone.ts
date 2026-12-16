/**
 * Development only: plays the Diro app's Wireless Gateway in a browser tab, so the gateway can be
 * tested end to end without an iPhone. It speaks the same API and DWP/1 session as the app
 * (Diro/Gateway and DiracoKit's DiracoWave): start → heartbeat every 5 s → long-poll events →
 * on "pair" offer a WebRTC data channel "dwp/1" (host candidates only) → DWP/1 hello/confirm →
 * report the channel binding → transfer files.
 *
 * e2e/wireless-gateway.e2e.mjs bundles this file and loads it into a second Chromium page on the
 * site's own origin, signed in with a Diro app session (Bearer).
 */
import { sdpFingerprint, sha256 } from '../src/lib/wave/crypto';
import { randomId, toHex } from '../src/lib/wave/encoding';
import { WaveSession, type WaveEvent } from '../src/lib/wave/session';
import { memorySinks, memorySource } from '../src/lib/wave/testkit';
import type { TransferInfo } from '../src/lib/wave/transfer';

const ICE_GATHER_MS = 3000;

type MailItem = { seq: number; type: string; data: Record<string, unknown> };

function waitForIce(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ICE_GATHER_MS);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

export class DevPhone {
  gatewayId = '';
  pairingId: string | null = null;
  sas: string | null = null;
  active = false;
  stopped = false;
  log: string[] = [];
  transfers = new Map<string, TransferInfo>();
  private cursor = 0;
  private offerId: string | null = null;
  private pc: RTCPeerConnection | null = null;
  private session: WaveSession | null = null;
  private readonly sinks = memorySinks();
  private beat: ReturnType<typeof setInterval> | null = null;
  private readonly abort = new AbortController();
  status = { internet: true, localNetwork: true, backend: true, authentic: true, bank: true };

  constructor(
    private readonly token: string,
    readonly name = 'Dev iPhone'
  ) {}

  private async api<T = Record<string, unknown>>(path: string, body?: Record<string, unknown>): Promise<T> {
    const res = await fetch(`/api/app/gateway/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: this.abort.signal
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw Object.assign(new Error(json.error || `http_${res.status}`), { status: res.status, body: json });
    return json;
  }

  async start(): Promise<Record<string, unknown>> {
    const r = await this.api<{ gatewayId: string; cursor: number; security: unknown }>('start', {
      deviceName: this.name,
      appVersion: 'dev',
      status: this.status
    });
    this.gatewayId = r.gatewayId;
    this.cursor = r.cursor;
    this.beat = setInterval(() => void this.heartbeat(), 5000);
    void this.poll();
    return r;
  }

  private async heartbeat() {
    try {
      await this.api('heartbeat', {
        gatewayId: this.gatewayId,
        status: this.status,
        channel: this.pairingId
          ? { pairingId: this.pairingId, state: this.session ? 'open' : this.pc ? 'connecting' : 'closed' }
          : null
      });
    } catch (err) {
      this.log.push(`heartbeat failed: ${(err as Error).message}`);
    }
  }

  private async poll() {
    while (!this.stopped) {
      try {
        const r = await this.api<{ events: MailItem[]; cursor: number }>(
          `events?gatewayId=${encodeURIComponent(this.gatewayId)}&after=${this.cursor}`
        );
        for (const e of r.events) {
          // One bad event must not replay the others: the cursor moves on either way.
          await this.onEvent(e).catch((err) => this.log.push(`event ${e.type} failed: ${(err as Error).message}`));
          this.cursor = Math.max(this.cursor, e.seq);
        }
        this.cursor = Math.max(this.cursor, r.cursor);
      } catch {
        if (this.stopped) return;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }

  private async onEvent(e: MailItem) {
    this.log.push(`${e.type} ${JSON.stringify(e.data).slice(0, 100)}`);
    const pairingId = typeof e.data.pairingId === 'string' ? e.data.pairingId : null;
    switch (e.type) {
      case 'pair':
        if (pairingId) await this.connect(pairingId);
        return;
      case 'signal':
        if (pairingId !== this.pairingId || !this.pc || e.data.offerId !== this.offerId) return;
        if (e.data.kind === 'answer' && typeof e.data.sdp === 'string') {
          await this.pc.setRemoteDescription({ type: 'answer', sdp: e.data.sdp });
        } else if (e.data.kind === 'bye') {
          this.teardown();
        }
        return;
      case 'active':
        this.active = pairingId === this.pairingId;
        return;
      case 'ended':
        if (pairingId === this.pairingId) {
          this.active = false;
          this.teardown();
          this.pairingId = null;
        }
        return;
      case 'stopped':
      case 'security':
        this.stopped = true;
        this.halt();
        return;
    }
  }

  private async connect(pairingId: string) {
    this.teardown();
    this.pairingId = pairingId;
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    const offerId = randomId();
    this.offerId = offerId;
    const dc = pc.createDataChannel('dwp/1', { ordered: true });
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = 256 * 1024;
    dc.onopen = () => this.attach(pc, dc, pairingId);
    await pc.setLocalDescription(await pc.createOffer());
    await waitForIce(pc);
    if (pc !== this.pc || !pc.localDescription) return;
    await this.api('signal', { gatewayId: this.gatewayId, pairingId, kind: 'offer', sdp: pc.localDescription.sdp, offerId });
  }

  private attach(pc: RTCPeerConnection, dc: RTCDataChannel, pairingId: string) {
    const session = new WaveSession({
      role: 'gateway',
      pairingId,
      deviceName: this.name,
      localFingerprint: sdpFingerprint(pc.localDescription?.sdp ?? ''),
      remoteFingerprint: sdpFingerprint(pc.remoteDescription?.sdp ?? ''),
      sinkFactory: this.sinks.factory,
      channel: {
        sendText: (t) => dc.send(t),
        sendBinary: (d) => dc.send(d as unknown as ArrayBuffer),
        close: () => dc.close(),
        bufferedAmount: () => dc.bufferedAmount
      },
      onEvent: (ev) => void this.onWave(session, pairingId, ev)
    });
    this.session = session;
    dc.onmessage = (ev) => {
      if (typeof ev.data === 'string') session.receiveText(ev.data);
      else session.receiveBinary(new Uint8Array(ev.data as ArrayBuffer));
    };
    dc.onbufferedamountlow = () => session.notifyBufferLow();
    dc.onclose = () => session.channelClosed();
    void session.start();
  }

  private async onWave(session: WaveSession, pairingId: string, ev: WaveEvent) {
    switch (ev.type) {
      case 'ready':
        this.sas = ev.sas;
        await this.api('confirm', { gatewayId: this.gatewayId, pairingId, cb: ev.channelBinding });
        return;
      case 'transfer':
        this.transfers.set(ev.transfer.tid, { ...ev.transfer });
        return;
      case 'closed':
        this.log.push(`session closed: ${ev.reason}${ev.security ? ' (security)' : ''}`);
        if (session === this.session) this.session = null;
        if (ev.security) await this.api('report', { gatewayId: this.gatewayId, pairingId, kind: 'key_mismatch' }).catch(() => {});
        return;
    }
  }

  /** Sends a file from "the phone" to the browser; resolves with the transfer id. */
  sendFile(name: string, bytes: Uint8Array): Promise<string> {
    if (!this.session) throw new Error('not_connected');
    return this.session.sendFile(memorySource(bytes), name);
  }

  /** What arrived from the browser, with a SHA-256 computed here over the stored bytes. */
  async received(): Promise<{ tid: string; name: string; size: number; sha256: string; state: string }[]> {
    const out = [];
    for (const [tid, bytes] of this.sinks.files) {
      const t = this.transfers.get(tid);
      out.push({ tid, name: t?.name ?? '', size: bytes.length, sha256: toHex(await sha256(bytes)), state: t?.state ?? '' });
    }
    return out;
  }

  /** "Stop" in the app: says goodbye to the server and closes the channel. */
  async stop() {
    await this.api('stop', { gatewayId: this.gatewayId }).catch(() => {});
    this.stopped = true;
    this.halt();
  }

  /** The phone loses its network: no goodbye, the channel drops and the heartbeats stop. */
  cut() {
    this.stopped = true;
    this.halt();
  }

  private halt() {
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    this.abort.abort();
    this.teardown();
  }

  private teardown() {
    this.session = null;
    this.pc?.close();
    this.pc = null;
  }
}

(globalThis as unknown as { DevPhone: typeof DevPhone }).DevPhone = DevPhone;
