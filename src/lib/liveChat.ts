/**
 * Shared types and formatting helpers for Diraco Pay Live Chat (admin panel + iOS SDK).
 */

export type ChatConversationStatus = 'open' | 'pending' | 'resolved';
export type ChatSenderRole = 'customer' | 'agent' | 'system';
export type ChatPlatform = 'ios' | 'android' | 'web' | 'other';

export interface ChatCustomer {
  externalUserId?: string;
  name: string;
  email?: string;
  locale?: string;
  platform: ChatPlatform;
  appVersion?: string;
  osVersion?: string;
  deviceModel?: string;
  pushToken?: string;
  metadata?: Record<string, string>;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderRole: ChatSenderRole;
  senderName: string;
  body: string;
  internal?: boolean;
  clientMessageId?: string;
  createdAt: string;
}

export interface ChatConversation {
  id: string;
  status: ChatConversationStatus;
  subject?: string;
  customer: ChatCustomer;
  assignedAgent: string | null;
  unreadForAgent: number;
  unreadForCustomer: number;
  lastMessagePreview: string;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatSdkKey {
  id: string;
  name: string;
  prefix: string;
  createdBy: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface ChatConversationSummary {
  conversations: ChatConversation[];
  counts: {
    open: number;
    pending: number;
    resolved: number;
    unread: number;
  };
}

export type ChatRealtimeEvent =
  | { type: 'hello'; serverTime: string }
  | { type: 'conversation.updated'; conversation: ChatConversation }
  | { type: 'message.created'; conversation: ChatConversation; message: ChatMessage }
  | { type: 'typing'; conversationId: string; senderRole: 'customer' | 'agent'; senderName: string; isTyping: boolean; at: string }
  | { type: 'read'; conversationId: string; reader: 'customer' | 'agent'; at: string };

export function chatStatusLabel(status: ChatConversationStatus): string {
  switch (status) {
    case 'open':
      return 'Open';
    case 'pending':
      return 'Waiting';
    case 'resolved':
      return 'Resolved';
  }
}

export function platformLabel(platform: ChatPlatform): string {
  switch (platform) {
    case 'ios':
      return 'iOS';
    case 'android':
      return 'Android';
    case 'web':
      return 'Web';
    default:
      return 'App';
  }
}

export function shortTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const diffSec = Math.floor((Date.now() - ms) / 1000);
  if (diffSec < 45) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
