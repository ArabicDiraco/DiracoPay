<script lang="ts">
  import { page } from '$app/stores';
  import type { PageData } from './$types';
  import { dateTime } from '$lib/bank';
  import { diroMoney, diroIsPaid, statusLabel } from '$lib/diro';
  import BankGate from '$lib/components/bank/BankGate.svelte';
  import InApp from '$lib/components/bank/InApp.svelte';

  /**
   * Online payments (DIRO). Pending is shown as waiting, never as paid; totals are a record of what the providers
   * collected for this account, not a balance DIRO holds.
   */
  export let data: PageData;

  $: active = $page.data.membership?.status === 'active';
  $: m = data.mode;
  const href = (q: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const all: Record<string, string | number | undefined> = { tab: data.tab, mode: data.mode, ...q };
    for (const [k, v] of Object.entries(all)) if (v !== undefined && v !== '') p.set(k, String(v));
    return `?${p}`;
  };
  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'payments', label: 'Payments' },
    { id: 'links', label: 'Links and requests' },
    { id: 'developers', label: 'Developers' }
  ];
  const methodName = (x: string | null) =>
    ({ ideal: 'iDEAL', wero: 'Wero', bancontact: 'Bancontact', card: 'Card', applepay: 'Apple Pay', googlepay: 'Google Pay', sepa_debit: 'SEPA Direct Debit' } as Record<string, string>)[x ?? ''] ?? (x || 'Payer chooses');
  const short = (d: string | null) => (d ? dateTime(d).replace(' UTC', '') : '');
  let copied = '';
  async function copy(text: string) {
    await navigator.clipboard?.writeText(text);
    copied = text;
    setTimeout(() => (copied = ''), 1500);
  }
  $: p = data.payments;
  $: pages = p ? Math.max(1, Math.ceil(p.total / p.pageSize)) : 1;
  $: shownId = $page.url.searchParams.get('show');
</script>

