import type { PayUser } from '$lib/server/authFlow';
import { diroCall, diroText } from '$lib/server/bank';
import { staffCall } from '$lib/server/staff';
import type { DiroApiKey, DiroDelivery, DiroEndpoint, DiroMode, DiroOverview, DiroPage, DiroPayment, DiroRequest, DiroSettlement } from '$lib/diro';

/**
 * A signed-in member's DIRO side of a banking customer (/api/v1/diro/accounts/{reference}): payments, refunds, links,
 * requests, API keys and webhooks, to look at: the website session can only read (changes are made in the Diro app).
 */
const enc = encodeURIComponent;
const acct = (r: string) => `/accounts/${enc(r)}`;

export const diroAccount = {
  overview: (u: PayUser, r: string, mode: DiroMode) => diroCall<DiroOverview>(u, `${acct(r)}/overview?mode=${mode}`),
  payments: (u: PayUser, r: string, mode: DiroMode, q: { status?: string; search?: string; page?: number } = {}) => {
    const p = new URLSearchParams({ mode, page: String(q.page ?? 1), pageSize: '25' });
    if (q.status) p.set('status', q.status);
    if (q.search) p.set('search', q.search);
    return diroCall<DiroPage<DiroPayment>>(u, `${acct(r)}/payments?${p}`);
  },
  payment: (u: PayUser, r: string, mode: DiroMode, id: string) => diroCall<DiroPayment>(u, `${acct(r)}/payments/${enc(id)}?mode=${mode}`),
  csv: (u: PayUser, r: string, mode: DiroMode) => diroText(u, `${acct(r)}/payments.csv?mode=${mode}`),
  settlements: (u: PayUser, r: string) => diroCall<DiroSettlement[]>(u, `${acct(r)}/settlements`),
  requests: (u: PayUser, r: string) => diroCall<DiroRequest[]>(u, `${acct(r)}/requests`),
  /** The account's personal pay link (a reusable open-amount link at diro.../t/{secret token}), or null when it has none. */
  payLink: (u: PayUser, r: string, mode: DiroMode) => diroCall<{ payLink: DiroRequest | null }>(u, `${acct(r)}/pay-link?mode=${mode}`),
  keys: (u: PayUser, r: string) => diroCall<DiroApiKey[]>(u, `${acct(r)}/api-keys`),
  webhooks: (u: PayUser, r: string) => diroCall<DiroEndpoint[]>(u, `${acct(r)}/webhooks`),
  deliveries: (u: PayUser, r: string, status?: string) =>
    diroCall<DiroPage<DiroDelivery>>(u, `${acct(r)}/webhook-deliveries?page=1&pageSize=25${status ? `&status=${enc(status)}` : ''}`)
};

/** DIRO's operator side (/api/v1/diro/admin), with a staff member's own token (see staff.ts). The backend checks the staff permission; changes need a fresh authenticator code. */
const mfa = (code: string | undefined): Record<string, string> => (code ? { 'X-Diro-Mfa-Code': code } : {});
const adminPost = (body: unknown, code?: string): RequestInit => ({ method: 'POST', body: JSON.stringify(body), headers: mfa(code) });

export const diroAdmin = {
  overview: (u: string) => staffCall<DiroAdminOverview>(u, '/admin/overview'),
  health: (u: string) => staffCall<{ check: string; ok: boolean; detail: string }[]>(u, '/admin/health'),
  mfa: (u: string) => staffCall<{ enabled: boolean }>(u, '/admin/mfa'),
  mfaSetup: (u: string) => staffCall<{ secret: string; otpAuthUri: string }>(u, '/admin/mfa/setup', adminPost({})),
  mfaConfirm: (u: string, code: string) => staffCall<null>(u, '/admin/mfa/confirm', adminPost({ code })),
  providers: (u: string) => staffCall<DiroProviderStatus[]>(u, '/admin/providers'),
  switch: (u: string, input: { provider: string; mode: string; method?: string | null; enabled: boolean }, code: string) =>
    staffCall<DiroProviderStatus[]>(u, '/admin/providers/switch', adminPost(input, code)),
  payments: (u: string, q: { status?: string; provider?: string; mode?: string; search?: string; page?: number }) => {
    const p = new URLSearchParams({ page: String(q.page ?? 1), pageSize: '25' });
    for (const k of ['status', 'provider', 'mode', 'search'] as const) if (q[k]) p.set(k, q[k]!);
    return staffCall<DiroPage<DiroPayment>>(u, `/admin/payments?${p}`);
  },
  payment: (u: string, id: string) => staffCall<DiroPayment>(u, `/admin/payments/${enc(id)}`),
  reconcile: (u: string, id: string) => staffCall<DiroPayment>(u, `/admin/payments/${enc(id)}/reconcile`, adminPost({})),
  disputes: (u: string) => staffCall<{ id: string; paymentId: string; merchantName: string; provider: string; providerDisputeId: string; amount: number; currency: string; status: string; reason: string | null; createdAt: string }[]>(u, '/admin/disputes'),
  events: (u: string, outcome?: string) => staffCall<DiroPage<{ id: string; provider: string; eventId: string; type: string; objectId: string | null; outcome: string; detail: string | null; at: string }>>(u, `/admin/provider-events?page=1${outcome ? `&outcome=${enc(outcome)}` : ''}`),
  deliveries: (u: string, status?: string) => staffCall<DiroPage<DiroDelivery>>(u, `/admin/webhook-deliveries?page=1&pageSize=50${status ? `&status=${enc(status)}` : ''}`),
  retry: (u: string, id: string, code: string) => staffCall<null>(u, `/admin/webhook-deliveries/${enc(id)}/retry`, adminPost({}, code)),
  apiUsage: (u: string) => staffCall<{ id: string; merchant: string; name: string; mode: string; kind: string; prefix: string; lastUsedAtUtc: string | null; revokedAtUtc: string | null; createdAtUtc: string }[]>(u, '/admin/api-usage'),
  audit: (u: string) => staffCall<{ action: string; entityName: string; entityId: string; userEmail: string | null; at: string; detailsJson: string | null }[]>(u, '/admin/audit'),
  ledger: (u: string) => staffCall<{ balanced: boolean; transactions: number; problems: string[]; balances: { account: string; currency: string; balance: number }[] }>(u, '/admin/ledger'),
  settle: (u: string, merchant: string, input: { provider: string; providerSettlementId: string; amount: number; currency: string; mode: string; settledAt?: string }, code: string) =>
    staffCall<unknown>(u, `/admin/settlements/${enc(merchant)}`, adminPost(input, code))
};

export interface DiroProviderStatus { provider: string; mode: string; configured: boolean; enabled: boolean; liveApproved: boolean; methods: { method: string; enabled: boolean }[]; problem: string | null }
export interface DiroAdminOverview {
  merchants: number; customers: number; paymentsByStatus: Record<string, number>; volume: import('$lib/diro').DiroTotal[]; deliveriesPending: number;
  deliveriesDead: number; disputesOpen: number; failedLast24h: number; ledgerBalanced: boolean; providers: DiroProviderStatus[]; liveApproved: boolean;
}
