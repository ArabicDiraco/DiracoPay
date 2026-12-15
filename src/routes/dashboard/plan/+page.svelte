<script lang="ts">
  import { enhance } from '$app/forms';
  import type { ActionData, PageData } from './$types';
  import { feeText, INVOICE_STATUS, PAYABLE_INVOICE, PLAN_STATUS } from '$lib/bank';
  import SandboxNote from '$lib/components/bank/SandboxNote.svelte';
  import BankGate from '$lib/components/bank/BankGate.svelte';

  /** Plan & fees: your plan and its monthly fee, invoices, and choosing or changing plan. Prices come from Diraco Pay. */
  export let data: PageData;
  export let form: ActionData;

  $: active = data.overview?.customer.status === 'active';
  $: billing = data.billing;
  $: sub = billing?.subscription ?? null;
  $: quote = data.quote;
  $: payable = (billing?.invoices ?? []).filter((i) => PAYABLE_INVOICE.includes(i.status));
  $: oldest = [...payable].sort((a, b) => a.billingDate.localeCompare(b.billingDate))[0];
  let busy = false;
  const after = () => {
    busy = true;
    return async ({ update }: { update: () => Promise<void> }) => {
      busy = false;
      await update();
    };
  };
  const day = (d: string | null) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
  const TERMS: Record<string, string> = {
    billingFrequency: 'Billing', firstBilling: 'First payment', collection: 'How it’s paid', cardIssuance: 'Cards',
    internationalTransfers: 'Transfers abroad', currencyConversion: 'Currency exchange', taxes: 'VAT', changes: 'Changing plan'
  };
</script>

