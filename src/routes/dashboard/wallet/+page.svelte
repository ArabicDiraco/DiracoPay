<script lang="ts">
  import { page } from '$app/stores';
  import { amountText, ASSET_NAMES, isCrypto, type BankAccount } from '$lib/bank';
  import BankGate from '$lib/components/bank/BankGate.svelte';
  import Coin from '$lib/components/bank/Coin.svelte';
  import InApp from '$lib/components/bank/InApp.svelte';

  /** Crypto wallets: balances and where to receive, to look at. Sending, swapping and withdrawing crypto are done in the Diro app. */
  $: overview = $page.data.overview;
  $: active = overview?.customer.status === 'active';
  $: wallets = ((overview?.accounts ?? []) as BankAccount[]).filter((a) => isCrypto(a.currency));
</script>

<svelte:head>
  <title>Wallet — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  <header class="bk-head rise">
    <div>
      <h1>Wallet</h1>
      <p>Your crypto wallets and what is in them.</p>
    </div>
  </header>

  {#if !active}
    <BankGate />
  {:else}
    <section class="bk-panel rise" style="--d: 60ms" aria-labelledby="w-title">
      <h2 id="w-title">Crypto wallets</h2>
      {#if wallets.length}
        <ul class="bk-list">
          {#each wallets as w}
            <li class="bk-row">
              <Coin currency={w.currency} />
              <span class="bk-what"><b>{ASSET_NAMES[w.currency] ?? w.currency}</b><em>{w.name} · <a href="/dashboard/receive?account={w.id}">Receive address</a> · <a href="/dashboard/activity?account={w.id}">Activity</a></em></span>
              <span class="bk-amt">{amountText(w.balance.available, w.currency)} {w.currency}</span>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="bk-empty">No crypto wallet yet. Open one in the Diro app.</p>
      {/if}
    </section>

    <InApp title="Send or swap crypto in the Diro app" text="Withdrawing crypto to an address, swapping and opening a new wallet are done in the Diro app on your iPhone, confirmed with Face ID, so your money stays safe." />
  {/if}
</div>

<style>
  .bk-what em a { color: inherit; }
  section + :global(.in-app) { margin-top: 1.5rem; }
</style>
