import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type {
  ChatConversation,
  ChatConversationStatus,
  ChatConversationSummary,
  ChatCustomer,
  ChatMessage,
  ChatPlatform,
  ChatRealtimeEvent,
  ChatSdkKey
} from '$lib/liveChat';

/**
 * Server-side Live Chat store and real-time Server-Sent Events (SSE) hub.
 *
 * Security model:
 * - Mobile / iOS apps authenticate session bootstrap with a publishable SDK key (`dlive_pk_...`),
 *   stored only as a SHA-256 hash.
 * - Each conversation issues a per-conversation customer session token (`dlive_st_...`), also
 *   stored only as a SHA-256 hash. Customers can only read/write/stream their own conversation
 *   and never see `internal: true` staff notes.
 * - Admin endpoints are strictly gated by the encrypted HttpOnly staff cookie (`/admin`).
 */

const MAX_BODY_LENGTH = 4000;
const MAX_NAME_LENGTH = 120;
const MAX_SUBJECT_LENGTH = 200;
const MAX_META_ENTRIES = 20;
const MAX_META_VALUE = 200;
const HEARTBEAT_MS = 20_000;

interface StoredSdkKey extends ChatSdkKey {
  hash: string;
}

interface StoredConversation extends ChatConversation {
  sessionTokenHash: string;
  sdkKeyId: string;
}

interface PersistedState {
  version: 1;
  keys: StoredSdkKey[];
  conversations: StoredConversation[];
  messages: Record<string, ChatMessage[]>;
}

export class LiveChatError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'LiveChatError';
  }
}

export interface CreateSessionInput {
  sessionToken?: string;
  subject?: string;
  initialMessage?: string;
  customer?: Partial<ChatCustomer>;
}

export interface CustomerMessageInput {
  body: string;
  clientMessageId?: string;
}

export interface AgentMessageInput {
  body: string;
  agentName: string;
  internal?: boolean;
  clientMessageId?: string;
}

