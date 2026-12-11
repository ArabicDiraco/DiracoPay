<script lang="ts">
  import { page } from '$app/stores';
  import { enhance } from '$app/forms';
  import type { ActionData, PageData } from './$types';
  import { activityLabel, amountText, ASSET_NAMES, COUNTRIES, dateTime, isCrypto, MONEY } from '$lib/bank';
  import Coin from '$lib/components/bank/Coin.svelte';
  import SandboxNote from '$lib/components/bank/SandboxNote.svelte';
  import CardFace from '$lib/components/bank/CardFace.svelte';
  import BankGate from '$lib/components/bank/BankGate.svelte';
  import BusinessHome from '$lib/components/bank/BusinessHome.svelte';
  import PersonalDesktop from '$lib/components/bank/PersonalDesktop.svelte';

  /**
   * Overview of the Diraco Pay banking app: balances of the payer's accounts and crypto wallets, the card, quick actions
   * (send, receive, exchange, card, pay an invoice) and the latest activity. Before there is an account: the form to open one.
   */
  export let data: PageData;
  export let form: ActionData;

  $: user = $page.data.user;
  $: firstName = (user?.displayName ?? '').split(' ')[0] || 'there';
  $: business = data.membership?.type === 'business';
  $: overview = data.overview;
  $: active = overview?.customer.status === 'active';
  $: accounts = overview?.accounts ?? [];
  $: money = accounts.filter((a) => !isCrypto(a.currency));
  $: crypto = accounts.filter((a) => isCrypto(a.currency));
  let chosenId: string | null = null;
  $: card = data.cards.find((c) => c.status === 'active') ?? data.cards.find((c) => c.status !== 'cancelled');
  $: main = accounts.find((a) => a.id === chosenId) ?? money[0] ?? accounts[0];

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  const countries = COUNTRIES;
  let v: Record<string, string>;
  $: v = (form as { values?: Record<string, string> } | null)?.values ?? { legalName: user?.displayName ?? '', countryCode: 'AE', currency: 'AED' };
  $: fields = ((form as { fields?: Record<string, string> } | null)?.fields ?? {}) as Record<string, string>;
  let busy = false;
</script>

