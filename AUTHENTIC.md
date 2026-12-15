# AUTHENTIC — How the Tool Works

**AUTHENTIC** (iOS 17+, bundle ID `nl.verificatie.authenticatie`, domain `authic.org`) is the dedicated iOS authenticator and hardware-backed approval app used with **Diraco Pay**, **auth.diraco.com**, and everyday accounts.

It combines three security tools in one calm iPhone app:
1. **One-look Face ID approvals** for website sign-ins, iOS app handoffs, and bank-grade payment confirmations (signed in Apple’s Secure Enclave).
2. **Two-step verification codes (TOTP, RFC 6238)** kept strictly in the local iOS Keychain.
3. **On-device identity verification** (Passport, UAE Emirates ID, European ID card, Residence permit) and **Trusted Devices** control.

The public product overview page lives at **`/authentic`** ([src/routes/authentic/+page.svelte](src/routes/authentic/+page.svelte)), using the screenshots in `static/authentic/`.

---

## 1. How “Log in with AUTHENTIC” Works

AUTHENTIC supports two sign-in channels plus cryptographic **payment approvals**.

### Channel A — Website QR Sign-In (`channel: "qr"`)
1. **Create request**: Your backend calls `POST /v1/login-requests` with `{ channel: "qr", requester: { ip, userAgent, location } }`.
2. **Display QR + serial code**: The API returns a 2-minute one-time link (`https://id.authic.org/{hash}/{id}/{token}/{code}`), a ready-to-render `qrSvg`, and a 6-character serial code such as **`K7Q-4M2`**.
3. **Scan & match**: The user opens AUTHENTIC on their iPhone, scans the QR code, and verifies that the service name, browser/device, location, and `K7Q-4M2` match what is on their computer screen.
4. **Sign with Face ID**: Tapping **Yes, Approve with Face ID** unlocks a hardware ECDSA P-256 key inside the iPhone’s **Secure Enclave** and signs the exact approval payload.
5. **Verify server-side**: Your server polls `GET /v1/login-requests/{id}`, checks `status === "approved"`, and cryptographically verifies the ECDSA signature before creating the user’s session.

### Channel B — Native iOS App Handoff (`channel: "app"`)
1. The iOS app (e.g., Diraco Pay / Diro) asks its backend to create a login request with `{ channel: "app", returnUrl: "diro://authentic/return" }`.
2. `AuthenticLoginButton` opens `authentic://login/{hash}/{id}/{token}/{code}` directly in AUTHENTIC (no QR scan needed on the same phone).
3. After Face ID approval, AUTHENTIC sends the user back to `returnUrl` with `?authentic_request={id}&authentic_status=approved|rejected`.
4. **Important**: Treat the return URL query parameters as a UI hint only — always verify the signed approval on your backend via `GET /v1/login-requests/{id}`.

### Payment Approvals (`transaction`)
Adding `transaction: { amount, currency, recipient }` to `POST /v1/login-requests` turns a login request into a **bank-grade payment approval**:
- AUTHENTIC clearly displays the exact amount, currency, and recipient before Face ID.
- The Secure Enclave signature covers the transaction line verbatim (`transaction=125.50 EUR to NL91...`), preventing tampering in transit.

---

## 2. Link Structure & Expiry

```text
https://id.authic.org/{hash}/{id}/{token}/{code}      # Web QR & camera fallback
authentic://login/{hash}/{id}/{token}/{code}          # Direct iOS app link
```

| Segment | Role |
|---|---|
| `hash` | 16-character `base64url(SHA-256("{id}:{token}:{code}"))` integrity check |
| `id` | Lowercase UUID identifying the login/payment request |
| `token` | 256-bit one-time claim token (the first scan claims the request) |
| `code` | 6-character visual code (`K7Q-4M2`) shown on both screens so the user can compare them |

Every request expires after **2 minutes** and can be approved only **once**.

---

## 3. Cryptographic Verification (`AUTHENTIC-APPROVAL-v1`)

Before opening a session or releasing a payment, the server must verify the approval (handled automatically by `authentic.verifyApproval(state, { id, transaction })` in `sdk/node`):

1. `status === "approved"` and `id` matches the request bound to the visitor’s server session / HttpOnly cookie.
2. `signedPayload` matches the request ID, your `client_id`, `decision=approve`, and (for payments) the exact `amount currency to recipient` string.
3. The ECDSA P-256 / SHA-256 DER `signature` verifies against `result.devicePublicKey`.

Exact signed payload format (`\n`-separated):

