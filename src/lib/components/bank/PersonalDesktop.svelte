<script lang="ts">
  import { activityLabel, amountText, ASSET_NAMES, isCrypto, type BankActivity, type BankCard, type BankOverview } from '$lib/bank';
  import CardFace from './CardFace.svelte';
  import Coin from './Coin.svelte';
  import SandboxNote from './SandboxNote.svelte';

  /**
   * Personal overview on a desktop, laid out like a card-account statement page: the card and the key figures of the
   * chosen account at the top, the activity as a table, and the accounts, wallets and card in a column on the right.
   * Phones keep the stacked overview.
   */
  export let overview: BankOverview;
  export let activity: BankActivity[] = [];
  export let card: BankCard | null | undefined = null;

  $: accounts = overview.accounts;
  $: money = accounts.filter((a) => !isCrypto(a.currency));
  $: crypto = accounts.filter((a) => isCrypto(a.currency));
  let chosenId: string | null = null;
  $: main = accounts.find((a) => a.id === chosenId) ?? money[0] ?? accounts[0];

  const monthStart = (() => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); })();
  const monthName = new Date().toLocaleDateString('en-GB', { month: 'long' });
  $: thisMonth = activity.filter((r) => r.accountId === main?.id && Date.parse(r.postedAtUtc) >= monthStart);
  $: sum = (rows: BankActivity[]) => rows.reduce((t, r) => t + r.amountMinor, 0);
  $: decimals = main ? (main.balance.available.split('.')[1] ?? '').length : 2;
  $: fmt = (minor: number) => amountText((Math.abs(minor) / 10 ** decimals).toFixed(decimals), main?.currency ?? '');
  $: moneyIn = sum(thisMonth.filter((r) => r.amountMinor > 0));
  $: cardSpend = -sum(thisMonth.filter((r) => r.cardId && r.amountMinor < 0));
  $: moneyOut = -sum(thisMonth.filter((r) => r.amountMinor < 0));

  let filter = 'all';
  $: rows = (filter === 'all' ? activity : activity.filter((r) => r.accountId === filter)).slice(0, 12);
  const day = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(new Date(iso));
  const time = (iso: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(new Date(iso));
  $: zero = (v: string) => /^0(\.0+)?$/.test(v);
</script>

{#if main}
  <section class="hero rise" style="--d: 40ms" aria-labelledby="hero-title">
    <div class="hero-card"><CardFace {card} holder={overview.customer.legalName} href="/dashboard/card" /></div>

    <div class="hero-main">
      <div class="hero-top">
        <div>
          <p id="hero-title" class="label">{main.name} · {ASSET_NAMES[main.currency] ?? main.currency} · {main.number}</p>
          <p class="big">{amountText(main.balance.available, main.currency)} <small>{main.currency}</small></p>
          <p class="cap">Available balance</p>
        </div>
        {#if accounts.length > 1}
          <label class="pick">
            <span class="sr-only">Account</span>
            <select class="input" value={main.id} on:change={(e) => (chosenId = e.currentTarget.value)}>
              {#each accounts as a}<option value={a.id}>{a.currency} · {a.name}</option>{/each}
            </select>
          </label>
        {/if}
      </div>

      <dl class="figs">
        <div><dt>Reserved</dt><dd>{amountText(main.balance.held, main.currency)} <small>{main.currency}</small></dd><span>{zero(main.balance.held) ? 'Nothing pending' : 'For pending payments'}</span></div>
        <div><dt>In · {monthName}</dt><dd>{fmt(moneyIn)} <small>{main.currency}</small></dd><span>Received this month</span></div>
        <div><dt>Out · {monthName}</dt><dd>{fmt(moneyOut)} <small>{main.currency}</small></dd><span>{cardSpend > 0 ? `${fmt(cardSpend)} by card` : 'Paid and sent this month'}</span></div>
      </dl>

      <div class="acts">
        <a href="/dashboard/send" class="btn btn--sm">Send</a>
        <a href="/dashboard/receive?account={main.id}" class="btn btn--secondary btn--sm">Receive</a>
        <a href="/dashboard/send?tab=exchange" class="btn btn--secondary btn--sm">Exchange</a>
        <a href="/pay" class="btn btn--secondary btn--sm">Pay invoice</a>
        <a href="/dashboard/card" class="btn btn--secondary btn--sm">Card settings</a>
      </div>
    </div>
  </section>

  <div class="cols">
    <section class="bk-panel rise" style="--d: 100ms" aria-labelledby="act-title">
      <div class="act-head">
        <h2 id="act-title">Recent activity</h2>
        <div class="bk-seg small" role="group" aria-label="Show activity of">
          <button type="button" class:on={filter === 'all'} aria-pressed={filter === 'all'} on:click={() => (filter = 'all')}>All</button>
          {#each accounts as a}
            <button type="button" class:on={filter === a.id} aria-pressed={filter === a.id} on:click={() => (filter = a.id)}>{a.currency}</button>
          {/each}
        </div>
      </div>
      {#if rows.length}
        <table class="tbl">
          <thead><tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col">Account</th><th scope="col" class="num">Amount</th></tr></thead>
          <tbody>
            {#each rows as r}
              <tr>
                <td class="when"><b>{day(r.postedAtUtc)}</b><span>{time(r.postedAtUtc)}</span></td>
                <td class="what"><b>{r.description || activityLabel(r.kind)}</b><span>{activityLabel(r.kind)} · {r.transactionReference}</span></td>
                <td class="acc"><span class="acc-in"><Coin currency={r.currency} />{r.currency} · …{r.accountNumber.slice(-4)}</span></td>
                <td class="num" class:in={r.amountMinor > 0}>{r.amountMinor > 0 ? '+' : ''}{amountText(r.amount, r.currency)} {r.currency}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        <a class="all" href="/dashboard/activity">View all activity</a>
      {:else}
        <p class="bk-empty">No activity yet. Receive money or crypto to get started.</p>
      {/if}
    </section>

    <aside class="rail">
      <section class="bk-panel rise" style="--d: 140ms" aria-labelledby="acc-title">
        <div class="rail-head"><h2 id="acc-title">Accounts</h2><a href="/dashboard/accounts">Open</a></div>
        <ul class="bk-list">
          {#each money as a}
            <li class="bk-row"><Coin currency={a.currency} /><span class="bk-what"><b>{a.name}</b><em>…{a.number.slice(-4)}</em></span><span class="bk-amt">{amountText(a.balance.available, a.currency)}</span></li>
          {/each}
        </ul>
      </section>
      <section class="bk-panel rise" style="--d: 180ms" aria-labelledby="cr-title">
        <div class="rail-head"><h2 id="cr-title">Crypto</h2><a href="/dashboard/accounts">Add</a></div>
        {#if crypto.length}
          <ul class="bk-list">
            {#each crypto as a}
              <li class="bk-row"><Coin currency={a.currency} /><span class="bk-what"><b>{ASSET_NAMES[a.currency] ?? a.currency}</b><em>{a.currency}</em></span><span class="bk-amt">{amountText(a.balance.available, a.currency)}</span></li>
            {/each}
          </ul>
        {:else}
          <p class="note">Hold USDC, Bitcoin and Ether next to your money.</p>
          <a href="/dashboard/accounts" class="btn btn--secondary btn--sm">Add a wallet</a>
        {/if}
      </section>
      <SandboxNote />
    </aside>
  </div>
{/if}

<style>
  .rise { animation: rise 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) both; animation-delay: var(--d, 0ms); }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .rise { animation: none; } }

  .hero { display: grid; grid-template-columns: minmax(16rem, 21rem) minmax(0, 1fr); gap: 2.25rem; align-items: center; padding: 1.75rem; border-radius: var(--radius-xl); background: #ffffff; box-shadow: var(--shadow-md); }
  .hero-card { min-width: 0; }
  .hero-main { display: grid; gap: 1.375rem; min-width: 0; }
  .hero-top { display: flex; justify-content: space-between; align-items: start; gap: 1rem; }
  .label { margin: 0; font-size: 0.8125rem; color: var(--ad-muted); font-variant-numeric: tabular-nums; }
  .big { margin: 0.375rem 0 0; font-family: var(--ad-heading-font); font-size: clamp(2.25rem, 3.4vw, 3rem); font-weight: 800; letter-spacing: -0.035em; line-height: 1; font-variant-numeric: tabular-nums; }
  .big small { font-size: 0.42em; font-weight: 700; letter-spacing: 0; color: var(--ad-muted); }
  .cap { margin: 0.375rem 0 0; font-size: 0.8125rem; font-weight: 600; }
  .pick select { min-height: 2.5rem; padding-block: 0.375rem; font-size: 0.875rem; }

  .figs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 0; padding: 1rem 0; border-block: 1px solid var(--ad-line); }
  .figs div { display: grid; gap: 0.1875rem; padding: 0 1.25rem; min-width: 0; }
  .figs div:first-child { padding-left: 0; }
  .figs div + div { border-left: 1px solid var(--ad-line); }
  .figs dt { font-size: 0.75rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ad-muted); }
  .figs dd { margin: 0; font-family: var(--ad-heading-font); font-size: 1.25rem; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .figs small { font-size: 0.75rem; color: var(--ad-muted); letter-spacing: 0; }
  .figs span { font-size: 0.75rem; color: var(--ad-muted); }
  .acts { display: flex; flex-wrap: wrap; gap: 0.5rem; }

  .cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(16rem, 20rem); gap: 1.5rem; align-items: start; }
  .rail { display: grid; gap: 1.25rem; min-width: 0; }
  .rail .bk-panel { padding: 1.25rem; }
  .rail-head { display: flex; justify-content: space-between; align-items: baseline; }
  .rail-head h2 { margin: 0; font-size: 1rem; }
  .rail-head a, .all { font-size: 0.8125rem; font-weight: 600; color: var(--ad-ink); }
  .rail .bk-row { padding: 0.625rem 0; }
  .rail .bk-amt { font-size: 0.875rem; }
  .note { margin: 0.5rem 0 0.75rem; font-size: 0.8125rem; color: var(--ad-muted); }

  .act-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 1rem; }
  .act-head h2 { margin: 0; }
  .small { flex: 0 1 auto; }
  .small button { padding: 0.3125rem 0.75rem; font-size: 0.8125rem; }

  .tbl { width: 100%; border-collapse: collapse; font-size: 0.875rem; }
  .tbl th { padding: 0.625rem 0.75rem; text-align: left; font-size: 0.75rem; font-weight: 600; color: var(--ad-muted); background: var(--ad-fill); }
  .tbl th:first-child { border-radius: 10px 0 0 10px; }
  .tbl th:last-child { border-radius: 0 10px 10px 0; }
  .tbl td { padding: 0.75rem; border-bottom: 1px solid var(--ad-line); vertical-align: middle; }
  .tbl tr:last-child td { border-bottom: 0; }
  .tbl td span { display: block; font-size: 0.75rem; color: var(--ad-muted); }
  .when { white-space: nowrap; }
  .what { max-width: 0; width: 50%; }
  .what b, .what span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block; }
  .acc { white-space: nowrap; }
  .tbl .acc-in { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; color: var(--ad-ink); }
  .acc :global(.bk-coin) { width: 1.5rem; height: 1.5rem; font-size: 0.5rem; }
  .tbl .num { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .tbl td.num.in { color: var(--ad-success); }
  .all { display: inline-block; margin-top: 1rem; }

  @media (max-width: 1200px) {
    .hero { grid-template-columns: minmax(14rem, 17rem) minmax(0, 1fr); gap: 1.5rem; }
    .cols { grid-template-columns: minmax(0, 1fr); }
    .rail { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
</style>
