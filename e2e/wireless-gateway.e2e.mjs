#!/usr/bin/env node
/**
 * Wireless Gateway, end to end, against a running development stack:
 *   - Diraco Pay (`pnpm dev`) with AUTHENTIC_* and DIRACO_PAY_API_* set;
 *   - the AUTHENTIC API in Development (it writes e-mail sign-in codes to its log);
 *   - a bank API for the dashboard pages and the /wave security endpoints.
 *
 * Two separate Chromium browsers: a "phone" that runs e2e/dev-phone.ts (the Diro app's gateway
 * role, with WebRTC addresses visible as in a native app) and a "computer" (a normal browser, which
 * hides its addresses behind mDNS names). The computer opens /dashboard, is sent to /gateway, and
 * its dot code is read from the screen and approved with AUTHENTIC's dev-iphone tool, as the
 * AUTHENTIC app would after scanning it.
 *
 *   SITE=http://localhost:3003 AUTHENTIC_BASE=http://127.0.0.1:5080 AUTHENTIC_LOG=/path/to/api.log \
 *   DEV_IPHONE=/path/to/authenticatie/sdk/node/example/dev-iphone.mjs \
 *   AUTHENTIC_DEV_STATE=/tmp/dev-iphone-state.json SHOTS=/tmp/wave-shots node e2e/wireless-gateway.e2e.mjs
 *
 * AUTHENTIC_DEV_STATE keeps the dev iPhone signed in between approvals (as the app stays signed in), so a
 * run asks for one e-mail code instead of one per approval; with it the run also checks that AUTHENTIC
 * flagged the account after the block.
 * Needs `playwright` (with Chromium) where Node can find it. Exits 1 when a check fails.
 */
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeBits, layout } from '@authic/dotcode';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const esbuild = createRequire(require.resolve('vite'))('esbuild');

const here = dirname(fileURLToPath(import.meta.url));
const SITE = (process.env.SITE || 'http://localhost:3003').replace(/\/+$/, '');
const AUTHENTIC_BASE = (process.env.AUTHENTIC_BASE || 'http://127.0.0.1:5080').replace(/\/+$/, '');
const SHOTS = process.env.SHOTS || '';
const DEV_IPHONE = process.env.DEV_IPHONE;
if (!DEV_IPHONE || !process.env.AUTHENTIC_LOG) {
  console.error('Set DEV_IPHONE (authenticatie/sdk/node/example/dev-iphone.mjs) and AUTHENTIC_LOG (the API log).');
  process.exit(2);
}
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const email = `wave-${randomUUID().slice(0, 8)}@example.com`;
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Waits for entry animations (not endless ones such as a pulsing dot) so a screenshot shows the finished page. */
const settle = (page) =>
  page
    .evaluate(() =>
      Promise.race([
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming?.().iterations !== Infinity)
            .map((a) => a.finished.catch(() => undefined))
        ),
        new Promise((r) => setTimeout(r, 3000))
      ])
    )
    .catch(() => undefined);
const shot = async (page, name, opts = {}) => {
  if (!SHOTS) return;
  await settle(page);
  await page.screenshot({ path: join(SHOTS, `${name}.png`), ...opts });
};

/** Approves (or rejects) a request in AUTHENTIC as this test's person, like the AUTHENTIC app. */
function authentic(link, { reject = false } = {}) {
  return new Promise((resolve, fail) =>
    execFile(process.execPath, [DEV_IPHONE, link, '--email', email, ...(reject ? ['--reject'] : [])], { env: process.env, timeout: 60_000 }, (err, out, errOut) =>
      err ? fail(new Error((errOut || err.message).trim())) : resolve(out)
    )
  );
}

