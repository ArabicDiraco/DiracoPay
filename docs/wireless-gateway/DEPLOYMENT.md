# Deployment

## Diraco Pay (Node server)

The gateway needs a long-running Node process (`@sveltejs/adapter-node`): long-polling and the in-memory
hub do not work on serverless functions. Run **one** process (or sticky sessions plus a shared store,
which is not built yet). HTTPS is required (WebRTC and `Secure` cookies).

Settings (names only):
- `PUBLIC_SITE_URL`, `SESSION_SECRET`
- `AUTHENTIC_BASE`, `AUTHENTIC_CLIENT_ID`, `AUTHENTIC_CLIENT_SECRET`, `AUTHENTIC_APP_RETURN_URL`
- `DIRACO_PAY_API_URL`, `DIRACO_PAY_API_KEY` (bank backend, also used for lockout and fraud cases)

## Bank backend

- `DiracoPay__ServiceKey`, `Jwt__Secret` (override the default in `appsettings.json`),
  `ConnectionStrings__DefaultConnection`. New tables are created on start (`DatabaseBootstrap`).

## AUTHENTIC

- Client `diraco-pay` with its return URLs; the report/flag endpoint must be reachable from Diraco Pay.

## Diro

- No settings: the app uses `DiracoServices.pay.siteURL` (default `https://pay.diraco.com`).
- `NSLocalNetworkUsageDescription` and `NSBonjourServices` (`_dirowave._tcp`) are in `Info.plist`.
- Dependency: stasel/WebRTC 159.0.0 (binary, BSD 3-Clause); Xcode resolves it through DiracoKit.
