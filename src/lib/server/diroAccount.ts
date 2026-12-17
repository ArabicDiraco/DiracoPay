import type { PayUser } from '$lib/server/authFlow';
import { diroCall, diroText } from '$lib/server/bank';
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
