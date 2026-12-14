<script lang="ts">
  import { page } from '$app/stores';
  import { HELP, helpAnchor } from '$lib/help';

  /** A search result links to /help#q2: that question opens. */
  $: target = $page.url.hash.slice(1);
  $: t = ($page.data.t ?? {}) as Record<string, string>;

  $: popularSearches = [
    t['help.pop1'] ?? 'Invoice number',
    t['help.pop2'] ?? 'Currencies',
    t['help.pop3'] ?? 'Receipt',
    t['help.pop4'] ?? 'Wrong amount',
    t['help.pop5'] ?? 'Safe payment'
  ];

  $: faqTopics = [
    t['help.topic1'] ?? 'Invoices',
    t['help.topic2'] ?? 'Currencies',
    t['help.topic3'] ?? 'Receipts',
    t['help.topic4'] ?? 'Part payment',
    t['help.topic5'] ?? 'Corrections',
    t['help.topic6'] ?? 'Security'
  ];

  $: resources = [
    {
      label: t['help.res1Label'] ?? 'GUIDES & BLOG',
      tone: 'coral',
      title: t['help.res1Title'] ?? 'Free guides & tutorials',
      description: t['help.res1Desc'] ?? 'Read step-by-step guides on paying invoices, currencies, receipts, and getting the most out of Diraco Pay.',
      linkLabel: t['help.res1Link'] ?? 'Explore Diraco Guides',
      href: '/blog'
    },
    {
      label: t['help.res2Label'] ?? 'BUSINESS',
      tone: 'lavender',
      title: t['help.res2Title'] ?? 'Business & merchant support',
      description: t['help.res2Desc'] ?? 'Learn how to accept payment links, QR codes, manage team roles, and track payouts across your business.',
      linkLabel: t['help.res2Link'] ?? 'Explore Business',
      href: '/business'
    },
    {
      label: t['help.res3Label'] ?? 'HELP & APP',
      tone: 'sage',
      title: t['help.res3Title'] ?? 'Diraco Pay app',
      description: t['help.res3Desc'] ?? 'Your always-available companion for paying invoices, keeping every receipt, and getting fast help on iOS and web.',
      linkLabel: t['help.res3Link'] ?? 'Get the app',
      href: '/app'
    }
  ] as const;

  let query = '';
  let inputEl: HTMLInputElement | null = null;

  $: normalizedQuery = query.trim().toLowerCase();
  $: localizedHelp = HELP.map((fallback, i) => ({
    q: t[`help.q${i + 1}`] ?? fallback.q,
    a: t[`help.a${i + 1}`] ?? fallback.a
  }));
  $: filtered = localizedHelp.map((item, i) => ({
    item,
    index: i,
    topic: faqTopics[i] ?? 'General',
    anchor: helpAnchor(i)
  })).filter(({ item, topic }) => {
    if (!normalizedQuery) return true;
    return `${item.q} ${item.a} ${topic}`.toLowerCase().includes(normalizedQuery);
  });

  function applySearch(term: string) {
    query = term;
    inputEl?.focus();
  }

  function onSubmit(e: SubmitEvent) {
    e.preventDefault();
    inputEl?.blur();
  }
</script>

<svelte:head>
  <title>Help — Diraco Pay</title>
</svelte:head>

