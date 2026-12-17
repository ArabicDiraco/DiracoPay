/**
 * Banking types and helpers shared by the server and the pages (no secrets here). Amounts come from the backend as
 * decimal text in the currency's decimals ("1250.50", "0.00995000"); they are shown as they are, never as floats.
 */

export const MONEY = ['AED', 'EUR', 'USD', 'GBP'] as const;
export const CRYPTO = ['USDC', 'BTC', 'ETH'] as const;
export const ASSETS = [...MONEY, ...CRYPTO] as const;
export type Asset = (typeof ASSETS)[number];

export const ASSET_NAMES: Record<string, string> = {
  AED: 'UAE dirham', EUR: 'Euro', USD: 'US dollar', GBP: 'British pound',
  USDC: 'USD Coin', BTC: 'Bitcoin', ETH: 'Ether'
};

/** Networks each crypto asset moves on, the first is the default. */
export const NETWORKS: Record<string, string[]> = { USDC: ['ethereum', 'solana'], BTC: ['bitcoin'], ETH: ['ethereum'] };
export const NETWORK_NAMES: Record<string, string> = { ethereum: 'Ethereum', solana: 'Solana', bitcoin: 'Bitcoin' };

export const isCrypto = (currency: string) => (CRYPTO as readonly string[]).includes(currency);

export interface BankMembership { customerId: string; reference: string; type: string; displayName: string; status: string; verificationStatus: string; role: string }
export interface BankCustomer { id: string; reference: string; type: string; displayName: string; legalName: string; email: string; phone: string | null; countryCode: string; registrationNumber: string | null; dualApprovalThreshold: string | null; status: string; verificationStatus: string; isSynthetic: boolean; myRole: string }
export interface BankBalance { ledger: string; available: string; held: string; availableMinor: number }
export interface BankAccount { id: string; number: string; name: string; currency: string; kind: string; status: string; balance: BankBalance; createdAtUtc: string }
export interface BankActivity { postingId: string; transactionId: string; transactionReference: string; kind: string; description: string; amount: string; amountMinor: number; currency: string; balanceAfter: string; accountId: string; accountNumber: string; postedAtUtc: string; transferId: string | null; cardId: string | null }
export interface BankOverview { customer: BankCustomer; accounts: BankAccount[]; totals: { currency: string; available: string }[]; recent: BankActivity[]; pendingApprovals: number; unreadNotifications: number; sandbox: { mode: string; simulated: boolean } }
export interface BankReceive { accountId: string; accountNumber: string; currency: string; isCrypto: boolean; addresses: { network: string; address: string; sandbox: boolean }[]; note: string }
export interface BankBeneficiary { id: string; name: string; type: string; accountNumber: string | null; iban: string | null; bic: string | null; bankName: string | null; currency: string; screeningStatus: string }
export interface BankQuote { id: string; sellCurrency: string; buyCurrency: string; sellAmount: string; buyAmount: string; customerRate: string; spreadBasisPoints: number; expiresAtUtc: string }
export interface BankTransfer { id: string; reference: string; type: string; fromAccountNumber: string; toAccountNumber: string | null; beneficiaryName: string | null; amount: string; currency: string; creditAmount: string; creditCurrency: string; fxRate: string | null; fee: string; description: string | null; status: string; statusReason: string | null; rail: string | null; providerReference: string | null; createdAtUtc: string; completedAtUtc: string | null; cryptoNetwork: string | null; cryptoAddress: string | null }
export interface BankStatement { account: BankAccount; from: string; to: string; openingBalance: string; closingBalance: string; totalIn: string; totalOut: string; lines: BankActivity[]; truncated: boolean }
export interface BankCard { id: string; accountId: string; accountNumber: string; holderName: string; form: string; brand: string; last4: string; expiry: string; status: string; dailyLimit: string | null; monthlyLimit: string | null; onlinePayments: boolean; contactless: boolean; currency: string }
export interface SecurityChallenge { id: string; purpose: string; expiresAtUtc: string }
export interface SecurityHold { id: string; scope: string; withdrawalId: string | null; reason: string; startsAtUtc: string; untilUtc: string | null; status: string }
export interface SecurityOverview { mfaOn: boolean; locked: boolean; lockReason: string | null; unlockAtUtc: string | null; holds: SecurityHold[]; devices: unknown[]; addressHoldMinutes: number; serverTimeUtc: string }
export interface WithdrawalAddress { id: string; network: string; address: string; label: string; status: string; statusReason: string | null; registeredAtUtc: string; activatesAtUtc: string | null; activatedAtUtc: string | null; firstUseConfirmed: boolean; challenge: SecurityChallenge | null }
export interface RiskFactor { code: string; points: number; detail: string }
export interface Withdrawal { id: string; reference: string; accountId: string; addressId: string; network: string; address: string; amount: string; currency: string; status: string; statusReason: string | null; riskScore: number | null; riskLevel: string | null; riskFactors: RiskFactor[]; needsQuestionnaire: boolean; challenge: SecurityChallenge | null; questionnaire: { flags: string[]; warning: boolean; warningText: string | null } | null; holdUntilUtc: string | null; transferId: string | null; canCancel: boolean; createdAtUtc: string; serverTimeUtc: string }
export const WITHDRAWAL_STATUS: Record<string, string> = {
  created: 'Started', questionnaire_pending: 'Questions to answer', verification_pending: 'Waiting for your code', security_hold: 'On a security hold',
  risk_review: 'Being checked by our fraud team', approved: 'Approved', signing_pending: 'Being signed', broadcast: 'Sent to the network',
  confirmed: 'Sent', rejected: 'Stopped', cancelled: 'Cancelled'
};
export const ADDRESS_STATUS: Record<string, string> = { pending: 'Needs your code', security_hold: 'Waiting 60 minutes', active: 'Ready', suspended: 'Suspended', blocked: 'Blocked', removed: 'Removed' };
/** Whole minutes from the server's clock to a time; never the browser's clock. */
export const minutesLeft = (untilUtc: string | null, serverTimeUtc: string) =>
  untilUtc ? Math.max(0, Math.ceil((Date.parse(untilUtc) - Date.parse(serverTimeUtc)) / 60000)) : 0;
