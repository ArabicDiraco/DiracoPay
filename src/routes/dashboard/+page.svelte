<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import { CURRENCIES, formatDate, formatMoney } from '$lib/payment';
  import type { PageData } from './$types';

  /**
   * Dashboard after sign-in, laid out like a banking app: side menu, a dark overview with the
   * year's total and a 12-month line chart, a Diraco Pay card, totals per currency, quick actions,
   * with the other parts on their own pages (Activity, Receipts, Profile). All figures come from the payer's receipts.
   */
  export let data: PageData;

  $: user = $page.data.user;
  $: firstName = (user?.displayName ?? '').split(' ')[0] || 'there';
  $: receipts = data.receipts;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  /** Currencies the payer has used; EUR when there is nothing yet. */
  $: used = CURRENCIES.filter((c) => receipts.some((r) => r.currency === c));
  let chosen: string | null = null;
  $: currency = chosen && used.includes(chosen as never) ? chosen : (used[0] ?? 'EUR');

  $: year = new Date().getUTCFullYear();
  $: inCurrency = receipts.filter((r) => r.currency === currency);
  $: paidThisYear = inCurrency
    .filter((r) => new Date(r.createdAtUtc).getUTCFullYear() === year)
    .reduce((sum, r) => sum + r.amount, 0);
  $: latest = receipts[0];

  /** Per currency: number of payments and total, for the tiles. */
  $: perCurrency = CURRENCIES.map((c) => {
    const list = receipts.filter((r) => r.currency === c);
    return { currency: c, count: list.length, total: list.reduce((s, r) => s + r.amount, 0) };
  });

  /** The last twelve months, oldest first, with the total paid in the chosen currency. */
  $: months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - (11 - i));
    const total = inCurrency
      .filter((r) => {
        const t = new Date(r.createdAtUtc);
        return t.getUTCFullYear() === d.getUTCFullYear() && t.getUTCMonth() === d.getUTCMonth();
      })
      .reduce((sum, r) => sum + r.amount, 0);
    return {
      short: d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }),
      long: d.toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
      total
    };
  });

  /* chart geometry (viewBox units) */
  const W = 600;
  const H = 170;
  const TOP = 16;
  $: peak = Math.max(1, ...months.map((m) => m.total));
  $: pts = months.map((m, i) => ({ x: (i / 11) * W, y: TOP + (1 - m.total / peak) * (H - TOP) }));
  $: line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  $: area = `${line} L${W},${H} L0,${H} Z`;
  let hover: number | null = null;

  function onMove(e: PointerEvent) {
    const box = (e.currentTarget as SVGElement).getBoundingClientRect();
    hover = Math.max(0, Math.min(11, Math.round(((e.clientX - box.left) / box.width) * 11)));
  }


  /** The total counts up once on arrival (not when the visitor prefers less motion). */
  let shown = 0;
  let ready = false;
  onMount(() => {
    const target = paidThisYear;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !target) {
      ready = true;
      return;
    }
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 900);
      shown = target * (1 - Math.pow(1 - k, 3));
      if (k < 1) requestAnimationFrame(step);
      else ready = true;
    };
    requestAnimationFrame(step);
  });

  $: cardNumber = (latest?.id ?? 'DP-0000000000').replace('DP-', '').slice(-4);

</script>

