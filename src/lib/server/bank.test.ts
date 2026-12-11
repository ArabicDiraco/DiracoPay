import { describe, expect, it } from 'vitest';
import { pickCustomer } from './bank';
import type { BankMembership } from '$lib/bank';

const m = (type: string, reference: string): BankMembership =>
  ({ customerId: reference, reference, type, displayName: reference, status: 'active', verificationStatus: 'verified', role: 'owner' });

describe('pickCustomer', () => {
  it('prefers the payer’s personal customer', () => {
    expect(pickCustomer([m('business', 'C-B'), m('personal', 'C-P')])?.reference).toBe('C-P');
  });
  it('falls back to the first customer, or none', () => {
    expect(pickCustomer([m('business', 'C-B')])?.reference).toBe('C-B');
    expect(pickCustomer([])).toBeNull();
  });
});
