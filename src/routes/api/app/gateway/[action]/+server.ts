import { json, type RequestHandler } from '@sveltejs/kit';
import { hub } from '$lib/server/gateway';
import { GatewayError } from '$lib/server/gateway/hub';
import { body, bool, fail, NO_STORE, serviceAvailability, str } from '$lib/server/gateway/http';

/**
 * Wireless Gateway API for the Diro app (Authorization: Bearer <app session>).
 *
 *   GET  ping       connectivity probe: the token still works, plus bank and AUTHENTIC reachability
 *   POST start      { deviceName, appVersion, status }                → { gatewayId, cursor, security }
 *   POST heartbeat  { gatewayId, status, channel? }                   every 5 s; 15 s of silence = offline
 *   GET  events     ?gatewayId=&after=                                 long-poll (25 s): pair, signal, active, ended, security
 *   POST signal     { gatewayId, pairingId, kind: offer|bye, sdp?, offerId }   offerId: new per offer (16–64 of A-Z a-z 0-9 _ -)
 *   POST confirm    { gatewayId, pairingId, cb }                       DWP channel binding
 *   POST report     { gatewayId, pairingId, kind: not_me|key_mismatch } counts as a failed attempt
 *   POST stop       { gatewayId }
 */
const unauthorized = () =>
  json({ error: 'unauthorized' }, { status: 401, headers: { ...NO_STORE, 'www-authenticate': 'Bearer' } });

function status(v: unknown) {
  const s = (typeof v === 'object' && v ? v : {}) as Record<string, unknown>;
  return {
    internet: bool(s.internet),
    localNetwork: bool(s.localNetwork),
    backend: bool(s.backend),
    authentic: bool(s.authentic),
    bank: bool(s.bank)
  };
}

export const GET: RequestHandler = async (event) => {
  const user = event.locals.user;
  if (!user) return unauthorized();
  try {
    if (event.params.action === 'ping') {
      return json({ ok: true, now: new Date().toISOString(), ...(await serviceAvailability()) }, { headers: NO_STORE });
    }
    if (event.params.action === 'events') {
      const gatewayId = event.url.searchParams.get('gatewayId') ?? '';
      const after = Number(event.url.searchParams.get('after') ?? '0') || 0;
      const items = await hub.gatewayEvents(gatewayId, user, after, event.request.signal);
      return json({ events: items, cursor: items.at(-1)?.seq ?? after }, { headers: NO_STORE });
    }
    return json({ error: 'not_found' }, { status: 404, headers: NO_STORE });
  } catch (err) {
    return fail(err);
  }
};

export const POST: RequestHandler = async (event) => {
  const user = event.locals.user;
  if (!user) return unauthorized();
  try {
    const b = await body(event);
    const gatewayId = str(b.gatewayId, 64);
    switch (event.params.action) {
      case 'start': {
        const { gateway, security } = await hub.startGateway(user, {
          deviceName: str(b.deviceName, 60),
          appVersion: str(b.appVersion, 20),
          status: status(b.status)
        });
        // A new gateway has a new mailbox, and it may already hold a "pair" for a computer that was approved in
        // AUTHENTIC while the phone was off (the same iPhone scanned the code). The phone reads it from the start.
        return json({ gatewayId: gateway.id, cursor: 0, security, heartbeatMs: 5000 }, { headers: NO_STORE });
      }
      case 'heartbeat': {
        const c = (typeof b.channel === 'object' && b.channel ? b.channel : null) as Record<string, unknown> | null;
        const channelState = c && ['connecting', 'open', 'closed'].includes(String(c.state)) ? (String(c.state) as 'connecting' | 'open' | 'closed') : null;
        const view = hub.gatewayBeat(gatewayId, user, {
          status: status(b.status),
          channel: c && channelState ? { pairingId: str(c.pairingId, 64), state: channelState, rttMs: typeof c.rttMs === 'number' ? c.rttMs : undefined } : undefined
        });
        return json(view, { headers: NO_STORE });
      }
      case 'signal': {
        const kind = b.kind === 'offer' ? 'offer' : b.kind === 'bye' ? 'bye' : null;
        if (!kind) throw new GatewayError(400, 'bad_kind');
        hub.gatewaySignal(gatewayId, user, {
          pairingId: str(b.pairingId, 64),
          kind,
          sdp: typeof b.sdp === 'string' ? b.sdp : undefined,
          offerId: str(b.offerId, 64)
        });
        return json({ ok: true }, { headers: NO_STORE });
      }
      case 'confirm': {
        const cb = str(b.cb, 64);
        if (!/^[A-Za-z0-9_-]{43}$/.test(cb)) throw new GatewayError(400, 'bad_binding');
        return json(await hub.gatewayConfirm(gatewayId, user, { pairingId: str(b.pairingId, 64), cb }), { headers: NO_STORE });
      }
      case 'report': {
        const kind = b.kind === 'not_me' ? 'not_me' : b.kind === 'key_mismatch' ? 'key_mismatch' : null;
        if (!kind) throw new GatewayError(400, 'bad_kind');
        return json(await hub.gatewayReport(gatewayId, user, { pairingId: str(b.pairingId, 64), kind }), { headers: NO_STORE });
      }
      case 'stop':
        hub.stopOwnGateway(gatewayId, user);
        return json({ ok: true }, { headers: NO_STORE });
      default:
        return json({ error: 'not_found' }, { status: 404, headers: NO_STORE });
    }
  } catch (err) {
    return fail(err);
  }
};
