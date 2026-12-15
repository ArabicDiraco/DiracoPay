import QRCode from 'qrcode';
import type { PageServerLoad } from './$types';
import { bank } from '$lib/server/bank';
import type { BankPaymentLink } from '$lib/bank';
import { diroUrl, payUrl } from '$lib/server/diro';

/** The QR code of a payment link, as an SVG drawn on the server (near-black on white, quiet zone of one module). */
const qr = (url: string) => QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#121417', light: '#ffffff' } });

/** Get paid: the business's payment links and QR codes; `?show=CODE` opens one with its QR code. */
export const load: PageServerLoad = async ({ parent, locals, url }) => {
  const { overview, membership } = await parent();
  const base = { links: [] as BankPaymentLink[], shown: null as BankPaymentLink | null, qrSvg: null as string | null, diro: diroUrl() };
  if (!locals.user || overview?.customer.status !== 'active' || membership?.type !== 'business') return base;
  let links: BankPaymentLink[] = [];
  try {
    links = await bank.paymentLinks(locals.user, overview.customer.reference);
  } catch {
    return base;
  }
  const shown = links.find((l) => l.code === url.searchParams.get('show')) ?? null;
  return { ...base, links, shown, qrSvg: shown ? await qr(payUrl(shown.code)) : null };
};
