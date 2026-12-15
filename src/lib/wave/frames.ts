/**
 * DWP/1 binary chunk frames (one RTCDataChannel binary message each):
 *
 *   0   4  magic "DWPC"
 *   4   1  version (1)
 *   5   1  flags (bit 0: last chunk of the file)
 *   6  16  transfer id
 *  22   4  chunk index, unsigned big-endian
 *  26   8  sequence number, unsigned big-endian (shared with text messages of the same direction)
 *  34   4  payload length, unsigned big-endian
 *  38   N  payload
 *  38+N 32 HMAC-SHA256 over bytes 0 … 38+N−1 with the direction's key
 */
import { hmac, hmacVerify } from './crypto';
import { fromBase64Url, toBase64Url } from './encoding';
import { Direction, ProtocolError, WAVE_LIMITS } from './protocol';

export const FRAME_MAGIC = new Uint8Array([0x44, 0x57, 0x50, 0x43]);
export const FRAME_HEADER_BYTES = 38;
export const FRAME_MAC_BYTES = 32;

export interface ChunkFrame {
  tid: string;
  index: number;
  seq: number;
  last: boolean;
  payload: Uint8Array;
}

export async function sealFrame(
  direction: Direction,
  input: { tid: string; index: number; last: boolean; payload: Uint8Array }
): Promise<Uint8Array> {
  const tidBytes = fromBase64Url(input.tid);
  if (tidBytes.length !== 16) throw new ProtocolError('bad_frame', 'tid');
  if (input.payload.length > WAVE_LIMITS.chunkBytes) throw new ProtocolError('too_large');
  const seq = direction.take();
  const frame = new Uint8Array(FRAME_HEADER_BYTES + input.payload.length + FRAME_MAC_BYTES);
  const view = new DataView(frame.buffer);
  frame.set(FRAME_MAGIC, 0);
  frame[4] = 1;
  frame[5] = input.last ? 1 : 0;
  frame.set(tidBytes, 6);
  view.setUint32(22, input.index >>> 0);
  view.setBigUint64(26, BigInt(seq));
  view.setUint32(34, input.payload.length);
  frame.set(input.payload, FRAME_HEADER_BYTES);
  const signed = frame.subarray(0, FRAME_HEADER_BYTES + input.payload.length);
  frame.set(await hmac(direction.key, signed), FRAME_HEADER_BYTES + input.payload.length);
  return frame;
}

export async function openFrame(direction: Direction, data: Uint8Array): Promise<ChunkFrame> {
  if (data.length < FRAME_HEADER_BYTES + FRAME_MAC_BYTES) throw new ProtocolError('bad_frame', 'short');
  for (let i = 0; i < 4; i++) if (data[i] !== FRAME_MAGIC[i]) throw new ProtocolError('bad_frame', 'magic');
  if (data[4] !== 1) throw new ProtocolError('bad_frame', 'version');
  if ((data[5] & ~1) !== 0) throw new ProtocolError('bad_frame', 'flags');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const length = view.getUint32(34);
  if (length > WAVE_LIMITS.chunkBytes || data.length !== FRAME_HEADER_BYTES + length + FRAME_MAC_BYTES) {
    throw new ProtocolError('bad_frame', 'length');
  }
  const signed = data.subarray(0, FRAME_HEADER_BYTES + length);
  const tag = data.subarray(FRAME_HEADER_BYTES + length);
  if (!(await hmacVerify(direction.key, tag, signed))) throw new ProtocolError('bad_mac');
  const seq = view.getBigUint64(26);
  if (seq > BigInt(Number.MAX_SAFE_INTEGER)) throw new ProtocolError('replay');
  direction.accept(Number(seq));
  return {
    tid: toBase64Url(data.subarray(6, 22)),
    index: view.getUint32(22),
    seq: Number(seq),
    last: (data[5] & 1) === 1,
    payload: data.slice(FRAME_HEADER_BYTES, FRAME_HEADER_BYTES + length)
  };
}
