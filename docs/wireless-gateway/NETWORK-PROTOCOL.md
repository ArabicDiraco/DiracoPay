# DWP/1 (Diraco Wave Protocol, version 1)

Reference implementations: `src/lib/wave` (TypeScript) and `Packages/DiracoKit/Sources/DiracoWave`
(Swift). Both pass the same test vectors (`dwp1-vectors.json`).

## Transport

- WebRTC data channel `dwp/1`, ordered, reliable. ICE servers: none (host candidates only); the phone
  sets `candidateNetworkPolicy = lowCost` so cellular is not used.
- The phone is the offerer. Non-trickle ICE, gathering capped at 3 s; an offer without an
  `a=candidate:` line is not sent. Each offer has an `offerId`; an answer to an older offer is ignored.
- Signalling goes through Diraco Pay (`/api/app/gateway/*` for the phone, `/api/gateway/*` for the
  browser), authenticated by the app session and the pairing cookie.

## Handshake

1. Each side makes a fresh non-extractable P-256 ECDH key and a nonce, and sends `hello`
   (`epk`, `nonce`, and its own DTLS fingerprint as seen in the SDP).
2. Transcript = SHA-256 of the canonical JSON `{v, pid, gw:{epk,nonce,fp}, br:{epk,nonce,fp}}`.
   A fingerprint that does not match the SDP ends the session (`key_mismatch`, reported to the server).
3. Keys: HKDF-SHA256(shared secret, salt = transcript) with the labels `DWP/1 gateway->browser`,
   `DWP/1 browser->gateway` and `DWP/1 confirm`.
4. Six-digit code = first 4 bytes of HMAC(confirm, `DWP/1 SAS`) mod 1 000 000. Both screens show it.
5. Channel binding `cb` = base64url HMAC(confirm, `DWP/1 channel-binding`) (43 chars). Both sides send
   `confirm`; the browser also posts `cb` to the server, which compares it with the phone's.

## Messages

Text frame: `<base64url HMAC-SHA256>.<canonical JSON>`, the MAC over `DWP1-MSG` + JSON with the
sender's direction key. Envelope keys, exactly: `v, sid, seq, id, type, ts, corr, body`.

- `seq` strictly increases per direction (replay and reordering are refused); `id` is unique.
- `ts` may differ at most 10 minutes from the receiver's clock; it is never used for authorisation.
- Text frames are at most 16 KiB.

Types: `hello, confirm, ping, pong, status, transfer.offer, transfer.accept, transfer.reject,
transfer.ack, transfer.end, transfer.verified, transfer.failed, transfer.cancel, session.end, error`.

Ping every 5 s; nothing received for 15 s ends the session.

## Files

- `transfer.offer` carries name (max 120 chars), MIME type, size and SHA-256. The receiver checks type
  (PDF, PNG, JPEG, HEIC/HEIF, CSV, confirmed by magic bytes), size (≤ 100 MB), quota (500 MB on the
  iPhone) and duplicates (same hash) before `accept`.
- Binary frames `DWPC` + header + up to 48 KiB of data, each authenticated. Ack every 16 chunks; at most
  4 MiB unacknowledged; the sender pauses above 1 MiB of buffered data (backpressure).
- `accept` may name an offset: an interrupted transfer resumes from the last acknowledged chunk.
- After `transfer.end` the receiver hashes the whole file and answers `transfer.verified` only when the
  SHA-256 matches; otherwise `transfer.failed` (`integrity`) and the partial file is deleted.
- Partial files are deleted when the session ends; files are streamed, never held whole in memory.
