import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { bank, BankError } from '$lib/server/bank';
import { MONEY } from '$lib/bank';

/** The payer's cards, for the card on the overview. */
export const load: PageServerLoad = async ({ parent, locals }) => {
  const { membership } = await parent();
  if (!locals.user || membership?.status !== 'active') return { cards: [] };
  try {
    return { cards: await bank.cards(locals.user, membership.reference) };
  } catch {
    return { cards: [] };
  }
};

export const actions: Actions = {
  /** Opens the payer's personal Diraco account. It starts pending until the verification is decided. */
  open: async ({ request, locals }) => {
    if (!locals.user) return fail(401, { message: 'Sign in first.' });
    const f = await request.formData();
    const values = {
      legalName: String(f.get('legalName') ?? '').trim(),
      dateOfBirth: String(f.get('dateOfBirth') ?? '').trim(),
      countryCode: String(f.get('countryCode') ?? '').trim().toUpperCase(),
      currency: String(f.get('currency') ?? 'AED'),
      phone: String(f.get('phone') ?? '').trim()
    };
    if (!(MONEY as readonly string[]).includes(values.currency)) values.currency = 'AED';
    try {
      await bank.register(locals.user, { ...values, phone: values.phone || undefined });
      return { opened: true };
    } catch (e) {
      if (e instanceof BankError) return fail(e.status === 400 ? 400 : 503, { values, message: e.message, fields: e.fields });
      throw e;
    }
  }
};
