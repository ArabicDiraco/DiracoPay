import { json, type RequestHandler } from '@sveltejs/kit';
import { authenticClient, checkAuthenticRateLimit, isAuthenticConfigured } from '$lib/server/authenticAuth';
import { secureCookies } from '$lib/server/centralAuth';
import { renderLoginDotCodeSvg } from '$lib/server/dotCodeSvg';
import { audit, hub } from '$lib/server/gateway';
import { GatewayError, GATEWAY_LIMITS, type PairingRecord } from '$lib/server/gateway/hub';
import { body, browserName, clientIp, fail, NO_STORE, PAIR_COOKIE, str } from '$lib/server/gateway/http';
import { endSession, startAuthenticSession } from '$lib/server/session';
import type { VerifiedLogin } from '@authic/login-server';

/**
 * Wireless Gateway API for the browser (cookie diraco_gw binds the browser to its pairing).
 *
 *   POST pair          start: AUTHENTIC QR request; sets the pairing cookie
 *   GET  state         the pairing's state now, and the event cursor
 *   GET  events        ?after=  long-poll (25 s): state changes and the phone's SDP offer
 *   POST signal        { kind: answer|bye, sdp? }
 *   POST confirm       { cb }   DWP channel binding
 *   POST activate      after state "active": starts the bank session for this browser
 *   POST heartbeat     { channel, rttMs }  every 5 s
 *   POST reconnect     after a page reload: asks the phone for a fresh connection
 *   POST report        { kind: key_mismatch }
 *   POST end           { reason: cancelled|signed_out }
 *   POST revoke        { pairingId }  end another of my sessions (Security Center)
 *   POST transfer-log  { direction, mime, size, sha256, state }  audit only, no names or contents
 */
function pairing(cookies: Parameters<RequestHandler>[0]['cookies']): PairingRecord {
  const p = hub.pairingFor(cookies.get(PAIR_COOKIE));
  if (!p) throw new GatewayError(404, 'no_pairing', 'Start pairing again.');
  return p;
}

export const GET: RequestHandler = async (event) => {
  try {
    if (event.params.action === 'state') {
      const p = pairing(event.cookies);
      await hub.advance(p);
      return json({ state: hub.publicState(p), cursor: p.mailbox.cursor }, { headers: NO_STORE });
    }
    if (event.params.action !== 'events') return json({ error: 'not_found' }, { status: 404, headers: NO_STORE });
    const p = pairing(event.cookies);
    const after = Number(event.url.searchParams.get('after') ?? '0') || 0;
    const items = await hub.browserEvents(p, after, event.request.signal);
    return json({ events: items, cursor: items.at(-1)?.seq ?? after, state: hub.publicState(p) }, { headers: NO_STORE });
  } catch (err) {
    return fail(err);
  }
};

