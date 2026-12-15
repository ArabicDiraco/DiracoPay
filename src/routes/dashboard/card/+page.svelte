<script lang="ts">
  import type { PageData } from './$types';
  import { amountText } from '$lib/bank';
  import CardFace from '$lib/components/bank/CardFace.svelte';
  import BankGate from '$lib/components/bank/BankGate.svelte';
  import InApp from '$lib/components/bank/InApp.svelte';

  /** The payer's Diraco Pay cards and their settings, to look at. Ordering, locking and limits are done in the Diro app. */
  export let data: PageData;

  $: overview = data.overview;
  $: active = overview?.customer.status === 'active';
  $: cards = data.cards;
  let selected = '';
  $: if (!cards.some((c) => c.id === selected)) selected = (cards.find((c) => c.status === 'active') ?? cards[0])?.id ?? '';
  $: card = cards.find((c) => c.id === selected);
  $: account = card ? overview?.accounts.find((a) => a.id === card?.accountId) : undefined;
</script>

<svelte:head>
  <title>Card — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  <header class="bk-head">
    <div>
      <h1>Card</h1>
      <p>Pay online and in shops from your money account.</p>
    </div>
  </header>

  {#if active && overview}
    {#if !cards.length}
      <section class="bk-grid2">
        <div class="preview"><CardFace card={null} holder={overview.customer.legalName} /></div>
        <InApp compact title="Order your card in the Diro app" text="A virtual card is ready at once; a physical one is sent to you. Both are ordered in the Diro app and show here afterwards." />
      </section>
    {:else if card}
      {#if cards.length > 1}
        <div class="bk-seg picker" role="tablist" aria-label="Cards">
          {#each cards as c}<button type="button" role="tab" class:on={c.id === selected} aria-selected={c.id === selected} on:click={() => (selected = c.id)}>•••• {c.last4}</button>{/each}
        </div>
      {/if}
      <section class="bk-grid2">
        <div class="left">
          <CardFace {card} />
          <dl class="bk-kv bk-panel">
            <dt>Status</dt><dd><span class="bk-status {card.status}">{card.status === 'requested' ? 'not active yet' : card.status}</span></dd>
            <dt>Type</dt><dd>{card.form === 'virtual' ? 'Virtual' : 'Physical'} {card.brand.charAt(0).toUpperCase() + card.brand.slice(1)}</dd>
            <dt>Pays from</dt><dd>{account ? `${account.name} · ${amountText(account.balance.available, account.currency)} ${account.currency}` : card.accountNumber}</dd>
            {#if card.dailyLimit}<dt>Daily limit</dt><dd>{amountText(card.dailyLimit, card.currency)} {card.currency}</dd>{/if}
            {#if card.monthlyLimit}<dt>Monthly limit</dt><dd>{amountText(card.monthlyLimit, card.currency)} {card.currency}</dd>{/if}
            <dt>Online payments</dt><dd>{card.onlinePayments ? 'On' : 'Off'}</dd>
            <dt>Contactless</dt><dd>{card.contactless ? 'On' : 'Off'}</dd>
          </dl>
        </div>
        <InApp compact title="Lock, unlock or change your card in the Diro app"
          text="Locking the card, limits, online payments and contactless are changed in the Diro app and confirmed with Face ID." />
      </section>
    {/if}
  {:else}
    <BankGate />
  {/if}
</div>

<style>
  .left { display: grid; gap: 1.25rem; max-width: 26rem; width: 100%; }
  .picker { justify-self: start; max-width: 100%; }
  .preview { display: grid; gap: 1.25rem; max-width: 26rem; }
</style>
