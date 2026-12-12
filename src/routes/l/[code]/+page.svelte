<script lang="ts">
  import { enhance } from '$app/forms';
  import type { ActionData, PageData } from './$types';
  import { amountText, ASSET_NAMES, dateTime, NETWORK_NAMES } from '$lib/bank';

  /**
   * Public checkout of a payment link or QR code: the customer pays the business by card or crypto (sandbox).
   * Stands on its own, without the site's navbar and footer (see the root layout).
   */
  export let data: PageData;
  export let form: ActionData;

  $: link = data.link;
  $: payable = link.status === 'active';
  $: receipt = form && 'receipt' in form ? form.receipt : null;
  $: v = ((form as { values?: Record<string, string> } | null)?.values ?? {}) as Record<string, string>;
  $: fields = ((form as { fields?: Record<string, string> } | null)?.fields ?? {}) as Record<string, string>;

  let method: 'card' | 'crypto' = 'card';
  $: if (!link.acceptCard) method = 'crypto';
  let asset = '';
  $: options = link.crypto ?? [];
  $: if (!options.some((o) => o.asset === asset)) asset = options[0]?.asset ?? '';
  $: chosen = options.find((o) => o.asset === asset);
  let network = '';
  $: if (chosen && !chosen.networks.includes(network)) network = chosen.networks[0] ?? '';
  let busy = false;
  let typed = '';
  $: typedAmount = /^\d+([.,]\d{1,2})?$/.test(typed.trim()) ? Number(typed.trim().replace(',', '.')).toFixed(2) : '';
  const closed: Record<string, string> = { paid: 'This link has already been paid.', cancelled: 'The business has switched this link off.', expired: 'This link has expired.' };
  $: paidWith = receipt
    ? receipt.method === 'card'
      ? 'Paid with card'
      : `Paid with ${receipt.cryptoAsset} on ${NETWORK_NAMES[receipt.cryptoNetwork ?? ''] ?? receipt.cryptoNetwork}`
    : '';
</script>