/** Reads the dot code on the screen (the dark cells of its SVG) into the AUTHENTIC link it carries. */
function readDotCode(svg) {
  const dark = /<g fill="#1A34C8">(.*?)<\/g>/s.exec(svg)?.[1] ?? '';
  const centers = [...dark.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"\s*\/?>/g)].map((m) => [
    Number(m[1]) + Number(m[3]) / 2,
    Number(m[2]) + Number(m[4]) / 2
  ]);
  const { cells } = layout();
  const bits = new Uint8Array(cells.length);
  cells.forEach(([x, y], i) => {
    bits[i] = centers.some(([cx, cy]) => Math.abs(cx - x) < 0.05 && Math.abs(cy - y) < 0.05) ? 1 : 0;
  });
  const login = decodeBits(bits);
  if (!login) throw new Error('the dot code on screen could not be read');
  return `https://id.authic.org/l/${login.id}/${login.token}/${login.code}`;
}

/** Signs the "phone" in to Diraco Pay the way the Diro app does (AUTHENTIC, channel "app"). */
async function appSession() {
  const start = await (await fetch(`${SITE}/api/app/authentic/start`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
  if (!start.appLink) throw new Error(`app sign-in did not start: ${JSON.stringify(start)}`);
  await authentic(start.appLink);
  for (let i = 0; i < 40; i++) {
    const r = await (
      await fetch(`${SITE}/api/app/authentic/finish`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: start.handle }) })
    ).json();
    if (r.status === 'approved') return r;
    if (!['pending', 'claimed', 'scanned'].includes(r.status)) throw new Error(`app sign-in ended: ${JSON.stringify(r)}`);
    await sleep(500);
  }
  throw new Error('app sign-in timed out');
}

/** Opens /gateway on `page`, reads the code and approves it; resolves once the bank is open. */
async function pair(page, { expectBank = true } = {}) {
  if (!page.url().includes('/gateway') || page.url().includes('reason=')) await page.goto(`${SITE}/gateway`);
  await page.waitForSelector('[data-testid=gw-qr] svg', { timeout: 20_000 });
  const link = readDotCode(await page.locator('[data-testid=gw-qr]').innerHTML());
  await authentic(link);
  const t0 = Date.now();
  if (expectBank) await page.waitForURL(/\/dashboard/, { timeout: 45_000 });
  return Date.now() - t0;
}

