import { error, fail } from '@sveltejs/kit';
import { randomUUID } from 'node:crypto';
import type { Actions, PageServerLoad } from './$types';
import { bankConfigured, BankError, links } from '$lib/server/bank';

/**
 * Public pay page of a business's payment link or QR code: anyone with the link pays by card or crypto. Sandbox only:
 * no real card details are ever asked for. The service key stays on this server; the browser only sees the link's
 * public details (title, business name, amount).
 */
export const load: PageServerLoad = async ({ params, locals, setHeaders }) => {
  setHeaders({ 'cache-control': 'no-store' });
  if (!bankConfigured()) error(404, 'This payment link does not exist.');
  try {
    const link = await links.get(params.code);
    return {
      link,
      key: randomUUID(),
      payer: locals.user ? { name: locals.user.displayName.slice(0, 100), email: locals.user.email } : { name: '', email: '' }
    };
  } catch (e) {
    if (e instanceof BankError && e.status === 404) error(404, 'This payment link does not exist.');
    if (e instanceof BankError) error(503, 'Payments are unavailable right now. Please try again later.');
    throw e;
  }
};

export const actions: Actions = {
  default: async ({ request, params }) => {
    const f = await request.formData();
    const values = Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v)]));
    const method = values.method === 'crypto' ? 'crypto' : 'card';
    const payerName = (values.payerName ?? '').trim();
    if (payerName.length < 2) return fail(400, { message: 'Enter your name.', fields: { payerName: 'Enter your name.' }, values });
    const key = /^[0-9a-f-]{36}$/.test(values.key ?? '') ? values.key : randomUUID();
    try {
      const receipt = await links.pay(params.code, {
        method,
        payerName,
        payerEmail: (values.payerEmail ?? '').trim() || undefined,
        amount: (values.amount ?? '').trim().replace(',', '.') || undefined,
        asset: method === 'crypto' ? values.asset : undefined,
        network: method === 'crypto' ? values.network : undefined
      }, key);
      return { receipt };
    } catch (e) {
      if (e instanceof BankError) return fail(e.status >= 500 ? 503 : 400, { message: e.message, fields: e.fields, values });
      throw e;
    }
  }
};
