<script lang="ts">
  import type { PageData } from './$types';
  import { activityLabel, amountText, dateTime } from '$lib/bank';
  import Coin from '$lib/components/bank/Coin.svelte';
  import BankGate from '$lib/components/bank/BankGate.svelte';

  /** Banking activity: money in and out of every account and wallet, newest first, grouped by day. */
  export let data: PageData;

  $: overview = data.overview;
  $: active = overview?.customer.status === 'active';
  $: accounts = overview?.accounts ?? [];
  $: items = data.activity.items;
  $: groups = items.reduce<{ day: string; items: typeof items }[]>((acc, r) => {
    const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(r.postedAtUtc));
    const last = acc[acc.length - 1];
    if (last && last.day === day) last.items.push(r);
    else acc.push({ day, items: [r] });
    return acc;
  }, []);
  $: pages = Math.max(1, Math.ceil(data.activity.total / data.activity.pageSize));
  const link = (account: string | null, page = 1) => {
    const p = new URLSearchParams();
    if (account) p.set('account', account);
    if (page > 1) p.set('page', String(page));
    const q = p.toString();
    return q ? `?${q}` : '?';
  };
</script>

<svelte:head>
  <title>Activity — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  <header class="bk-head">
    <div>
      <h1>Activity</h1>
      <p>Everything in and out of your accounts and wallets. <a href="/dashboard/receipts">Invoice payments</a> have their own list.</p>
    </div>
  </header>

  {#if active && overview}
    {#if accounts.length > 1}
      <nav class="bk-seg filter" aria-label="Account">
        <a class:on={!data.accountId} href={link(null)} aria-current={!data.accountId ? 'page' : undefined} data-sveltekit-noscroll>All</a>
        {#each accounts as a}
          <a class:on={data.accountId === a.id} href={link(a.id)} aria-current={data.accountId === a.id ? 'page' : undefined} data-sveltekit-noscroll>{a.currency} · {a.name}</a>
        {/each}
      </nav>
    {/if}

    <section class="bk-panel" aria-label="Activity">
      {#if data.failed}
        <p class="alert alert--error">Activity can’t be loaded right now. Try again in a moment.</p>
      {:else if groups.length}
        {#each groups as g}
          <p class="day">{g.day}</p>
          <ul class="bk-list">
            {#each g.items as r}
              <li class="bk-row">
                <Coin currency={r.currency} />
                <span class="bk-what"><b>{r.description || activityLabel(r.kind)}</b><em>{activityLabel(r.kind)} · {r.accountNumber} · {dateTime(r.postedAtUtc)}</em></span>
                <span class="end">
                  <span class="bk-amt" class:in={!r.amount.startsWith('-')}>{r.amount.startsWith('-') ? '' : '+'}{amountText(r.amount, r.currency)} {r.currency}</span>
                  <em>Balance {amountText(r.balanceAfter, r.currency)}</em>
                </span>
              </li>
            {/each}
          </ul>
        {/each}
        {#if pages > 1}
          <nav class="pager" aria-label="Pages">
            {#if data.activity.page > 1}<a class="btn btn--secondary" href={link(data.accountId, data.activity.page - 1)}>Newer</a>{:else}<span></span>{/if}
            <span>Page {data.activity.page} of {pages}</span>
            {#if data.activity.page < pages}<a class="btn btn--secondary" href={link(data.accountId, data.activity.page + 1)}>Older</a>{:else}<span></span>{/if}
          </nav>
        {/if}
      {:else}
        <p class="bk-empty">No activity yet. <a href="/dashboard/receive">Receive money or crypto</a> to get started.</p>
      {/if}
    </section>
  {:else}
    <BankGate />
  {/if}
</div>

<style>
  .day { margin: 1.25rem 0 0.25rem; font-size: 0.8125rem; font-weight: 600; color: var(--ad-muted); }
  .day:first-child { margin-top: 0; }
  .end { display: grid; justify-items: end; }
  .end em { font-style: normal; font-size: 0.75rem; color: var(--ad-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .filter { justify-self: start; max-width: 100%; }
  .pager { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-top: 1.25rem; font-size: 0.875rem; color: var(--ad-muted); }
</style>