const bundle = await esbuild.build({
  entryPoints: [join(here, 'dev-phone.ts')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome120',
  write: false,
  logLevel: 'error'
});
const phoneScript = bundle.outputFiles[0].text;

const noMdns = process.env.WAVE_E2E_NO_MDNS === '1';
const phoneBrowser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
const computerBrowser = await chromium.launch({ args: noMdns ? ['--disable-features=WebRtcHideLocalIpsWithMdns'] : [] });
const exit = async (code) => {
  await phoneBrowser.close().catch(() => {});
  await computerBrowser.close().catch(() => {});
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(code ?? (failed.length ? 1 : 0));
};

let phonePage = null;
try {
  // The phone: signed in to Diraco Pay through AUTHENTIC, Wireless Gateway on.
  const session = await appSession();
  check('Diro app session (AUTHENTIC, channel app)', !!session.token, `subject ${String(session.user?.id).slice(0, 8)}…`);
  const phoneCtx = await phoneBrowser.newContext();
  phonePage = await phoneCtx.newPage();
  phonePage.on('pageerror', (e) => console.log('phone page error:', e.message));
  await phonePage.goto(`${SITE}/manifest.webmanifest`);
  await phonePage.addScriptTag({ content: phoneScript });
  const startPhone = (name = 'Sara’s iPhone') =>
    phonePage.evaluate(
      async ([token, n]) => {
        window.phone = new window.DevPhone(token, n);
        return window.phone.start();
      },
      [session.token, name]
    );
  const started = await startPhone();
  check('Gateway started on the phone', !!started.gatewayId && started.security?.state === 'ok', JSON.stringify(started.security));

  // The computer: the bank is closed until the iPhone is paired.
  const ctx = await computerBrowser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', async (r) => {
    if (r.url().includes('/api/gateway/') && r.status() >= 400 && !r.url().endsWith('/state')) {
      console.log(`  (computer) ${r.request().method()} ${r.url().replace(SITE, '')} → ${r.status()} ${(await r.text().catch(() => '')).slice(0, 160)}`);
    }
  });
  await page.goto(`${SITE}/dashboard`);
  check('Without a paired iPhone the bank sends you to /gateway', page.url().includes('/gateway'), page.url().replace(SITE, ''));
  const post = await ctx.request.post(`${SITE}/dashboard`, { failOnStatusCode: false, maxRedirects: 0 });
  check('…and refuses anything but reading', post.status() === 403, `POST /dashboard → ${post.status()}`);

  await page.waitForSelector('[data-testid=gw-qr] svg', { timeout: 20_000 });
  await shot(page, '01-gateway-code');
  const ms = await pair(page);
  check('Scan + approve in AUTHENTIC → secure channel → bank open', page.url().includes('/dashboard'), `${ms} ms after approval`);

  await page.waitForFunction(() => /Code \d{3} \d{3}/.test(document.querySelector('[data-testid=gateway-bar]')?.textContent ?? ''), null, { timeout: 15_000 });
  const bar = await page.locator('[data-testid=gateway-bar]').innerText();
  const sas = await phonePage.evaluate(() => window.phone.sas);
  check('Same six-digit check code on the phone and the computer', !!sas && bar.replace(/\s/g, '').includes(sas), `phone ${sas}`);
  await shot(page, '02-dashboard-with-gateway');

  // Browser → iPhone.
  await page.click('a[href="/dashboard/files"]');
  await page.waitForSelector('[data-testid=file-input]', { state: 'attached' });
  const upload = Buffer.concat([Buffer.from('%PDF-1.7\n'), randomBytes(3 * 1024 * 1024)]);
  const t1 = Date.now();
  await page.setInputFiles('[data-testid=file-input]', { name: 'Statement November 2026.pdf', mimeType: 'application/pdf', buffer: upload });
  await phonePage.waitForFunction(
    (size) => [...window.phone.transfers.values()].some((t) => t.direction === 'in' && t.size === size && t.state === 'done'),
    upload.length,
    { timeout: 90_000 }
  );
  const onPhone = await phonePage.evaluate(() => window.phone.received());
  check(
    'Computer → iPhone: 3 MB PDF arrives with the same SHA-256',
    onPhone.some((f) => f.size === upload.length && f.sha256 === sha(upload)),
    `${((upload.length / 1024 / 1024) / ((Date.now() - t1) / 1000)).toFixed(1)} MB/s incl. hashing (local machine)`
  );

  // iPhone → browser.
  const csv = Buffer.from(
    'date,description,amount,currency\n' +
      Array.from({ length: 3000 }, (_, i) => `2026-11-${String((i % 28) + 1).padStart(2, '0')},Card payment ${i},-${((i * 7.31) % 500).toFixed(2)},AED`).join('\n')
  );
  const statement = Buffer.concat([Buffer.from('%PDF-1.7\n'), randomBytes(2 * 1024 * 1024 + 4321)]);
  await phonePage.evaluate(async ([a, b]) => {
    const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    await window.phone.sendFile('Transactions November 2026.csv', bytes(a));
    await window.phone.sendFile('Statement October 2026.pdf', bytes(b));
  }, [csv.toString('base64'), statement.toString('base64')]);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=download]').length >= 2, null, { timeout: 90_000 });
  const expected = new Map([
    ['Transactions November 2026.csv', csv],
    ['Statement October 2026.pdf', statement]
  ]);
  for (let i = 0; i < 2; i++) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-testid=download]').nth(i).click()]);
    const name = download.suggestedFilename();
    const data = readFileSync(await download.path());
    check(`iPhone → computer: ${name} downloads with the same SHA-256`, expected.has(name) && sha(data) === sha(expected.get(name)), `${data.length} bytes`);
  }
  await shot(page, '03-files', { fullPage: true });

  await page.click('a[href="/dashboard/security"]');
  await page.waitForSelector('[data-testid=gw-sessions]');
  const sessions = await page.locator('[data-testid=gw-sessions]').innerText();
  check('Security Center lists this browser and its permissions', /This browser/i.test(sessions) && /Never: send money/.test(sessions));
  await shot(page, '04-security', { fullPage: true });

  // A reload keeps the pairing: the page reconnects to the phone with fresh keys.
  await page.reload();
  await page.waitForFunction(() => /Code \d{3} \d{3}/.test(document.querySelector('[data-testid=gateway-bar]')?.textContent ?? ''), null, { timeout: 30_000 });
  const sas2 = await phonePage.evaluate(() => window.phone.sas);
  check('After a reload the page reconnects with new keys', page.url().includes('/dashboard') && sas2 !== sas, `new code ${sas2}`);

  // The phone loses its network: no goodbye, no heartbeats.
  const t2 = Date.now();
  await phonePage.evaluate(() => window.phone.cut());
  await page.waitForURL(/\/gateway\?reason=/, { timeout: 60_000 });
  const reason = new URL(page.url()).searchParams.get('reason');
  check('Phone gone → the bank closes on the computer', ['connection_lost', 'phone_offline'].includes(reason), `${reason} after ${Math.round((Date.now() - t2) / 1000)} s`);
  await shot(page, '05-phone-gone');
  await page.goto(`${SITE}/dashboard`);
  check('…and stays closed', page.url().includes('/gateway'));

  // The same iPhone scans the computer's code with AUTHENTIC while Diro is in the background (gateway off), then
  // opens Diro and turns the gateway on: the approved computer is waiting for it and connects.
  await page.goto(`${SITE}/gateway`);
  await page.waitForSelector('[data-testid=gw-qr] svg', { timeout: 20_000 });
  await authentic(readDotCode(await page.locator('[data-testid=gw-qr]').innerHTML()));
  const waiting = await page.waitForSelector('[data-testid=gw-waiting]', { timeout: 20_000 }).then(() => true).catch(() => false);
  check('Approved in AUTHENTIC before the phone is on → the computer waits for it', waiting);
  if (waiting) await shot(page, '05b-waiting-for-phone');
  await sleep(1500);
  await startPhone();
  const picked = await page.waitForURL(/\/dashboard/, { timeout: 45_000 }).then(() => true).catch(() => false);
  check('…the phone turns on and the waiting computer connects', picked, page.url().replace(SITE, ''));

  // The computer loses its network: the bank is hidden at once, and afterwards you pair again.
  await startPhone();
  await pair(page);
  await page.waitForFunction(() => /Code \d{3} \d{3}/.test(document.querySelector('[data-testid=gateway-bar]')?.textContent ?? ''), null, { timeout: 15_000 });
  await ctx.setOffline(true);
  await page.waitForSelector('[data-testid=gw-offline-screen]', { timeout: 10_000 });
  check('Computer offline → “Your network isn’t working”, bank hidden', true);
  await shot(page, '06-network-down');
  await sleep(3000);
  await ctx.setOffline(false);
  await page.waitForURL(/\/gateway\?reason=network_lost/, { timeout: 30_000 });
  check('Network back → nothing resumes; connect again', true, 'reason=network_lost');
  await page.goto(`${SITE}/dashboard`);
  check('…the old pairing no longer opens the bank', page.url().includes('/gateway'));

  // “This wasn’t me” on the phone: counts as a failed attempt and locks Wireless for an hour.
  await page.goto(`${SITE}/gateway`);
  await pair(page);
  const pairingId = await phonePage.evaluate(() => window.phone.pairingId);
  const report = await phonePage.evaluate(
    async ([gatewayId, pid, token]) =>
      (
        await fetch('/api/app/gateway/report', {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ gatewayId, pairingId: pid, kind: 'not_me' })
        })
      ).json(),
    [await phonePage.evaluate(() => window.phone.gatewayId), pairingId, session.token]
  );
  await page.waitForURL(/\/gateway\?reason=not_me/, { timeout: 20_000 });
  check('“This wasn’t me” disconnects the computer and locks Wireless', report.security?.state === 'locked', JSON.stringify(report.security));
  await page.goto(`${SITE}/gateway`);
  await pair(page, { expectBank: false });
  await page.waitForSelector('[data-testid=gw-locked]', { timeout: 20_000 });
  check('While locked, a new pairing is refused after the scan', page.url().includes('/gateway'));
  await shot(page, '07-locked');

  // A second failed attempt (declined in AUTHENTIC) blocks Wireless and opens a fraud case.
  const ctx2 = await computerBrowser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  const page2 = await ctx2.newPage();
  await page2.goto(`${SITE}/gateway`);
  await page2.waitForSelector('[data-testid=gw-qr] svg', { timeout: 20_000 });
  await authentic(readDotCode(await page2.locator('[data-testid=gw-qr]').innerHTML()), { reject: true });
  const blocked = await page2.waitForSelector('[data-testid=gw-blocked]', { timeout: 20_000 }).then(() => true).catch(() => false);
  check('Declined in AUTHENTIC (2nd failure) → Wireless blocked, fraud case', blocked, blocked ? (await page2.locator('[data-testid=gw-blocked]').innerText()).match(/FC-\d{8}-[A-Z0-9]{5}/)?.[0] : 'needs AUTHENTIC to say who declined');
  if (blocked) await shot(page2, '08-blocked');
  const restart = await phonePage.evaluate(async (token) => {
    const r = await fetch('/api/app/gateway/start', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ deviceName: 'x', appVersion: 'dev', status: {} }) });
    return { status: r.status, body: await r.json() };
  }, session.token);
  if (blocked) check('…and the phone cannot turn Wireless Gateway on', restart.status === 423 && restart.body.error === 'blocked', `${restart.status} ${restart.body.error}`);
  if (blocked && process.env.AUTHENTIC_DEV_STATE) {
    // The AUTHENTIC account is flagged too: the dev iPhone's own session lists Diraco Pay's flag.
    const state = JSON.parse(readFileSync(process.env.AUTHENTIC_DEV_STATE, 'utf8'));
    const me = await fetch(`${AUTHENTIC_BASE}/v1/me`, { headers: { authorization: `Bearer ${state[email]?.accessToken}` } }).then((r) => r.json());
    const flag = (me.flags ?? []).find((f) => f.reason === 'wireless_blocked');
    check('…and AUTHENTIC has flagged the account (payments paused, ends within 30 days)', !!flag && Date.parse(flag.until) <= Date.now() + 30 * 86_400_000 + 60_000, flag ? `${flag.clientName} until ${flag.until}` : JSON.stringify(me).slice(0, 160));
  }

  // Phone-sized screen.
  const mobile = await computerBrowser.newContext({ ...devices['iPhone 13'] });
  const m = await mobile.newPage();
  await m.goto(`${SITE}/gateway`);
  await m.waitForSelector('[data-testid=gw-qr] svg', { timeout: 20_000 }).catch(() => {});
  await shot(m, '09-gateway-phone-size');

  check('No script errors on the computer', errors.length === 0, errors.slice(0, 3).join(' | '));
  await exit();
} catch (err) {
  console.error(err.message.split('\n')[0]);
  const phoneLog = await phonePage?.evaluate(() => window.phone?.log ?? []).catch(() => []);
  if (phoneLog?.length) console.log(`  phone log:\n    ${phoneLog.slice(-12).join('\n    ')}`);
  for (const ctx of computerBrowser.contexts()) for (const p of ctx.pages()) console.log(`  page ${p.url().replace(SITE, '')}: ${(await p.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)}`);
  check('Run finished', false, err.message);
  await exit(1);
}
