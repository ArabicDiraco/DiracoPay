import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { bank, BankError, currentCustomer } from '$lib/server/bank';

/** Downloads one invoice of the account plan as an HTML page: /dashboard/plan/invoice?id=<id>. */
export const GET: RequestHandler = async ({ url, locals, cookies }) => {
  if (!locals.user) error(401, 'Sign in first.');
  const id = url.searchParams.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) error(400, 'Choose an invoice.');
  try {
    const c = await currentCustomer(locals.user, cookies);
    if (!c) error(404, 'Open your Diraco account first.');
    const html = await bank.invoiceDocument(locals.user, c.reference, id);
    return new Response(html, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-disposition': `attachment; filename="diraco-pay-invoice-${id.slice(0, 8)}.html"`,
        'cache-control': 'private, no-store',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'"
      }
    });
  } catch (e) {
    if (e instanceof BankError) error(e.status === 404 ? 404 : e.status >= 500 ? 503 : 400, e.message);
    throw e;
  }
};