export interface BillingPlan { id: string; key: string; name: string; audience: string; accountType: string; monthlyFee: string | null; customPrice: boolean; currency: string; pricingVersion: number; features: { key: string; label: string }[]; disclosures: Record<string, string>; conditions: string | null; requiresReview: boolean; status: string; sortOrder: number }
export interface BillingQuote { plan: BillingPlan; monthlyFee: string | null; billingFrequency: string; firstBillingDate: string | null; effectiveFrom: string; isChange: boolean; currentPlan: string | null; currentFee: string | null; notes: string[] }
export interface BillingInvoice { id: string; reference: string; period: string; billingDate: string; planName: string; planKey: string; pricingVersion: number; amount: string; currency: string; status: string; attempts: number; nextAttemptAtUtc: string | null; paidAtUtc: string | null; waiverReason: string | null }
export interface BillingSubscription { id: string; status: string; plan: BillingPlan; monthlyFee: string; pricingVersion: number; nextBillingDate: string | null; billingDay: number; activatedAtUtc: string | null; consentAtUtc: string; pendingPlan: string | null; pendingFee: string | null; pendingFrom: string | null; activeDiscount: string | null }
export interface BillingOverview { subscription: BillingSubscription | null; invoices: BillingInvoice[]; amountDue: string | null; notes: string[] }
/** "49.00 AED / month", "Free" or "Price agreed with you": prices always come from the server. */
export const feeText = (fee: string | null, currency: string) => (fee === null ? 'Price agreed with you' : Number(fee) === 0 ? 'Free' : `${fee} ${currency} / month`);
export const PAYABLE_INVOICE = ['pending', 'failed', 'overdue'];
export const INVOICE_STATUS: Record<string, string> = { paid: 'Paid', pending: 'Due', failed: 'Not taken yet', overdue: 'Overdue', waived: 'Waived', cancelled: 'Cancelled' };
export const PLAN_STATUS: Record<string, string> = { active: 'Active', pending_review: 'Waiting for review', pending_activation: 'Starts when your account is ready', cancelled: 'Ended' };
export interface BankPage<T> { items: T[]; total: number; page: number; pageSize: number }

