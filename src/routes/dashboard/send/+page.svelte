<script lang="ts">
  import type { PageData } from './$types';
  import { amountText, dateTime, NETWORK_NAMES, shortAddress, type BankTransfer } from '$lib/bank';
  import BankGate from '$lib/components/bank/BankGate.svelte';
  import InApp from '$lib/components/bank/InApp.svelte';

  /** Payments: the money that went out and the saved recipients, to look at. Sending and exchanging are done in the Diro app. */
  export let data: PageData;

  $: active = data.overview?.customer.status === 'active';

  const kind = (t: BankTransfer) =>
    t.cryptoAddress ? `Crypto · ${NETWORK_NAMES[t.cryptoNetwork ?? ''] ?? t.cryptoNetwork ?? ''}`
    : t.currency !== t.creditCurrency ? 'Exchange'
    : t.rail ? 'Bank payment' : 'Diraco account';
  const to = (t: BankTransfer) =>
    t.beneficiaryName || (t.cryptoAddress ? shortAddress(t.cryptoAddress) : t.currency !== t.creditCurrency ? `${t.currency} → ${t.creditCurrency}` : t.toAccountNumber) || t.reference;
  const icon = (t: BankTransfer) => (t.cryptoAddress ? '◈' : t.currency !== t.creditCurrency ? '⇄' : '↗');
</script>

<svelte:head>
  <title>Payments — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  <header class="bk-head rise">
    <div>
      <h1>Payments</h1>
      <p>Money you sent, exchanged or withdrew, and the people you pay.</p>
    </div>
  </header>

  {#if !active}
    <BankGate />
  {:else}
    <InApp title="Send money in the Diro app" text="Sending to a Diraco account or a bank, crypto withdrawals and exchanges are done in the Diro app on your iPhone, confirmed with Face ID. They show here as soon as they are made." />

    <div class="layout">
      <section class="bk-panel rise" style="--d: 60ms" aria-labelledby="out-title">
        <h2 id="out-title">Sent</h2>
        {#if data.transfers.length}
          <ul class="bk-list">
            {#each data.transfers as t}
              <li class="bk-row">
                <span class="bk-icon" aria-hidden="true">{icon(t)}</span>
                <span class="bk-what">
                  <b>{to(t)}</b>
                  <em>{kind(t)} · {dateTime(t.createdAtUtc)}{t.description ? ` · ${t.description}` : ''}</em>
                </span>
                <span class="bk-amt">
                  −{amountText(t.amount, t.currency)} {t.currency}
                  {#if t.currency !== t.creditCurrency}<span class="sub">+{amountText(t.creditAmount, t.creditCurrency)} {t.creditCurrency}</span>{/if}
                  {#if t.status !== 'completed'}<span class="bk-status {t.status}">{t.status.replace(/_/g, ' ')}</span>{/if}
                </span>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="bk-empty">Nothing sent yet.</p>
        {/if}
      </section>

      <section class="bk-panel rise" style="--d: 100ms" aria-labelledby="rec-title">
        <h2 id="rec-title">Saved recipients</h2>
        {#if data.beneficiaries.length}
          <ul class="bk-list">
            {#each data.beneficiaries as b}
              <li class="bk-row">
                <span class="bk-icon" aria-hidden="true">{b.name.slice(0, 1).toUpperCase()}</span>
                <span class="bk-what">
                  <b>{b.name}</b>
                  <em>{b.iban ?? b.accountNumber ?? ''}{b.bankName ? ` · ${b.bankName}` : ''}</em>
                </span>
                <span class="cur">{b.currency}</span>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="bk-empty">No saved recipients. Add them in the Diro app.</p>
        {/if}
      </section>
    </div>
  {/if}
</div>

<style>
  .layout { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 1.5rem; align-items: start; margin-top: 1.5rem; }
  .layout > * { min-width: 0; }
  .bk-amt { display: grid; justify-items: end; gap: 0.125rem; }
  .sub { font-size: 0.75rem; font-weight: 500; color: var(--ad-muted); }
  .cur { font-size: 0.8125rem; font-weight: 600; color: var(--ad-muted); }
  @media (max-width: 960px) {
    .layout { grid-template-columns: minmax(0, 1fr); }
  }
</style>
