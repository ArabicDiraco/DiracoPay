# Implementation

## Code

| Part | Path |
|---|---|
| DWP/1 in TypeScript | `src/lib/wave/` (`crypto`, `protocol`, `session`, `transfer`, `frames`, `policy`, `client`) |
| Server hub, policy, routes | `src/lib/server/gateway/`, `src/routes/api/gateway/[action]`, `src/routes/api/app/gateway/[action]` |
| Web page | `src/routes/gateway/` (pairing, files, devices, Security Center, diagnostics) |
| Bank gate | the dashboard redirects to `/gateway` unless this browser has an active pairing |
| Bank backend | ArabicDiraco API: wireless lockout, security hold, fraud cases, read-only web tokens |
| iOS | Diro `Packages/DiracoKit/Sources/DiracoWave`, `.../DiracoWaveRTC`, `Diro/Bank/WirelessGatewayViewController.swift` |

## Tests

| Where | Command | Covers |
|---|---|---|
| Diraco Pay unit | `pnpm test` | DWP/1 vectors, sessions, replay, bad MACs, transfers, resume, hub states, timeouts, lockout |
| Diraco Pay end to end | `node e2e/wireless-gateway.e2e.mjs` (see below) | pairing, same code, files both ways with SHA-256, reload, phone loss, network loss, waiting phone, lock, block, AUTHENTIC flag |
| Bank backend | `dotnet test` in the ArabicDiraco repository | lockout, hold, fraud case, read-only tokens |
| iOS package | `swift test` in Diro `Packages/DiracoKit` | the same vectors, gateway state machine (19 cases), API client, connectivity |
| iOS app | Diro CI (`.github/workflows/ios.yml`, macOS) | build for the simulator, strings lint, screenshots |

The end-to-end test needs Postgres, the AUTHENTIC API on :5080, a bank API on :5099, Diraco Pay on :3003
and the AUTHENTIC development iPhone tool:

```
SITE=http://localhost:3003 AUTHENTIC_BASE=http://127.0.0.1:5080 AUTHENTIC_LOG=<api log> \
DEV_IPHONE=<authenticatie>/sdk/node/example/dev-iphone.mjs AUTHENTIC_DEV_STATE=<state file> \
node e2e/wireless-gateway.e2e.mjs
```

The phone side in that test is simulated in Node with the same DWP/1 code; WebRTC runs in Chromium.
Leave 2 minutes between runs (pairing rate limit).

## Not verified

- Real iPhone hardware, the Local Network permission prompt and Personal Hotspot.
- The real AUTHENTIC iOS app (a development tool signs approvals instead).
- `DiracoWaveRTC` and the Network.framework checks compile only on macOS (CI); their behaviour on a device
  is untested.
- Throughput: one local measurement (about 5–6 MB/s for a 3 MB PDF including hashing) is not a benchmark.