/** "1250.50" → "1,250.50"; crypto keeps its decimals but drops trailing zeros after the second ("0.00995000" → "0.00995"). */
export function amountText(value: string, currency: string): string {
  const negative = value.startsWith('-');
  let [whole, frac = ''] = value.replace('-', '').split('.');
  whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (isCrypto(currency)) frac = frac.replace(/0+$/, '').padEnd(2, '0');
  return (negative ? '−' : '') + whole + (frac ? '.' + frac : '');
}

export const money = (value: string, currency: string) => `${amountText(value, currency)} ${currency}`;

/** A long address shortened for lists: 0x5290…9EE7. */
export const shortAddress = (a: string | null | undefined) => (!a ? '' : a.length <= 16 ? a : `${a.slice(0, 8)}…${a.slice(-6)}`);

export function activityLabel(kind: string): string {
  return ({ funding: 'Test money', transfer: 'Transfer', fx: 'Exchange', external_out: 'Bank payment', external_return: 'Returned payment',
    card: 'Card payment', reversal: 'Reversal', crypto_out: 'Crypto sent', crypto_in: 'Crypto received', link_payment: 'Payment received' } as Record<string, string>)[kind] ?? kind;
}

export function dateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(new Date(iso)) + ' UTC';
}

export interface BankMember { id: string; userId: string; email: string; name: string; role: string; status: string; createdAtUtc: string }
export interface BankPaymentLink { id: string; code: string; title: string; description: string | null; amount: string | null; currency: string; accountId: string; accountNumber: string; reusable: boolean; acceptCard: boolean; acceptCrypto: boolean; status: string; paymentCount: number; paid: string; expiresAtUtc: string | null; createdAtUtc: string }
export interface BankLinkPayment { id: string; reference: string; linkId: string; linkTitle: string; amount: string; fee: string; net: string; currency: string; method: string; cryptoAsset: string | null; cryptoAmount: string | null; cryptoNetwork: string | null; providerReference: string | null; payerName: string; payerEmail: string | null; createdAtUtc: string; provider?: string; providerStatus?: string | null; refunded?: string | null; refundReference?: string | null; refundedAtUtc?: string | null }
export interface BankSales { totals: { currency: string; today: string; week: string; month: string; countMonth: number; netMonth: string }[]; days: { date: string; currency: string; amount: string; count: number }[]; recent: BankLinkPayment[]; activeLinks: number }
export interface PublicLink { code: string; title: string; description: string | null; businessName: string; amount: string | null; currency: string; reusable: boolean; acceptCard: boolean; acceptCrypto: boolean; status: string; crypto: { asset: string; networks: string[]; amount: string | null }[]; sandbox: boolean }
export interface LinkReceipt { reference: string; linkCode: string; title: string; businessName: string; amount: string; currency: string; method: string; cryptoAsset: string | null; cryptoAmount: string | null; cryptoNetwork: string | null; providerReference: string | null; payerName: string; createdAtUtc: string; sandbox: boolean }

/** Roles of people on a business account, and what each may do. */
export const ROLES: Record<string, string> = {
  owner: 'Everything, including adding owners',
  admin: 'Everything except adding owners',
  approver: 'Approves payments made by others, and refunds sales',
  initiator: 'Makes payments and payment links',
  viewer: 'Sees balances and sales only'
};

/** Countries offered when opening an account (residence, or where a business is registered). */
export const COUNTRIES: [string, string][] = [
  ['AE', 'United Arab Emirates'], ['SA', 'Saudi Arabia'], ['QA', 'Qatar'], ['KW', 'Kuwait'], ['BH', 'Bahrain'], ['OM', 'Oman'],
  ['EG', 'Egypt'], ['JO', 'Jordan'], ['MA', 'Morocco'], ['NL', 'Netherlands'], ['GB', 'United Kingdom'], ['DE', 'Germany'],
  ['FR', 'France'], ['BE', 'Belgium'], ['US', 'United States']
];
