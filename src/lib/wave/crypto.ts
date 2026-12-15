/**
 * DWP/1 cryptography on WebCrypto only (browser, Node and tests): P-256 ECDH, HKDF-SHA256, HMAC-SHA256,
 * SHA-256. No custom primitives. Streaming SHA-256 for files uses @noble/hashes (WebCrypto has no
 * incremental digest).
 */
import { sha256 as nobleSha256 } from '@noble/hashes/sha2';
import { canonicalize, type WaveJson } from './canonical';
import { bytesEqual, concatBytes, exactBuffer, fromBase64Url, toBase64Url, utf8 } from './encoding';

const subtle = () => globalThis.crypto.subtle;

export const DWP_LABELS = {
  gatewayToBrowser: 'DWP/1 gateway->browser',
  browserToGateway: 'DWP/1 browser->gateway',
  confirm: 'DWP/1 confirm',
  sas: 'DWP/1 SAS',
  channelBinding: 'DWP/1 channel-binding',
  message: 'DWP1-MSG'
} as const;

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await subtle().digest('SHA-256', exactBuffer(data)));
}

/** Incremental SHA-256 for files: feed chunks, never the whole file at once. */
export function createSha256() {
  return nobleSha256.create();
}

export type HmacKey = CryptoKey;

export async function importHmacKey(raw: Uint8Array): Promise<HmacKey> {
  return subtle().importKey('raw', exactBuffer(raw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function hmac(key: HmacKey, data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await subtle().sign('HMAC', key, exactBuffer(data)));
}

/** Constant-time check of an HMAC-SHA256 tag (WebCrypto verify). */
export async function hmacVerify(key: HmacKey, tag: Uint8Array, data: Uint8Array): Promise<boolean> {
  if (tag.length !== 32) return false;
  return subtle().verify('HMAC', key, exactBuffer(tag), exactBuffer(data));
}

export async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: string, length = 32): Promise<Uint8Array> {
  const key = await subtle().importKey('raw', exactBuffer(ikm), 'HKDF', false, ['deriveBits']);
  const bits = await subtle().deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: exactBuffer(salt), info: exactBuffer(utf8(info)) },
    key,
    length * 8
  );
  return new Uint8Array(bits);
}

export interface EphemeralKey {
  privateKey: CryptoKey;
  /** Uncompressed P-256 point (65 bytes, 0x04 || X || Y). */
  publicRaw: Uint8Array;
}

/** A fresh, non-extractable P-256 ECDH key for one connection. */
export async function generateEphemeralKey(): Promise<EphemeralKey> {
  const pair = (await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])) as CryptoKeyPair;
  const publicRaw = new Uint8Array(await subtle().exportKey('raw', pair.publicKey));
  return { privateKey: pair.privateKey, publicRaw };
}

/** Imports a fixed key from a JWK (test vectors only). */
export async function importEphemeralJwk(jwk: JsonWebKey): Promise<EphemeralKey> {
  const privateKey = await subtle().importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const publicKey = await subtle().importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true },
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
  return { privateKey, publicRaw: new Uint8Array(await subtle().exportKey('raw', publicKey)) };
}

/** ECDH shared secret: the 32-byte X coordinate (same as CryptoKit's SharedSecret). */
export async function ecdh(own: EphemeralKey, peerPublicRaw: Uint8Array): Promise<Uint8Array> {
  if (peerPublicRaw.length !== 65 || peerPublicRaw[0] !== 0x04) throw new Error('bad_public_key');
  if (bytesEqual(peerPublicRaw, own.publicRaw)) throw new Error('reflected_key');
  const peer = await subtle().importKey('raw', exactBuffer(peerPublicRaw), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return new Uint8Array(await subtle().deriveBits({ name: 'ECDH', public: peer }, own.privateKey, 256));
}

export interface HelloSide {
  /** base64url of the 65-byte public key */
  epk: string;
  /** base64url of 16 random bytes */
  nonce: string;
  /** DTLS fingerprint as this side sees it in the SDP, e.g. "sha-256 AB:CD:…" */
  fp: string;
}

/** SHA-256 of the canonical transcript of both hellos and both DTLS fingerprints. */
export async function transcriptHash(pairingId: string, gateway: HelloSide, browser: HelloSide): Promise<Uint8Array> {
  const transcript: WaveJson = {
    v: 1,
    pid: pairingId,
    gw: { epk: gateway.epk, nonce: gateway.nonce, fp: gateway.fp },
    br: { epk: browser.epk, nonce: browser.nonce, fp: browser.fp }
  };
  return sha256(utf8(canonicalize(transcript)));
}

export interface SessionKeys {
  gatewayToBrowser: Uint8Array;
  browserToGateway: Uint8Array;
  confirm: Uint8Array;
  transcript: Uint8Array;
}

export async function deriveSessionKeys(shared: Uint8Array, transcript: Uint8Array): Promise<SessionKeys> {
  const [gatewayToBrowser, browserToGateway, confirm] = await Promise.all([
    hkdf(shared, transcript, DWP_LABELS.gatewayToBrowser),
    hkdf(shared, transcript, DWP_LABELS.browserToGateway),
    hkdf(shared, transcript, DWP_LABELS.confirm)
  ]);
  return { gatewayToBrowser, browserToGateway, confirm, transcript };
}

/** Six-digit code both screens show; equal codes mean both ends hold the same keys. */
export async function shortAuthString(confirmKey: Uint8Array): Promise<string> {
  const tag = await hmac(await importHmacKey(confirmKey), utf8(DWP_LABELS.sas));
  const n = ((tag[0] << 24) >>> 0) + (tag[1] << 16) + (tag[2] << 8) + tag[3];
  return String(n % 1_000_000).padStart(6, '0');
}

/** Value both ends report to the server; the server activates the pairing only if they match. */
export async function channelBinding(confirmKey: Uint8Array): Promise<string> {
  return toBase64Url(await hmac(await importHmacKey(confirmKey), utf8(DWP_LABELS.channelBinding)));
}

/** MAC input for a control message: "DWP1-MSG" 0x00 || UTF-8 JSON. */
export function messageMacInput(json: string): Uint8Array {
  return concatBytes(utf8(DWP_LABELS.message), new Uint8Array([0]), utf8(json));
}

export function decodePublicKey(epk: string): Uint8Array {
  const raw = fromBase64Url(epk);
  if (raw.length !== 65 || raw[0] !== 0x04) throw new Error('bad_public_key');
  return raw;
}

/**
 * The first DTLS fingerprint in an SDP, normalised to "sha-256 AB:CD:…". Every ICE transport in a
 * DWP connection uses the same certificate, so the first line identifies the endpoint.
 */
export function sdpFingerprint(sdp: string): string {
  const match = /^a=fingerprint:([A-Za-z0-9-]+) ([0-9A-Fa-f:]+)\s*$/m.exec(sdp);
  if (!match) throw new Error('no_fingerprint');
  return `${match[1].toLowerCase()} ${match[2].toUpperCase()}`;
}
