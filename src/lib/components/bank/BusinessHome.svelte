<script lang="ts">
  import { amountText, ASSET_NAMES, dateTime, isCrypto, money, NETWORK_NAMES, type BankOverview, type BankSales, type BankTransfer } from '$lib/bank';
  import Coin from './Coin.svelte';
  import SalesChart from './SalesChart.svelte';
  import SandboxNote from './SandboxNote.svelte';

  /**
   * Home of a business account: what came in today, this week and this month, a chart of sales per day, quick ways to
   * get paid, the latest sales, payments waiting for a second approval, and the balances. To look at only: creating
   * links and approving payments are done in the Diro app.
   */
  export let overview: BankOverview;
  export let sales: BankSales | null;
  export let approvals: BankTransfer[] = [];
  export let role = 'viewer';

  $: main = overview.accounts.find((a) => !isCrypto(a.currency))?.currency ?? 'AED';
  $: totals = sales?.totals.find((t) => t.currency === main) ?? sales?.totals[0] ?? null;
  $: cur = totals?.currency ?? main;
  $: days = (sales?.days ?? []).filter((d) => d.currency === cur);
  $: mainAccount = overview.accounts.find((a) => a.currency === cur) ?? overview.accounts[0];
  $: canApprove = ['owner', 'admin', 'approver'].includes(role);
</script>

<div class="kpis rise" style="--d: 60ms">
  <div class="kpi">
    <span>Sales today</span>
    <b>{amountText(totals?.today ?? '0.00', cur)} <small>{cur}</small></b>
  </div>
  <div class="kpi">
    <span>Last 7 days</span>
    <b>{amountText(totals?.week ?? '0.00', cur)} <small>{cur}</small></b>
  </div>
  <div class="kpi">
    <span>This month</span>
    <b>{totals?.countMonth ?? 0} <small>{(totals?.countMonth ?? 0) === 1 ? 'sale' : 'sales'}</small></b>
    <em>{amountText(totals?.netMonth ?? '0.00', cur)} {cur} after fees</em>
  </div>
  <div class="kpi kpi--dark">
    <span>Balance</span>
    <b>{amountText(mainAccount?.balance.available ?? '0.00', cur)} <small>{cur}</small></b>
    <em>{mainAccount?.number ?? ''}</em>
  </div>
</div>

