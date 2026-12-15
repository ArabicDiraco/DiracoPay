/**
 * DWP/1 control messages: envelope, MAC, sequence numbers and replay protection.
 * Wire format of a text message: "<base64url HMAC>.<canonical JSON>"; hellos (before keys exist) use "-".
 */
import { canonicalize, isObject, parseCanonical, type WaveJson } from './canonical';
import { hmac, hmacVerify, importHmacKey, messageMacInput, type HmacKey } from './crypto';
import { fromBase64Url, randomId, toBase64Url } from './encoding';

export const DWP_VERSION = 1;

export const WAVE_LIMITS = {
  /** Largest file either side accepts. */
  maxFileBytes: 100 * 1024 * 1024,
  /** Payload bytes per chunk frame (frames stay below 64 KiB, the safe DataChannel message size). */
  chunkBytes: 48 * 1024,
  /** Unacknowledged bytes a sender may have in flight. */
  windowBytes: 4 * 1024 * 1024,
  /** The receiver acknowledges every this many chunks. */
  ackEveryChunks: 16,
  /** RTCDataChannel buffer above which the sender pauses. */
  highWaterBytes: 1024 * 1024,
  pingIntervalMs: 5_000,
  /** Nothing received for this long ends the session. */
  timeoutMs: 15_000,
  /** Allowed difference between the sender's and the receiver's clock. */
  clockSkewMs: 10 * 60 * 1000,
  maxTextBytes: 16 * 1024,
  maxNameLength: 120
} as const;

export const MESSAGE_TYPES = [
  'hello',
  'confirm',
  'ping',
  'pong',
  'status',
  'transfer.offer',
  'transfer.accept',
  'transfer.reject',
  'transfer.ack',
  'transfer.end',
  'transfer.verified',
  'transfer.failed',
  'transfer.cancel',
  'session.end',
  'error'
] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export type Body = { [key: string]: WaveJson | undefined };

export interface Envelope {
  v: number;
  sid: string;
  seq: number;
  id: string;
  type: MessageType;
  ts: number;
  corr: string;
  body: Body;
}

export class ProtocolError extends Error {
  constructor(
    public readonly code:
      | 'malformed'
      | 'bad_mac'
      | 'replay'
      | 'wrong_session'
      | 'expired'
      | 'unknown_type'
      | 'unexpected'
      | 'too_large'
      | 'bad_frame',
    message?: string
  ) {
    super(message ?? code);
    this.name = 'ProtocolError';
  }
}

const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const SID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function envelopeJson(e: Envelope): string {
  return canonicalize({ v: e.v, sid: e.sid, seq: e.seq, id: e.id, type: e.type, ts: e.ts, corr: e.corr, body: e.body });
}

function checkEnvelope(value: WaveJson): Envelope {
  if (!isObject(value)) throw new ProtocolError('malformed');
  const { v, sid, seq, id, type, ts, corr, body } = value;
  const keys = Object.keys(value);
  if (keys.length !== 8) throw new ProtocolError('malformed', 'unexpected fields');
  if (v !== DWP_VERSION) throw new ProtocolError('malformed', 'version');
  if (typeof sid !== 'string' || !SID_PATTERN.test(sid)) throw new ProtocolError('malformed', 'sid');
  if (typeof seq !== 'number' || seq < 0) throw new ProtocolError('malformed', 'seq');
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) throw new ProtocolError('malformed', 'id');
  if (typeof type !== 'string') throw new ProtocolError('malformed', 'type');
  if (!(MESSAGE_TYPES as readonly string[]).includes(type)) throw new ProtocolError('unknown_type', type);
  if (typeof ts !== 'number') throw new ProtocolError('malformed', 'ts');
  if (typeof corr !== 'string' || corr.length > 64) throw new ProtocolError('malformed', 'corr');
  if (!isObject(body)) throw new ProtocolError('malformed', 'body');
  return { v, sid, seq, id, type: type as MessageType, ts, corr, body };
}

/** One direction of a session: its key and the next sequence number. Text and chunk frames share it. */
export class Direction {
  private nextSeq = 1;
  private constructor(
    public readonly key: HmacKey,
    public readonly rawKey: Uint8Array
  ) {}

  static async create(rawKey: Uint8Array): Promise<Direction> {
    return new Direction(await importHmacKey(rawKey), rawKey);
  }

  /** Takes the next sequence number (sender side). */
  take(): number {
    return this.nextSeq++;
  }

