<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { page } from '$app/stores';
  import type { PageData } from './$types';

  export let data: PageData;

  interface AuthenticWidgetHandle {
    start: () => void;
    destroy: () => void;
  }

  interface AuthenticGlobal {
    mount: (
      target: HTMLElement | string,
      options?: {
        label?: string;
        startUrl?: string;
        statusUrl?: string;
        resume?: boolean;
        onApproved?: (res: { status: string; channel?: string; redirect?: string }) => void;
        onRejected?: (res: { status: string }) => void;
      }
    ) => AuthenticWidgetHandle;
  }

  $: isAr = $page.data.lang?.code === 'ar';

  let mountEl: HTMLDivElement | null = null;
  let widget: AuthenticWidgetHandle | null = null;
  let scriptLoadError = false;

  function mountWidget() {
    if (!mountEl || widget || !data.authenticConfigured) return;
    const api = (window as unknown as { AuthenticLogin?: AuthenticGlobal }).AuthenticLogin;
    if (!api) return;
    widget = api.mount(mountEl, {
      label: isAr ? 'تسجيل الدخول عبر AUTHENTIC' : 'Log in with AUTHENTIC',
      startUrl: `/authentic/start?returnTo=${encodeURIComponent(data.redirectTo)}`,
      statusUrl: '/authentic/status',
      onApproved: (res) => {
        const dest = res.redirect && res.redirect.startsWith('/') && !res.redirect.startsWith('//')
          ? res.redirect
          : data.redirectTo || '/dashboard';
        window.location.href = dest;
      }
    });
  }

  const WIDGET_SRC = '/authentic-login.js?v=5';

  onMount(() => {
    if (!data.authenticConfigured) return;
    const loaded = (window as unknown as { AuthenticLogin?: AuthenticGlobal & { version?: string } }).AuthenticLogin;
    if (loaded?.version === '3.1.0') {
      mountWidget();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${WIDGET_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', mountWidget, { once: true });
      existing.addEventListener('error', () => (scriptLoadError = true), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = WIDGET_SRC;
    script.async = true;
    script.addEventListener('load', mountWidget, { once: true });
    script.addEventListener('error', () => (scriptLoadError = true), { once: true });
    document.head.appendChild(script);
  });

  onDestroy(() => {
    widget?.destroy();
    widget = null;
  });
</script>

<svelte:head>
  <title>{isAr ? 'تسجيل الدخول — Diraco Pay' : 'Sign in — Diraco Pay'}</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<section class="login-wrap">
  <div class="login-card">
    <div class="brand-row" dir="ltr">
      <img src="/authentic/wordmark.svg?v=4" alt="AUTHENTIC" class="wordmark" width="160" height="19" />
    </div>

    <h1>{isAr ? 'تسجيل الدخول إلى Diraco Pay' : 'Sign in to Diraco Pay'}</h1>
    <p class="lead">
      {#if isAr}
        وافق ببصمة الوجه Face ID عبر تطبيق AUTHENTIC على هاتفك — بلا كلمات مرور وبلا رموز SMS.
      {:else}
        Confirm with Face ID in the AUTHENTIC app on your iPhone — no passwords or SMS codes.
      {/if}
    </p>

    {#if data.authenticConfigured}
      {#if scriptLoadError}
        <p class="notice notice--err">
          {isAr
            ? 'تعذّر تحميل أداة تسجيل الدخول. يرجى تحديث الصفحة والمحاولة مرة أخرى.'
            : 'Could not load the sign-in widget. Please reload and try again.'}
        </p>
      {:else}
        <div class="authentic-slot" bind:this={mountEl}></div>
        <ol class="steps">
          {#if isAr}
            <li>افتح تطبيق AUTHENTIC على هاتفك.</li>
            <li>امسح رمز AUTHENTIC الدائري، أو اضغط الزر على هاتفك.</li>
            <li>وافق على تسجيل الدخول بوجهك أو ببصمتك.</li>
          {:else}
            <li>Open the AUTHENTIC app on your phone.</li>
            <li>Scan the round AUTHENTIC code, or tap the button on your phone.</li>
            <li>Approve the sign-in with your face or fingerprint.</li>
          {/if}
        </ol>
      {/if}
    {:else}
      <div class="notice">
        <strong>{isAr ? 'لم يتم تفعيل AUTHENTIC على هذا الخادم بعد' : 'AUTHENTIC is not configured on this server yet'}</strong>
        <p>
          {#if isAr}
            أضف المتغيرات <code>AUTHENTIC_CLIENT_ID</code> و <code>AUTHENTIC_CLIENT_SECRET</code> و <code>SESSION_SECRET</code> في ملف البيئة على الخادم.
          {:else}
            Set <code>AUTHENTIC_CLIENT_ID</code>, <code>AUTHENTIC_CLIENT_SECRET</code>, and <code>SESSION_SECRET</code> in the server environment to enable sign-in.
          {/if}
        </p>
      </div>
    {/if}

    {#if data.legacyAuthConfigured}
      <div class="divider"><span>{isAr ? 'أو' : 'or'}</span></div>
      <a
        href="/auth/login?redirectTo={encodeURIComponent(data.redirectTo)}"
        class="btn btn--secondary legacy-btn"
        data-sveltekit-reload
      >
        {isAr ? 'تسجيل الدخول بحساب DIRACO' : 'Sign in with DIRACO account'}
      </a>
    {/if}

    <p class="help-link">
      {#if isAr}
        ليس لديك تطبيق AUTHENTIC بعد؟ <a href="/authentic">تعرّف على كيفية العمل ›</a>
      {:else}
        New to AUTHENTIC? <a href="/authentic">See how it works ›</a>
      {/if}
    </p>
  </div>
</section>

<style>
  .steps {
    list-style: none;
    counter-reset: step;
    margin: 2rem auto 0;
    padding: 1.25rem 1.25rem 0.25rem;
    max-width: 22rem;
    text-align: start;
    font-size: 0.9375rem;
    line-height: 1.5;
    color: var(--ad-muted);
    background: #f6f7f9;
    border-radius: 1rem;
  }

  .steps li {
    counter-increment: step;
    position: relative;
    padding-inline-start: 2.25rem;
    margin-bottom: 1rem;
  }

  .steps li::before {
    content: counter(step);
    position: absolute;
    inset-inline-start: 0;
    top: 0;
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 50%;
    background: #ffffff;
    color: var(--ad-ink);
    font-size: 0.8125rem;
    font-weight: 700;
    display: grid;
    place-items: center;
  }

  .login-wrap {
    min-height: calc(100vh - 10rem);
    display: grid;
    place-items: center;
    padding: 3.5rem var(--gutter);
    background: #ffffff;
  }

  .login-card {
    width: 100%;
    max-width: 26rem;
    padding: 2.5rem 2rem;
    border-radius: 1.25rem;
    background: #ffffff;
    text-align: center;
  }

  .brand-row {
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 1.5rem;
  }

  .wordmark {
    height: 1.35rem;
    width: auto;
    display: block;
  }

  h1 {
    margin: 0;
    font-size: clamp(1.5rem, 3vw, 1.85rem);
    letter-spacing: -0.03em;
    line-height: 1.15;
    color: var(--ad-ink);
  }

  .lead {
    margin: 0.75rem auto 1.75rem;
    max-width: 21rem;
    font-size: 0.9375rem;
    line-height: 1.5;
    color: var(--ad-muted);
  }

  .authentic-slot {
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .authentic-slot :global(.authentic) {
    width: 100%;
    margin: 0 auto;
  }

  .notice {
    padding: 1rem 1.125rem;
    border-radius: 0.875rem;
    background: #f6f7f9;
    border: 1px solid var(--ad-line);
    text-align: start;
    font-size: 0.875rem;
    color: var(--ad-ink);
  }

  .notice p {
    margin: 0.45rem 0 0;
    color: var(--ad-muted);
    line-height: 1.5;
  }

  .notice code {
    font-size: 0.8125rem;
    background: #ffffff;
    padding: 0.1rem 0.3rem;
    border-radius: 4px;
    border: 1px solid var(--ad-line);
  }

  .notice--err {
    color: #b4233b;
    background: #fff5f6;
    border-color: #f6d0d6;
    text-align: center;
  }

  .divider {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin: 1.5rem 0 1rem;
    color: var(--ad-muted);
    font-size: 0.8125rem;
  }

  .divider::before,
  .divider::after {
    content: '';
    flex: 1;
    border-top: 1px solid var(--ad-line);
  }

  .legacy-btn {
    width: 100%;
    justify-content: center;
  }

  .help-link {
    margin: 1.75rem 0 0;
    font-size: 0.875rem;
    color: var(--ad-muted);
  }

  .help-link a {
    color: var(--ad-ink);
    font-weight: 500;
    text-decoration: none;
  }

  .help-link a:hover {
    text-decoration: underline;
  }
</style>