<section class="help-hero">
  <div class="container hero-grid">
    <div class="hero-copy">
      <h1>{t['help.title'] ?? 'How can we help you?'}</h1>

      <form class="help-search" role="search" on:submit={onSubmit}>
        <input
          bind:this={inputEl}
          bind:value={query}
          type="search"
          class="help-input"
          placeholder={t['help.searchPlaceholder'] ?? 'Search help articles…'}
          aria-label="Search help articles"
        />
        <button type="submit" class="help-submit" aria-label="Search">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <line x1="20" y1="20" x2="16.2" y2="16.2" />
          </svg>
        </button>
      </form>

      <div class="popular">
        <span class="popular-label">{t['help.popularLabel'] ?? 'Popular searches:'}</span>
        {#each popularSearches as term}
          <button type="button" class="popular-link" on:click={() => applySearch(term)}>{term}</button>
        {/each}
      </div>
    </div>

    <div class="hero-visual" aria-hidden="true">
      <svg class="help-emblem" viewBox="0 0 320 220" fill="none" xmlns="http://www.w3.org/2000/svg">
        <!-- Subtle architectural guide rings -->
        <circle cx="165" cy="112" r="92" stroke="#E6E9F0" stroke-width="1.25" stroke-dasharray="4 5" />
        <circle cx="165" cy="112" r="64" fill="#F7F8FA" stroke="#EAECEF" stroke-width="1" />

        <!-- Soft floating pastel accent pills echoing the 3 resource cards below -->
        <rect x="34" y="42" width="76" height="44" rx="12" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="1.25" />
        <circle cx="54" cy="64" r="9" fill="#EF6351" fill-opacity="0.16" />
        <path d="M50.5 64.2L53 66.7L57.8 61.5" stroke="#EF6351" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        <rect x="70" y="57" width="28" height="4.5" rx="2.25" fill="#121417" fill-opacity="0.78" />
        <rect x="70" y="66" width="20" height="4" rx="2" fill="#9CA3AF" fill-opacity="0.55" />

        <!-- Top-right live chat bubble badge -->
        <rect x="220" y="34" width="76" height="44" rx="12" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="1.25" />
        <rect x="234" y="46" width="20" height="20" rx="6" fill="#C7A8F0" fill-opacity="0.28" />
        <circle cx="240" cy="56" r="1.5" fill="#6D44B8" />
        <circle cx="244" cy="56" r="1.5" fill="#6D44B8" />
        <circle cx="248" cy="56" r="1.5" fill="#6D44B8" />
        <rect x="260" y="50" width="24" height="4.5" rx="2.25" fill="#121417" fill-opacity="0.78" />
        <rect x="260" y="59" width="16" height="4" rx="2" fill="#9CA3AF" fill-opacity="0.55" />

        <!-- Central Help & Support emblem (minimalist headset + lifebuoy ring) -->
        <rect x="123" y="70" width="84" height="84" rx="24" fill="#FFFFFF" stroke="#E2E5EC" stroke-width="1.5" />
        <!-- Support headset mark -->
        <path d="M145 113V109C145 97.954 153.954 89 165 89C176.046 89 185 97.954 185 109V113" stroke="#121417" stroke-width="2.4" stroke-linecap="round" />
        <rect x="140" y="109" width="9" height="17" rx="4.5" fill="#121417" />
        <rect x="181" y="109" width="9" height="17" rx="4.5" fill="#121417" />
        <path d="M185 125C185 131.5 179.5 135 171 135H166" stroke="#121417" stroke-width="2.2" stroke-linecap="round" />
        <circle cx="163" cy="135" r="2.75" fill="#F26500" />
        <!-- Small inner question/help sparkle -->
        <circle cx="165" cy="112" r="10" fill="#F3F4F6" />
        <path d="M162.7 109.6C162.7 108.3 163.7 107.4 165.1 107.4C166.5 107.4 167.4 108.2 167.4 109.4C167.4 110.5 166.7 111 165.8 111.5C165.2 111.9 165 112.3 165 113.1" stroke="#121417" stroke-width="1.75" stroke-linecap="round" />
        <circle cx="165" cy="116.2" r="1.05" fill="#121417" />

        <!-- Bottom-right receipt / shield safe pill -->
        <rect x="206" y="148" width="84" height="38" rx="11" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="1.25" />
        <circle cx="225" cy="167" r="9" fill="#BCC6B7" fill-opacity="0.35" />
        <path d="M225 161.8L229.5 163.8V167.3C229.5 169.9 227.6 171.9 225 172.7C222.4 171.9 220.5 169.9 220.5 167.3V163.8L225 161.8Z" stroke="#364A32" stroke-width="1.5" stroke-linejoin="round" />
        <rect x="240" y="162" width="36" height="4.5" rx="2.25" fill="#121417" fill-opacity="0.75" />
        <rect x="240" y="170" width="24" height="3.8" rx="1.9" fill="#9CA3AF" fill-opacity="0.55" />

        <!-- Bottom-left Help label pill -->
        <rect x="44" y="152" width="70" height="30" rx="15" fill="#121417" />
        <circle cx="60" cy="167" r="3.5" fill="#22C55E" />
        <text x="70" y="171" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="600">Help</text>
      </svg>
    </div>
  </div>
</section>

<section class="resources-band" aria-labelledby="resources-heading">
  <div class="container">
    <h2 id="resources-heading">{t['help.resourcesHeading'] ?? 'On demand resources for all customers, whenever you need them'}</h2>
    <div class="resources-grid">
      {#each resources as item}
        <article class="resource-card">
          <a href={item.href} class="resource-tile resource-tile--{item.tone}" aria-hidden="true" tabindex="-1">
            <span class="tile-brand">Diraco Pay<span class="tile-mark"></span></span>
            <span class="tile-sub">{item.label}</span>
          </a>
          <h3>{item.title}</h3>
          <p>{item.description}</p>
          <a href={item.href} class="resource-link">{item.linkLabel}</a>
        </article>
      {/each}
    </div>
  </div>
</section>

<section class="faq-section" aria-labelledby="faq-heading">
  <div class="container">
    <div class="faq-head">
      <div>
        <h2 id="faq-heading">{t['help.faqHeading'] ?? 'Common questions'}</h2>
        <p class="faq-sub">{t['help.faqSub'] ?? 'Everything you need to know about invoices, currencies, receipts and safe payments.'}</p>
      </div>
      {#if normalizedQuery}
        <div class="search-meta">
          <span>{filtered.length} — <strong>“{query.trim()}”</strong></span>
          <button type="button" class="clear-btn" on:click={() => (query = '')}>{t['help.clearSearch'] ?? 'Clear search'}</button>
        </div>
      {/if}
    </div>

    {#if filtered.length > 0}
      <div class="bento-grid">
        {#each filtered as entry, pos (entry.anchor)}
          <details
            class="bento-card"
            class:bento-card--wide={!normalizedQuery && (pos === 0 || pos === filtered.length - 1)}
            id={entry.anchor}
            open={pos === 0 || Boolean(normalizedQuery) || target === entry.anchor}
          >
            <summary>
              <span class="summary-top">
                <span class="topic-pill">{entry.topic}</span>
                <span class="toggle-icon" aria-hidden="true"></span>
              </span>
              <span class="question-title">{entry.item.q}</span>
            </summary>
            <div class="answer-body">
              <p>{entry.item.a}</p>
              {#if entry.index === 0}
                <div class="sample-ref" aria-hidden="true">
                  <span>{t['help.exampleInvoice'] ?? 'Example invoice'}</span>
                  <code dir="ltr">INV-2026-0142</code>
                </div>
              {/if}
            </div>
          </details>

          {#if pos === 0}
            <aside class="support-card" aria-label="Contact support">
              <span class="support-pill"><span class="support-dot"></span>{t['help.supportBadge'] ?? 'DIRACO Support'}</span>
              <h3>{t['help.supportTitle'] ?? 'Still need help?'}</h3>
              <p>{t['help.supportText'] ?? 'Contact the DIRACO team through the contact page on diraco.com and mention your invoice or receipt number.'}</p>
              <div class="support-actions">
                <a href="https://diraco.com/contact" class="support-btn">{t['help.supportBtn'] ?? 'Contact DIRACO'}</a>
                <a href="/payments" class="support-link">{t['help.supportSecondary'] ?? 'View my receipts ›'}</a>
              </div>
            </aside>
          {/if}
        {/each}
      </div>
    {:else}
      <div class="empty-grid">
        <div class="card card--wide empty">
          <h3>{t['help.noMatchTitle'] ?? 'No matching answers'}</h3>
          <p>{t['help.noMatchText'] ?? 'Try another keyword or search across your receipts and pages.'}</p>
          <div class="actions">
            <button type="button" class="btn btn--secondary" on:click={() => (query = '')}>{t['help.showAllBtn'] ?? 'Show all questions'}</button>
            <a href="/search?q={encodeURIComponent(query.trim())}" class="btn">{t['help.searchAllBtn'] ?? 'Search all of Diraco Pay'}</a>
          </div>
        </div>

        <aside class="support-card" aria-label="Contact support">
          <span class="support-pill"><span class="support-dot"></span>{t['help.supportBadge'] ?? 'DIRACO Support'}</span>
          <h3>{t['help.supportTitle'] ?? 'Still need help?'}</h3>
          <p>{t['help.supportText'] ?? 'Contact the DIRACO team through the contact page on diraco.com and mention your invoice or receipt number.'}</p>
          <div class="support-actions">
            <a href="https://diraco.com/contact" class="support-btn">{t['help.supportBtn'] ?? 'Contact DIRACO'}</a>
          </div>
        </aside>
      </div>
    {/if}
  </div>
</section>

<style>
  .help-hero {
    background: #ffffff;
    color: var(--ad-ink);
    padding: 3rem 0 2.75rem;
    border-bottom: 1px solid var(--ad-line);
  }

  .hero-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.85fr);
    align-items: center;
    gap: 2.5rem;
  }

  .hero-visual {
    display: flex;
    justify-content: flex-end;
    align-items: center;
  }

  .help-emblem {
    width: 100%;
    max-width: 21rem;
    height: auto;
    display: block;
  }

  .help-hero h1 {
    margin: 0 0 1.25rem;
    color: var(--ad-ink);
    font-size: clamp(1.85rem, 3.6vw, 2.5rem);
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.15;
  }

  .help-search {
    display: flex;
    align-items: stretch;
    gap: 0.5rem;
    max-width: 39rem;
  }

  .help-input {
    flex: 1;
    min-width: 0;
    height: 3rem;
    padding: 0 1rem;
    border: 1px solid var(--ad-border-strong);
    border-radius: 6px;
    background: #ffffff;
    color: var(--ad-ink);
    font: inherit;
    font-size: 1rem;
  }

  .help-input::placeholder {
    color: var(--ad-muted);
  }

  .help-input:focus {
    outline: 2px solid var(--ad-ink);
    outline-offset: 1px;
    border-color: var(--ad-ink);
  }

  .help-submit {
    flex: none;
    width: 3.125rem;
    height: 3rem;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 6px;
    background: #f26500;
    color: #ffffff;
    cursor: pointer;
    transition: background-color 140ms ease;
  }

  .help-submit:hover {
    background: #dc5b00;
  }

  .popular {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem 0.75rem;
    margin-top: 0.875rem;
    font-size: 0.875rem;
  }

  .popular-label {
    color: var(--ad-muted);
  }

  .popular-link {
    border: 0;
    padding: 0;
    background: none;
    color: var(--ad-ink);
    font: inherit;
    font-size: 0.875rem;
    text-decoration: underline;
    text-underline-offset: 3px;
    text-decoration-color: var(--ad-border-strong);
    cursor: pointer;
  }

  .popular-link:hover {
    text-decoration-color: var(--ad-ink);
  }

  /* ---------- On demand resources ---------- */
  .resources-band {
    background: #ffffff;
    color: var(--ad-ink);
    padding: 4rem 0 4.5rem;
    border-bottom: 1px dashed var(--ad-line);
  }

  .resources-band h2 {
    margin: 0 0 2.25rem;
    max-width: 34rem;
    color: var(--ad-ink);
    font-size: clamp(1.625rem, 3vw, 2.25rem);
    font-weight: 600;
    letter-spacing: -0.025em;
    line-height: 1.18;
  }

  .resources-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 2rem 1.5rem;
  }

  .resource-card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }

  .resource-tile {
    width: 100%;
    aspect-ratio: 16 / 10;
    border-radius: var(--radius-lg);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    text-decoration: none;
    color: #ffffff;
    margin-bottom: 1.125rem;
    transition: transform 160ms ease, filter 160ms ease;
  }

  .resource-tile:hover {
    transform: translateY(-2px);
    filter: brightness(0.98);
  }

  .resource-tile--coral { background: #ef6351; }
  .resource-tile--lavender { background: #c7a8f0; }
  .resource-tile--sage { background: #bcc6b7; }

  .tile-brand {
    display: inline-flex;
    align-items: flex-start;
    gap: 0.2rem;
    font-family: var(--ad-heading-font);
    font-size: clamp(1.5rem, 2.3vw, 1.9rem);
    font-weight: 700;
    letter-spacing: -0.03em;
    line-height: 1;
    color: #ffffff;
  }

  .tile-mark {
    display: inline-block;
    width: 0.45rem;
    height: 0.45rem;
    margin-top: 0.1rem;
    background: #ffffff;
    border-radius: 1px;
  }

  .tile-sub {
    font-size: 0.78rem;
    font-weight: 600;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: rgba(255, 255, 255, 0.92);
  }

  .resource-card h3 {
    margin: 0 0 0.45rem;
    color: var(--ad-ink);
    font-size: 1.0625rem;
    font-weight: 600;
  }

  .resource-card p {
    margin: 0 0 1rem;
    color: var(--ad-muted);
    font-size: 0.9rem;
    line-height: 1.55;
  }

  .resource-link {
    margin-top: auto;
    color: var(--ad-ink);
    font-size: 0.875rem;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 4px;
    text-decoration-color: var(--ad-border-strong);
  }

  .resource-link:hover {
    text-decoration-color: var(--ad-ink);
  }

  /* ---------- Mixed FAQ & Support Bento Grid ---------- */
  .faq-section {
    padding: 4rem 0 5rem;
    background: #ffffff;
  }

  .faq-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 1.5rem;
    flex-wrap: wrap;
    margin-bottom: 2rem;
  }

  .faq-head h2 {
    margin: 0;
    font-size: clamp(1.5rem, 2.8vw, 2.125rem);
    letter-spacing: -0.025em;
  }

  .faq-sub {
    margin: 0.4rem 0 0;
    color: var(--ad-muted);
    font-size: 0.9375rem;
  }

  .search-meta {
    display: flex;
    align-items: center;
    gap: 1rem;
    font-size: 0.9rem;
    color: var(--ad-muted);
  }

  .clear-btn {
    border: 0;
    background: none;
    padding: 0;
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--ad-ink);
    text-decoration: underline;
    cursor: pointer;
  }

  .bento-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.125rem;
    align-items: stretch;
  }

  .bento-card {
    background: #ffffff;
    border: 1px solid var(--ad-border);
    border-radius: 16px;
    transition: border-color 150ms ease, transform 150ms ease;
    scroll-margin-top: 6rem;
    display: flex;
    flex-direction: column;
  }

  .bento-card:hover {
    border-color: var(--ad-border-strong);
  }

  .bento-card:target {
    border-color: var(--ad-ink);
  }

  .bento-card--wide {
    grid-column: span 2;
  }

  .bento-card summary {
    padding: 1.35rem 1.4rem;
    cursor: pointer;
    list-style: none;
    display: grid;
    gap: 0.75rem;
  }

  .bento-card summary::-webkit-details-marker {
    display: none;
  }

  .summary-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
  }

  .topic-pill {
    display: inline-block;
    padding: 0.2rem 0.65rem;
    border-radius: 999px;
    background: var(--ad-fill);
    color: var(--ad-muted);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .toggle-icon {
    width: 1.625rem;
    height: 1.625rem;
    border-radius: 50%;
    background: var(--ad-fill);
    color: var(--ad-ink);
    display: grid;
    place-items: center;
    font-size: 1rem;
    font-weight: 500;
    flex: none;
  }

  .toggle-icon::before {
    content: '+';
  }

  .bento-card[open] .toggle-icon::before {
    content: '−';
  }

  .question-title {
    font-family: var(--ad-heading-font);
    font-size: 1.0625rem;
    font-weight: 600;
    line-height: 1.3;
    color: var(--ad-ink);
    letter-spacing: -0.01em;
  }

  .bento-card--wide .question-title {
    font-size: 1.2rem;
  }

  .answer-body {
    padding: 0 1.4rem 1.4rem;
    display: grid;
    gap: 0.875rem;
  }

  .answer-body p {
    margin: 0;
    color: var(--ad-text);
    font-size: 0.9375rem;
    line-height: 1.6;
  }

  .sample-ref {
    display: inline-flex;
    align-items: center;
    gap: 0.625rem;
    padding: 0.5rem 0.85rem;
    border-radius: 10px;
    background: var(--ad-fill);
    width: fit-content;
    font-size: 0.8125rem;
    color: var(--ad-muted);
  }

  .sample-ref code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-weight: 700;
    color: var(--ad-ink);
  }

  /* Minimalist light support card mixed right into the grid */
  .support-card {
    background: var(--ad-fill);
    color: var(--ad-ink);
    border: 1px solid var(--ad-border);
    border-radius: 16px;
    padding: 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .support-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    width: fit-content;
    padding: 0.25rem 0.65rem;
    border-radius: 999px;
    background: #ffffff;
    border: 1px solid var(--ad-border);
    color: var(--ad-ink);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .support-dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: #1f9d55;
  }

  .support-card h3 {
    margin: 0.15rem 0 0;
    color: var(--ad-ink);
    font-size: 1.25rem;
    letter-spacing: -0.02em;
  }

  .support-card p {
    margin: 0;
    color: var(--ad-muted);
    font-size: 0.9rem;
    line-height: 1.55;
  }

  .support-actions {
    margin-top: auto;
    padding-top: 0.75rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.875rem;
  }

  .support-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.65rem 1.15rem;
    border-radius: 999px;
    background: var(--ad-ink);
    color: #ffffff;
    font-size: 0.875rem;
    font-weight: 600;
    text-decoration: none;
    transition: opacity 140ms ease;
  }

  .support-btn:hover {
    opacity: 0.88;
  }

  .support-link {
    color: var(--ad-ink);
    font-size: 0.875rem;
    font-weight: 600;
    text-decoration: none;
  }

  .support-link:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .empty-grid {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
    gap: 1.125rem;
    align-items: start;
  }

  .empty .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 1.25rem;
  }

  @media (max-width: 960px) {
    .hero-grid {
      grid-template-columns: 1fr;
      gap: 1.75rem;
    }

    .hero-visual {
      justify-content: flex-start;
    }

    .help-emblem {
      max-width: 17rem;
    }

    .resources-grid,
    .bento-grid,
    .empty-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .bento-card--wide {
      grid-column: span 2;
    }
  }

  @media (max-width: 640px) {
    .help-hero {
      padding: 2.75rem 0 2.5rem;
    }

    .resources-band {
      padding: 3.25rem 0 3.75rem;
    }

    .faq-section {
      padding: 3rem 0 3.5rem;
    }

    .resources-grid,
    .bento-grid,
    .empty-grid {
      grid-template-columns: 1fr;
    }

    .bento-card--wide {
      grid-column: span 1;
    }
  }
</style>