<svelte:head>
  <title>Plan & fees — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  <header class="bk-head">
    <div>
      <h1>Plan & fees</h1>
      <p>Your account plan, what it costs each month and what it includes.</p>
    </div>
  </header>

  {#if !active}
    <BankGate />
  {:else if data.loadError}
    <p class="alert alert--error">{data.loadError}</p>
  {:else}
    {#if form && 'done' in form && form.done}<p class="alert alert--success">{form.done}</p>{/if}
    {#if form && 'message' in form && form.message}<p class="alert alert--error">{form.message}</p>{/if}

    {#if quote}
      <!-- One plan's quote: everything before agreeing. -->
      <section class="bk-panel" aria-labelledby="quote-title">
        <p class="back"><a href="/dashboard/plan">← All plans</a></p>
        <h2 id="quote-title">{quote.plan.name}</h2>
        <p class="fee">{feeText(quote.monthlyFee, quote.plan.currency)}</p>
        <dl class="bk-kv">
          {#if quote.isChange && quote.currentPlan}
            <dt>Now</dt><dd>{quote.currentPlan} · {feeText(quote.currentFee, quote.plan.currency)}</dd>
            <dt>Starts</dt><dd>{day(quote.effectiveFrom)}</dd>
          {/if}
          {#if quote.firstBillingDate}<dt>First payment</dt><dd>{day(quote.firstBillingDate)}</dd>{/if}
          <dt>Billed</dt><dd>{quote.billingFrequency === 'monthly' ? 'Every month' : quote.billingFrequency}</dd>
        </dl>
        {#each quote.notes as n}<p class="note">{n}</p>{/each}

        <div class="bk-grid2 cols">
          <div>
            <h3>Included</h3>
            <ul class="ticks">{#each quote.plan.features as f}<li>{f.label}</li>{/each}</ul>
            {#if quote.plan.conditions}<h3>Conditions</h3><p class="note">{quote.plan.conditions}</p>{/if}
          </div>
          <div>
            <h3>Fees and terms</h3>
            <dl class="bk-kv terms">
              {#each Object.entries(quote.plan.disclosures) as [k, v]}<dt>{TERMS[k] ?? k}</dt><dd>{v}</dd>{/each}
            </dl>
          </div>
        </div>

        <form method="POST" action="?/choose" use:enhance={after} class="agree">
          <input type="hidden" name="plan" value={quote.plan.key} />
          <input type="hidden" name="pricingVersion" value={quote.plan.pricingVersion} />
          <input type="hidden" name="change" value={sub ? '1' : '0'} />
          <label class="check"><input type="checkbox" name="acceptTerms" required /> I agree to this plan, its fees and terms</label>
          <label class="check"><input type="checkbox" name="acceptAutomaticCollection" required /> Take the monthly fee from my AED account automatically</label>
          {#if quote.plan.requiresReview}<p class="note">Diraco Pay reviews this plan and agrees the price with you before it starts. Nothing is taken until then.</p>{/if}
          <button class="btn" disabled={busy}>{busy ? 'Saving…' : sub ? `Switch to ${quote.plan.name}` : `Choose ${quote.plan.name}`}</button>
        </form>
      </section>
    {:else}
      <section class="bk-grid2">
        <div class="bk-panel">
          {#if sub}
            <div class="title-row">
              <h2>{sub.plan.name}</h2>
              <span class="bk-status {sub.status}">{PLAN_STATUS[sub.status] ?? sub.status}</span>
            </div>
            <p class="fee">{feeText(sub.monthlyFee, sub.plan.currency)}</p>
            {#if sub.status === 'active' && Number(sub.monthlyFee) > 0}<p class="note">Next payment on {day(sub.nextBillingDate)}</p>{/if}
            {#if sub.activeDiscount}<p class="note good">{sub.activeDiscount}</p>{/if}
            {#if sub.pendingPlan}
              <form method="POST" action="?/keep" use:enhance={after} class="pending">
                <span>{sub.pendingPlan} starts on {day(sub.pendingFrom)}{sub.pendingFee !== null ? ` · ${feeText(sub.pendingFee, sub.plan.currency)}` : ''}</span>
                <button class="link" disabled={busy}>Keep {sub.plan.name}</button>
              </form>
            {/if}
            <h3>Included</h3>
            <ul class="ticks">{#each sub.plan.features as f}<li>{f.label}</li>{/each}</ul>
          {:else}
            <h2>No account plan yet</h2>
            <p class="note">Choose a plan to see what it includes and what it costs before you agree.</p>
          {/if}
        </div>
        <div class="bk-panel bk-panel--band">
          {#if billing?.amountDue && Number(billing.amountDue) > 0}
            <h2>{billing.amountDue} {sub?.plan.currency ?? 'AED'} to pay</h2>
            {#each billing.notes as n}<p class="note">{n}</p>{/each}
            {#if oldest}
              <form method="POST" action="?/pay" use:enhance={after}>
                <input type="hidden" name="invoice" value={oldest.id} />
                <button class="btn" disabled={busy}>Pay {oldest.amount} {oldest.currency} now</button>
              </form>
            {/if}
          {:else}
            <h2>How fees work</h2>
            <p class="note">Fees are taken from your AED account on the billing day, never more than your balance. No overdraft and no late fees.</p>
            {#each billing?.notes ?? [] as n}<p class="note">{n}</p>{/each}
          {/if}
          <SandboxNote />
        </div>
      </section>

      <section class="bk-panel" aria-labelledby="plans-title">
        <h2 id="plans-title">{sub ? 'Upgrade or change plan' : 'Plans'}</h2>
        {#if sub}<p class="note">A new plan starts on your next billing date, so you never pay twice in one month.</p>{/if}
        <ul class="plans">
          {#each data.plans as p}
            <li class="plan" class:current={sub?.plan.key === p.key}>
              <b>{p.name}</b>
              <span class="fee small">{feeText(p.monthlyFee, p.currency)}</span>
              <em>{p.features.slice(0, 5).map((f) => f.label).join(' · ')}</em>
              {#if sub?.plan.key === p.key}<span class="bk-status active">Your plan</span>
              {:else}<a class="btn btn--secondary" href="?plan={encodeURIComponent(p.key)}">See details</a>{/if}
            </li>
          {/each}
        </ul>
      </section>

      {#if billing && billing.invoices.length}
        <section class="bk-panel" aria-labelledby="inv-title">
          <h2 id="inv-title">Previous payments</h2>
          <ul class="bk-list">
            {#each billing.invoices as i}
              <li class="bk-row">
                <span class="bk-what"><b>{i.planName} · {day(i.billingDate)}</b><em>{i.reference}{i.waiverReason ? ` · ${i.waiverReason}` : ''}</em></span>
                <span class="right">
                  <span class="bk-amt">{i.amount} {i.currency}</span>
                  <span class="links"><span class="bk-status {i.status}">{INVOICE_STATUS[i.status] ?? i.status}</span><a href="/dashboard/plan/invoice?id={i.id}">Invoice</a></span>
                </span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .fee { margin: 0.25rem 0 0.5rem; font-size: 1.25rem; font-weight: 700; color: var(--ad-ink); }
  .fee.small { margin: 0; font-size: 0.9375rem; }
  .note { margin: 0.25rem 0; color: var(--ad-muted); font-size: 0.9375rem; }
  .note.good { color: #1d5737; font-weight: 600; }
  .title-row { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
  .title-row h2 { margin: 0; }
  h3 { margin: 1.25rem 0 0.5rem; font-size: 0.9375rem; }
  .ticks { margin: 0; padding: 0; list-style: none; display: grid; gap: 0.375rem; font-size: 0.9375rem; }
  .ticks li::before { content: '✓'; margin-right: 0.5rem; color: #1d5737; font-weight: 700; }
  .pending { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin: 0.75rem 0; padding: 0.75rem 1rem; border-radius: 12px; background: var(--ad-fill); font-size: 0.9375rem; }
  .link { border: 0; background: none; padding: 0; font: inherit; font-weight: 600; color: var(--ad-ink); text-decoration: underline; cursor: pointer; }
  .plans { margin: 0.75rem 0 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); gap: 0.75rem; }
  .plan { display: grid; gap: 0.375rem; align-content: start; padding: 1rem; border-radius: 12px; background: var(--ad-fill); }
  .plan em { font-style: normal; color: var(--ad-muted); font-size: 0.8125rem; }
  .plan .btn, .plan .bk-status { justify-self: start; margin-top: 0.25rem; }
  .right { display: grid; justify-items: end; gap: 0.125rem; }
  .links { display: flex; align-items: center; gap: 0.75rem; font-size: 0.8125rem; }
  .links a { color: var(--ad-ink); font-weight: 600; }
  .back { margin: 0 0 0.5rem; font-size: 0.875rem; }
  .back a { color: var(--ad-ink); }
  .cols { margin-top: 0.5rem; }
  .terms { font-size: 0.875rem; }
  .agree { display: grid; gap: 0.625rem; margin-top: 1.25rem; max-width: 36rem; }
  .check { display: flex; gap: 0.5rem; align-items: flex-start; font-size: 0.9375rem; }
  .agree .btn { justify-self: start; }
</style>
