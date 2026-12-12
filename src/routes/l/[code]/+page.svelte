<script lang="ts">
  import '$lib/bank.css';
  import { enhance } from '$app/forms';
  import type { ActionData, PageData } from './$types';
  import { amountText, ASSET_NAMES, dateTime, NETWORK_NAMES } from '$lib/bank';

  /** Public pay page of a payment link or QR code: the customer pays the business by card or crypto (sandbox). */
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
  const closed: Record<string, string> = { paid: 'This link has already been paid.', cancelled: 'The business has switched this link off.', expired: 'This link has expired.' };
</script>

<svelte:head>
  <title>Pay {link.businessName} — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="container wrap">
  <section class="card rise">
    <div class="biz">
      <span class="mark" aria-hidden="true">{link.businessName.charAt(0).toUpperCase()}</span>
      <div><p class="eyebrow">Pay</p><h1>{link.businessName}</h1></div>
    </div>

    {#if receipt}
      <div class="done" role="status">
        <span class="tick" aria-hidden="true">✓</span>
        <h2>Payment sent</h2>
        <p class="big">{amountText(receipt.amount, receipt.currency)} <small>{receipt.currency}</small></p>
        <dl class="bk-kv">
          <dt>For</dt><dd>{receipt.title}</dd>
          <dt>Paid with</dt><dd>{receipt.method === 'card' ? 'Card' : `${amountText(receipt.cryptoAmount ?? '0', receipt.cryptoAsset ?? '')} ${receipt.cryptoAsset} on ${NETWORK_NAMES[receipt.cryptoNetwork ?? ''] ?? receipt.cryptoNetwork}`}</dd>
          <dt>Reference</dt><dd>{receipt.reference}</dd>
          {#if receipt.providerReference}<dt>{receipt.method === 'card' ? 'Authorisation' : 'Transaction'}</dt><dd class="mono">{receipt.providerReference}</dd>{/if}
          <dt>Date</dt><dd>{dateTime(receipt.createdAtUtc)}</dd>
        </dl>
        <button type="button" class="btn btn--secondary" on:click={() => window.print()}>Print receipt</button>
      </div>
    {:else}
      <div class="what">
        <h2>{link.title}</h2>
        {#if link.description}<p>{link.description}</p>{/if}
        {#if link.amount}<p class="big">{amountText(link.amount, link.currency)} <small>{link.currency}</small></p>{/if}
      </div>

      {#if !payable}
        <p class="alert alert--error">{closed[link.status] ?? 'This link can’t be paid right now.'}</p>
      {:else}
        {#if form && 'message' in form && form.message}<p class="alert alert--error" role="alert">{form.message}</p>{/if}
        <form method="POST" use:enhance={() => { busy = true; return async ({ update }) => { busy = false; await update({ reset: false }); }; }}>
          <input type="hidden" name="key" value={data.key} />
          <input type="hidden" name="method" value={method} />
          {#if !link.amount}
            <div class="field">
              <label for="amount">Amount ({link.currency})</label>
              <input id="amount" name="amount" class="input input--big" class:is-invalid={fields.amount} inputmode="decimal" required value={v.amount ?? ''} placeholder="0.00" />
              {#if fields.amount}<span class="error">{fields.amount}</span>{/if}
            </div>
          {/if}

          {#if link.acceptCard && link.acceptCrypto}
            <div class="bk-seg" role="tablist" aria-label="Pay with">
              <button type="button" role="tab" aria-selected={method === 'card'} class:on={method === 'card'} on:click={() => (method = 'card')}>Card</button>
              <button type="button" role="tab" aria-selected={method === 'crypto'} class:on={method === 'crypto'} on:click={() => (method = 'crypto')}>Crypto</button>
            </div>
          {/if}

          {#if method === 'card'}
            <div class="sandbox-card">
              <b>Test card</b>
              <span>Sandbox: no card details are asked for and nothing is charged. A test card payment is approved straight away.</span>
            </div>
          {:else}
            <div class="field">
              <span class="label" id="asset-label">Coin</span>
              <div class="chips" role="radiogroup" aria-labelledby="asset-label">
                {#each options as o}
                  <label class="chip"><input type="radio" name="asset" value={o.asset} bind:group={asset} /><span>{o.asset}</span></label>
                {/each}
              </div>
            </div>
            {#if chosen && chosen.networks.length > 1}
              <div class="field">
                <span class="label" id="net-label">Network</span>
                <div class="chips" role="radiogroup" aria-labelledby="net-label">
                  {#each chosen.networks as n}
                    <label class="chip"><input type="radio" name="network" value={n} bind:group={network} /><span>{NETWORK_NAMES[n] ?? n}</span></label>
                  {/each}
                </div>
              </div>
            {:else}
              <input type="hidden" name="network" value={network} />
            {/if}
            {#if chosen?.amount}<p class="crypto-amt">≈ <b>{amountText(chosen.amount, chosen.asset)} {chosen.asset}</b> ({ASSET_NAMES[chosen.asset] ?? chosen.asset}) at today’s sandbox rate</p>{/if}
          {/if}

          <div class="field">
            <label for="payerName">Your name</label>
            <input id="payerName" name="payerName" class="input" class:is-invalid={fields.payerName} required minlength="2" maxlength="100" value={v.payerName ?? data.payer.name} autocomplete="name" />
            {#if fields.payerName}<span class="error">{fields.payerName}</span>{/if}
          </div>
          <div class="field">
            <label for="payerEmail">Email for the receipt <span class="opt">(optional)</span></label>
            <input id="payerEmail" name="payerEmail" type="email" class="input" maxlength="200" value={v.payerEmail ?? data.payer.email} autocomplete="email" />
          </div>
          <button class="btn btn--block" disabled={busy}>{busy ? 'Paying…' : `Pay${link.amount ? ` ${amountText(link.amount, link.currency)} ${link.currency}` : ''}${method === 'crypto' && asset ? ` with ${asset}` : ''}`}</button>
        </form>
      {/if}
    {/if}

    <p class="foot">Secured by Diraco Pay{link.sandbox ? ' · Sandbox: test payments only, no real money or crypto moves' : ''}</p>
  </section>
</div>

<style>
  .wrap { display: grid; justify-items: center; padding-block: 2.5rem 4rem; }
  .card { display: grid; gap: 1.25rem; width: 100%; max-width: 30rem; padding: 2rem; border-radius: var(--radius-xl); background: #ffffff; border: 1px solid var(--ad-border); }
  .biz { display: flex; align-items: center; gap: 0.875rem; }
  .mark { display: grid; place-items: center; width: 3rem; height: 3rem; border-radius: 14px; background: var(--ad-ink); color: #ffffff; font-family: var(--ad-heading-font); font-size: 1.25rem; font-weight: 700; }
  .eyebrow { margin: 0; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ad-muted); }
  h1 { margin: 0; font-size: 1.375rem; letter-spacing: -0.02em; }
  .what { padding: 1.25rem; border-radius: var(--radius-lg); background: #ffffff; border: 1px solid var(--ad-border); }
  .what h2 { margin: 0; font-size: 1.0625rem; }
  .what p { margin: 0.375rem 0 0; color: var(--ad-muted); font-size: 0.9375rem; }
  .big { margin: 0.75rem 0 0 !important; font-family: var(--ad-heading-font); font-size: 2.25rem !important; font-weight: 700; letter-spacing: -0.03em; color: var(--ad-ink) !important; font-variant-numeric: tabular-nums; }
  .big small { font-size: 1rem; color: var(--ad-muted); }
  form { display: grid; gap: 0.25rem; }
  form .bk-seg { margin-bottom: 1rem; }
  .input--big { font-size: 1.5rem; font-weight: 600; }
  .sandbox-card { display: grid; gap: 0.25rem; margin-bottom: 1rem; padding: 0.875rem 1rem; border-radius: 12px; background: var(--ad-notice-bg); font-size: 0.8125rem; color: #5b4a2c; }
  .sandbox-card b { color: #3f331e; font-size: 0.875rem; }
  .crypto-amt { margin: 0 0 1rem; font-size: 0.875rem; color: var(--ad-muted); }
  .crypto-amt b { color: var(--ad-ink); }
  .done { display: grid; gap: 0.75rem; justify-items: center; text-align: center; }
  .done h2 { margin: 0; }
  .done .big { margin: 0 !important; }
  .done .bk-kv { width: 100%; text-align: left; padding: 1rem; border-radius: var(--radius-lg); background: #ffffff; border: 1px solid var(--ad-border); }
  .tick { display: grid; place-items: center; width: 3.5rem; height: 3.5rem; border-radius: 50%; background: var(--ad-success-bg); color: #1d5737; font-size: 1.5rem; font-weight: 700; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8125rem; }
  .foot { margin: 0; text-align: center; font-size: 0.75rem; color: var(--ad-muted); }
  @media (max-width: 640px) {
    .wrap { padding-block: 1rem 2rem; }
    .card { padding: 1.25rem; border: 1px solid var(--ad-border); }
  }
</style>