type Subscriber = (event: ChatRealtimeEvent) => void;

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function safeHashEquals(rawSecret: string, storedHexHash: string): boolean {
  const actual = Buffer.from(sha256(rawSecret), 'hex');
  const expected = Buffer.from(storedHexHash, 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(10).toString('hex')}`;
}

function cleanText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function cleanPlatform(value: unknown): ChatPlatform {
  if (value === 'ios' || value === 'android' || value === 'web' || value === 'other') return value;
  return 'ios';
}

function cleanMetadata(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_META_ENTRIES) break;
    const key = cleanText(k, 64);
    const val = cleanText(typeof v === 'string' ? v : String(v ?? ''), MAX_META_VALUE);
    if (key && val) {
      out[key] = val;
      count++;
    }
  }
  return count > 0 ? out : undefined;
}

function normalizeCustomer(input: Partial<ChatCustomer> | undefined, existing?: ChatCustomer): ChatCustomer {
  const name = cleanText(input?.name, MAX_NAME_LENGTH) ?? existing?.name ?? 'Diraco User';
  const mergedMeta =
    input?.metadata !== undefined
      ? { ...(existing?.metadata ?? {}), ...(cleanMetadata(input.metadata) ?? {}) }
      : existing?.metadata;

  return {
    externalUserId: cleanText(input?.externalUserId, 128) ?? existing?.externalUserId,
    name,
    email: cleanText(input?.email, 160) ?? existing?.email,
    locale: cleanText(input?.locale, 24) ?? existing?.locale,
    platform: input?.platform ? cleanPlatform(input.platform) : (existing?.platform ?? 'ios'),
    appVersion: cleanText(input?.appVersion, 40) ?? existing?.appVersion,
    osVersion: cleanText(input?.osVersion, 40) ?? existing?.osVersion,
    deviceModel: cleanText(input?.deviceModel, 80) ?? existing?.deviceModel,
    pushToken: cleanText(input?.pushToken, 256) ?? existing?.pushToken,
    metadata: mergedMeta && Object.keys(mergedMeta).length > 0 ? mergedMeta : undefined
  };
}

function toPublicConversation(c: StoredConversation): ChatConversation {
  const { sessionTokenHash: _h, sdkKeyId: _k, ...pub } = c;
  return { ...pub, customer: { ...pub.customer, metadata: pub.customer.metadata ? { ...pub.customer.metadata } : undefined } };
}

function toPublicKey(k: StoredSdkKey): ChatSdkKey {
  const { hash: _h, ...pub } = k;
  return { ...pub };
}

function previewText(body: string): string {
  const compact = body.replace(/\s+/g, ' ').trim();
  return compact.length > 96 ? compact.slice(0, 95) + '…' : compact;
}

export class LiveChatStore {
  private readonly filePath: string | null;
  private state: PersistedState;
  private adminSubscribers = new Set<Subscriber>();
  private conversationSubscribers = new Map<string, Set<Subscriber>>();

  constructor(filePath: string | null, seedEnvKey?: string) {
    this.filePath = filePath;
    this.state = this.load();
    if (seedEnvKey && seedEnvKey.trim().length >= 16) {
      this.ensureSeedKey(seedEnvKey.trim());
    }
  }

  private load(): PersistedState {
    if (this.filePath && existsSync(this.filePath)) {
      try {
        const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<PersistedState>;
        if (parsed && parsed.version === 1 && Array.isArray(parsed.keys) && Array.isArray(parsed.conversations)) {
          return {
            version: 1,
            keys: parsed.keys,
            conversations: parsed.conversations,
            messages: parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : {}
          };
        }
      } catch {
        // Fall through to clean state if file is unreadable
      }
    }
    return { version: 1, keys: [], conversations: [], messages: {} };
  }

  private save() {
    if (!this.filePath) return;
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    renameSync(tmp, this.filePath);
  }

  private ensureSeedKey(rawKey: string) {
    const existing = this.state.keys.find((k) => safeHashEquals(rawKey, k.hash));
    if (existing) return;
    const now = new Date().toISOString();
    this.state.keys.unshift({
      id: newId('key'),
      name: 'Default iOS SDK key (.env)',
      prefix: rawKey.slice(0, Math.min(16, rawKey.length)) + '…',
      hash: sha256(rawKey),
      createdBy: 'system',
      createdAt: now,
      lastUsedAt: null,
      revokedAt: null
    });
    this.save();
  }

  // ------------------------------------------------------------------ SDK Keys

  listKeys(): ChatSdkKey[] {
    return this.state.keys.map(toPublicKey);
  }

  createKey(name: string, createdBy: string): { key: ChatSdkKey; secret: string } {
    const cleanName = cleanText(name, 80);
    if (!cleanName) throw new LiveChatError(400, 'INVALID_KEY_NAME', 'Give the SDK key a name, e.g. "Diraco iOS Production".');
    const secret = `dlive_pk_${randomBytes(24).toString('hex')}`;
    const stored: StoredSdkKey = {
      id: newId('key'),
      name: cleanName,
      prefix: `${secret.slice(0, 16)}…`,
      hash: sha256(secret),
      createdBy: cleanText(createdBy, 120) ?? 'staff',
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      revokedAt: null
    };
    this.state.keys.unshift(stored);
    this.save();
    return { key: toPublicKey(stored), secret };
  }

  revokeKey(id: string): ChatSdkKey {
    const found = this.state.keys.find((k) => k.id === id);
    if (!found) throw new LiveChatError(404, 'KEY_NOT_FOUND', 'SDK key not found.');
    if (!found.revokedAt) {
      found.revokedAt = new Date().toISOString();
      this.save();
    }
    return toPublicKey(found);
  }

  verifySdkKey(rawKey: string | null | undefined): StoredSdkKey {
    const trimmed = (rawKey ?? '').trim();
    if (!trimmed) throw new LiveChatError(401, 'MISSING_API_KEY', 'Send your SDK key in the X-Diraco-Chat-Key header.');
    const found = this.state.keys.find((k) => !k.revokedAt && safeHashEquals(trimmed, k.hash));
    if (!found) throw new LiveChatError(401, 'INVALID_API_KEY', 'Invalid or revoked Live Chat SDK key.');
    found.lastUsedAt = new Date().toISOString();
    this.save();
    return found;
  }

  // ------------------------------------------------------------------ Sessions & Auth

  verifyCustomerSession(conversationId: string, sessionToken: string | null | undefined): StoredConversation {
    const trimmed = (sessionToken ?? '').trim();
    if (!trimmed) throw new LiveChatError(401, 'MISSING_SESSION', 'Missing chat session token.');
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv || !safeHashEquals(trimmed, conv.sessionTokenHash)) {
      throw new LiveChatError(401, 'INVALID_SESSION', 'Invalid chat session token for this conversation.');
    }
    return conv;
  }

  createOrResumeSession(
    rawSdkKey: string | null | undefined,
    input: CreateSessionInput
  ): { sessionToken: string; conversation: ChatConversation; messages: ChatMessage[]; resumed: boolean } {
    const sdkKey = this.verifySdkKey(rawSdkKey);

    // 1. Resume existing session if a valid sessionToken was supplied
    const resumeToken = (input.sessionToken ?? '').trim();
    if (resumeToken) {
      const existing = this.state.conversations.find((c) => safeHashEquals(resumeToken, c.sessionTokenHash));
      if (existing) {
        if (input.customer) {
          existing.customer = normalizeCustomer(input.customer, existing.customer);
          existing.updatedAt = new Date().toISOString();
          this.save();
          this.emitConversation(existing, { type: 'conversation.updated', conversation: toPublicConversation(existing) });
        }
        return {
          sessionToken: resumeToken,
          conversation: toPublicConversation(existing),
          messages: this.getMessages(existing.id, { includeInternal: false }),
          resumed: true
        };
      }
    }

    // 2. Otherwise start a new conversation with a fresh per-conversation session token
    const now = new Date().toISOString();
    const sessionToken = `dlive_st_${randomBytes(24).toString('hex')}`;
    const conv: StoredConversation = {
      id: newId('chat'),
      status: 'open',
      subject: cleanText(input.subject, MAX_SUBJECT_LENGTH),
      customer: normalizeCustomer(input.customer),
      assignedAgent: null,
      unreadForAgent: 0,
      unreadForCustomer: 0,
      lastMessagePreview: '',
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
      sessionTokenHash: sha256(sessionToken),
      sdkKeyId: sdkKey.id
    };

    this.state.conversations.unshift(conv);
    this.state.messages[conv.id] = [];

    const initialBody = cleanText(input.initialMessage, MAX_BODY_LENGTH);
    if (initialBody) {
      const msg: ChatMessage = {
        id: newId('msg'),
        conversationId: conv.id,
        senderRole: 'customer',
        senderName: conv.customer.name,
        body: initialBody,
        createdAt: now
      };
      this.state.messages[conv.id].push(msg);
      conv.lastMessagePreview = previewText(initialBody);
      conv.lastMessageAt = now;
      conv.unreadForAgent = 1;
      this.save();
      const pubConv = toPublicConversation(conv);
      this.emitConversation(conv, { type: 'message.created', conversation: pubConv, message: msg });
      return { sessionToken, conversation: pubConv, messages: [msg], resumed: false };
    }

    this.save();
    const pubConv = toPublicConversation(conv);
    this.emitConversation(conv, { type: 'conversation.updated', conversation: pubConv });
    return { sessionToken, conversation: pubConv, messages: [], resumed: false };
  }

  // ------------------------------------------------------------------ Queries

  listConversations(filter: { status?: string; search?: string } = {}): ChatConversationSummary {
    const counts = { open: 0, pending: 0, resolved: 0, unread: 0 };
    for (const c of this.state.conversations) {
      counts[c.status]++;
      counts.unread += c.unreadForAgent;
    }

    const status = filter.status && filter.status !== 'all' ? filter.status : '';
    const q = (filter.search ?? '').trim().toLowerCase();

    const filtered = this.state.conversations
      .filter((c) => {
        if (status && c.status !== status) return false;
        if (!q) return true;
        const hay = [
          c.id,
          c.subject ?? '',
          c.customer.name,
          c.customer.email ?? '',
          c.customer.externalUserId ?? '',
          c.customer.deviceModel ?? '',
          c.lastMessagePreview
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt))
      .map(toPublicConversation);

    return { conversations: filtered, counts };
  }

  getConversation(conversationId: string): ChatConversation {
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv) throw new LiveChatError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    return toPublicConversation(conv);
  }

  getMessages(conversationId: string, opts: { includeInternal: boolean; afterId?: string }): ChatMessage[] {
    const list = this.state.messages[conversationId] ?? [];
    const visible = opts.includeInternal ? list : list.filter((m) => !m.internal);
    if (!opts.afterId) return visible.map((m) => ({ ...m }));
    const idx = visible.findIndex((m) => m.id === opts.afterId);
    if (idx === -1) return visible.map((m) => ({ ...m }));
    return visible.slice(idx + 1).map((m) => ({ ...m }));
  }

  // ------------------------------------------------------------------ Mutations

  sendCustomerMessage(conversationId: string, sessionToken: string | null | undefined, input: CustomerMessageInput): { conversation: ChatConversation; message: ChatMessage } {
    const conv = this.verifyCustomerSession(conversationId, sessionToken);
    const body = cleanText(input.body, MAX_BODY_LENGTH);
    if (!body) throw new LiveChatError(400, 'EMPTY_MESSAGE', 'Message cannot be empty.');

    const list = (this.state.messages[conv.id] ??= []);
    const clientMessageId = cleanText(input.clientMessageId, 80);
    if (clientMessageId) {
      const dup = list.find((m) => m.senderRole === 'customer' && m.clientMessageId === clientMessageId);
      if (dup) return { conversation: toPublicConversation(conv), message: { ...dup } };
    }

    const now = new Date().toISOString();
    const msg: ChatMessage = {
      id: newId('msg'),
      conversationId: conv.id,
      senderRole: 'customer',
      senderName: conv.customer.name,
      body,
      clientMessageId,
      createdAt: now
    };
    list.push(msg);

    if (conv.status === 'resolved') conv.status = 'open';
    conv.lastMessagePreview = previewText(body);
    conv.lastMessageAt = now;
    conv.updatedAt = now;
    conv.unreadForAgent += 1;
    this.save();

    const pubConv = toPublicConversation(conv);
    this.emitConversation(conv, { type: 'message.created', conversation: pubConv, message: msg });
    return { conversation: pubConv, message: { ...msg } };
  }

  sendAgentMessage(conversationId: string, input: AgentMessageInput): { conversation: ChatConversation; message: ChatMessage } {
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv) throw new LiveChatError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    const body = cleanText(input.body, MAX_BODY_LENGTH);
    if (!body) throw new LiveChatError(400, 'EMPTY_MESSAGE', 'Reply cannot be empty.');

    const list = (this.state.messages[conv.id] ??= []);
    const clientMessageId = cleanText(input.clientMessageId, 80);
    if (clientMessageId) {
      const dup = list.find((m) => m.senderRole === 'agent' && m.clientMessageId === clientMessageId);
      if (dup) return { conversation: toPublicConversation(conv), message: { ...dup } };
    }

    const now = new Date().toISOString();
    const internal = Boolean(input.internal);
    const senderName = cleanText(input.agentName, MAX_NAME_LENGTH) ?? 'Support';
    const msg: ChatMessage = {
      id: newId('msg'),
      conversationId: conv.id,
      senderRole: 'agent',
      senderName,
      body,
      internal: internal || undefined,
      clientMessageId,
      createdAt: now
    };
    list.push(msg);

    if (!conv.assignedAgent) conv.assignedAgent = senderName;
    if (!internal) {
      conv.lastMessagePreview = previewText(body);
      conv.lastMessageAt = now;
      conv.unreadForCustomer += 1;
    }
    conv.unreadForAgent = 0;
    conv.updatedAt = now;
    this.save();

    const pubConv = toPublicConversation(conv);
    if (internal) {
      this.emitAdminOnly({ type: 'message.created', conversation: pubConv, message: msg });
    } else {
      this.emitConversation(conv, { type: 'message.created', conversation: pubConv, message: msg });
    }
    return { conversation: pubConv, message: { ...msg } };
  }

  updateCustomerProfile(conversationId: string, sessionToken: string | null | undefined, patch: Partial<ChatCustomer>): ChatConversation {
    const conv = this.verifyCustomerSession(conversationId, sessionToken);
    conv.customer = normalizeCustomer(patch, conv.customer);
    conv.updatedAt = new Date().toISOString();
    this.save();
    const pubConv = toPublicConversation(conv);
    this.emitConversation(conv, { type: 'conversation.updated', conversation: pubConv });
    return pubConv;
  }

  updateConversation(
    conversationId: string,
    patch: { status?: ChatConversationStatus; assignedAgent?: string | null; subject?: string },
    actorName?: string
  ): ChatConversation {
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv) throw new LiveChatError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    const now = new Date().toISOString();
    let systemBody: string | null = null;

    if (patch.status && patch.status !== conv.status) {
      if (!['open', 'pending', 'resolved'].includes(patch.status)) {
        throw new LiveChatError(400, 'INVALID_STATUS', 'Status must be open, pending, or resolved.');
      }
      conv.status = patch.status;
      systemBody =
        patch.status === 'resolved'
          ? `Conversation marked resolved by ${actorName ?? 'support'}.`
          : patch.status === 'open'
            ? `Conversation reopened by ${actorName ?? 'support'}.`
            : `Conversation marked waiting by ${actorName ?? 'support'}.`;
    }

    if (patch.assignedAgent !== undefined) {
      conv.assignedAgent = patch.assignedAgent ? cleanText(patch.assignedAgent, MAX_NAME_LENGTH) ?? null : null;
    }
    if (patch.subject !== undefined) {
      conv.subject = cleanText(patch.subject, MAX_SUBJECT_LENGTH);
    }

    conv.updatedAt = now;

    if (systemBody) {
      const msg: ChatMessage = {
        id: newId('msg'),
        conversationId: conv.id,
        senderRole: 'system',
        senderName: 'System',
        body: systemBody,
        createdAt: now
      };
      (this.state.messages[conv.id] ??= []).push(msg);
      conv.lastMessageAt = now;
      this.save();
      const pubConv = toPublicConversation(conv);
      this.emitConversation(conv, { type: 'message.created', conversation: pubConv, message: msg });
      return pubConv;
    }

    this.save();
    const pubConv = toPublicConversation(conv);
    this.emitConversation(conv, { type: 'conversation.updated', conversation: pubConv });
    return pubConv;
  }

  markRead(conversationId: string, reader: 'customer' | 'agent'): ChatConversation {
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv) throw new LiveChatError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    if (reader === 'agent') conv.unreadForAgent = 0;
    else conv.unreadForCustomer = 0;
    conv.updatedAt = new Date().toISOString();
    this.save();
    const pubConv = toPublicConversation(conv);
    const now = new Date().toISOString();
    this.emitConversation(conv, { type: 'read', conversationId: conv.id, reader, at: now });
    this.emitConversation(conv, { type: 'conversation.updated', conversation: pubConv });
    return pubConv;
  }

  setTyping(conversationId: string, senderRole: 'customer' | 'agent', senderName: string, isTyping: boolean) {
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv) throw new LiveChatError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    const event: ChatRealtimeEvent = {
      type: 'typing',
      conversationId: conv.id,
      senderRole,
      senderName: cleanText(senderName, MAX_NAME_LENGTH) ?? (senderRole === 'agent' ? 'Support' : conv.customer.name),
      isTyping: Boolean(isTyping),
      at: new Date().toISOString()
    };
    this.emitConversation(conv, event);
  }

  // ------------------------------------------------------------------ Realtime Pub/Sub

  subscribeAdmin(listener: Subscriber): () => void {
    this.adminSubscribers.add(listener);
    return () => {
      this.adminSubscribers.delete(listener);
    };
  }

  subscribeConversation(conversationId: string, listener: Subscriber): () => void {
    let set = this.conversationSubscribers.get(conversationId);
    if (!set) {
      set = new Set();
      this.conversationSubscribers.set(conversationId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) this.conversationSubscribers.delete(conversationId);
    };
  }

  private emitAdminOnly(event: ChatRealtimeEvent) {
    for (const sub of this.adminSubscribers) {
      try {
        sub(event);
      } catch {
        // Ignore disconnected subscriber errors
      }
    }
  }

  private emitConversation(conv: StoredConversation, event: ChatRealtimeEvent) {
    this.emitAdminOnly(event);
    const subs = this.conversationSubscribers.get(conv.id);
    if (!subs) return;
    for (const sub of subs) {
      try {
        sub(event);
      } catch {
        // Ignore disconnected subscriber errors
      }
    }
  }
}

export function createSseResponse(
  subscribe: (push: (event: ChatRealtimeEvent) => void) => () => void,
  signal: AbortSignal,
  extraHeaders: Record<string, string> = {}
): Response {
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: ChatRealtimeEvent) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`));
        } catch {
          cleanup?.();
        }
      };

      send({ type: 'hello', serverTime: new Date().toISOString() });
      const unsubscribe = subscribe(send);
      const timer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping ${Date.now()}\n\n`));
        } catch {
          cleanup?.();
        }
      }, HEARTBEAT_MS);

      cleanup = () => {
        clearInterval(timer);
        unsubscribe();
        cleanup = null;
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      signal.addEventListener('abort', () => cleanup?.(), { once: true });
    },
    cancel() {
      cleanup?.();
    }
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
      ...extraHeaders
    }
  });
}

export function extractBearerOrHeader(request: Request, headerName: string): string | null {
  const direct = request.headers.get(headerName)?.trim();
  if (direct) return direct;
  const auth = request.headers.get('authorization') ?? '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim() || null;
  return null;
}

export function chatCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('origin') || '*';
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'access-control-allow-headers': 'Content-Type, Authorization, X-Diraco-Chat-Key, X-Diraco-Chat-Session',
    'access-control-max-age': '86400'
  };
}

const defaultDataFile = resolve(process.cwd(), process.env.LIVE_CHAT_DATA_FILE?.trim() || '.data/live-chat.json');
export const liveChat = new LiveChatStore(defaultDataFile, process.env.LIVE_CHAT_SDK_KEY);
