import { describe, expect, it, vi } from 'vitest';
import type { PayUser } from '$lib/server/authFlow';
import { GatewayHub, GATEWAY_LIMITS, type HubDeps, type LoginState } from './hub';
import { HOLD_MAX_MS, HOLD_MIN_MS, LOCK_MS, MemorySecurityStore } from './policy';

const OK_STATUS = { internet: true, localNetwork: true, backend: true, authentic: true, bank: true };
const user = (id = 'subj-1'): PayUser => ({ id, email: `${id}@example.com`, displayName: id, avatarUrl: null, loginMethod: 'authentic' });

function setup() {
  let t = 1_800_000_000_000;
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  const security = new MemorySecurityStore(clock.now);
  const logins = new Map<string, LoginState>();
  const report = vi.fn(async () => undefined);
  const clear = vi.fn(async () => undefined);
  const deps: HubDeps = {
    now: clock.now,
    security: {
      state: async (u) => security.state(u.id),
      failure: async (input) => security.failure(input.user.id, input.kind)
    },
    authentic: {
      get: async (id) => logins.get(id) ?? { status: 'pending' },
      verify: (state) => {
        if (!state.result?.subject) throw new Error('bad');
        return { subject: state.result.subject, email: state.result.email ?? null };
      },
      report,
      clear
    },
    audit: () => undefined
  };
  const hub = new GatewayHub(deps);
  const browser = { name: 'Chrome on macOS', ip: '192.168.1.20', userAgent: 'test' };
  const pair = (loginId = 'lr-1') => hub.createPairing(browser, { id: loginId, code: 'K7Q4M2', expiresAt: t + 120_000 });
  const approve = (loginId: string, subject = 'subj-1') => logins.set(loginId, { status: 'approved', result: { subject, email: `${subject}@example.com` } });
  return { hub, clock, security, logins, report, clear, pair, approve };
}

async function connect(s: ReturnType<typeof setup>, loginId = 'lr-1') {
  const { gateway } = await s.hub.startGateway(user(), { deviceName: 'Sara’s iPhone', appVersion: '1.0', status: OK_STATUS });
  const { pairing, cookie } = s.pair(loginId);
  s.approve(loginId);
  s.clock.advance(2000);
  await s.hub.advance(pairing);
  return { gateway, pairing, cookie };
}

