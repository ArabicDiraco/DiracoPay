import { randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { readInput, validate, type PaymentDetails } from '$lib/payment';

/**
 * Diraco Pay keeps its state in HttpOnly cookies on the payer's own browser:
 * - the draft: what the payer filled in, between the Pay page and the Review page;
 * - the receipts: the payer's recent payments, for the Receipt and My payments pages.
 * Personal details never go into a URL. No card details are ever collected by this site.
 *
 * TEST MODE: payments are not sent to a payment provider yet, so no money moves.
 * Connecting a provider (through the Arabic Diraco payments API) replaces confirm().
 */

export const TEST_MODE = true;

const DRAFT_COOKIE = 'diraco_pay_draft';
const RECEIPTS_COOKIE = 'diraco_pay_receipts';
const MAX_RECEIPTS = 10;

export interface Receipt extends PaymentDetails {
  id: string;
  status: 'Test' | 'Paid';
  createdAtUtc: string;
}

function secure(): boolean {
  return (process.env.PUBLIC_SITE_URL || '').startsWith('https:');
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function decode<T>(value: string | undefined): T | null {
  if (!value) return null;
  try {
    return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function saveDraft(cookies: Cookies, details: PaymentDetails) {
  cookies.set(DRAFT_COOKIE, encode(details), { path: '/', httpOnly: true, sameSite: 'lax', secure: secure(), maxAge: 30 * 60 });
}

/** The draft, checked again: a cookie is never trusted as it is. */
export function readDraft(cookies: Cookies): PaymentDetails | null {
  const raw = decode<Record<string, unknown>>(cookies.get(DRAFT_COOKIE));
  if (!raw) return null;
  const values = new Map(Object.entries(raw).map(([k, v]) => [k, typeof v === 'number' ? v.toFixed(2) : String(v ?? '')]));
  const { details } = validate(readInput({ get: (name) => values.get(name) ?? null }));
  return details;
}

export function clearDraft(cookies: Cookies) {
  cookies.delete(DRAFT_COOKIE, { path: '/', secure: secure() });
}

export function readReceipts(cookies: Cookies): Receipt[] {
  const list = decode<Receipt[]>(cookies.get(RECEIPTS_COOKIE));
  if (!Array.isArray(list)) return [];
  return list.filter((r) => r && typeof r.id === 'string' && typeof r.amount === 'number' && typeof r.createdAtUtc === 'string');
}

export function findReceipt(cookies: Cookies, id: string): Receipt | null {
  return readReceipts(cookies).find((r) => r.id === id) ?? null;
}

function newReceiptId(): string {
  return 'DP-' + randomBytes(5).toString('hex').toUpperCase();
}

/** Confirms the payment. In test mode this only records a test receipt; no money moves. */
export function confirm(cookies: Cookies, details: PaymentDetails): Receipt {
  const receipt: Receipt = {
    ...details,
    id: newReceiptId(),
    status: TEST_MODE ? 'Test' : 'Paid',
    createdAtUtc: new Date().toISOString()
  };
  const list = [receipt, ...readReceipts(cookies)].slice(0, MAX_RECEIPTS);
  cookies.set(RECEIPTS_COOKIE, encode(list), { path: '/', httpOnly: true, sameSite: 'lax', secure: secure(), maxAge: 90 * 24 * 60 * 60 });
  clearDraft(cookies);
  return receipt;
}
