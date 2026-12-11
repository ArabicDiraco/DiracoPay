<script lang="ts">
  import { page } from '$app/stores';
  import { CURRENCIES, formatDate, formatMoney } from '$lib/payment';

  /** Every payment, newest first, grouped by day, with a filter per currency. */
  $: receipts = ($page.data.receipts ?? []) as import('$lib/server/store').Receipt[];

  let filter: string = 'All';
  $: list = filter === 'All' ? receipts : receipts.filter((r) => r.currency === filter);
  $: groups = list.reduce<{ day: string; items: typeof list }[]>((acc, r) => {
    const day = formatDate(r.createdAtUtc).replace(/,.*$/, '');
    const last = acc[acc.length - 1];
    if (last && last.day === day) last.items.push(r);
    else acc.push({ day, items: [r] });
    return acc;
  }, []);
  $: totals = CURRENCIES.map((c) => ({
    currency: c,
    total: list.filter((r) => r.currency === c).reduce((s, r) => s + r.amount, 0)
  })).filter((t) => t.total > 0);
</script>

<svelte:head>
  <title>Activity — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<header class="head rise">
  <div>
    <p class="kicker">Dashboard</p>
    <h1>Activity</h1>
  </div>
  <div class="filter" role="group" aria-label="Currency">
    {#each ['All', ...CURRENCIES] as c}
      <button type="button" class:on={filter === c} aria-pressed={filter === c} on:click={() => (filter = c)}>{c}</button>
    {/each}
  </div>
</header>

<div class="layout">
  <section class="card list rise" style="--d: 60ms" aria-label="Payments">
    {#if groups.length}
      {#each groups as g}
        <p class="day">{g.day}</p>
        <ul class="rows">
          {#each g.items as r}
            <li>
              <a href="/payments/{r.id}">
                <span class="row-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
                </span>
                <span class="row-main"><b>{r.reference}</b><em>To DIRACO · {r.id}</em></span>
                <span class="row-end"><strong>− {formatMoney(r.amount, r.currency)}</strong><span class="status" class:status--test={r.status === 'Test'}>{r.status === 'Test' ? 'Test' : 'Paid'}</span></span>
              </a>
            </li>
          {/each}
        </ul>
      {/each}
    {:else}
      <div class="empty">
        <h2>No payments {filter === 'All' ? 'yet' : `in ${filter}`}</h2>
        <p>Pay an invoice in the Diraco Pay app and it shows up here.</p>
        <a href="/app" class="btn">Get the App</a>
      </div>
    {/if}
  </section>

  <aside class="summary rise" style="--d: 120ms" aria-label="Summary">
    <p class="sum-label">{filter === 'All' ? 'All payments' : `Payments in ${filter}`}</p>
    <p class="sum-count">{list.length}</p>
    <dl>
      {#each totals as t}
        <div><dt>Total {t.currency}</dt><dd>{formatMoney(t.total, t.currency)}</dd></div>
      {:else}
        <div><dt>Total</dt><dd>—</dd></div>
      {/each}
    </dl>
    <a href="/dashboard/receipts" class="btn btn--secondary btn--block">See receipts</a>
  </aside>
</div>

<style>
  .head {
    display: flex;
    justify-content: space-between;
    align-items: end;
    flex-wrap: wrap;
    gap: 1rem;
    margin-bottom: 1.5rem;
  }

  h1 {
    margin: 0;
    font-size: clamp(2rem, 3.4vw, 2.75rem);
    letter-spacing: -0.035em;
    line-height: 1.05;
  }

  .filter {
    display: flex;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: 999px;
    background: #ffffff;
    box-shadow: var(--shadow-md);
  }

  .filter button {
    padding: 0.375rem 0.875rem;
    border: 0;
    border-radius: 999px;
    background: none;
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--ad-muted);
    cursor: pointer;
  }

  .filter button.on {
    background: var(--ad-ink);
    color: #ffffff;
  }

  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 17rem;
    gap: 1.5rem;
    align-items: start;
  }

  .day {
    margin: 1.25rem 0 0.25rem;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--ad-muted);
  }

  .day:first-child {
    margin-top: 0;
  }

  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .rows li + li {
    border-top: 1px dashed var(--ad-line);
  }

  .rows a {
    display: flex;
    align-items: center;
    gap: 0.875rem;
    margin: 0 -0.75rem;
    padding: 0.75rem;
    border-radius: var(--radius-md);
    color: inherit;
    text-decoration: none;
  }

  .rows a:hover {
    background: var(--ad-band);
  }

  .row-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 50%;
    background: var(--ad-ink);
    color: #ffffff;
  }

  .row-main {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .row-main b {
    font-size: 0.9375rem;
    color: var(--ad-ink);
  }

  .row-main em {
    font-style: normal;
    font-size: 0.8125rem;
    color: var(--ad-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row-end {
    display: grid;
    justify-items: end;
    gap: 0.25rem;
  }

  .row-end strong {
    color: var(--ad-ink);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .empty {
    padding: 2rem 0;
    text-align: center;
  }

  .empty h2 {
    margin: 0 0 0.5rem;
    font-size: 1.25rem;
  }

  .empty p {
    margin: 0 0 1.25rem;
    color: var(--ad-muted);
  }

  .summary {
    position: sticky;
    top: 6rem;
    padding: 1.5rem;
    border-radius: var(--radius-xl);
    background: var(--ad-ink);
    color: #ffffff;
  }

  .sum-label {
    margin: 0;
    font-size: 0.875rem;
    color: rgba(255, 255, 255, 0.65);
  }

  .sum-count {
    margin: 0.25rem 0 1.25rem;
    font-family: var(--ad-heading-font);
    font-weight: 800;
    font-size: 3rem;
    line-height: 1;
    letter-spacing: -0.03em;
  }

  dl {
    margin: 0 0 1.5rem;
    font-size: 0.875rem;
  }

  dl div {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.5rem 0;
    border-top: 1px dashed rgba(255, 255, 255, 0.18);
  }

  dt {
    color: rgba(255, 255, 255, 0.65);
  }

  dd {
    margin: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .summary .btn {
    background: #ffffff;
    color: var(--ad-ink);
  }

  .rise {
    animation: rise 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) both;
    animation-delay: var(--d, 0ms);
  }

  @keyframes rise {
    from { opacity: 0; transform: translateY(12px); }
    to { opacity: 1; transform: none; }
  }

  @media (prefers-reduced-motion: reduce) {
    .rise { animation: none; }
  }

  @media (max-width: 1100px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }

    .summary {
      position: static;
      order: -1;
    }
  }
</style>