describe('GatewayHub', () => {
  it('refuses to start without the Local Network permission', async () => {
    const s = setup();
    await expect(s.hub.startGateway(user(), { deviceName: 'x', appVersion: '1', status: { ...OK_STATUS, localNetwork: false } })).rejects.toMatchObject({
      code: 'local_network_off'
    });
  });

  it('pairs after AUTHENTIC approval, relays SDP and opens the gate when both bindings match', async () => {
    const s = setup();
    const { gateway, pairing, cookie } = await connect(s);
    expect(pairing.state).toBe('connecting');
    const pairEvent = gateway.mailbox.since(0).find((m) => m.type === 'pair');
    expect(pairEvent?.data).toMatchObject({ pairingId: pairing.id, attempt: 'new' });

    const sdp = (fp: string) => `v=0\r\na=fingerprint:sha-256 ${fp}\r\n`;
    expect(() => s.hub.gatewaySignal(gateway.id, user(), { pairingId: pairing.id, kind: 'offer', sdp: sdp('AA:BB') })).toThrow(/bad_offer_id/);
    s.hub.gatewaySignal(gateway.id, user(), { pairingId: pairing.id, kind: 'offer', sdp: sdp('AA:BB'), offerId: 'offer-one-0000001' });
    // A second offer (the page reloaded meanwhile) replaces the first: an answer to the first is refused.
    s.hub.gatewaySignal(gateway.id, user(), { pairingId: pairing.id, kind: 'offer', sdp: sdp('AA:BC'), offerId: 'offer-two-0000002' });
    expect(pairing.mailbox.since(0).filter((m) => m.type === 'signal' && m.data.kind === 'offer').map((m) => m.data.offerId)).toEqual([
      'offer-one-0000001',
      'offer-two-0000002'
    ]);
    expect(() => s.hub.browserSignal(pairing, { kind: 'answer', sdp: sdp('CC:DD'), offerId: 'offer-one-0000001' })).toThrow(/stale_offer/);
    expect(() => s.hub.browserSignal(pairing, { kind: 'answer', sdp: sdp('CC:DD') })).toThrow(/stale_offer/);
    s.hub.browserSignal(pairing, { kind: 'answer', sdp: sdp('CC:DD'), offerId: 'offer-two-0000002' });
    const answers = gateway.mailbox.since(0).filter((m) => m.type === 'signal' && m.data.kind === 'answer');
    expect(answers.map((m) => m.data.offerId)).toEqual(['offer-two-0000002']);

    expect(s.hub.gate(user(), cookie).ok).toBe(false);
    const cb = 'x'.repeat(43);
    await s.hub.gatewayConfirm(gateway.id, user(), { pairingId: pairing.id, cb });
    await s.hub.browserConfirm(pairing, cb);
    expect(pairing.state).toBe('active');
    expect(s.hub.gate(user(), cookie).ok).toBe(true);
    expect(s.hub.gate(user('someone-else'), cookie).ok).toBe(false);
    expect(s.hub.gate(user(), `${pairing.id}.wrong-secret`).ok).toBe(false);
    expect(s.hub.overview('subj-1', pairing.id).sessions[0]).toMatchObject({ current: true, state: 'active', fingerprint: expect.any(String) });
  });

  it('waits for the phone when Wireless Gateway is not on yet', async () => {
    const s = setup();
    const { pairing } = s.pair('lr-2');
    s.approve('lr-2');
    s.clock.advance(2000);
    await s.hub.advance(pairing);
    expect(pairing.state).toBe('waiting_gateway');
    const { gateway } = await s.hub.startGateway(user(), { deviceName: 'iPhone', appVersion: '1', status: OK_STATUS });
    expect(pairing.state).toBe('connecting');
    // The "pair" is already in the new gateway's mailbox: the phone reads it from the start (start returns cursor 0).
    expect(gateway.mailbox.since(0).map((m) => m.type)).toEqual(['pair']);
  });

  it('closes the bank when the phone or the browser goes quiet', async () => {
    const s = setup();
    const { gateway, pairing, cookie } = await connect(s);
    await s.hub.gatewayConfirm(gateway.id, user(), { pairingId: pairing.id, cb: 'y'.repeat(43) });
    await s.hub.browserConfirm(pairing, 'y'.repeat(43));
    s.clock.advance(10_000);
    s.hub.browserBeat(pairing, { channel: 'open' });
    expect(s.hub.gate(user(), cookie).ok).toBe(true);
    s.clock.advance(GATEWAY_LIMITS.gatewayStaleMs - 9_000); // phone silent for > 15 s
    const gate = s.hub.gate(user(), cookie);
    expect(gate).toMatchObject({ ok: false, reason: 'phone_offline' });
    expect(s.hub.gateways.size).toBe(0);
  });

  it('lets a reloaded page reconnect within the grace period, and no longer after', async () => {
    const s = setup();
    const { gateway, pairing, cookie } = await connect(s);
    await s.hub.gatewayConfirm(gateway.id, user(), { pairingId: pairing.id, cb: 'z'.repeat(43) });
    await s.hub.browserConfirm(pairing, 'z'.repeat(43));
    s.hub.gatewayBeat(gateway.id, user(), { status: OK_STATUS, channel: { pairingId: pairing.id, state: 'closed' } });
    expect(pairing.state).toBe('reconnecting');
    expect(s.hub.gate(user(), cookie).ok).toBe(true);
    s.hub.browserReconnect(pairing, user());
    await s.hub.gatewayConfirm(gateway.id, user(), { pairingId: pairing.id, cb: 'w'.repeat(43) });
    await s.hub.browserConfirm(pairing, 'w'.repeat(43));
    expect(pairing.state).toBe('active');

    s.hub.gatewayBeat(gateway.id, user(), { status: OK_STATUS, channel: { pairingId: pairing.id, state: 'closed' } });
    s.clock.advance(10_000);
    s.hub.gatewayBeat(gateway.id, user(), { status: OK_STATUS });
    s.hub.browserBeat(pairing, { channel: 'closed' });
    s.clock.advance(GATEWAY_LIMITS.reconnectGraceMs - 9_000);
    s.hub.gatewayBeat(gateway.id, user(), { status: OK_STATUS });
    expect(s.hub.gate(user(), cookie)).toMatchObject({ ok: false, reason: 'connection_lost' });
  });

  it('locks for an hour after a failed attempt and blocks after the second', async () => {
    const s = setup();
    const first = await connect(s, 'lr-a');
    await s.hub.gatewayConfirm(first.gateway.id, user(), { pairingId: first.pairing.id, cb: 'a'.repeat(43) });
    await s.hub.browserConfirm(first.pairing, 'b'.repeat(43));
    expect(first.pairing).toMatchObject({ state: 'ended', endReason: 'key_mismatch' });
    expect(first.pairing.security).toMatchObject({ state: 'locked' });
    await expect(s.hub.startGateway(user(), { deviceName: 'x', appVersion: '1', status: OK_STATUS })).rejects.toMatchObject({ code: 'locked' });

    s.clock.advance(LOCK_MS + 1000);
    const second = await connect(s, 'lr-b');
    await s.hub.gatewayReport(second.gateway.id, user(), { pairingId: second.pairing.id, kind: 'not_me' });
    expect(second.pairing).toMatchObject({ state: 'ended', endReason: 'not_me', security: { state: 'blocked' } });
    expect(s.report).toHaveBeenCalledWith('lr-b', {
      reason: 'wireless_blocked',
      reference: expect.stringMatching(/^FC-\d{8}-[A-Z2-9]{5}$/),
      until: (second.pairing.security as { endsAt: string }).endsAt
    });
    expect(s.hub.gateways.size).toBe(0);
    const clearsBefore = s.clear.mock.calls.length;
    await expect(s.hub.startGateway(user(), { deviceName: 'x', appVersion: '1', status: OK_STATUS })).rejects.toMatchObject({ code: 'blocked' });
    expect(s.clear.mock.calls.length).toBe(clearsBefore);

    // Once the fraud desk has released the person, the next start lifts the AUTHENTIC flag.
    s.clock.advance(HOLD_MIN_MS + 1000);
    expect(s.security.release('subj-1')).toBe(true);
    await s.hub.startGateway(user(), { deviceName: 'x', appVersion: '1', status: OK_STATUS });
    expect(s.clear).toHaveBeenLastCalledWith('subj-1');
  });

  it('counts a decline in AUTHENTIC when AUTHENTIC says who declined', async () => {
    const s = setup();
    const { pairing } = s.pair('lr-r');
    s.logins.set('lr-r', { status: 'rejected', result: null, decidedBy: { subject: 'subj-1' } });
    s.clock.advance(2000);
    await s.hub.advance(pairing);
    expect(pairing).toMatchObject({ state: 'ended', endReason: 'rejected', security: { state: 'locked' } });

    const { pairing: anonymous } = s.pair('lr-n');
    s.logins.set('lr-n', { status: 'rejected', result: null });
    s.clock.advance(2000);
    await s.hub.advance(anonymous);
    expect(anonymous).toMatchObject({ state: 'ended', endReason: 'rejected', security: null });
  });
});

describe('lockout rules', () => {
  it('hold lasts at least 3 hours and at most 30 days', () => {
    let t = 0;
    const store = new MemorySecurityStore(() => t);
    expect(store.failure('u', 'key_mismatch').security.state).toBe('locked');
    t += LOCK_MS;
    expect(store.state('u').state).toBe('ok');
    const blocked = store.failure('u', 'not_me');
    expect(blocked).toMatchObject({ newlyBlocked: true, security: { state: 'blocked' } });
    t += HOLD_MIN_MS - 1;
    expect(store.release('u')).toBe(false);
    t += 1;
    expect(store.release('u')).toBe(true);
    expect(store.state('u')).toEqual({ state: 'ok', failures: 0 });

    store.failure('v', 'key_mismatch');
    store.failure('v', 'key_mismatch');
    t += HOLD_MAX_MS;
    expect(store.state('v')).toEqual({ state: 'ok', failures: 0 });
  });
});
