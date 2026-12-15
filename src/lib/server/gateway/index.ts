/**
 * The website's one GatewayHub, wired to the real services:
 * - lockouts, holds and fraud cases live in the bank backend (/api/v1/diraco-pay/wave/*, service key);
 *   without a bank backend (local development) the same rules run in memory;
 * - AUTHENTIC approves pairings and is told to flag an account when Wireless gets blocked;
 * - audit events go to the server log (structured, with the pairing id as correlation id) and to the
 *   bank backend, without tokens, SDP or file contents.
 */
import type { LoginRequestState } from '@authic/login-server';
import {
  authenticBaseUrl,
  authenticClient,
  authenticClientId,
  authenticClientSecret,
  isAuthenticConfigured,
  verifyLoginApproval
} from '$lib/server/authenticAuth';
import { backend } from '$lib/server/store';
import { GatewayHub, type HubDeps } from './hub';
import { MemorySecurityStore, type FailureResult, type WaveSecurity } from './policy';

const TIMEOUT_MS = 8000;
const memorySecurity = new MemorySecurityStore();

async function waveApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const api = backend();
  if (!api) throw new Error('no_backend');
  const res = await fetch(`${api.url}/api/v1/diraco-pay/wave/${path}`, {
    ...init,
    headers: { accept: 'application/json', 'content-type': 'application/json', 'X-Diraco-Pay-Key': api.key },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!res.ok) throw new Error(`wave_api_${res.status}`);
  return (await res.json()) as T;
}

let auditBuffer: Record<string, unknown>[] = [];
let auditTimer: ReturnType<typeof setTimeout> | null = null;

function flushAudit() {
  auditTimer = null;
  const events = auditBuffer;
  auditBuffer = [];
  if (!events.length || !backend()) return;
  void waveApi('audit', { method: 'POST', body: JSON.stringify({ events }) }).catch((err) =>
    console.error('[wave] audit forward failed:', (err as Error).message)
  );
}

export function audit(type: string, data: Record<string, unknown>) {
  const event = { at: new Date().toISOString(), type, ...data };
  console.info(`[wave] ${JSON.stringify(event)}`);
  auditBuffer.push(event);
  if (auditBuffer.length >= 50) flushAudit();
  else auditTimer ??= setTimeout(flushAudit, 3000);
}

export async function securityState(user: { id: string; email?: string | null }): Promise<WaveSecurity> {
  if (!backend()) return memorySecurity.state(user.id);
  return waveApi<WaveSecurity>(`status?centralUserId=${encodeURIComponent(user.id)}`);
}

async function reportToAuthentic(loginRequestId: string, reason: string, reference: string) {
  if (!isAuthenticConfigured()) return;
  const basic = Buffer.from(`${authenticClientId()}:${authenticClientSecret()}`).toString('base64');
  const res = await fetch(`${authenticBaseUrl()}/v1/login-requests/${encodeURIComponent(loginRequestId)}/report`, {
    method: 'POST',
    headers: { authorization: `Basic ${basic}`, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ reason, reference }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!res.ok) console.error(`[wave] AUTHENTIC report failed: ${res.status}`);
}

const deps: HubDeps = {
  now: () => Date.now(),
  security: {
    state: securityState,
    async failure(input): Promise<FailureResult> {
      if (!backend()) return memorySecurity.failure(input.user.id, input.kind);
      return waveApi<FailureResult>('failures', {
        method: 'POST',
        body: JSON.stringify({
          centralUserId: input.user.id,
          email: input.user.email ?? null,
          kind: input.kind,
          pairingId: input.pairingId,
          browser: input.browser.name,
          ip: input.browser.ip
        })
      });
    }
  },
  authentic: {
    get: async (id) => (await authenticClient().getLoginRequest(id)) as unknown as Awaited<ReturnType<HubDeps['authentic']['get']>>,
    verify: (state, pending) =>
      verifyLoginApproval(authenticClient(), state as unknown as LoginRequestState, {
        id: pending.id,
        channel: 'qr',
        returnTo: '/dashboard',
        expiresAt: Date.now() + 60_000,
        code: pending.code
      }),
    report: reportToAuthentic
  },
  audit
};

type HubGlobal = typeof globalThis & { __diracoWaveHub?: GatewayHub; __diracoWaveSweep?: ReturnType<typeof setInterval> };
const g = globalThis as HubGlobal;

export const hub: GatewayHub = (g.__diracoWaveHub ??= new GatewayHub(deps));

if (!g.__diracoWaveSweep) {
  g.__diracoWaveSweep = setInterval(() => hub.sweep(), 5000);
  (g.__diracoWaveSweep as { unref?: () => void }).unref?.();
}

/** Lifts a hold in the development store (the bank backend has its own staff endpoint). */
export function releaseMemoryHold(userId: string): boolean {
  return memorySecurity.release(userId);
}

export { GatewayError, BROWSER_SCOPES, GATEWAY_LIMITS } from './hub';
export type { WaveSecurity } from './policy';
