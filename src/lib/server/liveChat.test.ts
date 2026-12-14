import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ChatRealtimeEvent } from '$lib/liveChat';
import { LiveChatError, LiveChatStore } from '$lib/server/liveChat';

const tempDirs: string[] = [];

function makeTempFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'diraco-live-chat-'));
  tempDirs.push(dir);
  return join(dir, 'live-chat.json');
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('LiveChatStore', () => {
  it('creates, verifies, and revokes SDK keys without storing raw secrets', () => {
    const file = makeTempFile();
    const store = new LiveChatStore(file);
    const { key, secret } = store.createKey('Diraco iOS', 'admin@diraco.com');

    expect(secret.startsWith('dlive_pk_')).toBe(true);
    expect(key.prefix.startsWith('dlive_pk_')).toBe(true);
    expect(store.verifySdkKey(secret).id).toBe(key.id);

    store.revokeKey(key.id);
    expect(() => store.verifySdkKey(secret)).toThrow(LiveChatError);
  });

  it('creates and resumes iOS sessions, isolates conversations, and deduplicates messages', () => {
    const file = makeTempFile();
    const store = new LiveChatStore(file);
    const { secret } = store.createKey('iOS Prod', 'admin@diraco.com');

    const s1 = store.createOrResumeSession(secret, {
      subject: 'Card question',
      customer: { name: 'Omar', email: 'omar@example.com', platform: 'ios', deviceModel: 'iPhone 16' },
      initialMessage: 'Hello from iOS!'
    });
    expect(s1.resumed).toBe(false);
    expect(s1.messages).toHaveLength(1);
    expect(s1.conversation.unreadForAgent).toBe(1);

    // Resume using the same session token
    const resumed = store.createOrResumeSession(secret, {
      sessionToken: s1.sessionToken,
      customer: { appVersion: '2.1.0' }
    });
    expect(resumed.resumed).toBe(true);
    expect(resumed.conversation.id).toBe(s1.conversation.id);
    expect(resumed.conversation.customer.appVersion).toBe('2.1.0');

    // Another session cannot read or post to s1
    const s2 = store.createOrResumeSession(secret, { customer: { name: 'Sara', platform: 'ios' } });
    expect(() => store.sendCustomerMessage(s1.conversation.id, s2.sessionToken, { body: 'Intrusion' })).toThrow(LiveChatError);

    // Deduplicate customer retries via clientMessageId
    const m1 = store.sendCustomerMessage(s1.conversation.id, s1.sessionToken, { body: 'Need help', clientMessageId: 'ios_abc' });
    const m2 = store.sendCustomerMessage(s1.conversation.id, s1.sessionToken, { body: 'Need help', clientMessageId: 'ios_abc' });
    expect(m1.message.id).toBe(m2.message.id);
    expect(store.getMessages(s1.conversation.id, { includeInternal: false })).toHaveLength(2);
  });

  it('hides internal staff notes from customers and broadcasts live SSE events', () => {
    const file = makeTempFile();
    const store = new LiveChatStore(file);
    const { secret } = store.createKey('iOS', 'admin@diraco.com');
    const session = store.createOrResumeSession(secret, { customer: { name: 'Nadia', platform: 'ios' } });

    const customerEvents: ChatRealtimeEvent[] = [];
    const adminEvents: ChatRealtimeEvent[] = [];
    const unsubCustomer = store.subscribeConversation(session.conversation.id, (e) => customerEvents.push(e));
    const unsubAdmin = store.subscribeAdmin((e) => adminEvents.push(e));

    // Internal note: visible to admins ONLY
    store.sendAgentMessage(session.conversation.id, {
      body: 'Checking KYC status internally',
      agentName: 'staff@diraco.com',
      internal: true
    });
    expect(customerEvents).toHaveLength(0);
    expect(adminEvents).toHaveLength(1);
    expect(store.getMessages(session.conversation.id, { includeInternal: false })).toHaveLength(0);
    expect(store.getMessages(session.conversation.id, { includeInternal: true })).toHaveLength(1);

    // Public reply: visible to both
    store.sendAgentMessage(session.conversation.id, {
      body: 'Hi Nadia, how can I help?',
      agentName: 'staff@diraco.com'
    });
    expect(customerEvents).toHaveLength(1);
    expect(adminEvents).toHaveLength(2);
    expect(store.getMessages(session.conversation.id, { includeInternal: false })).toHaveLength(1);

    // Resolve and verify customer message reopens automatically
    store.updateConversation(session.conversation.id, { status: 'resolved' }, 'staff@diraco.com');
    expect(store.getConversation(session.conversation.id).status).toBe('resolved');
    store.sendCustomerMessage(session.conversation.id, session.sessionToken, { body: 'One more thing!' });
    expect(store.getConversation(session.conversation.id).status).toBe('open');

    unsubCustomer();
    unsubAdmin();

    // Persists across reload
    const reloaded = new LiveChatStore(file);
    expect(reloaded.getConversation(session.conversation.id).customer.name).toBe('Nadia');
    expect(reloaded.getMessages(session.conversation.id, { includeInternal: true }).length).toBeGreaterThanOrEqual(3);
  });
});
