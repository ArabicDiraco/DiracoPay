# Security

## What protects a session

| Threat | Protection |
|---|---|
| Someone else's computer pairs | AUTHENTIC approval with Face ID; server checks the subject matches the phone's session; six-digit code on both screens; "This wasn't me" |
| Man in the middle on the Wi-Fi or in signalling | DTLS, plus DWP/1 keys bound to both DTLS fingerprints; mismatch ends the session and is reported |
| Replay of messages | MAC per message, strictly increasing `seq`, unique `id`, per-direction keys |
| Replay of a pairing | AUTHENTIC requests are one-time and expire after 2 minutes; pairing cookie bound to one browser |
| Stale access after network loss | Heartbeats every 5 s; 15 s silence ends the pairing; reconnect needs fresh keys; after 20 s a new AUTHENTIC approval |
| Local network alone | The bank pages open only after the server saw the channel binding from both sides and all online checks pass |
| Browser making payments | The browser session is view-only; the bank backend refuses writes from web tokens (403) |
| Malicious files | Allow-list by magic bytes, size and quota limits, SHA-256 check, names sanitised, files stored only in Diro's sandbox (not in backups) |
| DNS rebinding / foreign pages | No listening server on the iPhone to rebind to; browser APIs need the `SameSite=Strict` pairing cookie, phone APIs the app's Bearer token |
| Brute force | Rate limit on pairing starts (12 per IP per 2 minutes) |

The QR code holds only an AUTHENTIC request link: no keys, tokens or bank data. Credentials and tokens
never leave the iPhone. A file permission never grants a banking permission.

## Lockout and fraud hold

- First failed pairing (rejected in AUTHENTIC, code mismatch, "This wasn't me", key mismatch):
  Wireless is locked for 1 hour.
- A second failure within 30 days: Wireless **and sending money in the app** are blocked. A fraud case
  (`FC-YYYYMMDD-XXXXX`) is opened for the fraud desk, and AUTHENTIC flags the account.
- The fraud desk lifts the hold after calling or emailing the customer, never before 3 hours; without
  action it ends after 30 days.
- The fraud desk is notified through the compliance case queue and an in-app notice; there is no email
  sender yet. Sharing a report with authorities is a manual, legal decision outside the software.

## Logging

Audit events record pairing ids, device names, IP, outcome, file type, size and hash. Never: access
tokens, keys, codes, file names or contents, or bank data. Correlation ids link phone, server and browser
events.

## Known limits

- The hub is in memory in one process (see DEPLOYMENT.md).
- The phone's local IP is visible to Diraco Pay in relayed SDP.
- Not yet tested on real iPhone hardware or with a real AUTHENTIC app end to end (see IMPLEMENTATION.md).