<svelte:head>
  <title>Overview — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  <header class="bk-head rise">
    <div>
      <p class="date">{today}</p>
      <h1>{business && active ? overview?.customer.displayName : `${greeting}, ${firstName}`}</h1>
    </div>
    {#if active && business}
      <div class="bk-actions">
        <a href="/dashboard/sales" class="btn btn--secondary">Sales</a>
        <a href="/dashboard/get-paid?new=link" class="btn">Get paid</a>
      </div>
    {:else if active}
      <div class="bk-actions mob-only">
        <a href="/dashboard/receive" class="btn btn--secondary">Receive</a>
        <a href="/dashboard/send" class="btn">Send</a>
      </div>
    {/if}
  </header>

  {#if active && overview && business}
    <BusinessHome {overview} sales={data.sales} approvals={data.approvals} role={data.membership?.role ?? 'viewer'}
      message={form && 'decided' in form ? String(form.decided) : form && 'message' in form && form.message ? String(form.message) : null} />
  {:else if active && overview && main}
    <div class="desk"><PersonalDesktop {overview} activity={data.activity} {card} /></div>
    <div class="mob">
    <div class="row-1">
      <section class="overview rise" style="--d: 60ms" aria-labelledby="ov-title">
        <div class="ov-top">
          <div>
            <p id="ov-title" class="ov-label">{main.name} · {ASSET_NAMES[main.currency] ?? main.currency}</p>
            <p class="ov-amount">{amountText(main.balance.available, main.currency)} <small>{main.currency}</small></p>
            {#if main.balance.held !== '0' && !/^0(\.0+)?$/.test(main.balance.held)}
              <p class="ov-held">{amountText(main.balance.held, main.currency)} {main.currency} reserved for pending payments</p>
            {/if}
          </div>
          <span class="ov-number">{main.number}</span>
        </div>

        <div class="ov-assets" role="group" aria-label="Show account">
          {#each accounts as a}
            <button type="button" class:on={a.id === main.id} aria-pressed={a.id === main.id} on:click={() => (chosenId = a.id)}>{a.currency}</button>
          {/each}
        </div>

        <div class="ov-quick">
          <a href="/dashboard/send"><span>↗</span>Send</a>
          <a href="/dashboard/receive?account={main.id}"><span>↙</span>Receive</a>
          <a href="/dashboard/send?tab=exchange"><span>⇄</span>Exchange</a>
          <a href="/pay"><span>＋</span>Pay invoice</a>
        </div>
        <span class="ring r1" aria-hidden="true"></span><span class="ring r2" aria-hidden="true"></span>
      </section>

      <div class="side-col">
        <div class="rise" style="--d: 120ms"><CardFace {card} holder={overview.customer.legalName} href="/dashboard/card" /></div>
        <SandboxNote />
      </div>
    </div>

    <section aria-labelledby="money-title" class="rise" style="--d: 180ms">
      <div class="sec-head"><h2 id="money-title">Money</h2><a href="/dashboard/accounts">Open an account</a></div>
      <div class="bk-tiles">
        {#each money as a}
          <a class="bk-tile" href="/dashboard/receive?account={a.id}">
            <span class="bk-asset"><Coin currency={a.currency} />{ASSET_NAMES[a.currency]}</span>
            <b>{amountText(a.balance.available, a.currency)}</b>
            <em>{a.currency} · {a.number}</em>
          </a>
        {/each}
      </div>
    </section>

    <section aria-labelledby="crypto-title" class="rise" style="--d: 220ms">
      <div class="sec-head"><h2 id="crypto-title">Crypto</h2><a href="/dashboard/accounts">Add a wallet</a></div>
      {#if crypto.length}
        <div class="bk-tiles">
          {#each crypto as a}
            <a class="bk-tile" href="/dashboard/receive?account={a.id}">
              <span class="bk-asset"><Coin currency={a.currency} />{ASSET_NAMES[a.currency]}</span>
              <b>{amountText(a.balance.available, a.currency)}</b>
              <em>{a.currency} · {a.number}</em>
            </a>
          {/each}
        </div>
      {:else}
        <div class="bk-panel bk-panel--band empty-crypto">
          <p>Hold USD Coin, Bitcoin and Ether next to your money. Receive them on your own address and send them to any wallet.</p>
          <a href="/dashboard/accounts" class="btn">Add a crypto wallet</a>
        </div>
      {/if}
    </section>

    <section class="bk-panel rise" style="--d: 260ms" aria-labelledby="recent-title">
      <div class="sec-head"><h2 id="recent-title">Latest activity</h2><a href="/dashboard/activity">See all</a></div>
      {#if overview.recent.length}
        <ul class="bk-list">
          {#each overview.recent.slice(0, 6) as r}
            <li class="bk-row">
              <Coin currency={r.currency} />
              <span class="bk-what"><b>{r.description || activityLabel(r.kind)}</b><em>{activityLabel(r.kind)} · {dateTime(r.postedAtUtc)}</em></span>
              <span class="bk-amt" class:in={!r.amount.startsWith('-')}>{r.amount.startsWith('-') ? '' : '+'}{amountText(r.amount, r.currency)} {r.currency}</span>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="bk-empty">No activity yet. Receive money or crypto to get started.</p>
      {/if}
    </section>
    </div>
  {:else if data.bankConfigured && !data.bankError && !data.membership}
    <section class="bk-grid2 rise" style="--d: 60ms">
      <div class="bk-panel">
        <h2>Open your Diraco account</h2>
        {#if form && 'message' in form && form.message}<p class="alert alert--error">{form.message}</p>{/if}
        <form method="POST" action="?/open" use:enhance={() => { busy = true; return async ({ update }) => { busy = false; await update(); }; }}>
          <div class="field">
            <label for="legalName">Full legal name</label>
            <input id="legalName" name="legalName" class="input" class:is-invalid={fields.legalName} required minlength="2" maxlength="200" value={v.legalName ?? ''} autocomplete="name" />
            {#if fields.legalName}<span class="error">{fields.legalName}</span>{:else}<span class="hint">As on your passport or ID.</span>{/if}
          </div>
          <div class="bk-row2">
            <div class="field">
              <label for="dateOfBirth">Date of birth</label>
              <input id="dateOfBirth" name="dateOfBirth" type="date" class="input" class:is-invalid={fields.dateOfBirth} required value={v.dateOfBirth ?? ''} autocomplete="bday" />
              {#if fields.dateOfBirth}<span class="error">{fields.dateOfBirth}</span>{/if}
            </div>
            <div class="field">
              <label for="countryCode">Country of residence</label>
              <select id="countryCode" name="countryCode" class="input" value={v.countryCode ?? 'AE'}>
                {#each countries as [code, name]}<option value={code}>{name}</option>{/each}
              </select>
            </div>
          </div>
          <div class="field">
            <span class="label" id="cur-label">Main currency</span>
            <div class="chips" role="radiogroup" aria-labelledby="cur-label">
              {#each MONEY as c}
                <label class="chip"><input type="radio" name="currency" value={c} checked={(v.currency ?? 'AED') === c} /><span>{c}</span></label>
              {/each}
            </div>
            <span class="hint">You can add other currencies and crypto wallets later.</span>
          </div>
          <div class="field">
            <label for="phone">Mobile number <span class="opt">(optional)</span></label>
            <input id="phone" name="phone" class="input" maxlength="20" value={v.phone ?? ''} autocomplete="tel" inputmode="tel" />
            {#if fields.phone}<span class="error">{fields.phone}</span>{/if}
          </div>
          <button class="btn btn--block" disabled={busy}>{busy ? 'Opening…' : 'Open my account'}</button>
        </form>
      </div>
      <div class="bk-panel bk-panel--band why">
        <h2>One account for money and crypto</h2>
        <ul class="checks">
          <li>Accounts in AED, EUR, USD and GBP</li>
          <li>A Diraco Pay card for online and in-store payments</li>
          <li>Wallets for USDC, Bitcoin and Ether: receive and send</li>
          <li>Exchange between money and crypto in seconds</li>
          <li>Pay DIRACO invoices from your balance</li>
        </ul>
        <SandboxNote>Accounts are opened in the sandbox: details are checked by our team, and all money is simulated.</SandboxNote>
      </div>
    </section>
  {:else}
    <BankGate />
  {/if}
</div>

<style>
  .rise { animation: rise 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) both; animation-delay: var(--d, 0ms); }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .rise { animation: none; } }

  .date { margin: 0 0 0.375rem; font-size: 0.875rem; color: var(--ad-muted); }

  /* desktop: statement-style overview; tablets and phones: the stacked overview */
  .desk, .mob { display: contents; }
  /* their children are grid items of the page: let them shrink, so a phone never scrolls sideways */
  .desk > :global(*), .mob > * { min-width: 0; }
  @media (min-width: 1024px) { .mob, .mob-only { display: none !important; } }
  @media (max-width: 1023px) { .desk { display: none; } }

  .row-1 { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); gap: 1.5rem; }

  .overview { position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 1.75rem; padding: 1.75rem; border-radius: var(--radius-xl); background: var(--ad-ink); color: #ffffff; box-shadow: var(--shadow-lg); }
  .ov-top { position: relative; z-index: 1; display: flex; justify-content: space-between; align-items: start; gap: 1rem; }
  .ov-label { margin: 0; font-size: 0.9375rem; color: rgba(255, 255, 255, 0.65); }
  .ov-amount { margin: 0.5rem 0 0; font-family: var(--ad-heading-font); font-weight: 800; font-size: clamp(2.25rem, 4.6vw, 3.5rem); letter-spacing: -0.035em; line-height: 1; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .ov-amount small { font-size: 0.4em; font-weight: 700; letter-spacing: 0; color: rgba(255, 255, 255, 0.7); }
  .ov-held { margin: 0.625rem 0 0; font-size: 0.8125rem; color: rgba(255, 255, 255, 0.6); }
  .ov-number { font-size: 0.75rem; color: rgba(255, 255, 255, 0.55); font-variant-numeric: tabular-nums; }

  .ov-assets { position: relative; z-index: 1; display: flex; gap: 0.25rem; width: max-content; max-width: 100%; padding: 0.25rem; border-radius: 999px; background: rgba(255, 255, 255, 0.1); overflow-x: auto; scrollbar-width: none; }
  .ov-assets::-webkit-scrollbar { display: none; }
  .ov-assets button { flex: none; padding: 0.3rem 0.8rem; border: 0; border-radius: 999px; background: none; color: rgba(255, 255, 255, 0.75); font: inherit; font-size: 0.75rem; font-weight: 600; cursor: pointer; }
  .ov-assets button.on { background: #ffffff; color: var(--ad-ink); }

  .ov-quick { position: relative; z-index: 1; display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.75rem; margin-top: auto; }
  .ov-quick a { display: grid; justify-items: center; gap: 0.5rem; padding: 0.875rem 0.5rem; border-radius: var(--radius-lg); background: rgba(255, 255, 255, 0.08); color: #ffffff; font-size: 0.8125rem; font-weight: 600; text-decoration: none; }
  .ov-quick a:hover { background: rgba(255, 255, 255, 0.14); }
  .ov-quick span { display: grid; place-items: center; width: 2.25rem; height: 2.25rem; border-radius: 50%; background: #ffffff; color: var(--ad-ink); font-size: 1rem; }

  .ring { position: absolute; border: 1px dashed rgba(255, 255, 255, 0.12); border-radius: 50%; aspect-ratio: 1; pointer-events: none; }
  .r1 { width: 30rem; right: -10rem; top: -14rem; }
  .r2 { width: 18rem; right: -4rem; top: -8rem; }

  .side-col { display: grid; gap: 1.25rem; align-content: start; }
  .sec-head { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; margin-bottom: 0.875rem; }
  .sec-head h2 { margin: 0; font-size: 1.125rem; }
  .sec-head a { font-size: 0.875rem; font-weight: 600; color: var(--ad-ink); }
  .bk-panel .sec-head { margin-bottom: 0.25rem; }

  .empty-crypto { display: flex; justify-content: space-between; align-items: center; gap: 1.5rem; }
  .empty-crypto p { margin: 0; color: var(--ad-muted); max-width: 34rem; }

  .why { display: grid; gap: 1rem; }
  .why h2 { margin: 0; }
  .opt { font-weight: 400; color: var(--ad-muted); }
  .label { font-size: 0.875rem; font-weight: 600; color: var(--ad-ink); }

  @media (max-width: 1100px) {
    .row-1 { grid-template-columns: 1fr; }
    .side-col { grid-template-columns: minmax(0, 22rem) 1fr; align-items: start; }
  }

  @media (max-width: 640px) {
    .overview { margin-inline: calc(-1 * var(--gutter)); border-radius: 0; }
    .ov-quick { gap: 0.5rem; }
    .side-col { grid-template-columns: 1fr; }
    .empty-crypto { flex-direction: column; align-items: start; }
  }
</style>
