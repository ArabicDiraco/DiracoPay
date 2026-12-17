# Diraco Pay

Diraco Pay, on **diraco.com** and **diraco.ae**: the Diraco banking app (accounts, card, crypto wallets for USDC, BTC and ETH, send and receive, exchange) and the place to pay DIRACO invoices. SvelteKit, in the Arabic Diraco house style. Everything banking runs on the ArabicDiraco API ([ArabicDiraco/ArabicDiraco](https://github.com/ArabicDiraco/ArabicDiraco), api.diraco.com), **in the sandbox**: no real money or crypto moves.

Platform documents: [ARCHITECTURE.md](ARCHITECTURE.md) · [API_DOCUMENTATION.md](API_DOCUMENTATION.md) · [AUTHENTIC.md](AUTHENTIC.md) · [DEPLOYMENT.md](DEPLOYMENT.md) · [SECURITY.md](SECURITY.md) · [COMPLIANCE_REQUIREMENTS.md](COMPLIANCE_REQUIREMENTS.md) · [ROADMAP.md](ROADMAP.md) · [open-source evaluation](docs/integrations/OSS_EVALUATION.md)

## Pages

| Address | Page | File |
|---|---|---|
| `/` | Home: hero with phone mock-up, what you can pay with, guides slider (newest blog posts), three columns, two picture-and-text sections | `src/routes/+page.svelte` |
| `/app` | Get the App: install Diraco Pay on the home screen (web app, `static/manifest.webmanifest`); linked from the navbar on phones and from the footer | `src/routes/app/+page.svelte` |
| `/authentic` | AUTHENTIC: dedicated iOS authenticator & Face ID Secure Enclave approval guide, 6 app screens, security architecture, and SDK overview (see [AUTHENTIC.md](AUTHENTIC.md)) | `src/routes/authentic/+page.svelte` |
| `/pay` | How paying works, with a screenshot of the app and Get the App. (The old web form is still at this address for direct POSTs and `/pay/review`.) | `src/routes/pay/` |
| `/pay/review` | Step 2: check the details, confirm or change | `src/routes/pay/review/` |
| `/payments/{id}` | Step 3: receipt (printable) | `src/routes/payments/[id]/` |
| `/payments` | How My payments works, with a screenshot of the app | `src/routes/payments/` |
| `/blog`, `/blog/{slug}` | Blog: posts written in the admin panel (see below) | `src/routes/blog/`, `src/lib/server/blog.ts` |
| `/dashboard` | After sign-in. **Personal**: in the Diro app's style, a blue header with the available balance of the chosen account, Quick actions, this month's statement and the card, Recent activity and Statements (monthly CSV downloads) as tabs, and the list of accounts and wallets. **Business**: sales today, 7 days and month, sales per day, Get paid, latest sales, payments waiting for approval (decided in the Diro app), balances. Before there is a banking customer: a note that accounts are opened in the Diro app; while it's checked: a waiting message | `src/routes/dashboard/`, `src/lib/components/bank/PersonalOverview.svelte`, `src/routes/dashboard/statement/`, `BusinessHome.svelte` |
| `/dashboard/switch` | Personal / Business switch (POST); the choice is kept in a cookie and checked against the payer's memberships | `src/routes/dashboard/switch/` |
| `/dashboard/business` | Says that business accounts are opened in the Diro app (checked by the team first: KYB) | `src/routes/dashboard/business/` |
| `/dashboard/get-paid` | Business: the payment links and QR codes made in the Diro app; copy, share, print the QR | `src/routes/dashboard/get-paid/` |
| `/dashboard/sales` | Business: totals, sales per day, every payment, filter per link; refunds are made in the Diro app (refunded sales leave the totals) | `src/routes/dashboard/sales/` |
| `/dashboard/team` | Business: people and roles (owner, admin, approver, initiator, viewer) and the second-approval amount, to look at; changed in the Diro app | `src/routes/dashboard/team/` |
| `/l/{code}` | Redirects to the checkout on Diraco Diro (`DIRO_URL`, repository ArabicDiraco/DiracoDiro), so links printed earlier keep working | `src/routes/l/[code]/` |
| `/dashboard/accounts` | Accounts and wallets with their balances; new ones are opened in the Diro app | `src/routes/dashboard/accounts/` |
| `/dashboard/send` | Payments: what was sent, exchanged or withdrawn, and the saved recipients; sending is done in the Diro app | `src/routes/dashboard/send/` |
| `/dashboard/receive` | Account details: account number, or the wallet's address per network with Copy | `src/routes/dashboard/receive/` |
| `/dashboard/card` | The card and its settings, to look at; ordering, locking and limits are done in the Diro app | `src/routes/dashboard/card/` |
| `/dashboard/activity` | Banking activity: a table on desktop, by day on phones; filter per account, page by page | `src/routes/dashboard/activity/` |
| `/dashboard/receipts` | Invoices: every DIRACO invoice receipt as a slip | `src/routes/dashboard/receipts/` |
| `/dashboard/profile` | Account details, account settings, sign out | `src/routes/dashboard/profile/` |
| `/help` | Questions and answers, contact. `/help#q2` opens question 2 | `src/routes/help/+page.svelte` (questions in `src/lib/help.ts`) |
| `/search?q=…` | Results of the navbar search bar: your receipts (by receipt or invoice number, name, note), Help answers and pages | `src/routes/search/`, `src/lib/search.ts` |

Shared parts: header (logo only, menu, SmartSearch from the main site, person icon with My payments and Help), footer, step indicator and test-mode notice in `src/lib/components/`. Styles in `src/app.css` (same tokens as `apps/web/src/app.css`). Checks on the form fields in `src/lib/payment.ts`.

## Logos

From the brand kit (`ArabicDiraco.kitpack`): navbar logo `static/brand/arabic-diraco-logo.svg` (kit `logo/svg`), person icon `static/icons/user.png` (the blue icon of the main site, `apps/web/static/icons/user.png`), app icon, favicons and home-screen icon from the logo mark (kit `icon/svg/arabic-diraco-mark.svg`).

## Sign-in (auth.diraco.com)

The person icon in the navbar signs in at the central DIRACO auth platform, the same flow as `apps/diraco` (`@prysel/sso`, authorization code with PKCE): `/login` → `/auth/login` → auth.diraco.com → `/auth/callback` → back to the same page. Signed in, the icon opens a menu with the name and email, My payments, Help, Account settings (on auth.diraco.com) and Sign out (also signs out centrally). The Pay form fills in name and email. The session is an encrypted HttpOnly cookie (`diraco_pay_session`); no passwords or tokens are kept.

Needs, server-side only (see `.env.example`): `AUTH_BASE_URL`, `AUTH_APP_ID` (`diraco-pay`), `AUTH_CLIENT_SECRET`, `SESSION_SECRET` (32+ characters), and `PUBLIC_SITE_URL=https://pay.diraco.com`. Register the app once in the auth repo with callback `https://pay.diraco.com/auth/callback`. Without these, the icon shows "Sign-in is unavailable".

## Blog (written in the admin panel)

Write a post in the admin panel under **News** and give it the tag **`diraco-pay`**. Diraco Pay reads published posts from the public news API (the same one diraco.com uses): `GET /api/v1/news?tag=diraco-pay` and `GET /api/v1/news/{slug}`. Set `ARABICDIRACO_API_URL` to that API. No key is needed. When the API cannot be reached, the blog shows "No posts yet" and the home page shows the built-in guides.

## Managing the site: the ArabicDiraco admin

Diraco Pay has no admin of its own any more. Staff manage it in the ArabicDiraco admin (admin.arabicdiraco.com), section **Diraco Pay**: DIRO overview, providers, payments, disputes and webhooks, merchant API keys, ledger and payouts, the authenticator, **Live Chat** and **Website texts** (languages and every text on this site). `/admin` on this website redirects there (`ADMIN_URL`).

- **Website texts:** the fields and the English/Arabic defaults stay in `src/lib/siteContent.ts`. At start the site registers them with the API (`PUT /api/v1/sites/diraco-pay/texts/catalogue`, with `DIRACO_PAY_API_KEY`) and then reads the editors' texts every minute (`GET /api/v1/sites/diraco-pay/texts`). Without the API it shows the built-in texts.
- **Live Chat:** apps and the iOS SDK keep using `https://diraco.com/api/v1/live-chat/...`; this site passes those requests and the live stream through to the API, where the chats are stored.

## Backend: the ArabicDiraco API

There is one backend for everything: the ArabicDiraco API (.NET), repository [ArabicDiraco/ArabicDiraco](https://github.com/ArabicDiraco/ArabicDiraco), on api.diraco.com. It holds banking, DIRO, the Diraco Pay receipts, Live Chat and this website's texts. The site talks to it server-side only (`src/lib/server/store.ts`, `bank.ts`, `siteContent.ts`):

| Setting (site `.env`) | Effect |
|---|---|
| `DIRACO_PAY_API_KEY` empty | The site works on its own: receipts are kept only in a cookie on the payer's browser |
| `DIRACO_PAY_API_KEY` + `DIRACO_PAY_API_URL` set | Confirming records the receipt in the backend (`POST /api/v1/diraco-pay/receipts`, same draft = same receipt). A signed-in payer sees every receipt of their DIRACO account on any device (My payments, dashboard, search); signed out, only the receipts on this browser |

Use the same key in the API as `DiracoPay__ServiceKey`. If the backend can't be reached, confirming shows an error (nothing is paid) and lists fall back to this browser's receipts.

## Banking (sandbox)

The banking pages call the backend's banking API (`/api/v1/banking/...`) from the site's server only (`src/lib/server/bank.ts`). The browser never sees the service key or a banking token.

- **Sign-in link:** with the service key, the site exchanges the payer's auth.diraco.com id for a short-lived banking token (`POST /api/v1/diraco-pay/session`). The first time, the backend creates a plain customer user for that payer and remembers the link; a staff account is never used.
- **Opening an account:** the payer fills in name, date of birth, country and main currency. The customer stays *being checked* until an officer verifies it in the admin banking console (sandbox KYC).
- **Crypto (banking sandbox):** USDC (Ethereum, Solana), BTC (Bitcoin), ETH (Ethereum) held in the Diraco account. Separate from the self-custodial wallet below. Receive addresses are made up for the sandbox; sends are checked for the address format, add a network fee and confirm at once. Exchange prices are sandbox prices.
- **Business:** a payer can open a business account next to their personal one and switch between them. Business customers get paid with payment links and QR codes: the backend posts each payment (minus 1.5% for card, 1% for crypto) to the business account; customers pay on Diraco Diro, the separate checkout site (`{DIRO_URL}/l/{code}`), which reads and pays the link through the service key (`/api/v1/diraco-pay/links/...`). Diro uses the same `DIRACO_PAY_API_KEY`. Sandbox only: no card details are asked for and no crypto moves.
- Without `DIRACO_PAY_API_KEY` the banking pages say banking isn't connected; invoices still work.

## The website only shows; changes are made in the Diro app

The Diro iOS app is the bank. The website reads the same banking backend, but only to look: balances, accounts, activity, statements, the card, payments, and for business accounts sales, links, team and online payments. Sending money, exchanging, crypto withdrawals, card settings, opening accounts, payment links, refunds, team changes, API keys and webhooks are done in the Diro app, so a stolen browser session can't move money.

This is enforced twice: `src/lib/server/bank.ts` only makes GET calls, and the backend issues the website a token with `dp_access=read` (`POST /api/v1/diraco-pay/session` without `access`, or with `access: "read"`), for which every other method answers `403 read_only`. Only the Diro app's broker asks for `access: "full"`.

**Dashboard → Wallet** shows the crypto wallets of the Diraco account. The earlier self-custodial browser wallet (`src/lib/wallet/`, [WALLET.md](WALLET.md)) is no longer on that page.

## Integrations (self-hosted, optional)

| Service | What it does here | Switch |
|---|---|---|
| [Hyperswitch](https://github.com/juspay/hyperswitch) (Apache-2.0) | Card payments on payment links go through it (sandbox key and test processor only), with refunds and signed webhooks. A payment is booked only when Hyperswitch reports it succeeded | `Banking__Hyperswitch__*` on the backend |
| [Formance Ledger](https://github.com/formancehq/ledger) v2 (MIT) | A second double-entry ledger: every transaction is copied there and the balances are compared | `Banking__Formance__*`, `docker compose --profile ledger` |

Both run as separate services next to the backend; DIRACO's own ledger stays the book of record. Set-up in [DEPLOYMENT.md](DEPLOYMENT.md), why these and not Mojaloop, TigerBeetle, Fineract or Kill Bill in [docs/integrations/OSS_EVALUATION.md](docs/integrations/OSS_EVALUATION.md).

## Test mode (invoices)

`TEST_MODE` in `src/lib/server/store.ts` is on. Diraco Pay is **not connected to a payment provider yet**: confirming only records a test receipt, no card details are asked for and no money moves. The draft and recent receipts are kept in HttpOnly cookies on the payer's browser; personal details never go into a URL.

To take real payments, the backend must hand the payment to a provider's hosted checkout (so this site never touches card details) and mark the receipt paid from the provider's webhook.

## Run locally

```bash
cp .env.example .env      # fill in the sign-in values; never commit .env
pnpm install
pnpm dev                  # http://localhost:3003
pnpm test
pnpm build && node build  # production server

# API: clone ArabicDiraco/ArabicDiraco and run `docker compose up --build` there (Postgres + API on :5000)
```

The DIRACO sign-in SDK (`@prysel/sso`) is included in `vendor/prysel-sso` (see its `SOURCE.md`), so this repository installs on its own.
