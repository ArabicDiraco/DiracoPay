/**
 * Transfer bookkeeping that outlives one DWP connection, so a file can resume after a reconnect: the
 * sender keeps its source and hash, the receiver keeps its partial data, running hash and first bytes.
 */
import type { createSha256 } from './crypto';

export type TransferState =
  | 'hashing'
  | 'queued'
  | 'offered'
  | 'sending'
  | 'receiving'
  | 'verifying'
  | 'done'
  | 'failed'
  | 'rejected'
  | 'cancelled'
  | 'interrupted';

export interface TransferInfo {
  tid: string;
  direction: 'out' | 'in';
  name: string;
  size: number;
  mime: string;
  sha256: string;
  /** Bytes the receiver has confirmed (out) or written (in). */
  bytes: number;
  state: TransferState;
  reason?: string;
  startedAt: number;
  finishedAt?: number;
  /** Average bytes per second over the transfer, once finished. */
  throughput?: number;
}

/** A file to send, read in pieces so large files never sit in memory whole. */
export interface ByteSource {
  readonly size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
}

/** Where received bytes go (OPFS file, memory, or a file on the phone). */
export interface ByteSink {
  write(chunk: Uint8Array): Promise<void>;
  /** Called after the hash and type checks passed. */
  finish(): Promise<Blob | null>;
  discard(): Promise<void>;
}

export type SinkFactory = (meta: { tid: string; name: string; size: number; mime: string }) => Promise<ByteSink>;

type Hasher = ReturnType<typeof createSha256>;

export interface Outgoing {
  info: TransferInfo;
  source: ByteSource;
  /** Next byte to send. */
  offset: number;
}

export interface Incoming {
  info: TransferInfo;
  sink: ByteSink;
  hasher: Hasher;
  head: Uint8Array;
  sinceAck: number;
  result?: Blob | null;
}

const ACTIVE: TransferState[] = ['hashing', 'queued', 'offered', 'sending', 'receiving', 'verifying', 'interrupted'];

export class TransferStore {
  readonly outgoing = new Map<string, Outgoing>();
  readonly incoming = new Map<string, Incoming>();
  /** SHA-256 of files already received, for duplicate detection. */
  readonly receivedHashes = new Set<string>();

  constructor(public readonly quotaBytes = 500 * 1024 * 1024) {}

  /** Bytes taken by received files and partial files. */
  usedBytes(): number {
    let used = 0;
    for (const t of this.incoming.values()) {
      if (t.info.state === 'done' || ACTIVE.includes(t.info.state)) used += t.info.size;
    }
    return used;
  }

  quotaLeft(): number {
    return Math.max(0, this.quotaBytes - this.usedBytes());
  }

  isActive(info: TransferInfo): boolean {
    return ACTIVE.includes(info.state);
  }

  list(): TransferInfo[] {
    return [...this.outgoing.values(), ...this.incoming.values()]
      .map((t) => ({ ...t.info }))
      .sort((a, b) => b.startedAt - a.startedAt);
  }

  /** Marks everything still running as interrupted (connection lost); partial data is kept for resume. */
  interruptAll() {
    for (const t of [...this.outgoing.values(), ...this.incoming.values()]) {
      if (this.isActive(t.info) && t.info.state !== 'hashing') t.info.state = 'interrupted';
    }
  }

  /** Drops partial data that can no longer resume (session ended for good). */
  async discardInterrupted() {
    for (const [tid, t] of this.incoming) {
      if (t.info.state === 'interrupted') {
        await t.sink.discard().catch(() => undefined);
        t.info.state = 'failed';
        t.info.reason = 'interrupted';
        this.incoming.set(tid, t);
      }
    }
    for (const t of this.outgoing.values()) {
      if (t.info.state === 'interrupted') {
        t.info.state = 'failed';
        t.info.reason = 'interrupted';
      }
    }
  }
}
