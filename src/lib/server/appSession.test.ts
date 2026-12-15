import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getBearerUser, issueAppSessionToken, startSession, SESSION_COOKIE } from './session';

/** The Diro app's bearer token: the sealed AUTHENTIC session, and nothing else. */
describe('app session token', () => {
  const prev = process.env.SESSION_SECRET;
  beforeAll(() => {
    process.env.SESSION_SECRET = 'b'.repeat(48);
  });
  afterAll(() => {
    if (prev === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prev;
  });

  const verified = { subject: 'sub-app-1', email: 'sara@example.com', channel: 'app' as const, deviceName: 'iPhone', approvedAt: new Date().toISOString() };

  it('accepts its own token', () => {
    const { token, expiresAt } = issueAppSessionToken(verified);
    expect(Date.parse(expiresAt)).toBeGreaterThan(Date.now());
    expect(getBearerUser(`Bearer ${token}`)).toMatchObject({ id: 'sub-app-1', loginMethod: 'authentic', authenticChannel: 'app' });
  });

  it('refuses a missing, malformed or changed token', () => {
    const { token } = issueAppSessionToken(verified);
    expect(getBearerUser(null)).toBeNull();
    expect(getBearerUser(token)).toBeNull();
    expect(getBearerUser('Bearer short')).toBeNull();
    const flipped = token.slice(0, -2) + (token.at(-2) === 'A' ? 'B' : 'A') + token.at(-1);
    expect(getBearerUser(`Bearer ${flipped}`)).toBeNull();
  });

  it('refuses a token sealed with another secret', () => {
    const { token } = issueAppSessionToken(verified);
    process.env.SESSION_SECRET = 'c'.repeat(48);
    try {
      expect(getBearerUser(`Bearer ${token}`)).toBeNull();
    } finally {
      process.env.SESSION_SECRET = 'b'.repeat(48);
    }
  });

  it('does not accept a central (auth.diraco.com) session as a bearer token', () => {
    let value = '';
    const cookies = { set: (_n: string, v: string) => (value = v), get: () => value, delete: () => {} } as never;
    startSession(cookies, { id: 'u1', email: 'a@b.c', username: 'a' } as never);
    expect(SESSION_COOKIE).toBe('diraco_pay_session');
    expect(value.length).toBeGreaterThan(40);
    expect(getBearerUser(`Bearer ${value}`)).toBeNull();
  });
});