<div class="split">
  <section class="bk-panel rise" style="--d: 120ms" aria-labelledby="chart-title">
    <div class="sec-head">
      <h2 id="chart-title">Sales per day</h2>
      <a href="/dashboard/sales">All sales</a>
    </div>
    <p class="sub">Last 14 days · {ASSET_NAMES[cur] ?? cur}</p>
    {#if days.some((d) => d.amount !== '0.00' && Number(d.amount) > 0)}
      <SalesChart {days} currency={cur} />
    {:else}
      <p class="bk-empty">No sales yet. Share a payment link or a QR code to get your first payment.</p>
    {/if}
  </section>

  <section class="getpaid rise" style="--d: 160ms" aria-labelledby="gp-title">
    <h2 id="gp-title">Get paid</h2>
    <p>Customers pay by card or crypto. The money lands in your {cur} account, minus a small fee. New payment links and QR codes are made in the Diro app.</p>
    <p class="gp-count">{sales?.activeLinks ?? 0} active {(sales?.activeLinks ?? 0) === 1 ? 'link' : 'links'} · <a href="/dashboard/get-paid">See them</a></p>
  </section>
</div>

{#if approvals.length}
  <section class="bk-panel rise" style="--d: 200ms" aria-labelledby="ap-title">
    <div class="sec-head"><h2 id="ap-title">Waiting for approval <span class="count">{approvals.length}</span></h2></div>
    <ul class="bk-list">
      {#each approvals as t}
        <li class="bk-row ap">
          <Coin currency={t.currency} />
          <span class="bk-what">
            <b>{t.beneficiaryName ?? t.toAccountNumber ?? t.cryptoAddress ?? t.reference}</b>
            <em>{t.description || t.reference} · {dateTime(t.createdAtUtc)}{t.cryptoNetwork ? ` · ${NETWORK_NAMES[t.cryptoNetwork] ?? t.cryptoNetwork}` : ''}</em>
          </span>
          <span class="bk-amt">{money(t.amount, t.currency)}</span>
        </li>
      {/each}
    </ul>
    <p class="hint">{canApprove ? 'Approve or reject these in the Diro app.' : 'An owner, admin or approver decides on these in the Diro app.'}</p>
  </section>
{/if}

<div class="split split--even">
  <section class="bk-panel rise" style="--d: 240ms" aria-labelledby="rs-title">
    <div class="sec-head"><h2 id="rs-title">Latest sales</h2><a href="/dashboard/sales">See all</a></div>
    {#if sales?.recent.length}
      <ul class="bk-list">
        {#each sales.recent.slice(0, 6) as p}
          <li class="bk-row">
            <span class="bk-icon method" aria-hidden="true">{p.method === 'card' ? '▭' : '◈'}</span>
            <span class="bk-what"><b>{p.payerName}</b><em>{p.linkTitle} · {p.method === 'card' ? 'Card' : `${p.cryptoAsset} on ${NETWORK_NAMES[p.cryptoNetwork ?? ''] ?? p.cryptoNetwork}`} · {dateTime(p.createdAtUtc)}</em></span>
            <span class="bk-amt in">+{amountText(p.amount, p.currency)} {p.currency}</span>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="bk-empty">Sales show here as soon as a customer pays.</p>
    {/if}
  </section>

  <section class="bk-panel rise" style="--d: 280ms" aria-labelledby="bal-title">
    <div class="sec-head"><h2 id="bal-title">Accounts</h2><a href="/dashboard/accounts">All accounts</a></div>
    <ul class="bk-list">
      {#each overview.accounts as a}
        <li class="bk-row">
          <Coin currency={a.currency} />
          <span class="bk-what"><b>{a.name}</b><em>{isCrypto(a.currency) ? 'Wallet' : 'Account'} · {a.number}</em></span>
          <span class="bk-amt">{amountText(a.balance.available, a.currency)} {a.currency}</span>
        </li>
      {/each}
    </ul>
    <div class="acts">
      <a href="/dashboard/send" class="btn btn--secondary btn--sm">Payouts</a>
      <a href="/dashboard/card" class="btn btn--secondary btn--sm">Cards</a>
      <a href="/dashboard/team" class="btn btn--secondary btn--sm">Team</a>
    </div>
  </section>
</div>

<SandboxNote>Business sandbox: payment links and QR codes take test payments only. No real card is charged and no crypto moves.</SandboxNote>

<style>
  .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; }
  .kpi { display: grid; gap: 0.25rem; align-content: start; padding: 1.125rem 1.25rem; border-radius: var(--radius-lg); background: #f4f5f7; border: 0; min-width: 0; }
  .kpi span { font-size: 0.8125rem; color: var(--ad-muted); }
  .kpi b { font-family: var(--ad-heading-font); font-size: clamp(1.25rem, 1.9vw, 1.5rem); letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
  .kpi b small { white-space: nowrap; }
  .kpi small { font-size: 0.8125rem; font-weight: 600; color: var(--ad-muted); letter-spacing: 0; }
  .kpi em { font-style: normal; font-size: 0.75rem; color: var(--ad-muted); font-variant-numeric: tabular-nums; }
  .kpi--dark { background: var(--ad-ink); color: #ffffff; }
  .kpi--dark span, .kpi--dark small, .kpi--dark em { color: rgba(255, 255, 255, 0.7); }

  .split { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); gap: 1.5rem; align-items: start; }
  .split--even { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .split > * { min-width: 0; }

  .sec-head { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; }
  .sec-head h2 { margin: 0; }
  .sec-head a { font-size: 0.875rem; font-weight: 600; color: var(--ad-ink); }
  .sub { margin: 0.25rem 0 0.75rem; font-size: 0.8125rem; color: var(--ad-muted); }
  .count { display: inline-grid; place-items: center; min-width: 1.5rem; height: 1.5rem; margin-left: 0.375rem; padding: 0 0.375rem; border-radius: 999px; background: var(--ad-notice-bg); color: #5b4a2c; font-size: 0.75rem; vertical-align: 0.125rem; }

  .getpaid { display: grid; gap: 0.875rem; padding: 1.5rem; border-radius: var(--radius-xl); background: #f4f5f7; border: 0; }
  .getpaid h2 { margin: 0; font-size: 1.125rem; }
  .getpaid > p { margin: 0; font-size: 0.875rem; color: var(--ad-muted); }
  .gp-count { font-size: 0.8125rem !important; }
  .gp-count a { color: var(--ad-ink); font-weight: 600; }

  .ap { grid-template-columns: auto minmax(0, 1fr) auto auto; }
  .hint { margin: 0.75rem 0 0; font-size: 0.8125rem; color: var(--ad-muted); }
  .method { font-size: 1rem; }
  .acts { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 1rem; }

  @media (max-width: 1100px) {
    .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 960px) {
    .split, .split--even { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 640px) {
    .ap { grid-template-columns: auto minmax(0, 1fr) auto; }
  }
</style>
