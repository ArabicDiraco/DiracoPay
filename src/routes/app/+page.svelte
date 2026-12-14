<script lang="ts">
  import { onMount } from 'svelte';
  import type { PageData } from './$types';
  import AppShot from '$lib/components/app/AppShot.svelte';
  import ScreenRow from '$lib/components/app/ScreenRow.svelte';

  /**
   * "Get the App": Diraco Pay installs on the phone's home screen as a web app (no app store),
   * with a scannable QR code for desktop visitors and clear platform-specific install steps.
   */
  export let data: PageData;

  interface InstallPrompt extends Event {
    prompt(): Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  }

  type PlatformTab = 'ios' | 'android' | 'desktop';

  let installEvent: InstallPrompt | null = null;
  let installed = false;
  let activePlatform: PlatformTab = 'ios';
  let copied = false;

  $: screens = [
    { screen: 'home' as const, label: data.t['app.scr1Title'], text: data.t['app.scr1Text'] },
    { screen: 'receive-money' as const, label: data.t['app.scr2Title'], text: data.t['app.scr2Text'] },
    { screen: 'virtual-card' as const, label: data.t['app.scr3Title'], text: data.t['app.scr3Text'] },
    { screen: 'live-chat' as const, label: data.t['app.scr4Title'], text: data.t['app.scr4Text'] }
  ];

  $: highlights = [
    { title: data.t['app.hi1Title'], text: data.t['app.hi1Text'] },
    { title: data.t['app.hi2Title'], text: data.t['app.hi2Text'] },
    { title: data.t['app.hi3Title'], text: data.t['app.hi3Text'] }
  ];

  onMount(() => {
    const ua = navigator.userAgent;
    if (/android/i.test(ua)) {
      activePlatform = 'android';
    } else if (/iphone|ipad|ipod/i.test(ua)) {
      activePlatform = 'ios';
    } else {
      activePlatform = 'ios';
    }

    installed = window.matchMedia('(display-mode: standalone)').matches;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      installEvent = e as InstallPrompt;
    };
    const onInstalled = () => {
      installed = true;
      installEvent = null;
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  });

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    if (outcome === 'accepted') installed = true;
    installEvent = null;
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(data.appUrl);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }
</script>

<svelte:head>
  <title>Get the App — Diraco Pay</title>
  <meta
    name="description"
    content="Add Diraco Pay to your iPhone, Android or desktop home screen. Full screen, fast, and no app store needed."
  />
</svelte:head>