<svelte:head>
  <title>Online payments — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  <header class="bk-head rise">
    <div>
      <h1>Online payments</h1>
      <p>iDEAL, Wero, Bancontact, cards, Apple Pay and Google Pay through DIRO, collected by Mollie and Stripe.</p>
    </div>
    <div class="bk-seg small" role="group" aria-label="Mode">
      <a href={href({ mode: 'test', page: undefined, payment: undefined, show: undefined })} class:on={m === 'test'} aria-current={m === 'test' ? 'true' : undefined}>Test</a>
      <a href={href({ mode: 'live', page: undefined, payment: undefined, show: undefined })} class:on={m === 'live'} aria-current={m === 'live' ? 'true' : undefined}>Live</a>
    </div>
  </header>

  {#if !active}
    <BankGate />
  {:else}
    <nav class="bk-seg tabs" aria-label="Online payments">
      {#each tabs as t}<a href={href({ tab: t.id, page: undefined, payment: undefined, show: undefined })} class:on={data.tab === t.id}>{t.label}</a>{/each}
    </nav>

    {#if m === 'test'}<p class="bk-sandbox">Test mode: the providers' test pages, no real money moves.</p>{/if}

    {#if data.liveRefused}
      <section class="bk-panel"><h2>Live payments aren't on yet</h2>
        <p>DIRO takes real payments once its licensing and the providers' live approvals are in place. Until then, use test mode.</p>
        <a class="btn btn--secondary" href={href({ mode: 'test' })}>Back to test mode</a></section>
    {:else if data.error}
      <p class="alert alert--error" role="alert">{data.error}</p>
    {:else if data.tab === 'overview' && data.overview}
      {@const o = data.overview}
      <section class="bk-tiles">
        {#each o.totals as t}
          <div class="bk-tile"><span class="bk-asset">Paid · {t.currency}</span><b>{diroMoney(t.gross, t.currency)}</b>
            <em>{t.count} payments · refunded {diroMoney(t.refunded, t.currency)}{t.disputed ? ` · disputed ${diroMoney(t.disputed, t.currency)}` : ''}</em>
            <em>Not yet paid out by the provider: {diroMoney(t.pendingSettlement, t.currency)}</em></div>
        {:else}
          <div class="bk-tile"><span class="bk-asset">Paid</span><b>—</b><em>No paid payments yet.</em></div>
        {/each}
        <a class="bk-tile" href={href({ tab: 'payments', status: 'pending' })}><span class="bk-asset">Waiting for payer</span><b>{(o.byStatus.pending ?? 0) + (o.byStatus.processing ?? 0) + (o.byStatus.created ?? 0)}</b><em>Not paid until the provider confirms</em></a>
        <a class="bk-tile" href={href({ tab: 'links' })}><span class="bk-asset">Open requests</span><b>{o.openRequests}</b><em>Links and requests</em></a>
        {#if data.isAdmin}<a class="bk-tile" href={href({ tab: 'developers' })}><span class="bk-asset">Developers</span><b>{o.activeKeys} keys</b><em>{o.endpoints} webhook endpoints{o.failedDeliveries ? ` · ${o.failedDeliveries} failed deliveries` : ''}</em></a>{/if}
      </section>
      <p class="note">{o.notice}</p>
      <section class="bk-panel">
        <div class="top"><h2>Latest payments</h2><a class="btn btn--secondary btn--sm" href="/dashboard/online/payments.csv?mode={m}">Download CSV</a></div>
        {#if o.recent.length}
          <ul class="bk-list">
            {#each o.recent as x}
              <li class="bk-row"><a class="rowlink" href={href({ tab: 'payments', payment: x.id })}>
                <span class="bk-what"><b>{x.description}</b><em>{methodName(x.method)} · {x.provider} · {short(x.createdAt)}</em></span>
                <span class="bk-amt" class:in={diroIsPaid(x.status)}>{x.amountDisplay} <span class="bk-status {x.status}">{statusLabel(x.status)}</span></span></a></li>
            {/each}
          </ul>
        {:else}<p class="bk-empty">No payments in {m} mode yet. Make a payment link, or use the API.</p>{/if}
      </section>
      {#if data.settlements.length}
        <section class="bk-panel"><h2>Payouts by the providers</h2>
          <table class="tbl"><thead><tr><th>Date</th><th>Provider</th><th>Reference</th><th class="num">Amount</th></tr></thead><tbody>
            {#each data.settlements as s}<tr><td>{short(s.settledAt)}</td><td>{s.provider}</td><td>{s.providerSettlementId}</td><td class="num">{diroMoney(s.amount, s.currency)}</td></tr>{/each}
          </tbody></table></section>
      {/if}
    {:else if data.tab === 'payments'}
      {#if data.payment}
        {@const x = data.payment}
        <section class="bk-panel">
          <div class="top"><h2>{x.description}</h2><a class="btn btn--secondary btn--sm" href={href({ payment: undefined })}>Back to payments</a></div>
          <dl class="bk-kv">
            <dt>Status</dt><dd><span class="bk-status {x.status}">{statusLabel(x.status)}</span></dd>
            <dt>Amount</dt><dd>{x.amountDisplay}</dd>
            {#if x.amountRefunded}<dt>Refunded</dt><dd>{diroMoney(x.amountRefunded, x.currency)}</dd>{/if}
            {#if x.amountDisputed}<dt>Disputed</dt><dd>{diroMoney(x.amountDisputed, x.currency)}</dd>{/if}
            <dt>Method</dt><dd>{methodName(x.method)} via {x.provider}</dd>
            <dt>Payment</dt><dd><code>{x.id}</code></dd>
            {#if x.providerPaymentId}<dt>At the provider</dt><dd><code>{x.providerPaymentId}</code></dd>{/if}
            {#if x.reference}<dt>Your reference</dt><dd>{x.reference}</dd>{/if}
            <dt>Made</dt><dd>{short(x.createdAt)}</dd>
            {#if x.paidAt}<dt>Paid</dt><dd>{short(x.paidAt)}</dd>{/if}
            {#if x.failureMessage}<dt>Why</dt><dd>{x.failureMessage}</dd>{/if}
          </dl>
          <p class="muted pay-note">Refunding or cancelling this payment is done in the Diro app.</p>
          {#if x.refunds?.length}
            <h3>Refunds</h3>
            <ul class="bk-list">{#each x.refunds as rf}<li class="bk-row"><span class="bk-what"><b>{diroMoney(rf.amount, rf.currency)}</b><em>{rf.reason ?? ''} · {short(rf.createdAt)}</em></span><span class="bk-status {rf.status}">{rf.status}</span></li>{/each}</ul>
          {/if}
          {#if x.history?.length}
            <h3>History</h3>
            <ol class="hist">{#each x.history as h}<li><b>{statusLabel(h.to)}</b> <span class="muted">from {h.from} · {h.source}{h.providerStatus ? ` (${h.providerStatus})` : ''} · {short(h.at)}</span>{#if h.note}<div class="muted">{h.note}</div>{/if}</li>{/each}</ol>
          {/if}
        </section>
      {:else}
        <section class="bk-panel">
          <form class="filters" method="GET">
            <input type="hidden" name="tab" value="payments" /><input type="hidden" name="mode" value={m} />
            <input class="input" name="q" value={data.search} placeholder="Search description, reference or id" aria-label="Search" />
            <select class="input" name="status" value={data.status} aria-label="Status">
              <option value="">All statuses</option>
              {#each ['pending', 'processing', 'authorized', 'paid', 'failed', 'cancelled', 'expired', 'partially_refunded', 'refunded', 'disputed'] as s}<option value={s}>{statusLabel(s)}</option>{/each}
            </select>
            <button class="btn btn--secondary">Filter</button>
            <a class="btn btn--secondary" href="/dashboard/online/payments.csv?mode={m}">CSV</a>
          </form>
          {#if p?.items.length}
            <div class="table-wrap"><table class="tbl">
              <thead><tr><th>Date</th><th>Description</th><th>Method</th><th>Status</th><th class="num">Amount</th></tr></thead>
              <tbody>{#each p.items as x}
                <tr><td class="muted">{short(x.createdAt)}</td><td><a href={href({ payment: x.id })}>{x.description}</a><span class="sub">{x.reference ?? x.id}</span></td>
                  <td>{methodName(x.method)}<span class="sub">{x.provider}</span></td><td><span class="bk-status {x.status}">{statusLabel(x.status)}</span></td>
                  <td class="num">{x.amountDisplay}{#if x.amountRefunded}<span class="sub">−{diroMoney(x.amountRefunded, x.currency)} refunded</span>{/if}</td></tr>
              {/each}</tbody></table></div>
            {#if pages > 1}
              <nav class="pager" aria-label="Pages">
                {#if p.page > 1}<a class="btn btn--secondary btn--sm" href={href({ page: p.page - 1, status: data.status, q: data.search })}>Previous</a>{/if}
                <span>Page {p.page} of {pages}</span>
                {#if p.page < pages}<a class="btn btn--secondary btn--sm" href={href({ page: p.page + 1, status: data.status, q: data.search })}>Next</a>{/if}
              </nav>
            {/if}
          {:else}<p class="bk-empty">No payments found.</p>{/if}
        </section>
      {/if}
    {:else if data.tab === 'links'}
      {@const shown = data.shown ?? data.requests.find((x) => x.id === shownId)}
      {#if shown}
        <section class="bk-panel show">
          <div>
            <h2>{shown.title ?? shown.description}</h2>
            <p class="muted">{shown.openAmount ? 'Payer chooses the amount' : shown.amountDisplay} · {shown.reusable ? 'can be paid many times' : 'paid once'}{shown.payerEmail ? ` · asked of ${shown.payerEmail}` : ''}</p>
            <div class="bk-address"><code>{shown.payUrl}</code><button type="button" class="btn btn--secondary btn--sm" on:click={() => copy(shown.payUrl)}>{copied === shown.payUrl ? 'Copied' : 'Copy'}</button></div>
          </div>
          {#if data.qrSvg}<div class="qr" aria-label="QR code for the link">{@html data.qrSvg}</div>{:else}<a class="btn btn--secondary btn--sm" href={href({ show: shown.id })}>Show QR code</a>{/if}
        </section>
      {/if}
      <section class="bk-panel paylink"><h2>Your pay link</h2>
        {#if data.payLink}
          {@const pl = data.payLink}
          <p class="muted">Anyone with this link or its QR code can pay you; they choose the amount. The address has a secret code, so nobody can guess it.</p>
          <div class="bk-address"><code>{pl.payUrl}</code><button type="button" class="btn btn--secondary btn--sm" on:click={() => copy(pl.payUrl)}>{copied === pl.payUrl ? 'Copied' : 'Copy'}</button></div>
          <p class="links"><a class="link" href="{data.diroUrl}/receive?t={encodeURIComponent(pl.payToken ?? '')}" target="_blank" rel="noreferrer">Open in DIRO</a> · <a class="link" href={href({ show: pl.id })}>Show QR code</a></p>
        {:else}
          <p class="muted">One link and QR code to get paid by anyone, any amount. The address has a secret code, so only people you give it to can find it.</p>
          <p class="muted">An owner or admin makes it in the Diro app.</p>
        {/if}
      </section>
      <InApp compact title="Make links and payment requests in the Diro app" text="New payment links, QR codes and requests, and cancelling one, are done in the Diro app. Here you can copy and share the ones you have." />
      <section class="bk-panel"><h2>Your links and requests</h2>
        {#if data.requests.length}
          <ul class="bk-list">
            {#each data.requests as x}
              <li class="bk-row">
                <span class="bk-what"><b>{x.title ?? x.description}</b><em>{x.kind === 'link' ? (x.reusable ? 'QR / reusable link' : 'Link') : `Request to ${x.payerEmail ?? 'account'}`} · {x.openAmount ? 'open amount' : x.amountDisplay}{x.paymentCount ? ` · paid ${x.paymentCount}×` : ''}</em></span>
                <span class="bk-amt"><span class="bk-status {x.status}">{statusLabel(x.status)}</span>
                  <a class="link" href={href({ show: x.id })}>Share</a>
</span>
              </li>
            {/each}
          </ul>
        {:else}<p class="bk-empty">Nothing yet in {m} mode.</p>{/if}
      </section>
    {:else if data.tab === 'developers'}
      {#if !data.isAdmin}
        <section class="bk-panel"><p>Only owners and admins of this account manage API keys and webhooks.</p></section>
      {:else}
        <section class="bk-panel">
          <div class="top"><h2>API keys</h2><a class="link" href="{data.diroUrl}/developers">API docs</a></div>
          <p class="muted">Secret keys (diro_sk_) stay on your server. Publishable keys (diro_pk_) can go in an app: they only read a payment's status with its client secret.</p>
          {#if data.keys.length}
            <div class="table-wrap"><table class="tbl"><thead><tr><th>Name</th><th>Key</th><th>Last used</th><th></th></tr></thead><tbody>
              {#each data.keys as k}
                <tr class:revoked={k.revokedAt}><td>{k.name}<span class="sub">{k.mode} · {k.kind}</span></td><td><code>{k.prefix.replace(/[.…]+$/, "")}…</code>{#if k.expiresAt}<span class="sub">ends {short(k.expiresAt)}</span>{/if}</td>
                  <td class="muted">{k.lastUsedAt ? short(k.lastUsedAt) : 'Never'}</td>
                  <td class="num">{#if k.revokedAt}<span class="bk-status cancelled">Revoked</span>{/if}</td></tr>
              {/each}</tbody></table></div>
          {/if}
        </section>

        <InApp compact title="Manage keys and webhooks in the Diro app" text="New API keys, rolling or revoking a key, and adding, testing or removing a webhook endpoint are done in the Diro app by an owner or admin." />

        <section class="bk-panel"><h2>Webhooks</h2>
          {#if data.endpoints.length}
            <ul class="bk-list">{#each data.endpoints as w}
              <li class="bk-row"><span class="bk-what"><b>{w.url}</b><em>{w.mode} · {w.events.length && !w.events.includes("*") ? w.events.join(", ") : "all events"} · secret {w.secretPrefix}</em></span></li>{/each}</ul>
          {/if}
        </section>

        <section class="bk-panel"><h2>Recent deliveries</h2>
          {#if data.deliveries?.items.length}
            <div class="table-wrap"><table class="tbl"><thead><tr><th>Event</th><th>Endpoint</th><th>Status</th><th>Tries</th><th></th></tr></thead><tbody>
              {#each data.deliveries.items as d}
                <tr><td><code>{d.eventType}</code><span class="sub">{short(d.createdAt)}</span></td><td class="url">{d.url}</td>
                  <td><span class="bk-status {d.status === 'delivered' ? 'completed' : d.status === 'dead' ? 'failed' : 'pending'}">{statusLabel(d.status)}</span>
                    {#if d.responseStatus}<span class="sub">HTTP {d.responseStatus}</span>{/if}{#if d.lastError}<span class="sub">{d.lastError}</span>{/if}</td>
                  <td>{d.attempts}</td>
                  <td></td></tr>
              {/each}</tbody></table></div>
          {:else}<p class="bk-empty">No deliveries yet.</p>{/if}
        </section>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .tabs { margin-bottom: 0.25rem; }
  .bk-head .bk-seg { flex: none; }
  .note { font-size: 0.8125rem; color: var(--ad-muted); margin: 0; }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 1rem; }
  .top h2 { margin: 0; }
  h3 { font-size: 0.9375rem; margin: 1.5rem 0 0.5rem; }
  .rowlink { display: flex; justify-content: space-between; gap: 1rem; width: 100%; color: inherit; text-decoration: none; align-items: center; }
  .sub { display: block; font-size: 0.75rem; color: var(--ad-muted); }
  .muted { color: var(--ad-muted); }
  .paylink .links { margin: 0.75rem 0 0.5rem; }
  .filters { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
  .filters .input:first-of-type { flex: 1 1 14rem; }
  .hist { padding-left: 1.25rem; font-size: 0.875rem; display: grid; gap: 0.4rem; }
  .show { display: flex; gap: 1.5rem; justify-content: space-between; align-items: center; flex-wrap: wrap; }
  .show > div:first-child { flex: 1 1 18rem; min-width: 0; }
  .qr { width: 160px; flex: none; }
  .qr :global(svg) { width: 100%; height: auto; display: block; }
  .link { background: none; border: 0; padding: 0; font: inherit; font-size: 0.8125rem; font-weight: 600; color: var(--ad-ink); text-decoration: underline; cursor: pointer; margin-left: 0.75rem; }
  .url { max-width: 16rem; overflow-wrap: anywhere; font-size: 0.8125rem; }
  tr.revoked td { color: var(--ad-muted); }
  .bk-status.paid, .bk-status.partially_refunded, .bk-status.refunded { background: var(--ad-success-bg); color: #1d5737; }
  .bk-status.authorized, .bk-status.created, .bk-status.open { background: var(--ad-notice-bg); color: #5b4a2c; }
  .bk-status.expired, .bk-status.disputed, .bk-status.declined { background: var(--ad-error-bg); color: #8e1c1c; }
  .pager { display: flex; gap: 1rem; align-items: center; justify-content: center; margin-top: 1rem; }
  @media (max-width: 760px) { .bk-head { flex-wrap: wrap; } }
</style>
