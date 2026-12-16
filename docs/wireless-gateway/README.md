# Wireless Gateway (DIRACO WAVE)

The Diro iPhone app is the gateway; the browser on pay.diraco.com is a view-only window onto the bank
through that iPhone. AUTHENTIC is the identity provider; the bank backend stays the authority for money,
permissions and transactions.

| Document | What it covers |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Parts, flow, why WebRTC and not a server on the iPhone |
| [NETWORK-PROTOCOL.md](NETWORK-PROTOCOL.md) | DWP/1: handshake, keys, messages, file frames |
| [SECURITY.md](SECURITY.md) | Threat model, lockout and fraud hold, what is never logged |
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | Where the code is, tests, how to run them |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Settings per server, single-process note |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | What each message means and what to do |
