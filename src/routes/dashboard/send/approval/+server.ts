import { json, type RequestHandler } from '@sveltejs/kit';
import { AuthenticError } from '$lib/server/authenticAuth';
import { cancelPaymentApproval, paymentApprovalStatus } from '$lib/server/paymentApproval';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

/** Status of the AUTHENTIC payment approval bound to this browser (HttpOnly cookie). */
export const GET: RequestHandler = async ({ cookies, locals }) => {
  try {
    return json(await paymentApprovalStatus(cookies, locals.user), { headers: HEADERS });
  } catch (e) {
    const code = e instanceof AuthenticError ? e.code || `http_${e.status}` : 'upstream_error';
    console.error('[send/approval] upstream error:', code);
    return json({ status: 'error' }, { status: 502, headers: HEADERS });
  }
};

/** Cancel: forget the pending approval. */
export const DELETE: RequestHandler = async ({ cookies }) => {
  cancelPaymentApproval(cookies);
  return json({ status: 'cancelled' }, { headers: HEADERS });
};
