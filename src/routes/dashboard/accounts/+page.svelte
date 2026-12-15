<script lang="ts">
  import type { PageData } from './$types';
  import { amountText, ASSET_NAMES } from '$lib/bank';
  import Coin from '$lib/components/bank/Coin.svelte';
  import BankGate from '$lib/components/bank/BankGate.svelte';
  import InApp from '$lib/components/bank/InApp.svelte';

  /** Accounts and crypto wallets: balances and numbers. New accounts and wallets are opened in the Diro app. */
  export let data: PageData;

  $: overview = data.overview;
  $: active = overview?.customer.status === 'active';
  $: accounts = overview?.accounts ?? [];
</script>

<svelte:head>
  <title>Accounts — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  <header class="bk-head">
    <div>
      <h1>Accounts and wallets</h1>
      <p>Money in four currencies and crypto in one place.</p>
    </div>
  </header>

  {#if active && overview}
    <section class="bk-panel" aria-labelledby="list-title">
      <h2 id="list-title">Your accounts</h2>
      <ul class="bk-list">
        {#each accounts as a}
          <li class="bk-row">
            <Coin currency={a.currency} />
            <span class="bk-what">
              <b>{a.name}</b>
              <em>{a.number} · {ASSET_NAMES[a.currency] ?? a.currency}{a.status !== 'active' ? ` · ${a.status}` : ''}</em>
            </span>
            <span class="right">
              <span class="bk-amt">{amountText(a.balance.available, a.currency)} {a.currency}</span>
              <span class="links"><a href="/dashboard/receive?account={a.id}">Account details</a><a href="/dashboard/activity?account={a.id}">Activity</a></span>
            </span>
          </li>
        {/each}
      </ul>
    </section>

    <InApp title="Open an account or wallet in the Diro app"
      text="New accounts in AED, EUR, USD or GBP and wallets for USDC, Bitcoin and Ether are opened in the Diro app. They show here as soon as they are open." />
  {:else}
    <BankGate />
  {/if}
</div>

<style>
  .right { display: grid; justify-items: end; gap: 0.125rem; }
  .links { display: flex; gap: 0.75rem; font-size: 0.8125rem; }
  .links a { color: var(--ad-ink); font-weight: 600; }
</style>
