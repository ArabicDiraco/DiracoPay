<svelte:head>
  <title>My payments — Diraco Pay</title>
</svelte:head>

<div class="frame">
  <section class="split-hero">
    <div>
      <p class="kicker">Diraco Pay</p>
      <h1>Your payments, in the app</h1>
      <p class="lead">Every payment you make in the Diraco Pay app is listed under My payments, with its own receipt number. Open one to see or print the receipt.</p>
      <ul class="checks">
        <li>Every payment with its receipt</li>
        <li>Search by invoice or receipt number</li>
        <li>Print a receipt whenever you need</li>
      </ul>
      <div class="actions">
        <a href="/app" class="btn btn--big">Get the App</a>
        <a href="#how" class="btn btn--secondary btn--big">How it works</a>
      </div>
    </div>

    <div class="app-shot" aria-label="The Diraco Pay app, on the My payments screen" role="img">
      <div class="phone">
        <div class="phone-top"><span>9:41</span><i></i><span class="bars"></span></div>
        <p class="ph-title">My payments</p>
        <div class="ph-search">
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7" /><line x1="20" y1="20" x2="16.2" y2="16.2" /></svg>
          Search invoice or receipt
        </div>
        <ul class="ph-list">
          <li><span><b>INV-2026-0142</b><em>DP-7D2E311DAE · 11 Dec</em></span><strong>€ 1,250.00</strong></li>
          <li><span><b>INV-2026-0139</b><em>DP-41AC09B2F7 · 2 Dec</em></span><strong>AED 4,800.00</strong></li>
          <li><span><b>INV-2026-0131</b><em>DP-9E03B7C1D4 · 18 Nov</em></span><strong>$ 2,100.00</strong></li>
          <li><span><b>INV-2026-0127</b><em>DP-12F8A6E0B3 · 4 Nov</em></span><strong>€ 640.00</strong></li>
          <li><span><b>INV-2026-0119</b><em>DP-0B7C55E21A · 21 Oct</em></span><strong>€ 980.00</strong></li>
        </ul>
      </div>
      <div class="float-card"><span class="dot"></span>Receipt DP-7D2E311DAE · Paid</div>
    </div>
  </section>

  <section id="how" aria-labelledby="how-title">
    <div class="how-head">
      <h2 id="how-title">How My payments works</h2>
      <p>Your receipts are kept in the Diraco Pay app. Find them by number, open them, and print them whenever you need.</p>
    </div>
    <div class="how">
      <div class="how-col">
        <span class="how-num">1</span>
        <h3>Every payment gets a receipt</h3>
        <p>When you confirm a payment, it gets its own receipt number, like DP-7D2E311DAE, and is added to My payments in the app.</p>
        <div class="how-demo" aria-hidden="true">
          <ul class="mock-rows">
            <li><span>DP-7D2E311DAE</span><b>€ 1,250.00</b></li>
            <li><span>DP-41AC09B2F7</span><b>AED 4,800.00</b></li>
            <li><span>DP-9E03B7C1D4</span><b>$ 2,100.00</b></li>
            <li><span>DP-12F8A6E0B3</span><b>€ 640.00</b></li>
          </ul>
        </div>
      </div>
      <div class="how-col">
        <span class="how-num">2</span>
        <h3>Find it in seconds</h3>
        <p>Type an invoice or receipt number in the search bar. A full receipt number opens the receipt directly.</p>
        <div class="how-demo" aria-hidden="true">
          <div class="mock-search">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7" /><line x1="20" y1="20" x2="16.2" y2="16.2" /></svg>
            0142
          </div>
          <div class="mock-suggest">
            <p class="mock-kicker">Your payments</p>
            <div class="mock-hit"><span><b>INV-2026-0142</b><em>DP-7D2E311DAE</em></span><strong>€ 1,250.00</strong></div>
          </div>
        </div>
      </div>
      <div class="how-col">
        <span class="how-num">3</span>
        <h3>Keep them with you</h3>
        <p>Open a receipt to print it. Put Diraco Pay on your home screen to have your receipts one tap away. <a href="/app">Get the App <span aria-hidden="true">›</span></a></p>
        <div class="how-demo" aria-hidden="true">
          <div class="mock-home">
            <span></span><span></span><span class="app"><img src="/icon-180.png" alt="" /></span>
            <span></span><span></span><span></span>
          </div>
          <p class="mock-caption">Diraco Pay</p>
        </div>
      </div>
    </div>
  </section>
</div>