<div class="frame">
  <!-- Split Hero -->
  <section class="split-hero">
    <div class="hero-copy">
      <div class="app-badge">
        <img src="/icon-180.png" alt="" width="44" height="44" class="badge-icon" />
        <div>
          <strong>Diraco Pay</strong>
          <span>{data.t['app.badgeSub']}</span>
        </div>
      </div>

      <h1>{data.t['app.title']}</h1>
      <p class="lead">
        {data.t['app.lead']}
      </p>

      {#if installed}
        <div class="installed-box" role="status">
          <span class="status-dot"></span>
          <span>{data.t['app.installedMsg']}</span>
          <a href="/dashboard" class="btn btn--sm">{data.t['app.openDashboard']}</a>
        </div>
      {:else if installEvent}
        <div class="hero-actions">
          <button type="button" class="btn btn--big" on:click={install}>{data.t['app.installBtn']}</button>
          <a href="#install-steps" class="btn btn--secondary btn--big">{data.t['app.installStepsLink']}</a>
        </div>
      {:else}
        <div class="qr-card">
          <div class="qr-code" aria-hidden="true">{@html data.qrSvg}</div>
          <div class="qr-copy">
            <strong>{data.t['app.qrTitle']}</strong>
            <p>{data.t['app.qrText']}</p>
            <div class="qr-actions">
              <button type="button" class="copy-btn" on:click={copyLink}>
                {copied ? data.t['app.copiedLink'] : data.t['app.copyLink']}
              </button>
              <a href="#install-steps" class="steps-link">{data.t['app.installStepsLink']}</a>
            </div>
          </div>
        </div>
      {/if}
    </div>

    <AppShot
      screen="home"
      alt="The Diraco Pay app on the Home screen showing balance, quick actions and accounts"
      eager
    />
  </section>

  <!-- Step-by-step Install Guide -->
  <section id="install-steps" class="install-section" aria-labelledby="install-heading">
    <div class="install-head">
      <div>
        <p class="kicker">{data.t['app.installKicker']}</p>
        <h2 id="install-heading">{data.t['app.installTitle']}</h2>
      </div>
      <div class="platform-tabs" role="tablist" aria-label="Choose your device">
        <button
          type="button"
          role="tab"
          aria-selected={activePlatform === 'ios'}
          class:on={activePlatform === 'ios'}
          on:click={() => (activePlatform = 'ios')}
        >
          {data.t['app.tabIos']}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activePlatform === 'android'}
          class:on={activePlatform === 'android'}
          on:click={() => (activePlatform = 'android')}
        >
          {data.t['app.tabAndroid']}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activePlatform === 'desktop'}
          class:on={activePlatform === 'desktop'}
          on:click={() => (activePlatform = 'desktop')}
        >
          {data.t['app.tabDesktop']}
        </button>
      </div>
    </div>

    {#if activePlatform === 'ios'}
      <ol class="step-grid" aria-label="Install on iPhone and iPad">
        <li class="step-card">
          <span class="step-num">1</span>
          <h3>{data.t['app.ios1Title']}</h3>
          <p>{data.t['app.ios1Text']}</p>
        </li>
        <li class="step-card">
          <span class="step-num">2</span>
          <h3>{data.t['app.ios2Title']}</h3>
          <p>{data.t['app.ios2Text']}</p>
        </li>
        <li class="step-card">
          <span class="step-num">3</span>
          <h3>{data.t['app.ios3Title']}</h3>
          <p>{data.t['app.ios3Text']}</p>
        </li>
      </ol>
    {:else if activePlatform === 'android'}
      <ol class="step-grid" aria-label="Install on Android">
        <li class="step-card">
          <span class="step-num">1</span>
          <h3>{data.t['app.and1Title']}</h3>
          <p>{data.t['app.and1Text']}</p>
        </li>
        <li class="step-card">
          <span class="step-num">2</span>
          <h3>{data.t['app.and2Title']}</h3>
          <p>{data.t['app.and2Text']}</p>
        </li>
        <li class="step-card">
          <span class="step-num">3</span>
          <h3>{data.t['app.and3Title']}</h3>
          <p>{data.t['app.and3Text']}</p>
        </li>
      </ol>
    {:else}
      <ol class="step-grid" aria-label="Install on Desktop">
        <li class="step-card">
          <span class="step-num">1</span>
          <h3>{data.t['app.desk1Title']}</h3>
          <p>{data.t['app.desk1Text']}</p>
        </li>
        <li class="step-card">
          <span class="step-num">2</span>
          <h3>{data.t['app.desk2Title']}</h3>
          <p>{data.t['app.desk2Text']}</p>
        </li>
        <li class="step-card">
          <span class="step-num">3</span>
          <h3>{data.t['app.desk3Title']}</h3>
          <p>{data.t['app.desk3Text']}</p>
        </li>
      </ol>
    {/if}
  </section>

  <!-- Real App Screens Preview -->
  <ScreenRow
    title={data.t['app.screensTitle']}
    text={data.t['app.screensText']}
    items={screens}
  />

  <!-- Minimalist Highlights -->
  <section class="highlights" aria-label="App highlights">
    <div class="highlights-grid">
      {#each highlights as item}
        <article class="highlight-card">
          <h3>{item.title}</h3>
          <p>{item.text}</p>
        </article>
      {/each}
    </div>
  </section>
</div>

<style>
  .app-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.4rem 0.95rem 0.4rem 0.4rem;
    border-radius: 14px;
    background: var(--ad-fill);
    margin-bottom: 1.5rem;
  }

  .badge-icon {
    border-radius: 10px;
    display: block;
    flex: none;
  }

  .app-badge strong {
    display: block;
    font-size: 0.9375rem;
    line-height: 1.2;
    color: var(--ad-ink);
  }

  .app-badge span {
    display: block;
    font-size: 0.78rem;
    color: var(--ad-muted);
  }

  .hero-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 2rem;
  }

  .btn--big {
    min-height: 3.25rem;
    padding: 0.875rem 1.75rem;
    font-size: 1.0625rem;
  }

  .installed-box {
    margin-top: 2rem;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.875rem 1.125rem;
    border-radius: var(--radius-lg);
    background: var(--ad-success-bg);
    color: #1d5737;
    font-size: 0.9375rem;
    font-weight: 500;
  }

  .status-dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: #1f9d55;
    flex: none;
  }

  /* Desktop scan-to-install QR card */
  .qr-card {
    margin-top: 2rem;
    display: grid;
    grid-template-columns: 7.5rem minmax(0, 1fr);
    gap: 1.25rem;
    align-items: center;
    padding: 1.125rem;
    border-radius: var(--radius-lg);
    background: #ffffff;
    border: 1px solid var(--ad-border);
    max-width: 30rem;
  }

  .qr-code {
    width: 7.5rem;
    height: 7.5rem;
    padding: 0.4rem;
    border-radius: 10px;
    background: #ffffff;
    border: 1px solid var(--ad-line);
  }

  .qr-code :global(svg) {
    width: 100%;
    height: 100%;
    display: block;
  }

  .qr-copy strong {
    display: block;
    font-size: 0.9375rem;
    color: var(--ad-ink);
    margin-bottom: 0.3rem;
  }

  .qr-copy p {
    margin: 0;
    font-size: 0.84rem;
    line-height: 1.45;
    color: var(--ad-muted);
  }

  .qr-actions {
    display: flex;
    align-items: center;
    gap: 1rem;
    margin-top: 0.75rem;
    flex-wrap: wrap;
  }

  .copy-btn {
    padding: 0.4rem 0.85rem;
    border: 0;
    border-radius: 999px;
    background: var(--ad-ink);
    color: #ffffff;
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  .copy-btn:hover {
    opacity: 0.88;
  }

  .steps-link {
    font-size: 0.84rem;
    font-weight: 600;
    color: var(--ad-ink);
    text-decoration: none;
  }

  .steps-link:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  /* ---------- Install guide ---------- */
  .install-section {
    padding: 4rem var(--gutter);
    border-bottom: 1px dashed var(--ad-line);
    scroll-margin-top: 5rem;
  }

  .install-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 1.5rem;
    flex-wrap: wrap;
    margin-bottom: 2rem;
  }

  .install-head h2 {
    margin: 0;
    font-size: clamp(1.75rem, 3.2vw, 2.375rem);
    letter-spacing: -0.03em;
    line-height: 1.1;
  }

  .platform-tabs {
    display: inline-flex;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: 999px;
    background: var(--ad-fill);
  }

  .platform-tabs button {
    border: 0;
    background: none;
    padding: 0.5rem 1.05rem;
    border-radius: 999px;
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--ad-muted);
    cursor: pointer;
    white-space: nowrap;
  }

  .platform-tabs button.on {
    background: #ffffff;
    color: var(--ad-ink);
    outline: 1px solid var(--ad-border);
    outline-offset: -1px;
  }

  .step-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .step-card {
    padding: 1.5rem;
    border-radius: var(--radius-lg);
    background: #ffffff;
    border: 1px solid var(--ad-border);
    display: grid;
    align-content: start;
    gap: 0.65rem;
  }

  .step-num {
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    background: var(--ad-ink);
    color: #ffffff;
    font-family: var(--ad-heading-font);
    font-size: 0.875rem;
    font-weight: 700;
    display: grid;
    place-items: center;
  }

  .step-card h3 {
    margin: 0.25rem 0 0;
    font-size: 1.0625rem;
    letter-spacing: -0.01em;
  }

  .step-card p {
    margin: 0;
    font-size: 0.9375rem;
    line-height: 1.55;
    color: var(--ad-muted);
  }

  /* ---------- Highlights ---------- */
  .highlights {
    padding: 3.5rem var(--gutter) 4.5rem;
  }

  .highlights-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.25rem;
  }

  .highlight-card {
    padding: 1.5rem;
    border-radius: var(--radius-lg);
    background: var(--ad-fill);
  }

  .highlight-card h3 {
    margin: 0 0 0.4rem;
    font-size: 1.0625rem;
  }

  .highlight-card p {
    margin: 0;
    font-size: 0.9375rem;
    line-height: 1.55;
    color: var(--ad-muted);
  }

  @media (max-width: 900px) {
    .step-grid,
    .highlights-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 640px) {
    .install-section {
      padding: 3rem var(--gutter);
    }

    .qr-card {
      grid-template-columns: 1fr;
    }

    .qr-code {
      width: 6.5rem;
      height: 6.5rem;
    }
  }
</style>
