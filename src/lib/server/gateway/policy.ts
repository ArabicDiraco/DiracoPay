/**
 * Wireless Gateway lockout rules (the bank backend applies the same rules to what it stores; this copy
 * serves development servers without a bank backend and the tests):
 *
 * - A failed pairing attempt locks Wireless for 1 hour.
 * - A second failed attempt within 30 days blocks Wireless and puts a security hold on the person:
 *   no money can be sent, also not in the Diro app. The fraud desk is told and contacts the customer.
 *   The hold lasts at least 3 hours and at most 30 days; staff lift it after contact (not before 3 hours).
 */
export const LOCK_MS = 60 * 60 * 1000;
export const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const HOLD_MIN_MS = 3 * 60 * 60 * 1000;
export const HOLD_MAX_MS = 30 * 24 * 60 * 60 * 1000;

export type FailureKind = 'rejected_in_authentic' | 'key_mismatch' | 'not_me';

export type WaveSecurity =
  | { state: 'ok'; failures: number }
  | { state: 'locked'; until: string; failures: number }
  | { state: 'blocked'; caseRef: string; since: string; notBefore: string; endsAt: string };

export interface FailureResult {
  security: WaveSecurity;
  newlyBlocked: boolean;
}

interface PersonRecord {
  failures: { at: number; kind: FailureKind }[];
  hold?: { caseRef: string; since: number; notBefore: number; endsAt: number };
}

function caseReference(now: number): string {
  const d = new Date(now);
  const date = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = new Uint8Array(5);
  globalThis.crypto.getRandomValues(bytes);
  for (const b of bytes) suffix += alphabet[b % alphabet.length];
  return `FC-${date}-${suffix}`;
}

/** The rules over an in-memory record (development and tests only; production keeps them in the bank backend). */
export class MemorySecurityStore {
  private people = new Map<string, PersonRecord>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  private person(userId: string): PersonRecord {
    let p = this.people.get(userId);
    if (!p) {
      p = { failures: [] };
      this.people.set(userId, p);
    }
    return p;
  }

  state(userId: string): WaveSecurity {
    const p = this.person(userId);
    const now = this.now();
    if (p.hold && now < p.hold.endsAt) {
      return {
        state: 'blocked',
        caseRef: p.hold.caseRef,
        since: new Date(p.hold.since).toISOString(),
        notBefore: new Date(p.hold.notBefore).toISOString(),
        endsAt: new Date(p.hold.endsAt).toISOString()
      };
    }
    if (p.hold) {
      // Ended after 30 days: start fresh.
      p.hold = undefined;
      p.failures = [];
    }
    p.failures = p.failures.filter((f) => now - f.at < WINDOW_MS);
    const last = p.failures.at(-1);
    if (last && now < last.at + LOCK_MS) {
      return { state: 'locked', until: new Date(last.at + LOCK_MS).toISOString(), failures: p.failures.length };
    }
    return { state: 'ok', failures: p.failures.length };
  }

  failure(userId: string, kind: FailureKind): FailureResult {
    const before = this.state(userId);
    const p = this.person(userId);
    const now = this.now();
    if (before.state === 'blocked') return { security: before, newlyBlocked: false };
    p.failures.push({ at: now, kind });
    if (p.failures.length >= 2) {
      p.hold = { caseRef: caseReference(now), since: now, notBefore: now + HOLD_MIN_MS, endsAt: now + HOLD_MAX_MS };
      return { security: this.state(userId), newlyBlocked: true };
    }
    return { security: this.state(userId), newlyBlocked: false };
  }

  /** The fraud desk lifts the hold (not before 3 hours). */
  release(userId: string): boolean {
    const p = this.person(userId);
    if (!p.hold || this.now() < p.hold.notBefore) return false;
    p.hold = undefined;
    p.failures = [];
    return true;
  }
}