```text
AUTHENTIC-APPROVAL-v1
id=<request-id>
client=<client-id>
code=<6-char-code>
challenge=<server-challenge>
transaction=<125.50 EUR to NL91... | none>
decision=approve
```

Each service receives a stable, **pairwise** `result.subject` user ID — different services cannot correlate users by ID.

---

## 4. Two-Step Codes (TOTP), Identity & Security Rules

- **Local-only TOTP (RFC 6238)**: Supports 6–8 digit codes, SHA1/SHA256/SHA512, custom intervals, QR (`otpauth://totp/...`) or manual Base32 setup. Secrets live exclusively in the iOS Keychain on that device (never cloud-synced). Tapping a code copies it and automatically clears the clipboard after **60 seconds**.
- **24-hour new-device payment delay**: Newly paired iPhones can approve **logins** immediately, but **payments** unlock after `Approvals:NewDevicePaymentDelay` (24 hours in production; returns `403 device_too_new` until then). Re-logging in on the same phone rebinds its existing Secure Enclave key without resetting the timer.
- **Instant device revocation**: Removing a device in **Trusted Devices** (or detecting refresh-token theft) immediately disables that device’s signing key.
- **Jailbreak / modified device guard**: Modified iPhones are blocked from approving payments.
- **On-device identity verification**: Supports Passport, UAE Emirates ID, European ID card, and Residence permit. Machine-readable zones (MRZ) are read locally on the iPhone — document images are never stored or uploaded.

---

## 5. Server API & SDKs

Base URL: `https://api.authic.org` (local development: `http://localhost:5080`)  
Auth: HTTP Basic (`client_id:client_secret`)

| Endpoint | Purpose |
|---|---|
| `POST /v1/login-requests` | Create a 2-minute login or payment approval request (`qr` or `app`) |
| `GET /v1/login-requests/{id}` | Poll status (`pending`, `claimed`, `approved`, `rejected`, `expired`) and retrieve the signed `result` |

Companion SDKs in the AUTHENTIC repository:

| Package | Target | What it provides |
|---|---|---|
| `sdk/node` | Backend (`auth.diraco.com`, Diraco Pay) | Create requests, poll status, and run full ECDSA P-256 `verifyApproval()` checks |
| `sdk/web` | Browser (`authentic-login.js`) | Drop-in button, live QR code, serial code display, and 2-minute countdown |
| `sdk/swift/AuthenticLogin` | iOS apps (Diraco Pay / Diro) | Native `AuthenticLoginButton` Swift package with deep-link handoff |
| `sdk/id-authic-org` | Universal link fallback | Tamper-checked static fallback page for standard phone camera scans |

---

## 6. Screens Included in `/authentic`

| File | Screen |
|---|---|
| `static/authentic/screen-01-home.png` | Home overview: security score, protected accounts, quick actions |
| `static/authentic/screen-02-codes.png` | Authenticator TOTP list with live green countdown rings |
| `static/authentic/screen-03-approve.png` | Security Approval prompt with `K7Q-4M2` code and Face ID |
| `static/authentic/screen-04-scan.png` | Unified QR scanner for `otpauth://` setup and AUTHENTIC login codes |
| `static/authentic/screen-05-devices.png` | Trusted Devices list with IP, last activity, and one-tap revoke |
| `static/authentic/screen-06-identity.png` | On-device identity document verification selector |

## Sign-in from the Diro iOS app

The Diro app never holds the AUTHENTIC client secret. It asks this server:

1. `POST /api/app/authentic/start` → `{ handle, requestId, appLink, displayCode, expiresAt }`.
   The app keeps `handle` in memory (it is the proof for step 3) and opens `appLink`
   (`authentic://login/...`) with the AUTHENTIC app.
2. AUTHENTIC returns the iPhone to `diro://authentic/return?authentic_request=…&authentic_status=…`
   (`AUTHENTIC_APP_RETURN_URL`, register it on the `diraco-pay` client). The query is only a hint.
3. `POST /api/app/authentic/finish` with `{ "handle": "…" }`. The server asks AUTHENTIC for the request,
   verifies the signed approval (signature, client, request id, code, no transaction), and returns once:
   `{ status: "approved", token, tokenType: "Bearer", expiresAt, user }`. Other answers:
   `pending`, `claimed`, `rejected`, `expired`.
4. The app sends `Authorization: Bearer <token>` to `/api/app/*` (for example `GET /api/app/me`).
   The token is the same AES-256-GCM sealed session as the cookie, valid 30 days, and is accepted only
   under `/api/app/`, never for pages or form posts.
