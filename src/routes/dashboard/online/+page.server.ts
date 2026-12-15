import QRCode from 'qrcode';
import type { PageServerLoad } from './$types';
import { BankError } from '$lib/server/bank';
import { diroUrl } from '$lib/server/diro';
import { diroAccount } from '$lib/server/diroAccount';
import { DIRO_EVENTS, type DiroApiKey, type DiroDelivery, type DiroEndpoint, type DiroMode, type DiroOverview, type DiroPage,
  type DiroPayment, type DiroRequest, type DiroSettlement } from '$lib/diro';

/**
 * Online payments (DIRO): what customers paid through Mollie and Stripe (iDEAL, Wero, Bancontact, cards, wallets), with
 * refunds, payment links and requests, and the developer side (API keys, webhooks). Tabs: overview, payments, links,
 * developers. `?mode=live` only works once DIRO's live mode is approved; the backend refuses it until then.
 */
const TABS = ['overview', 'payments', 'links', 'developers'] as const;
type Tab = (typeof TABS)[number];
const ADMINS = ['owner', 'admin'];

const qr = (url: string) => QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#121417', light: '#ffffff' } });
const modeOf = (v: string | null): DiroMode => (v === 'live' ? 'live' : 'test');

export const load: PageServerLoad = async ({ parent, locals, url }) => {
  const { membership } = await parent();
  const tab: Tab = (TABS as readonly string[]).includes(url.searchParams.get('tab') ?? '') ? (url.searchParams.get('tab') as Tab) : 'overview';
  const mode = modeOf(url.searchParams.get('mode'));
  const out = {
    tab, mode, error: null as string | null, liveRefused: false,
    overview: null as DiroOverview | null, payments: null as DiroPage<DiroPayment> | null, payment: null as DiroPayment | null,
    status: url.searchParams.get('status') ?? '', search: url.searchParams.get('q') ?? '',
    requests: [] as DiroRequest[], payLink: null as DiroRequest | null, shown: null as DiroRequest | null, qrSvg: null as string | null, settlements: [] as DiroSettlement[],
    keys: [] as DiroApiKey[], endpoints: [] as DiroEndpoint[], deliveries: null as DiroPage<DiroDelivery> | null,
    isAdmin: ADMINS.includes(membership?.role ?? ''), events: [...DIRO_EVENTS], diroUrl: diroUrl()
  };
  if (!locals.user || !membership || membership.status !== 'active') return out;
  const u = locals.user, r = membership.reference;
  try {
    if (tab === 'overview') {
      [out.overview, out.settlements] = await Promise.all([diroAccount.overview(u, r, mode), diroAccount.settlements(u, r)]);
    } else if (tab === 'payments') {
      const pageNo = Math.max(1, Number(url.searchParams.get('page')) || 1);
      out.payments = await diroAccount.payments(u, r, mode, { status: out.status || undefined, search: out.search || undefined, page: pageNo });
      const id = url.searchParams.get('payment');
      if (id) out.payment = await diroAccount.payment(u, r, mode, id);
    } else if (tab === 'links') {
      const [all, mine] = await Promise.all([diroAccount.requests(u, r), diroAccount.payLink(u, r, mode)]);
      out.requests = all.filter((x) => x.mode === mode);
      out.payLink = mine.payLink;
      out.shown = out.requests.find((x) => x.id === url.searchParams.get('show')) ?? null;
      if (out.shown) out.qrSvg = await qr(out.shown.payUrl);
    } else if (out.isAdmin) {
      [out.keys, out.endpoints, out.deliveries] = await Promise.all([diroAccount.keys(u, r), diroAccount.webhooks(u, r), diroAccount.deliveries(u, r)]);
    }
  } catch (e) {
    if (e instanceof BankError) {
      out.liveRefused = e.code === 'LIVE_NOT_APPROVED';
      out.error = e.message;
    } else throw e;
  }
  return out;
};