<style>
  .split-hero .actions {
    margin-top: 2rem;
  }

  .btn--big {
    min-height: 3.25rem;
    padding: 0.875rem 1.75rem;
    font-size: 1.0625rem;
  }

  /* ---------- app screenshot ---------- */
  .app-shot {
    position: relative;
    display: grid;
    place-items: end center;
    height: 34rem;
    padding-top: 2.5rem;
    border-radius: var(--radius-xl);
    background: var(--ad-fill);
    overflow: hidden;
  }

  .phone {
    width: 17.5rem;
    height: 100%;
    padding: 0.875rem 1.125rem 0;
    border: 0.5rem solid #ffffff;
    border-bottom: 0;
    border-radius: 2.5rem 2.5rem 0 0;
    background: #ffffff;
    box-shadow: 0 0 0 1px var(--ad-card-line), var(--shadow-lg);
    font-size: 0.75rem;
    color: var(--ad-ink);
  }

  .phone-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1.25rem;
    font-weight: 600;
  }

  .phone-top i {
    width: 5rem;
    height: 1.375rem;
    border-radius: 999px;
    background: var(--ad-ink);
  }

  .phone-top .bars {
    width: 1.75rem;
    height: 0.5rem;
    border-radius: 3px;
    background: var(--ad-fill);
  }

  .ph-title {
    margin: 0 0 0.75rem;
    font-family: var(--ad-heading-font);
    font-weight: 800;
    font-size: 1.375rem;
    letter-spacing: -0.02em;
  }

  .ph-search {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    margin-bottom: 0.5rem;
    padding: 0.5rem 0.625rem;
    border-radius: 6px;
    background: var(--ad-band);
    color: var(--ad-muted);
  }

  .ph-list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .ph-list li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.625rem 0;
    border-bottom: 1px dashed var(--ad-line);
  }

  .ph-list span {
    display: grid;
  }

  .ph-list em {
    font-style: normal;
    font-size: 0.625rem;
    color: var(--ad-muted);
  }

  .ph-list strong {
    font-weight: 600;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .float-card {
    position: absolute;
    left: 50%;
    bottom: 3rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.75rem 1.125rem;
    border-radius: 999px;
    background: #ffffff;
    box-shadow: var(--shadow-lg);
    font-size: 0.875rem;
    font-weight: 500;
    white-space: nowrap;
    transform: translateX(-50%);
  }

  .float-card .dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: #1f9d55;
  }

  /* ---------- small previews in "How My payments works" ---------- */
  .mock-rows {
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 0.8125rem;
  }

  .mock-rows li {
    display: flex;
    justify-content: space-between;
    padding: 0.625rem 0;
    border-bottom: 1px dashed var(--ad-line);
    color: var(--ad-palm);
  }

  .mock-rows b {
    font-weight: 600;
    color: var(--ad-ink);
    font-variant-numeric: tabular-nums;
  }

  .mock-search {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.625rem 0.875rem;
    border-radius: 6px;
    background: var(--ad-band);
    font-size: 0.875rem;
    color: var(--ad-ink);
  }

  .mock-suggest {
    margin-top: 0.5rem;
    padding: 0.75rem;
    border-radius: 1rem;
    background: #ffffff;
    box-shadow: 0 18px 48px rgba(16, 18, 24, 0.12), 0 2px 6px rgba(16, 18, 24, 0.06);
  }

  .mock-kicker {
    margin: 0 0 0.375rem;
    font-size: 0.625rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ad-muted);
  }

  .mock-hit {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.5rem;
    border-radius: 0.75rem;
    background: var(--ad-band);
    font-size: 0.8125rem;
  }

  .mock-hit span {
    display: grid;
  }

  .mock-hit b {
    color: var(--ad-ink);
  }

  .mock-hit em {
    font-style: normal;
    font-size: 0.75rem;
    color: var(--ad-muted);
  }

  .mock-hit strong {
    color: var(--ad-ink);
  }

  .mock-home {
    display: grid;
    grid-template-columns: repeat(3, 3rem);
    gap: 1rem;
    justify-content: center;
    padding: 1.5rem 0 0.5rem;
  }

  .mock-home span {
    width: 3rem;
    height: 3rem;
    border-radius: 0.875rem;
    background: var(--ad-fill);
  }

  .mock-home .app {
    overflow: hidden;
    box-shadow: var(--shadow-lg);
    transform: scale(1.15);
  }

  .mock-home img {
    width: 100%;
    height: 100%;
  }

  .mock-caption {
    margin: 0.5rem 0 0;
    text-align: center;
    font-size: 0.75rem;
    color: var(--ad-muted);
  }

  @media (max-width: 900px) {
    .app-shot {
      order: -1;
      height: 28rem;
    }
  }

  @media (max-width: 640px) {
    .app-shot {
      height: 24rem;
      margin-inline: calc(-1 * var(--gutter));
      border-radius: 0;
    }

    .float-card {
      bottom: 1.25rem;
      font-size: 0.8125rem;
    }

    .split-hero .actions .btn {
      width: 100%;
    }
  }
</style>
