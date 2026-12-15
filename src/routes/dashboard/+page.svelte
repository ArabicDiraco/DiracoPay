<script lang="ts">
  import { page } from '$app/stores';
  import type { PageData } from './$types';
  import InApp from '$lib/components/bank/InApp.svelte';
  import BankGate from '$lib/components/bank/BankGate.svelte';
  import BusinessHome from '$lib/components/bank/BusinessHome.svelte';
  import PersonalOverview from '$lib/components/bank/PersonalOverview.svelte';

  /**
   * Overview of the Diraco Pay banking app: balances of the payer's accounts and crypto wallets, the card, quick actions
   * and the latest activity, in the design of the Diro app's Home. The website only shows the bank: opening an account
   * and every change are done in the Diro app.
   */
  export let data: PageData;

  $: user = $page.data.user;
  $: firstName = (user?.displayName ?? '').split(' ')[0] || 'there';
  $: business = data.membership?.type === 'business';
  $: overview = data.overview;
  $: active = overview?.customer.status === 'active';
  $: card = data.cards.find((c) => c.status === 'active') ?? data.cards.find((c) => c.status !== 'cancelled');

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

</script>

<svelte:head>
  <title>Overview — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  {#if !(active && overview && !business && overview.accounts.length)}
  <header class="bk-head rise">
    <div>
      <p class="date">{today}</p>
      <h1>{business && active ? overview?.customer.displayName : `${greeting}, ${firstName}`}</h1>
    </div>
    {#if active && business}
      <div class="bk-actions">
        <a href="/dashboard/sales" class="btn btn--secondary">Sales</a>
        <a href="/dashboard/get-paid" class="btn">Payment links</a>
      </div>
    {/if}
  </header>
  {/if}

  {#if active && overview && business}
    <BusinessHome {overview} sales={data.sales} approvals={data.approvals} role={data.membership?.role ?? 'viewer'} />
  {:else if active && overview && overview.accounts.length}
    <PersonalOverview {overview} accountId={data.accountId} activity={data.activity} statement={data.statement} pending={data.pending} {card}
      {greeting} name={user?.displayName ?? ''} />
  {:else if data.bankConfigured && !data.bankError && !data.membership}
    <InApp title="Open your Diraco account in the Diro app"
      text="Accounts are opened in the Diro app on your iPhone: you verify your identity there. Afterwards your accounts, card and activity show here too." />
  {:else}
    <BankGate />
  {/if}
</div>

<style>
  .rise { animation: rise 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) both; animation-delay: var(--d, 0ms); }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .rise { animation: none; } }

  .date { margin: 0 0 0.375rem; font-size: 0.875rem; color: var(--ad-muted); }

</style>