  /** Accepts exactly the next sequence number (receiver side); anything else is a replay or a gap. */
  accept(seq: number) {
    if (seq !== this.nextSeq) throw new ProtocolError('replay', `expected ${this.nextSeq}, got ${seq}`);
    this.nextSeq++;
  }

  get expected(): number {
    return this.nextSeq;
  }
}

export interface SealInput {
  sid: string;
  type: MessageType;
  body?: Body;
  corr?: string;
  now?: number;
  /** Fixed message id (test vectors only). */
  id?: string;
}

export async function seal(direction: Direction, input: SealInput): Promise<string> {
  const envelope: Envelope = {
    v: DWP_VERSION,
    sid: input.sid,
    seq: direction.take(),
    id: input.id ?? randomId(),
    type: input.type,
    ts: input.now ?? Date.now(),
    corr: input.corr ?? '',
    body: input.body ?? {}
  };
  const json = envelopeJson(envelope);
  const tag = await hmac(direction.key, messageMacInput(json));
  return `${toBase64Url(tag)}.${json}`;
}

function splitWire(text: string): { mac: string; json: string } {
  if (text.length > WAVE_LIMITS.maxTextBytes) throw new ProtocolError('too_large');
  const dot = text.indexOf('.');
  if (dot <= 0) throw new ProtocolError('malformed', 'no mac');
  return { mac: text.slice(0, dot), json: text.slice(dot + 1) };
}

function parseEnvelope(json: string): Envelope {
  let value: WaveJson;
  try {
    value = parseCanonical(json);
  } catch {
    throw new ProtocolError('malformed', 'not canonical JSON');
  }
  return checkEnvelope(value);
}

function checkClock(envelope: Envelope, now: number) {
  if (Math.abs(envelope.ts - now) > WAVE_LIMITS.clockSkewMs) throw new ProtocolError('expired');
}

/** Verifies the MAC over the exact bytes received, then the session, sequence number and clock. */
export async function open(direction: Direction, sid: string, text: string, now = Date.now()): Promise<Envelope> {
  const { mac, json } = splitWire(text);
  let tag: Uint8Array;
  try {
    tag = fromBase64Url(mac);
  } catch {
    throw new ProtocolError('bad_mac');
  }
  if (!(await hmacVerify(direction.key, tag, messageMacInput(json)))) throw new ProtocolError('bad_mac');
  const envelope = parseEnvelope(json);
  if (envelope.sid !== sid) throw new ProtocolError('wrong_session');
  direction.accept(envelope.seq);
  checkClock(envelope, now);
  if (envelope.type === 'hello') throw new ProtocolError('unexpected', 'hello after keys');
  return envelope;
}

export interface HelloBody {
  role: 'gateway' | 'browser';
  epk: string;
  nonce: string;
  name: string;
}

/** The unauthenticated first message of each side (seq 0). */
export function sealHello(sid: string, body: HelloBody, now = Date.now()): string {
  const envelope: Envelope = {
    v: DWP_VERSION,
    sid,
    seq: 0,
    id: randomId(),
    type: 'hello',
    ts: now,
    corr: '',
    body: { role: body.role, epk: body.epk, nonce: body.nonce, name: body.name.slice(0, 80) }
  };
  return `-.${envelopeJson(envelope)}`;
}

export function openHello(sid: string, text: string, expectedRole: HelloBody['role'], now = Date.now()): HelloBody {
  const { mac, json } = splitWire(text);
  if (mac !== '-') throw new ProtocolError('unexpected', 'hello must be unauthenticated');
  const envelope = parseEnvelope(json);
  if (envelope.type !== 'hello' || envelope.seq !== 0) throw new ProtocolError('unexpected', 'expected hello');
  if (envelope.sid !== sid) throw new ProtocolError('wrong_session');
  checkClock(envelope, now);
  const { role, epk, nonce, name } = envelope.body;
  if (role !== expectedRole) throw new ProtocolError('malformed', 'role');
  if (typeof epk !== 'string' || epk.length !== 87) throw new ProtocolError('malformed', 'epk');
  if (typeof nonce !== 'string' || !ID_PATTERN.test(nonce)) throw new ProtocolError('malformed', 'nonce');
  if (typeof name !== 'string' || name.length > 80) throw new ProtocolError('malformed', 'name');
  return { role, epk, nonce, name };
}
