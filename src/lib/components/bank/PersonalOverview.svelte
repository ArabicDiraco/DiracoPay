<script lang="ts">
  import { activityLabel, amountText, ASSET_NAMES, isCrypto, type BankActivity, type BankCard, type BankOverview, type BankStatement, type BankTransfer } from '$lib/bank';
  import CardFace from './CardFace.svelte';
  import Coin from './Coin.svelte';
  import InApp from './InApp.svelte';

  /**
   * The personal overview as an account summary: this month's statement of the chosen account (balance on the 1st,
   * money in and out, reserved, available), the card and what it can spend, payments still in progress and the posted
   * activity, monthly statements to download, common actions and the list of accounts and wallets.
   * Desktop: a website header (white, balance in ink, quick actions as pill links), summary and activity on the left,
   * actions and accounts on the right. Phone: one column in the Diro app look (blue gradient header, round icons).
   */
  export let overview: BankOverview;
  export let accountId: string | null = null;
  export let activity: BankActivity[] = [];
  export let statement: BankStatement | null = null;
  export let pending: BankTransfer[] = [];
  export let card: BankCard | null | undefined = null;
  /** For the Diro-style header: "Good evening" and the person's name. */
  export let greeting = 'Hello';
  export let name = '';

  $: accounts = overview.accounts;
  $: main = accounts.find((a) => a.id === accountId) ?? accounts.find((a) => !isCrypto(a.currency)) ?? accounts[0];
  $: cur = main?.currency ?? '';
  $: decimals = main ? (main.balance.available.split('.')[1] ?? '').length : 2;
  $: fmt = (minor: number) => amountText((Math.abs(minor) / 10 ** decimals).toFixed(decimals), cur);
  $: cardSpend = -(statement?.lines ?? []).filter((r) => r.cardId && r.amountMinor < 0).reduce((t, r) => t + r.amountMinor, 0);
  $: held = main && !/^0(\.0+)?$/.test(main.balance.held);
  $: cardAccount = card ? accounts.find((a) => a.id === card?.accountId) : undefined;

  const short = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso));
  const monthLong = (y: number, m: number) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m, 1)));
  const todayKey = new Date().toISOString().slice(0, 10);
  const yesterdayKey = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const dayName = (iso: string) => { const k = iso.slice(0, 10); return k === todayKey ? 'Today' : k === yesterdayKey ? 'Yesterday' : short(iso); };
  /** The account holder, as the bank knows them (the Diro app greets the same name). */
  $: who = overview.customer.displayName || name || overview.customer.legalName || '';
  $: initials = (who || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  $: [whole, frac] = (main ? amountText(main.balance.available, cur) : '0').split('.');
  /** Quick actions as in the Diro app, but only the ones that show something: changes are made in the app. */
  $: quick = main ? [
    { href: '/dashboard/activity', label: 'Activity', icon: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01' },
    { href: '/dashboard/card', label: 'Card details', icon: 'M3 6.5h18v11H3zM3 10h18M7 14.5h3' },
    { href: `/dashboard/receive?account=${main.id}`, label: 'Account details', icon: 'M4 21V10l8-6 8 6v11M9 21v-6h6v6' },
    { href: '/dashboard/accounts', label: 'Accounts', icon: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5' },
    { href: '/dashboard/receipts', label: 'Invoices', icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' }
  ] : [];
  $: openedOn = statement ? short(statement.from + 'T00:00:00Z') : '';

  /** Months since the account was opened, newest first (at most twelve), each a statement to download. */
  $: months = (() => {
    if (!main) return [];
    const now = new Date(), start = new Date(main.createdAtUtc);
    const list: { key: string; name: string; range: string; current: boolean }[] = [];
    let y = now.getUTCFullYear(), m = now.getUTCMonth();
    while (list.length < 12 && (y > start.getUTCFullYear() || (y === start.getUTCFullYear() && m >= start.getUTCMonth()))) {
      const current = list.length === 0;
      const last = current ? now.getUTCDate() : new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      const mon = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m, 1)));
      list.push({ key: `${y}-${String(m + 1).padStart(2, '0')}`, name: monthLong(y, m), range: `1–${last} ${mon}${current ? ' · so far' : ''}`, current });
      if (--m < 0) { m = 11; y--; }
    }
    return list;
  })();

  let tab: 'activity' | 'statements' = 'activity';
  $: posted = activity.slice(0, 10);
  const pendingLabel = (t: BankTransfer) => t.status === 'pending_approval' ? 'Waiting for approval' : t.status === 'compliance_review' ? 'Being checked' : 'On its way';
  const pendingTitle = (t: BankTransfer) => t.description || (t.beneficiaryName ? `To ${t.beneficiaryName}` : t.cryptoAddress ? `To ${t.cryptoAddress.slice(0, 8)}…${t.cryptoAddress.slice(-4)}` : t.toAccountNumber ? `To ${t.toAccountNumber}` : 'Payment');
</script>

{#if main}
  <div class="sum">
    <section class="summary rise" style="--d: 40ms" aria-labelledby="sum-title">
      <div class="hero">
        <div class="who">
          <span class="av" aria-hidden="true">{initials}</span>
          <span><em>{greeting}</em><b>{who}</b></span>
        </div>
        <p class="cap" id="sum-title">Available balance · {main.name}</p>
        <p class="big"><small>{cur}</small> {whole}{#if frac}<span class="frac">.{frac}</span>{/if}</p>
        <p class="pill">Sandbox · sample balance, no money moves</p>
        <div class="hero-acts">
          <a href="/app" class="h-btn dark">Add money in the app</a>
          <button type="button" class="h-btn light" on:click={() => (tab = 'statements')}>Statements</button>
        </div>
      </div>

      <div class="sheet">
        <h2 class="sec">Quick actions</h2>
        <ul class="quick">
          {#each quick as q}
            <li><a href={q.href}><span class="q-ic"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={q.icon} /></svg></span>{q.label}</a></li>
          {/each}
        </ul>

        <div class="sum-body">
          <div class="stmt">
            <h2 class="sec">This month on {main.name} <span class="acc-no">{main.number}</span></h2>
            {#if statement}
              <dl class="lines">
                <div><dt>Balance on {openedOn}</dt><dd>{amountText(statement.openingBalance, cur)}</dd></div>
                <div><dt>Money in</dt><dd class="in">+{amountText(statement.totalIn, cur)}</dd></div>
                <div><dt>Money out</dt><dd>−{amountText(statement.totalOut.replace('-', ''), cur)}</dd></div>
                {#if cardSpend > 0}<div class="sub"><dt>of which by card</dt><dd>{fmt(cardSpend)}</dd></div>{/if}
                <div class="tot"><dt>Balance today</dt><dd>{amountText(statement.closingBalance, cur)}</dd></div>
                <div><dt>Reserved for pending payments</dt><dd>{held ? '−' : ''}{amountText(main.balance.held, cur)}</dd></div>
                <div class="tot end"><dt>Available balance</dt><dd>{amountText(main.balance.available, cur)} {cur}</dd></div>
              </dl>
            {/if}
          </div>

          <aside class="spend" aria-label="Card">
            <CardFace {card} holder={overview.customer.legalName} href="/dashboard/card" />
            <dl class="spend-figs">
              {#if card && cardAccount}
                <div><dt>Available to spend</dt><dd>{amountText(cardAccount.balance.available, cardAccount.currency)} <small>{cardAccount.currency}</small></dd></div>
                <div><dt>Card</dt><dd class="st">{card.status === 'active' ? 'Active' : card.status === 'frozen' ? 'Locked' : card.status === 'requested' ? 'Not active yet' : card.status}{card.dailyLimit ? ` · ${amountText(card.dailyLimit, card.currency)} a day` : ''}</dd></div>
              {:else}
                <div><dt>No card yet</dt><dd class="st">Order a card in the Diro app.</dd></div>
              {/if}
            </dl>
          </aside>
        </div>
      </div>
    </section>

    <section class="bk-panel tabs rise" style="--d: 100ms">
      <div class="tablist" role="tablist" aria-label="Activity and statements">
        <button type="button" role="tab" id="t-act" aria-controls="p-act" aria-selected={tab === 'activity'} class:on={tab === 'activity'} on:click={() => (tab = 'activity')}>Recent activity</button>
        <button type="button" role="tab" id="t-st" aria-controls="p-st" aria-selected={tab === 'statements'} class:on={tab === 'statements'} on:click={() => (tab = 'statements')}>Statements</button>
      </div>

      {#if tab === 'activity'}
        <div role="tabpanel" id="p-act" aria-labelledby="t-act">
          {#if pending.length}
            <h3 class="grp">Pending</h3>
            <ul class="rows">
              {#each pending as t}
                <li>
                  <span class="d">{dayName(t.createdAtUtc)}</span>
                  <span class="w"><b>{pendingTitle(t)}</b><em>{pendingLabel(t)} · {t.reference}</em></span>
                  <span class="a">−{amountText(t.amount, t.currency)} {t.currency}</span>
                </li>
              {/each}
            </ul>
          {/if}
          <h3 class="grp">Posted</h3>
          {#if posted.length}
            <ul class="rows">
              {#each posted as r}
                <li>
                  <span class="d">{dayName(r.postedAtUtc)}</span>
                  <span class="w"><b>{r.description || activityLabel(r.kind)}</b><em>{activityLabel(r.kind)} · {r.transactionReference}</em></span>
                  <span class="a" class:in={r.amountMinor > 0}>{r.amountMinor > 0 ? '+' : ''}{amountText(r.amount, r.currency)} {r.currency}</span>
                </li>
              {/each}
            </ul>
            <a class="more" href="/dashboard/activity">See all activity</a>
          {:else}
            <p class="bk-empty">Nothing on this account yet.</p>
          {/if}
        </div>
      {:else}
        <div role="tabpanel" id="p-st" aria-labelledby="t-st">
          <ul class="rows st-rows">
            {#each months as mo}
              <li>
                <span class="w"><b>{mo.name}</b><em>{mo.range}</em></span>
                <a class="a dl" href="/dashboard/statement?account={main.id}&month={mo.key}" download data-sveltekit-reload>Download CSV</a>
              </li>
            {/each}
          </ul>
          <p class="note">Statements list every payment in and out of {main.name}, with the balance after each one.</p>
        </div>
      {/if}
    </section>

    <aside class="rail">
      <InApp compact title="Send, exchange or lock your card" text="Every change is made in the Diro app on your iPhone and confirmed with Face ID. The website only shows your money." />

      <section class="bk-panel accts rise" style="--d: 180ms" aria-labelledby="ac-title">
        <h2 id="ac-title" class="sec">Your accounts</h2>
        <ul class="acc-list">
          {#each accounts as a}
            <li>
              <a href="?account={a.id}" data-sveltekit-noscroll aria-current={a.id === main.id ? 'true' : undefined}>
                <Coin currency={a.currency} />
                <span class="w"><b>{amountText(a.balance.available, a.currency)} <small>{a.currency}</small></b><em>{isCrypto(a.currency) ? ASSET_NAMES[a.currency] : a.name} · …{a.number.slice(-4)}</em></span>
              </a>
            </li>
          {/each}
        </ul>
        {#if overview.totals.length}
          <dl class="acc-total">
            <dt>Total</dt>
            <dd>{#each overview.totals as t}<span>{amountText(t.available, t.currency)} {t.currency}</span>{/each}</dd>
          </dl>
        {/if}
      </section>
    </aside>
  </div>
{/if}

<style>
  .rise { animation: rise 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) both; animation-delay: var(--d, 0ms); }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .rise { animation: none; } }

  .sum { display: grid; grid-template-columns: minmax(0, 1fr) minmax(16rem, 20rem); grid-template-areas: 'summary rail' 'tabs rail'; gap: 1.5rem; align-items: start; }
  .summary { grid-area: summary; border-radius: 24px; overflow: hidden; background: #ffffff; box-shadow: 0 1px 2px rgba(14, 42, 63, 0.06), 0 12px 32px rgba(14, 42, 63, 0.08); }

  /* Website: a clean white header (who and the two actions on one row, then the balance in ink) and quick actions as
     a row of pill links. Phone keeps the Diro app look: the blue gradient header and round icons (see the 720px block). */
  .hero { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'who acts' 'cap cap' 'big big' 'pill pill'; align-items: center; padding: 1.75rem 1.75rem 1.5rem; color: var(--ad-ink); background: #ffffff; border-bottom: 1px solid var(--ad-line); }
  .who { grid-area: who; display: flex; align-items: center; gap: 0.875rem; margin-bottom: 1.75rem; }
  .av { display: grid; place-items: center; width: 2.75rem; height: 2.75rem; border-radius: 999px; background: var(--ad-fill); color: var(--ad-ink); font-family: var(--ad-heading-font); font-weight: 700; }
  .who em { display: block; font-style: normal; font-size: 0.8125rem; color: var(--ad-muted); }
  .who b { display: block; font-family: var(--ad-heading-font); font-size: 1.0625rem; font-weight: 700; }
  .hero .cap { grid-area: cap; margin: 0; font-size: 0.875rem; font-weight: 600; color: var(--ad-muted); }
  .hero .big { grid-area: big; margin: 0.25rem 0 0.75rem; font-family: var(--ad-heading-font); font-size: clamp(2.5rem, 4vw, 3.25rem); font-weight: 800; letter-spacing: -0.03em; line-height: 1.05; font-variant-numeric: tabular-nums; }
  .hero .big small { font-size: 0.45em; font-weight: 700; color: var(--ad-muted); letter-spacing: 0; }
  .hero .big .frac { font-size: 1em; }
  .pill { grid-area: pill; justify-self: start; margin: 0; padding: 0.3rem 0.75rem; border-radius: 999px; background: var(--ad-fill); font-size: 0.8125rem; color: var(--ad-muted); }
  .hero-acts { grid-area: acts; align-self: start; display: flex; gap: 0.625rem; flex-wrap: wrap; justify-content: flex-end; }
  .h-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 2.625rem; padding: 0 1.25rem; border: 0; border-radius: 999px; font: inherit; font-size: 0.9375rem; font-weight: 600; text-decoration: none; cursor: pointer; transition: background 0.15s; }
  .h-btn.dark { order: 2; background: var(--ad-ink); color: #ffffff; }
  .h-btn.light { order: 1; background: var(--ad-fill); color: var(--ad-ink); }
  .h-btn.light:hover { background: #e9eaee; }

  .sheet { position: relative; padding: 1.5rem 1.75rem 1.75rem; background: #ffffff; }
  .sec { margin: 0 0 1rem; font-family: var(--ad-heading-font); font-size: 1.25rem; font-weight: 700; letter-spacing: -0.01em; }
  .sec .acc-no { display: block; margin-top: 0.25rem; font-family: var(--font-sans); font-size: 0.8125rem; font-weight: 500; color: var(--ad-muted); font-variant-numeric: tabular-nums; }
  .sheet > .sec:first-child { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .quick { display: flex; flex-wrap: wrap; gap: 0.5rem; list-style: none; margin: 0 0 1.75rem; padding: 0; }
  .quick a { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.5rem 1rem 0.5rem 0.75rem; border-radius: 999px; background: var(--ad-fill); font-size: 0.875rem; font-weight: 600; color: var(--ad-ink); text-decoration: none; white-space: nowrap; transition: background 0.15s; }
  .quick a:hover { background: #e9eaee; }
  .q-ic { display: grid; place-items: center; color: #2b57a0; }
  .q-ic svg { width: 18px; height: 18px; }
  .acc-total { display: flex; justify-content: space-between; gap: 1rem; margin: 0.75rem 0 0; padding-top: 0.75rem; border-top: 1px solid var(--ad-line); font-family: var(--ad-heading-font); }
  .acc-total dt, .acc-total dd { margin: 0; }
  .acc-total dd { display: grid; justify-items: end; gap: 0.125rem; font-weight: 700; font-variant-numeric: tabular-nums; }
  .tabs { grid-area: tabs; }
  .rail { grid-area: rail; display: grid; gap: 1.25rem; min-width: 0; }


  .sum-body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(15rem, 19rem); }
  .stmt { padding: 0 1.75rem 0 0; min-width: 0; }
  .cap { margin: 0; font-size: 0.8125rem; font-weight: 600; color: var(--ad-muted); }
  .big { margin: 0.375rem 0 1.25rem; font-family: var(--ad-heading-font); font-size: clamp(2.25rem, 3.4vw, 3rem); font-weight: 800; letter-spacing: -0.035em; line-height: 1; font-variant-numeric: tabular-nums; }
  .big small { font-size: 0.42em; font-weight: 700; letter-spacing: 0; color: var(--ad-muted); }

  .lines { margin: 0; font-size: 0.9375rem; }
  .lines div { display: flex; justify-content: space-between; gap: 1rem; padding: 0.5rem 0; }
  .lines dt { color: var(--ad-muted); }
  .lines dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .lines dd.in { color: var(--ad-success); }
  .lines .sub { padding-top: 0; }
  .lines .sub dt, .lines .sub dd { padding-left: 1rem; font-size: 0.8125rem; font-weight: 500; color: var(--ad-muted); }
  .lines .tot { border-top: 1px solid var(--ad-line); margin-top: 0.25rem; padding-top: 0.75rem; }
  .lines .tot dt { color: var(--ad-text); font-weight: 600; }
  .lines .end dd { font-family: var(--ad-heading-font); font-size: 1.125rem; font-weight: 800; }

  .spend { display: grid; align-content: start; gap: 1.25rem; padding: 1.25rem; border-radius: 20px; background: #f4f5f7; min-width: 0; }
  .spend-figs { display: grid; gap: 0.875rem; margin: 0; }
  .spend-figs dt { font-size: 0.75rem; font-weight: 600; color: var(--ad-muted); }
  .spend-figs dd { margin: 0.125rem 0 0; font-family: var(--ad-heading-font); font-size: 1.25rem; font-weight: 700; font-variant-numeric: tabular-nums; }
  .spend-figs dd small { font-size: 0.75rem; color: var(--ad-muted); }
  .spend-figs dd.st { font-family: inherit; font-size: 0.875rem; font-weight: 500; text-transform: none; }


  .tablist { display: flex; gap: 1.75rem; margin: -0.25rem 0 1rem; border-bottom: 1px solid var(--ad-line); }
  .tablist button { position: relative; padding: 0.5rem 0 0.875rem; border: 0; background: none; font: inherit; font-size: 0.9375rem; font-weight: 600; color: var(--ad-muted); cursor: pointer; }
  .tablist button.on { color: var(--ad-text); }
  .tablist button.on::after { content: ''; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; border-radius: 2px; background: var(--ad-text); }
  .grp { margin: 1rem 0 0.25rem; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ad-muted); }
  .grp:first-child { margin-top: 0; }

  .rows { list-style: none; margin: 0; padding: 0; }
  .rows li { display: grid; grid-template-columns: 5.5rem minmax(0, 1fr) auto; align-items: center; gap: 1rem; padding: 0.75rem 0; border-bottom: 1px solid var(--ad-line); }
  .rows li:last-child { border-bottom: 0; }
  .rows .d { font-size: 0.8125rem; color: var(--ad-muted); white-space: nowrap; }
  .w { display: grid; min-width: 0; }
  .w b, .w em { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .w b { font-weight: 600; }
  .w em { font-style: normal; font-size: 0.75rem; color: var(--ad-muted); }
  .rows .a { font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; }
  .rows .a.in { color: var(--ad-success); }
  .st-rows li { grid-template-columns: minmax(0, 1fr) auto; }
  .dl, .more { color: var(--ad-text); font-weight: 600; }
  .dl { font-size: 0.875rem; }
  .more { display: inline-block; margin-top: 1rem; font-size: 0.875rem; }
  .note { margin: 0.75rem 0 0; font-size: 0.8125rem; color: var(--ad-muted); }

  .rail .bk-panel { padding: 1.25rem; }
  .acc-list { list-style: none; margin: 0.75rem 0 0; padding: 0; }
  .acc-list a { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 0.75rem; margin: 0 -0.625rem; padding: 0.5rem 0.625rem; border-radius: 12px; color: inherit; text-decoration: none; }
  .acc-list a:hover { background: var(--ad-fill); }
  .acc-list a[aria-current='true'] { background: var(--ad-fill); }
  .acc-list b { font-variant-numeric: tabular-nums; }
  .acc-list b small { font-size: 0.75rem; font-weight: 600; color: var(--ad-muted); }

  @media (max-width: 1200px) {
    .sum { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'summary' 'tabs' 'rail'; }
    .rail { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .rail > :global(.bk-sandbox) { grid-column: 1 / -1; }
  }

  /* phone: app style — card first, balance, a pill to send, then activity and accounts */
  @media (max-width: 720px) {
    .sum { grid-template-areas: 'summary' 'tabs' 'rail'; gap: 1rem; }
      .sum-body { grid-template-columns: minmax(0, 1fr); }
    .spend { order: -1; }
    .spend :global(.bank-card) { max-width: 22rem; margin: 0 auto; width: 100%; }
    .spend-figs { grid-template-columns: 1fr 1fr; }
    .stmt { padding: 0; }
    /* phone: the Diro app header and round quick actions */
    .hero { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'who' 'cap' 'big' 'pill' 'acts'; padding: 1.5rem 1.25rem 2.5rem; color: #ffffff; border: 0; background: linear-gradient(180deg, #1f4e96 0%, #2b6cb8 38%, #6295d1 78%, #b9d4ec 100%); }
    .av { width: 3rem; height: 3rem; background: #ffffff; color: #0e2a3f; }
    .who em { color: rgba(255, 255, 255, 0.85); font-size: 0.875rem; }
    .hero .cap { color: rgba(255, 255, 255, 0.9); font-weight: 500; }
    .hero .big small { color: rgba(255, 255, 255, 0.85); }
    .pill { background: rgba(255, 255, 255, 0.22); color: #ffffff; }
    .hero-acts { justify-content: flex-start; margin-top: 1.5rem; gap: 0.75rem; }
    .h-btn { min-height: 2.875rem; padding: 0 1.5rem; font-family: var(--ad-heading-font); font-size: 1rem; font-weight: 700; }
    .h-btn.dark { order: 1; background: #0e2a3f; }
    .h-btn.light { order: 2; background: #ffffff; color: #0e2a3f; }
    .sheet { margin-top: -1.25rem; padding: 1.25rem; border-radius: 28px 28px 0 0; }
    .sheet > .sec:first-child { position: static; width: auto; height: auto; overflow: visible; clip: auto; }
    .quick { flex-wrap: nowrap; gap: 1rem; overflow-x: auto; scrollbar-width: none; margin-right: -1.25rem; padding-right: 1.25rem; }
    .quick::-webkit-scrollbar { display: none; }
    .quick a { display: grid; justify-items: center; gap: 0.5rem; width: 5.5rem; padding: 0; background: none; font-size: 0.8125rem; font-weight: 400; text-align: center; color: var(--ad-muted); white-space: normal; }
    .quick a:hover { background: none; }
    .q-ic { width: 3.5rem; height: 3.5rem; border-radius: 999px; background: #f4f5f7; }
    .q-ic svg { width: 22px; height: 22px; }
    .sum-body { gap: 1.25rem; }
    .lines { font-size: 0.875rem; }
    .tabs { padding: 1.25rem; }
    .rows li { grid-template-columns: minmax(0, 1fr) auto; gap: 0.25rem 0.75rem; }
    .rows .d { grid-column: 1 / -1; font-size: 0.75rem; }
    .rail { grid-template-columns: minmax(0, 1fr); }
  }
</style>