<svelte:head>
  <title>Pay {link.businessName} — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="page">
  <div class="sheet">
    <header class="top">
      <div class="wrap top-in">
        <img class="logo" src="/brand/arabic-diraco-logo.svg" alt="Arabic Diraco" width="1218" height="320" />
        {#if link.sandbox}<span class="test-pill">Test mode</span>{/if}
      </div>
    </header>

    {#if receipt}
      <section class="done" role="status">
        <div class="wrap done-in">
        <span class="tick" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </span>
        <h1>Payment successful</h1>
        <p>Your payment to {receipt.businessName} has been received.</p>
        <p class="ref">Reference {receipt.reference}</p>
        <button type="button" class="pill no-print" on:click={() => window.print()}>Print receipt</button>
        </div>
      </section>

      <div class="body">
       <div class="wrap cols">
        <div class="main">
        <p class="muted">Paid: {dateTime(receipt.createdAtUtc)}<br />Paid by {receipt.payerName}</p>

        <h2>Paid to</h2>
        <p class="muted">{receipt.businessName}<br />{receipt.title}</p>

        <h2>Payment method</h2>
        <div class="box method-box">
          <span>{paidWith}</span>
          <span class="tag">{receipt.method === 'card' ? 'Card' : receipt.cryptoAsset}</span>
        </div>
        {#if receipt.providerReference}<p class="small muted">{receipt.method === 'card' ? 'Authorisation' : 'Transaction'}: <span class="mono">{receipt.providerReference}</span></p>{/if}
        </div>

        <aside class="side">
        <div class="box summary">
          <h2>Summary</h2>
          <div class="row"><span>{receipt.title}</span><span>{amountText(receipt.amount, receipt.currency)} {receipt.currency}</span></div>
          {#if receipt.method === 'crypto' && receipt.cryptoAmount}
            <div class="row muted"><span>Paid in {receipt.cryptoAsset}</span><span>{amountText(receipt.cryptoAmount, receipt.cryptoAsset ?? '')} {receipt.cryptoAsset}</span></div>
          {/if}
          <div class="row total"><span>Total</span><span>{amountText(receipt.amount, receipt.currency)} {receipt.currency}</span></div>
        </div>
        </aside>
       </div>
      </div>
    {:else}
      <section class="band">
       <div class="wrap">
        <h1>Checkout</h1>
        <p class="crumbs"><span>{link.businessName}</span><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg><b>{link.title}</b></p>
       </div>
      </section>

      <div class="body">
       <div class="wrap cols">
        <div class="main">
        <ol class="steps" aria-label="Steps">
          <li class="on" aria-current="step"><span>1</span>Review and pay</li>
          <li class="line" aria-hidden="true"></li>
          <li><span>2</span>Receipt</li>
        </ol>

        <div class="narrow-only">
          <h2>Payment for</h2>
          <p class="muted">{link.title}{#if link.description}<br />{link.description}{/if}</p>
          {#if link.amount}<p class="amount">{amountText(link.amount, link.currency)} <small>{link.currency}</small></p>{/if}
        </div>

        {#if !payable}
          <hr />
          <p class="alert alert--error">{closed[link.status] ?? 'This link can’t be paid right now.'}</p>
        {:else}
          {#if form && 'message' in form && form.message}<p class="alert alert--error" role="alert">{form.message}</p>{/if}
          <form method="POST" use:enhance={() => { busy = true; return async ({ update }) => { busy = false; await update({ reset: false }); }; }}>
            <input type="hidden" name="key" value={data.key} />
            {#if !link.amount}
              <div class="field">
                <label for="amount">Amount ({link.currency})</label>
                <input id="amount" name="amount" class="input input--big" class:is-invalid={fields.amount} inputmode="decimal" required value={v.amount ?? ''} placeholder="0.00" on:input={(e) => (typed = e.currentTarget.value)} />
                {#if fields.amount}<span class="error">{fields.amount}</span>{/if}
              </div>
            {/if}

            <hr />
            <h2>Your details</h2>
            <div class="field">
              <label for="payerName">Name</label>
              <input id="payerName" name="payerName" class="input" class:is-invalid={fields.payerName} required minlength="2" maxlength="100" value={v.payerName ?? data.payer.name} autocomplete="name" />
              {#if fields.payerName}<span class="error">{fields.payerName}</span>{/if}
            </div>
            <div class="field">
              <label for="payerEmail">Email for the receipt <span class="opt">(optional)</span></label>
              <input id="payerEmail" name="payerEmail" type="email" class="input" maxlength="200" value={v.payerEmail ?? data.payer.email} autocomplete="email" />
            </div>

            <hr />
            <h2 id="method-title">Select your payment method</h2>
            <div class="methods" role="radiogroup" aria-labelledby="method-title">
              {#if link.acceptCard}
                <label class="m" class:sel={method === 'card'}>
                  <input type="radio" name="method" value="card" bind:group={method} />
                  <span class="m-text"><b>Debit/Credit card</b><small>Test card: no card details are asked for and nothing is charged.</small></span>
                  <svg class="m-icon" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M3 10h18M7 15h3M13 15h2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
                </label>
              {/if}
              {#if link.acceptCrypto && options.length}
                <div class="m" class:sel={method === 'crypto'}>
                  <label class="m-head">
                    <input type="radio" name="method" value="crypto" bind:group={method} />
                    <span class="m-text"><b>Crypto</b><small>{options.map((o) => o.asset).join(', ')}</small></span>
                    <svg class="m-icon" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M10 8.5h3.2a1.75 1.75 0 010 3.5H10m0 0h3.6a1.75 1.75 0 010 3.5H10m0-7v7m1.5-8.5v1.5m0 7v1.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" /></svg>
                  </label>
                  {#if method === 'crypto'}
                    <div class="m-more">
                      <span class="label" id="asset-label">Coin</span>
                      <div class="chips" role="radiogroup" aria-labelledby="asset-label">
                        {#each options as o}
                          <label class="chip"><input type="radio" name="asset" value={o.asset} bind:group={asset} /><span>{o.asset}</span></label>
                        {/each}
                      </div>
                      {#if chosen && chosen.networks.length > 1}
                        <span class="label" id="net-label">Network</span>
                        <div class="chips" role="radiogroup" aria-labelledby="net-label">
                          {#each chosen.networks as n}
                            <label class="chip"><input type="radio" name="network" value={n} bind:group={network} /><span>{NETWORK_NAMES[n] ?? n}</span></label>
                          {/each}
                        </div>
                      {:else}
                        <input type="hidden" name="network" value={network} />
                      {/if}
                      {#if chosen?.amount}<p class="small muted">≈ <b>{amountText(chosen.amount, chosen.asset)} {chosen.asset}</b> ({ASSET_NAMES[chosen.asset] ?? chosen.asset}) at today’s sandbox rate</p>{/if}
                    </div>
                  {/if}
                </div>
              {/if}
            </div>

            <button class="pill pill--block" disabled={busy}>{busy ? 'Paying…' : `Pay${link.amount ? ` ${amountText(link.amount, link.currency)} ${link.currency}` : ''}`}</button>
          </form>
        {/if}
        </div>

        <aside class="side wide-only" aria-label="Order summary">
          <div class="box summary">
            <h2>Order summary</h2>
            <p class="muted biz">{link.businessName}</p>
            <div class="row"><span>{link.title}</span><span>{#if link.amount}{amountText(link.amount, link.currency)} {link.currency}{:else}{typedAmount ? `${typedAmount} ${link.currency}` : 'You choose'}{/if}</span></div>
            {#if link.description}<p class="small muted desc">{link.description}</p>{/if}
            <div class="row total"><span>Total</span><span>{#if link.amount}{amountText(link.amount, link.currency)} {link.currency}{:else}{typedAmount ? `${typedAmount} ${link.currency}` : '—'}{/if}</span></div>
          </div>
          <p class="small muted side-note">Pay by {[link.acceptCard ? 'card' : '', link.acceptCrypto ? 'crypto' : ''].filter(Boolean).join(' or ')}. Your payment goes straight to {link.businessName}.</p>
        </aside>
       </div>
      </div>
    {/if}
  </div>

  <p class="foot">
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="M8 10.5V8a4 4 0 018 0v2.5" fill="none" stroke="currentColor" stroke-width="1.6" /></svg>
    Secured by Diraco Pay{link.sandbox ? ' · Test payments only, no real money or crypto moves' : ''}
  </p>
</div>

<style>
  .page { min-height: 100vh; padding: 3rem 1rem 2rem; background: var(--ad-fill); }
  .sheet { max-width: 34rem; margin: 0 auto; overflow: hidden; border-radius: 28px; background: #ffffff; border: 1px solid var(--ad-border); }

  .top { position: relative; display: grid; place-items: center; padding: 1.75rem 1.5rem 1.5rem; }
  .logo { width: auto; height: 2.5rem; }
  .top-in { position: relative; display: grid; place-items: center; }
  .test-pill { position: absolute; right: 0; top: 50%; transform: translateY(-50%); padding: 0.25rem 0.625rem; border-radius: 999px; background: var(--ad-notice-bg); color: #5b4a2c; font-size: 0.75rem; font-weight: 600; }

  .band { padding: 1.75rem 2rem 2rem; background: var(--ad-fill); }
  .band h1 { margin: 0; font-size: 1.75rem; letter-spacing: -0.02em; }
  .crumbs { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; margin: 0.5rem 0 0; color: var(--ad-muted); }
  .crumbs b { font-weight: 500; color: var(--ad-ink); }

  .body { padding: 1.75rem 2rem 2rem; }
  .body h2 { margin: 0 0 0.75rem; font-size: 1.25rem; letter-spacing: -0.01em; }
  .muted { margin: 0 0 1.5rem; color: var(--ad-muted); line-height: 1.6; }
  .small { font-size: 0.8125rem; }
  hr { margin: 1.75rem 0; border: 0; border-top: 1px solid var(--ad-border); }

  .steps { display: flex; align-items: center; gap: 0.75rem; margin: 0 0 1.75rem; padding: 0; list-style: none; color: var(--ad-muted); font-size: 0.9375rem; }
  .steps li { display: flex; align-items: center; gap: 0.625rem; white-space: nowrap; }
  .steps li span { display: grid; place-items: center; width: 1.75rem; height: 1.75rem; border-radius: 50%; background: #b4b7be; color: #ffffff; font-size: 0.8125rem; font-weight: 600; }
  .steps li.on { color: var(--ad-ink); font-weight: 500; }
  .steps li.on span { background: var(--ad-ink); }
  .steps .line { flex: 1; min-width: 1.5rem; height: 1px; background: var(--ad-border-strong); }

  .amount { margin: -0.75rem 0 0; font-family: var(--ad-heading-font); font-size: 2.25rem; font-weight: 700; letter-spacing: -0.03em; color: var(--ad-ink); font-variant-numeric: tabular-nums; }
  .amount small { font-size: 1rem; color: var(--ad-muted); }
  .input--big { font-size: 1.5rem; font-weight: 600; }
  .opt { color: var(--ad-muted); font-weight: 400; }

  .methods { overflow: hidden; margin-bottom: 1.25rem; border: 1px solid var(--ad-border-strong); border-radius: 22px; }
  .m { display: flex; align-items: center; gap: 1rem; padding: 1.25rem 1.5rem; cursor: pointer; }
  div.m { display: block; padding: 0; }
  .m + .m { border-top: 1px solid var(--ad-border-strong); }
  .m.sel { background: var(--ad-fill); }
  .m-head { display: flex; align-items: center; gap: 1rem; padding: 1.25rem 1.5rem; cursor: pointer; }
  .m input[type='radio'], .m-head input[type='radio'] { flex: none; width: 1.25rem; height: 1.25rem; margin: 0; accent-color: var(--ad-ink); }
  .m-text { display: grid; gap: 0.25rem; flex: 1; }
  .m-text b { font-weight: 500; font-size: 1.0625rem; color: var(--ad-ink); }
  .m-text small { color: var(--ad-muted); font-size: 0.8125rem; }
  .m-icon { flex: none; color: var(--ad-muted); }
  .m-more { display: grid; gap: 0.5rem; padding: 0 1.5rem 1.25rem 3.75rem; }
  .m-more .label { font-size: 0.8125rem; font-weight: 600; color: var(--ad-ink); }
  .m-more p { margin: 0.25rem 0 0; }

  .pill { display: inline-flex; align-items: center; justify-content: center; min-height: 3.25rem; padding: 0.75rem 1.75rem; border: 0; border-radius: 999px; background: var(--ad-ink); color: #ffffff; font: inherit; font-size: 1.0625rem; font-weight: 500; cursor: pointer; }
  .pill:hover:not(:disabled) { background: #2a2e35; }
  .pill:disabled { background: #d4d6db; cursor: not-allowed; }
  .pill--block { width: 100%; }

  .done { display: grid; justify-items: center; gap: 0.5rem; padding: 2.25rem 2rem 2.5rem; text-align: center; background: var(--ad-success-bg); }
  .done h1 { margin: 0.5rem 0 0; font-size: 1.75rem; letter-spacing: -0.02em; }
  .done p { margin: 0; color: var(--ad-text); }
  .done .ref { margin: 0.375rem 0 0.75rem; font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
  .tick { display: grid; place-items: center; width: 3.25rem; height: 3.25rem; border-radius: 50%; background: var(--ad-success); color: #ffffff; }
  .box { border: 1px solid var(--ad-border-strong); border-radius: 18px; }
  .method-box { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 0.75rem; padding: 1.125rem 1.5rem; background: var(--ad-fill); }
  .tag { padding: 0.25rem 0.625rem; border-radius: 8px; background: #ffffff; border: 1px solid var(--ad-border); font-size: 0.75rem; font-weight: 700; }
  .summary { margin-top: 1.5rem; padding: 1.25rem 1.5rem; }
  .summary h2 { margin-bottom: 0.5rem; }
  .row { display: flex; justify-content: space-between; gap: 1rem; padding: 0.5rem 0; margin: 0; font-variant-numeric: tabular-nums; }
  .row.total { margin-top: 0.25rem; padding-top: 0.75rem; border-top: 1px solid var(--ad-border); font-weight: 700; color: var(--ad-ink); }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; word-break: break-all; }

  .foot { max-width: 34rem; margin: 1.25rem auto 0; text-align: center; font-size: 0.75rem; color: var(--ad-muted); }
  .foot svg { display: inline-block; margin-right: 0.25rem; vertical-align: -2px; }

  .wrap { width: 100%; }
  .wide-only { display: none; }

  /* Web layout: a full page with a top bar, full-width bands and two columns. */
  @media (min-width: 960px) {
    .page { padding: 0 0 2.5rem; background: #ffffff; }
    .sheet { max-width: none; border: 0; border-radius: 0; overflow: visible; }
    .wrap { max-width: 1120px; margin: 0 auto; padding-inline: 2rem; }
    .top { display: block; padding: 0; border-bottom: 1px solid var(--ad-border); }
    .top-in { position: relative; display: grid; place-items: center; padding-block: 1.25rem; }
    .test-pill { right: 2rem; }
    .band { padding: 2.5rem 0; }
    .band h1 { font-size: 2.25rem; }
    .done { display: block; padding: 3rem 0; }
    .done-in { display: grid; justify-items: center; gap: 0.5rem; }
    .done h1 { font-size: 2.25rem; }
    .body { padding: 2.5rem 0 1rem; }
    .cols { display: grid; grid-template-columns: minmax(0, 1fr) 24rem; gap: 4rem; align-items: start; }
    .side { position: sticky; top: 1.5rem; }
    .side .summary { margin-top: 0; }
    .wide-only { display: block; }
    .narrow-only { display: none; }
    .steps { max-width: 34rem; }
    .foot { max-width: 1120px; }
  }
  .biz { margin-bottom: 0.75rem; }
  .desc { margin: -0.25rem 0 0.5rem; }
  .side-note { margin: 1rem 0 0; }

  @media (max-width: 640px) {
    .page { padding: 0 0 1.5rem; background: #ffffff; }
    .sheet { border: 0; border-radius: 0; }
    .top { padding: 1.25rem 1.25rem 1rem; }
    .logo { height: 2.125rem; }
    .band, .body, .done { padding-inline: 1.25rem; }
    .steps { gap: 0.5rem; font-size: 0.875rem; }
    .m, .m-head { padding: 1.125rem 1.125rem; }
    .m-more { padding: 0 1.125rem 1.125rem 3.375rem; }
    .foot { padding-inline: 1.25rem; }
  }
  @media print {
    .page { background: #ffffff; padding: 0; }
    .sheet { border: 0; }
    .no-print, .foot { display: none; }
  }
</style>