export const POST: RequestHandler = async (event) => {
  const { cookies, request } = event;
  try {
    switch (event.params.action) {
      case 'pair': {
        if (!isAuthenticConfigured()) throw new GatewayError(503, 'authentic_not_configured');
        const ip = clientIp(event);
        if (!checkAuthenticRateLimit({ ip, sessionKey: cookies.get(PAIR_COOKIE)?.split('.')[0] })) {
          throw new GatewayError(429, 'rate_limited', 'Too many attempts. Wait a moment.');
        }
        const previous = hub.pairingFor(cookies.get(PAIR_COOKIE));
        if (previous && previous.state !== 'ended') hub.browserEnd(previous, 'cancelled');
        const userAgent = (request.headers.get('user-agent') || '').slice(0, 300);
        const created = await authenticClient().createLoginRequest({ channel: 'qr', requester: { ip, userAgent } });
        const expiresAt = Date.parse(created.expiresAt) || Date.now() + 120_000;
        const { pairing: p, cookie } = hub.createPairing(
          { name: browserName(userAgent), ip, userAgent },
          { id: created.id, code: created.code ?? '', expiresAt }
        );
        cookies.set(PAIR_COOKIE, cookie, {
          path: '/',
          httpOnly: true,
          sameSite: 'strict',
          secure: secureCookies(),
          maxAge: Math.floor(GATEWAY_LIMITS.maxPairingMs / 1000)
        });
        return json(
          {
            ...hub.publicState(p),
            qrSvg: renderLoginDotCodeSvg(created.link) ?? created.qrSvg,
            displayCode: created.displayCode,
            browser: p.browser.name
          },
          { headers: NO_STORE }
        );
      }
      case 'signal': {
        const b = await body(event);
        const kind = b.kind === 'answer' ? 'answer' : b.kind === 'bye' ? 'bye' : null;
        if (!kind) throw new GatewayError(400, 'bad_kind');
        hub.browserSignal(pairing(cookies), { kind, sdp: typeof b.sdp === 'string' ? b.sdp : undefined, offerId: str(b.offerId, 64) });
        return json({ ok: true }, { headers: NO_STORE });
      }
      case 'confirm': {
        const b = await body(event);
        const cb = str(b.cb, 64);
        if (!/^[A-Za-z0-9_-]{43}$/.test(cb)) throw new GatewayError(400, 'bad_binding');
        return json(await hub.browserConfirm(pairing(cookies), cb), { headers: NO_STORE });
      }
      case 'activate': {
        const p = pairing(cookies);
        if (p.state !== 'active' || !p.verified) throw new GatewayError(409, 'not_active');
        if (!event.locals.user || event.locals.user.id !== p.userId) {
          startAuthenticSession(cookies, p.verified as VerifiedLogin);
        }
        return json({ ok: true, redirect: '/dashboard' }, { headers: NO_STORE });
      }
      case 'heartbeat': {
        const b = await body(event);
        const channel = b.channel === 'open' || b.channel === 'closed' || b.channel === 'connecting' ? b.channel : 'closed';
        const state = hub.browserBeat(pairing(cookies), { channel, rttMs: typeof b.rttMs === 'number' ? b.rttMs : undefined });
        return json(state, { headers: NO_STORE });
      }
      case 'reconnect':
        return json(hub.browserReconnect(pairing(cookies), event.locals.user), { headers: NO_STORE });
      case 'report':
        return json(await hub.browserReport(pairing(cookies)), { headers: NO_STORE });
      case 'end': {
        const b = await body(event);
        const p = hub.pairingFor(cookies.get(PAIR_COOKIE));
        const signOut = b.reason === 'signed_out';
        if (p) hub.browserEnd(p, signOut ? 'signed_out' : b.reason === 'network_lost' ? 'network_lost' : 'cancelled');
        cookies.delete(PAIR_COOKIE, { path: '/', secure: secureCookies() });
        if (signOut) endSession(cookies);
        return json({ ok: true }, { headers: NO_STORE });
      }
      case 'revoke': {
        const gate = hub.gate(event.locals.user, cookies.get(PAIR_COOKIE));
        if (!gate.ok || !event.locals.user) throw new GatewayError(403, 'not_paired');
        const b = await body(event);
        hub.revoke(event.locals.user.id, str(b.pairingId, 64));
        return json({ ok: true }, { headers: NO_STORE });
      }
      case 'transfer-log': {
        const gate = hub.gate(event.locals.user, cookies.get(PAIR_COOKIE));
        if (!gate.ok) throw new GatewayError(403, 'not_paired');
        const b = await body(event);
        const sha = str(b.sha256, 64);
        audit('transfer', {
          source: 'browser',
          pairingId: gate.pairing.id,
          userId: gate.pairing.userId,
          direction: b.direction === 'in' ? 'to_browser' : 'to_phone',
          mime: str(b.mime, 40),
          size: typeof b.size === 'number' ? b.size : null,
          sha256: /^[0-9a-f]{64}$/.test(sha) ? sha : null,
          state: str(b.state, 20)
        });
        return json({ ok: true }, { headers: NO_STORE });
      }
      default:
        return json({ error: 'not_found' }, { status: 404, headers: NO_STORE });
    }
  } catch (err) {
    return fail(err);
  }
};
