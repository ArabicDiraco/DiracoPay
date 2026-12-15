import { randomBytes } from 'node:crypto';
import { env } from '$env/dynamic/private';
import type { Cookies } from '@sveltejs/kit';
import type { LoginRequestState, Transaction } from '@authic/login-server';
import type { PayUser } from './authFlow';
import { authenticClient, createPaymentApproval, isAuthenticConfigured, verifyPaymentApproval } from './authenticAuth';
import { renderLoginDotCodeSvg } from './dotCodeSvg';
import { secureCookies } from './centralAuth';

/**
 * AUTHENTIC payment approvals for Send. Before a crypto withdrawal, or a bank transfer at or above
 * AUTHENTIC_PAYMENT_THRESHOLD (in the account's currency, default 1000), the payer approves the exact
 * amount, currency and recipient in the AUTHENTIC app. The transfer then runs with the details stored
 * here, never with what the browser sends again, and only once.
 *
 * Pending approvals live in this process's memory (like pending logins), so Diraco Pay runs as one
 * Node process (adapter-node).
 */

export const PAYMENT_APPROVAL_COOKIE = 'diraco_pay_payment_approval';
const MAX_ENTRIES = 5_000;

export type ApprovalAction = 'bank' | 'crypto';

export interface PendingPayment {
  requestId: string;
  action: ApprovalAction;
  transaction: Transaction;
  values: Record<string, string>;
  userId: string;
  userEmail: string;
  loginMethod: PayUser['loginMethod'];
  expiresAt: number;
  approved: boolean;
}

const store = new Map<string, PendingPayment>();

function threshold(): number {
  const n = Number((env.AUTHENTIC_PAYMENT_THRESHOLD || process.env.AUTHENTIC_PAYMENT_THRESHOLD || '').trim());
  return Number.isFinite(n) && n >= 0 ? n : 1000;
}

/** Whether this payment needs an AUTHENTIC approval first. Without AUTHENTIC configured, nothing changes. */
export function needsPaymentApproval(action: ApprovalAction, amount: string): boolean {
  if (!isAuthenticConfigured()) return false;
  if (action === 'crypto') return true;
  const n = Number(amount);
  return Number.isFinite(n) && n >= threshold();
}

/** The line AUTHENTIC shows and signs: "1250.00 AED to Hans Becker DE89…3000". */
export function transactionLine(t: Transaction): string {
  return `${Number(t.amount).toFixed(2)} ${t.currency} to ${t.recipient}`;
}

function prune(now = Date.now()) {
  for (const [k, v] of store) if (v.expiresAt + 60_000 <= now) store.delete(k);
  while (store.size >= MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }
}

function setCookie(cookies: Cookies, nonce: string) {
  cookies.set(PAYMENT_APPROVAL_COOKIE, nonce, { path: '/dashboard', httpOnly: true, sameSite: 'lax', secure: secureCookies(), maxAge: 5 * 60 });
}

export function clearPaymentCookie(cookies: Cookies) {
  cookies.delete(PAYMENT_APPROVAL_COOKIE, { path: '/dashboard', secure: secureCookies() });
}

/** Creates the approval request and binds it to this browser. Returns what the page shows. */
export async function startPaymentApproval(input: {
  cookies: Cookies;
  user: PayUser;
  action: ApprovalAction;
  transaction: Transaction;
  values: Record<string, string>;
  requester?: { ip?: string; userAgent?: string };
}) {
  prune();
  const created = await createPaymentApproval(input.transaction, input.requester, 'qr');
  const nonce = randomBytes(24).toString('base64url');
  const expiresAt = Date.parse(created.expiresAt);
  store.set(nonce, {
    requestId: created.id,
    action: input.action,
    transaction: input.transaction,
    values: input.values,
    userId: input.user.id,
    userEmail: (input.user.email || '').toLowerCase(),
    loginMethod: input.user.loginMethod,
    expiresAt: Number.isNaN(expiresAt) ? Date.now() + 120_000 : expiresAt,
    approved: false
  });
  setCookie(input.cookies, nonce);
  return {
    svg: renderLoginDotCodeSvg(created.link) ?? created.qrSvg,
    displayCode: created.displayCode,
    appLink: created.appLink,
    expiresAt: created.expiresAt,
    line: transactionLine(input.transaction)
  };
}

/** The approving AUTHENTIC user must be the signed-in payer. */
export function approverMatches(entry: Pick<PendingPayment, 'userId' | 'userEmail' | 'loginMethod'>, verified: { subject: string; email?: string | null }): boolean {
  if (entry.loginMethod === 'authentic') return verified.subject === entry.userId;
  const email = (verified.email || '').trim().toLowerCase();
  return email !== '' && email === entry.userEmail;
}

/** Checks the approval exactly: request, client, transaction line, device signature, and who approved. */
export function verifyPendingPayment(entry: PendingPayment, state: LoginRequestState) {
  const verified = verifyPaymentApproval(state, { id: entry.requestId, transaction: entry.transaction });
  if (!approverMatches(entry, verified)) {
    throw Object.assign(new Error('Approved by another AUTHENTIC user'), { code: 'wrong_approver' });
  }
  return verified;
}

/** Polled by the page: pending, claimed, approved, rejected or expired. */
export async function paymentApprovalStatus(cookies: Cookies, user: PayUser | null): Promise<{ status: string; error?: string }> {
  const nonce = cookies.get(PAYMENT_APPROVAL_COOKIE);
  const entry = nonce ? store.get(nonce) : undefined;
  if (!nonce || !entry || !user || entry.userId !== user.id) return { status: 'expired' };
  if (entry.approved) return { status: 'approved' };
  const state = await authenticClient().getLoginRequest(entry.requestId);
  if (state.status === 'pending' || state.status === 'claimed') return { status: state.status };
  if (state.status !== 'approved') {
    store.delete(nonce);
    clearPaymentCookie(cookies);
    return { status: state.status };
  }
  try {
    verifyPendingPayment(entry, state);
  } catch (e) {
    store.delete(nonce);
    clearPaymentCookie(cookies);
    return { status: 'rejected', error: (e as { code?: string }).code || 'verification_failed' };
  }
  entry.approved = true;
  return { status: 'approved' };
}

/** Takes an approved payment out of the store, once. Returns null when there is none for this payer and form. */
export function takeApprovedPayment(cookies: Cookies, user: PayUser, action: ApprovalAction): PendingPayment | null {
  const nonce = cookies.get(PAYMENT_APPROVAL_COOKIE);
  const entry = nonce ? store.get(nonce) : undefined;
  if (!nonce || !entry) return null;
  if (!entry.approved || entry.userId !== user.id || entry.action !== action) return null;
  store.delete(nonce);
  clearPaymentCookie(cookies);
  return entry;
}

/** Ends a pending approval (Cancel). */
export function cancelPaymentApproval(cookies: Cookies) {
  const nonce = cookies.get(PAYMENT_APPROVAL_COOKIE);
  if (nonce) store.delete(nonce);
  clearPaymentCookie(cookies);
}

/** Test-only. */
export function resetPaymentApprovalsForTests() {
  store.clear();
}

export function putPendingPaymentForTests(nonce: string, entry: PendingPayment) {
  store.set(nonce, entry);
}
