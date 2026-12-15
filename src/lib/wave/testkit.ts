/**
 * Test helpers for DWP/1: an in-memory, ordered channel pair with a tap for tampering, memory sinks and
 * sources. Used by the unit tests and the browser "phone" harness; not used by production pages.
 */
import { WaveSession, type WaveEvent, type WaveRole, type WaveSessionOptions } from './session';
import { TransferStore, type ByteSink, type ByteSource, type SinkFactory, type TransferInfo } from './transfer';

export type Tap = (msg: { from: WaveRole; kind: 'text' | 'binary'; data: string | Uint8Array }) =>
  | { kind: 'text' | 'binary'; data: string | Uint8Array }[]
  | null;

export function memorySource(data: Uint8Array): ByteSource {
  return { size: data.length, read: async (offset, length) => data.slice(offset, offset + length) };
}

export function memorySinks(): { factory: SinkFactory; files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  const factory: SinkFactory = async ({ tid }) => {
    const parts: Uint8Array[] = [];
    const sink: ByteSink = {
      write: async (chunk) => {
        parts.push(chunk.slice());
      },
      finish: async () => {
        const total = parts.reduce((n, p) => n + p.length, 0);
        const out = new Uint8Array(total);
        let o = 0;
        for (const p of parts) {
          out.set(p, o);
          o += p.length;
        }
        files.set(tid, out);
        return new Blob([out]);
      },
      discard: async () => {
        parts.length = 0;
      }
    };
    return sink;
  };
  return { factory, files };
}

export interface Pair {
  gateway: WaveSession;
  browser: WaveSession;
  events: { gateway: WaveEvent[]; browser: WaveEvent[] };
  /** Stops delivering messages in both directions (simulates the network dropping). */
  cut(): void;
  transfers(role: WaveRole): Map<string, TransferInfo>;
  waitFor(role: WaveRole, test: (e: WaveEvent) => boolean, timeoutMs?: number): Promise<WaveEvent>;
}

export function connectPair(input: {
  pairingId?: string;
  gatewayFp?: string;
  browserFp?: string;
  /** What each side believes the other's fingerprint is (defaults to the real one). */
  gatewaySeesBrowserFp?: string;
  browserSeesGatewayFp?: string;
  tap?: Tap;
  stores?: { gateway: TransferStore; browser: TransferStore };
  sinks?: { gateway: SinkFactory; browser: SinkFactory };
  options?: Partial<WaveSessionOptions>;
}): Pair {
  const pairingId = input.pairingId ?? 'gp_testpairing01';
  const gatewayFp = input.gatewayFp ?? 'sha-256 AA:BB:CC';
  const browserFp = input.browserFp ?? 'sha-256 11:22:33';
  const events = { gateway: [] as WaveEvent[], browser: [] as WaveEvent[] };
  const listeners = { gateway: [] as Array<(e: WaveEvent) => void>, browser: [] as Array<(e: WaveEvent) => void> };
  let cut = false;
  const sessions = {} as Record<WaveRole, WaveSession>;

  const deliver = (from: WaveRole, kind: 'text' | 'binary', data: string | Uint8Array) => {
    if (cut) return;
    const to: WaveRole = from === 'gateway' ? 'browser' : 'gateway';
    const out = input.tap ? input.tap({ from, kind, data }) : [{ kind, data }];
    for (const m of out ?? []) {
      queueMicrotask(() => {
        if (cut) return;
        if (m.kind === 'text') sessions[to].receiveText(m.data as string);
        else sessions[to].receiveBinary(m.data as Uint8Array);
      });
    }
  };

  const make = (role: WaveRole): WaveSession =>
    new WaveSession({
      role,
      pairingId,
      deviceName: role === 'gateway' ? 'Test iPhone' : 'Test browser',
      localFingerprint: role === 'gateway' ? gatewayFp : browserFp,
      remoteFingerprint:
        role === 'gateway' ? (input.gatewaySeesBrowserFp ?? browserFp) : (input.browserSeesGatewayFp ?? gatewayFp),
      channel: {
        sendText: (t) => deliver(role, 'text', t),
        sendBinary: (d) => deliver(role, 'binary', d),
        close: () => undefined,
        bufferedAmount: () => 0
      },
      sinkFactory: input.sinks?.[role] ?? memorySinks().factory,
      store: input.stores?.[role],
      onEvent: (e) => {
        events[role].push(e);
        for (const l of [...listeners[role]]) l(e);
      },
      ...input.options
    });

  sessions.gateway = make('gateway');
  sessions.browser = make('browser');
  void sessions.gateway.start();
  void sessions.browser.start();

  return {
    gateway: sessions.gateway,
    browser: sessions.browser,
    events,
    cut: () => {
      cut = true;
    },
    transfers: (role) => {
      const map = new Map<string, TransferInfo>();
      for (const e of events[role]) if (e.type === 'transfer') map.set(e.transfer.tid, e.transfer);
      return map;
    },
    waitFor: (role, test, timeoutMs = 5000) =>
      new Promise((resolve, reject) => {
        const found = events[role].find(test);
        if (found) return resolve(found);
        const timer = setTimeout(() => reject(new Error(`timeout waiting on ${role}`)), timeoutMs);
        const listener = (e: WaveEvent) => {
          if (!test(e)) return;
          clearTimeout(timer);
          listeners[role] = listeners[role].filter((l) => l !== listener);
          resolve(e);
        };
        listeners[role].push(listener);
      })
  };
}

/** A fake PDF of the given size with pseudo-random content (deterministic per seed). */
export function fakePdf(size: number, seed = 1): Uint8Array {
  const out = new Uint8Array(size);
  const header = new TextEncoder().encode('%PDF-1.7\n');
  let x = seed * 2654435761;
  for (let i = 0; i < size; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    out[i] = x >>> 24;
  }
  out.set(header.subarray(0, Math.min(header.length, size)));
  return out;
}
