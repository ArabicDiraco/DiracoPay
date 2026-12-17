# Architecture

## Parts

1. **Diro iOS app** (`ArabicDiraco/Diro`): `DiracoWave` (protocol, transfers, state machine, checks) and
   `DiracoWaveRTC` (WebRTC data channel). Screen: Profile › Wireless Gateway.
2. **Diraco Pay website** (this repo): `/gateway` page, `src/lib/wave` (DWP/1 in the browser),
   `src/lib/server/gateway` (the hub that relays signalling, enforces the policy and gates the bank pages).
3. **AUTHENTIC** (`ArabicDiraco/authenticatie`): approves the pairing with Face ID; can flag an account.
4. **Bank backend** (ArabicDiraco API, repository ArabicDiraco/ArabicDiraco): wireless lockout, security hold, fraud case, read-only web tokens.

## Flow

1. The person turns on the gateway in Diro. Diro checks Local Network permission, Wi-Fi or Personal
   Hotspot, internet, Diraco Pay, AUTHENTIC and the bank, then registers with `POST /api/app/gateway/start`
   and sends a heartbeat every 5 s. The iPhone shows no QR code.
2. The computer opens `/gateway` and shows a round AUTHENTIC code. The person scans it with AUTHENTIC and
   approves. Diraco Pay verifies the signed approval server-side and checks that the AUTHENTIC subject is
   the same person as the phone's session.
3. The phone creates a WebRTC offer (host candidates only); the hub relays offer and answer. Both sides run
   the DWP/1 handshake over the data channel and show the same six-digit code.
4. The browser sends the channel binding to the server; the server only then starts a **view-only** bank
   session for that browser. Money moves and setting changes stay in the app.
5. Files move directly over the data channel. Nothing is uploaded to Diraco Pay or any cloud.

If AUTHENTIC is approved before the phone is on (the same iPhone scans the code), the pairing waits up to
2 minutes and connects as soon as the gateway starts.

## Why WebRTC and not an HTTP server on the iPhone

A page on `https://pay.diraco.com` cannot load `http://192.168.x.x` (mixed content), and an HTTPS server
on a local IP has no certificate a browser trusts. A self-signed certificate would require bypassing
validation, which the requirements forbid. WebRTC data channels are DTLS-encrypted and allowed from an
HTTPS page; DWP/1 binds its keys to both DTLS fingerprints, and the six-digit code plus the AUTHENTIC
approval authenticate the ends. So there is no listening port on the iPhone.

Consequences:
- The phone's local IP is visible to Diraco Pay in the SDP it relays (needed to connect).
- Same Wi-Fi or Personal Hotspot only; no STUN/TURN, cellular is excluded.
- Some networks (guest Wi-Fi with client isolation) block device-to-device traffic.

## Internet dependency

Banking through the gateway requires all of: local network, internet, Diraco Pay, AUTHENTIC, bank. If any
check fails, or heartbeats stop for 15 s, the server ends the pairing and the bank pages close on the
computer; it must pair again (fresh AUTHENTIC approval, new keys). A local connection alone never opens
the bank.

## iOS limits

iOS suspends apps in the background. Diro stops the gateway when it leaves the screen (with a short
background task to tell the server). Keep Diro open during use and transfers; a permanent background
server is not possible on iOS.

## Hub

The hub lives in the memory of one Diraco Pay server process. Running several processes needs a shared
store (for example Redis or Postgres) for pairings and mailboxes; this is not built yet.
