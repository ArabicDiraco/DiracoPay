import QRCode from 'qrcode';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
  const origin = (process.env.PUBLIC_SITE_URL || url.origin).replace(/\/$/, '');
  const appUrl = `${origin}/app`;
  const qrSvg = await QRCode.toString(appUrl, {
    type: 'svg',
    margin: 1,
    color: { dark: '#121417', light: '#ffffff' }
  });

  return { appUrl, qrSvg };
};