<svelte:head>
  <title>Dashboard — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="overview-page">
    <header class="hello rise">
      <div>
        <p class="date">{today}</p>
        <h1>{greeting}, {firstName}</h1>
      </div>
      <div class="hello-actions">
        <a href="/search" class="btn btn--secondary">Find a receipt</a>
        <a href="/app" class="btn">Pay in the app</a>
      </div>
    </header>

    <div class="row-1">
      <section class="overview rise" style="--d: 60ms" aria-labelledby="ov-title">
        <div class="ov-top">
          <div>
            <p id="ov-title" class="ov-label">Paid in {year}</p>
            <p class="ov-amount">{formatMoney(ready ? paidThisYear : shown, currency)}</p>
          </div>
          {#if used.length > 1}
            <div class="cur" role="group" aria-label="Currency">
              {#each used as c}
                <button type="button" class:on={c === currency} aria-pressed={c === currency} on:click={() => (chosen = c)}>{c}</button>
              {/each}
            </div>
          {/if}
        </div>

        <figure class="chart">
          <figcaption class="sr-only">Paid per month in {currency}, last twelve months</figcaption>
          <div class="plot">
          <!-- svelte-ignore a11y-no-static-element-interactions -->
          <svg viewBox="0 0 {W} {H + 4}" preserveAspectRatio="none" on:pointermove={onMove} on:pointerleave={() => (hover = null)} aria-hidden="true">
            {#each [0.33, 0.66] as g}
              <line x1="0" x2={W} y1={TOP + g * (H - TOP)} y2={TOP + g * (H - TOP)} class="grid" vector-effect="non-scaling-stroke" />
            {/each}
            <line x1="0" x2={W} y1={H} y2={H} class="base" vector-effect="non-scaling-stroke" />
            <path d={area} class="area" />
            <path d={line} class="line" vector-effect="non-scaling-stroke" />
            {#if hover !== null}
              <line x1={pts[hover].x} x2={pts[hover].x} y1="0" y2={H} class="cross" vector-effect="non-scaling-stroke" />
            {/if}
          </svg>
          {#if hover !== null}
            <span class="dot" style="left: {(pts[hover].x / W) * 100}%; top: {(pts[hover].y / (H + 4)) * 100}%"></span>
            <div class="tip" style="left: {Math.min(85, Math.max(15, (pts[hover].x / W) * 100))}%">
              <span>{months[hover].long}</span>
              <b>{formatMoney(months[hover].total, currency)}</b>
            </div>
          {/if}
          </div>
          <div class="months" aria-hidden="true">
            {#each months as m, i}<span class:on={hover === i}>{m.short}</span>{/each}
          </div>
        </figure>

        <table class="sr-only">
          <caption>Paid per month in {currency}</caption>
          <tbody>{#each months as m}<tr><th scope="row">{m.long}</th><td>{formatMoney(m.total, currency)}</td></tr>{/each}</tbody>
        </table>
        <span class="ring r1" aria-hidden="true"></span><span class="ring r2" aria-hidden="true"></span>
      </section>

      <div class="side-col">
        <div class="bank-card rise" style="--d: 120ms" aria-label="Your Diraco Pay card" role="img">
          <div class="bc-top">
            <img src="/brand/arabic-diraco-logo.svg" alt="" class="bc-logo" />
            <span class="bc-chip"></span>
          </div>
          <p class="bc-number">•••• •••• •••• {cardNumber}</p>
          <div class="bc-bottom">
            <span><em>Card holder</em><b>{user?.displayName ?? ''}</b></span>
            <span class="bc-pay">Pay</span>
          </div>
          <span class="bc-ring" aria-hidden="true"></span>
        </div>

        <div class="tiles rise" style="--d: 180ms">
          {#each perCurrency as c}
            <button type="button" class="tile" class:on={c.currency === currency} disabled={!c.count} on:click={() => (chosen = c.currency)} aria-pressed={c.currency === currency}>
              <span class="tile-cur">{c.currency}</span>
              <b>{formatMoney(c.total, c.currency)}</b>
              <em>{c.count} {c.count === 1 ? 'payment' : 'payments'}</em>
            </button>
          {/each}
        </div>
      </div>
    </div>

    <section class="quick rise" style="--d: 240ms" aria-label="Quick actions">
      <a href="/app" class="q q--ink">
        <span class="q-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg></span>
        <b>Pay an invoice</b><em>In the Diraco Pay app</em>
      </a>
      <a href="/dashboard/activity" class="q">
        <span class="q-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10" /></svg></span>
        <b>Activity</b><em>Every payment, by day</em>
      </a>
      <a href="/dashboard/receipts" class="q">
        <span class="q-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></svg></span>
        <b>Receipts</b><em>Open and print</em>
      </a>
      <a href="/blog" class="q">
        <span class="q-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 4h14v16H5zM8 8h8M8 12h8" /></svg></span>
        <b>Learn the basics</b><em>Guides on the blog</em>
      </a>
    </section>

</div>

<style>
  /* ---------- main ---------- */
  .overview-page {
    display: grid;
    gap: 1.5rem;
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

  .hello {
    display: flex;
    justify-content: space-between;
    align-items: end;
    gap: 1rem;
  }

  .date {
    margin: 0 0 0.375rem;
    font-size: 0.875rem;
    color: var(--ad-muted);
  }

  .hello h1 {
    margin: 0;
    font-size: clamp(2rem, 3.4vw, 2.875rem);
    letter-spacing: -0.035em;
    line-height: 1.05;
  }

  .hello-actions {
    display: flex;
    gap: 0.75rem;
  }

  .row-1 {
    display: grid;
    grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
    gap: 1.5rem;
  }

  /* overview */
  .overview {
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    padding: 1.75rem 1.75rem 1.25rem;
    border-radius: var(--radius-xl);
    background: var(--ad-ink);
    color: #ffffff;
    box-shadow: var(--shadow-lg);
  }

  .ov-top {
    position: relative;
    z-index: 1;
    display: flex;
    justify-content: space-between;
    align-items: start;
    gap: 1rem;
  }

  .ov-label {
    margin: 0;
    font-size: 0.9375rem;
    color: rgba(255, 255, 255, 0.65);
  }

  .ov-amount {
    margin: 0.5rem 0 0;
    font-family: var(--ad-heading-font);
    font-weight: 800;
    font-size: clamp(2.5rem, 4.6vw, 3.75rem);
    letter-spacing: -0.035em;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .cur {
    display: flex;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.1);
  }

  .cur button {
    padding: 0.25rem 0.75rem;
    border: 0;
    border-radius: 999px;
    background: none;
    color: rgba(255, 255, 255, 0.75);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }

  .cur button.on {
    background: #ffffff;
    color: var(--ad-ink);
  }

  .chart {
    position: relative;
    z-index: 1;
    margin: auto 0 0;
    padding-top: 2.5rem;
  }

  .plot {
    position: relative;
    height: 11rem;
  }

  .plot svg {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
    cursor: crosshair;
  }

  .grid {
    stroke: rgba(255, 255, 255, 0.1);
    stroke-dasharray: 3 5;
  }

  .base {
    stroke: rgba(255, 255, 255, 0.22);
  }

  .area {
    fill: rgba(255, 255, 255, 0.08);
  }

  .line {
    fill: none;
    stroke: #ffffff;
    stroke-width: 2;
    stroke-linejoin: round;
  }

  .cross {
    stroke: rgba(255, 255, 255, 0.4);
    stroke-width: 1;
  }

  .dot {
    position: absolute;
    width: 0.75rem;
    height: 0.75rem;
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 0 0 3px var(--ad-ink);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }

  .tip {
    position: absolute;
    top: -0.75rem;
    display: grid;
    padding: 0.5rem 0.75rem;
    border-radius: var(--radius-md);
    background: #ffffff;
    color: var(--ad-ink);
    box-shadow: var(--shadow-lg);
    font-size: 0.75rem;
    white-space: nowrap;
    transform: translate(-50%, -100%);
    pointer-events: none;
  }

  .tip span {
    color: var(--ad-muted);
  }

  .tip b {
    font-size: 0.9375rem;
    font-variant-numeric: tabular-nums;
  }

  .months {
    display: flex;
    justify-content: space-between;
    margin-top: 0.625rem;
    font-size: 0.6875rem;
    color: rgba(255, 255, 255, 0.5);
  }

  .months span {
    width: 0;
    display: flex;
    justify-content: center;
    white-space: nowrap;
  }

  .months .on {
    color: #ffffff;
  }

  .ring {
    position: absolute;
    border: 1px dashed rgba(255, 255, 255, 0.12);
    border-radius: 50%;
    aspect-ratio: 1;
    pointer-events: none;
  }

  .r1 { width: 30rem; right: -10rem; top: -14rem; }
  .r2 { width: 18rem; right: -4rem; top: -8rem; }

  /* bank card + currency tiles */
  .side-col {
    display: grid;
    gap: 1.25rem;
    align-content: start;
  }

  .bank-card {
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    aspect-ratio: 1.586;
    padding: 1.25rem 1.375rem;
    border: 1px solid var(--ad-card-line);
    border-radius: 1.25rem;
    background: linear-gradient(135deg, #ffffff 0%, #eef0f3 100%);
    box-shadow: var(--shadow-lg);
    transition: transform 0.4s cubic-bezier(0.2, 0.7, 0.2, 1);
  }

  .bank-card:hover {
    transform: translateY(-4px) rotate(-1deg);
  }

  .bc-top {
    position: relative;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .bc-logo {
    height: 1.875rem;
    width: auto;
  }

  .bc-chip {
    width: 2.25rem;
    height: 1.625rem;
    border-radius: 0.375rem;
    background: linear-gradient(135deg, #d9dbe0, #b9bcc3);
  }

  .bc-number {
    position: relative;
    margin: 0;
    font-family: var(--ad-heading-font);
    font-weight: 600;
    font-size: 1.125rem;
    letter-spacing: 0.08em;
    color: var(--ad-ink);
  }

  .bc-bottom {
    position: relative;
    display: flex;
    justify-content: space-between;
    align-items: end;
  }

  .bc-bottom span {
    display: grid;
  }

  .bc-bottom em {
    font-style: normal;
    font-size: 0.625rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--ad-muted);
  }

  .bc-bottom b {
    font-size: 0.9375rem;
    color: var(--ad-ink);
  }

  .bc-pay {
    font-family: var(--ad-heading-font);
    font-weight: 800;
    font-size: 1.25rem;
    color: var(--ad-ink);
  }

  .bc-ring {
    position: absolute;
    right: -5rem;
    bottom: -7rem;
    width: 16rem;
    aspect-ratio: 1;
    border-radius: 50%;
    border: 1px dashed rgba(18, 20, 23, 0.14);
  }

  .tiles {
    display: grid;
    gap: 0.5rem;
  }

  .tile {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 0.875rem;
    min-width: 0;
    padding: 0.75rem 1rem;
    border: 0;
    border-radius: var(--radius-lg);
    background: #ffffff;
    box-shadow: var(--shadow-md);
    font: inherit;
    text-align: left;
    color: var(--ad-ink);
    cursor: pointer;
    transition: box-shadow 0.2s ease, transform 0.2s ease;
  }

  .tile:not(:disabled):hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-lg);
  }

  .tile:disabled {
    cursor: default;
    opacity: 0.55;
  }

  .tile.on {
    box-shadow: 0 0 0 2px var(--ad-ink), var(--shadow-md);
  }

  .tile-cur {
    padding: 0.25rem 0.625rem;
    border-radius: 999px;
    background: var(--ad-fill);
    font-size: 0.6875rem;
    font-weight: 700;
  }

  .tile b {
    order: 3;
    font-size: 0.9375rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tile em {
    font-style: normal;
    font-size: 0.75rem;
    color: var(--ad-muted);
  }

  /* quick actions */
  .quick {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 1rem;
  }

  .q {
    display: grid;
    gap: 0.125rem;
    padding: 1.125rem 1.25rem;
    border-radius: var(--radius-lg);
    background: #ffffff;
    box-shadow: var(--shadow-md);
    color: var(--ad-ink);
    text-decoration: none;
    transition: box-shadow 0.2s ease, transform 0.2s ease;
  }

  .q:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-lg);
  }

  .q--ink {
    background: var(--ad-ink);
    color: #ffffff;
  }

  .q-icon {
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    margin-bottom: 0.875rem;
    border-radius: 50%;
    background: var(--ad-fill);
  }

  .q--ink .q-icon {
    background: rgba(255, 255, 255, 0.14);
  }

  .q b {
    font-size: 0.9375rem;
  }

  .q em {
    font-style: normal;
    font-size: 0.8125rem;
    color: var(--ad-muted);
  }

  .q--ink em {
    color: rgba(255, 255, 255, 0.65);
  }

  @media (max-width: 1100px) {
    .row-1 {
      grid-template-columns: 1fr;
    }

    .side-col {
      grid-template-columns: minmax(0, 22rem) 1fr;
      align-items: start;
    }

    .quick {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  @media (max-width: 640px) {
    .hello-actions {
      display: none;
    }

    .overview {
      margin-inline: calc(-1 * var(--gutter));
      border-radius: 0;
    }

    .side-col {
      grid-template-columns: 1fr;
    }


    .quick {
      gap: 0.75rem;
    }
  }
</style>
