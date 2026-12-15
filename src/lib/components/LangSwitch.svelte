<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import type { SiteLanguage } from '$lib/siteContent';

  export let lang: SiteLanguage;
  export let languages: SiteLanguage[] = [];

  let switching = false;

  async function switchLanguage(code: string) {
    if (switching || code === lang.code) return;
    switching = true;
    try {
      const res = await fetch('/api/lang', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lang: code })
      });
      if (res.ok) await invalidateAll();
    } finally {
      switching = false;
    }
  }
</script>

{#if languages.length > 1}
  <div class="lang-switch" role="group" aria-label="Language">
    {#each languages as item (item.code)}
      <button type="button" class="lang-btn" class:active={lang.code === item.code} disabled={switching} on:click={() => switchLanguage(item.code)}>
        {item.code === 'en' ? 'EN' : item.nativeName}
      </button>
    {/each}
  </div>
{/if}

<style>
  .lang-switch {
    display: inline-flex;
    align-items: center;
    gap: 0.15rem;
    padding: 0.2rem;
    border-radius: 999px;
    background: var(--ad-fill);
  }

  .lang-btn {
    border: 0;
    background: transparent;
    color: var(--ad-muted);
    font: inherit;
    font-size: 0.78rem;
    font-weight: 600;
    padding: 0.28rem 0.55rem;
    border-radius: 999px;
    cursor: pointer;
    line-height: 1.1;
    white-space: nowrap;
  }

  .lang-btn.active {
    background: #ffffff;
    color: var(--ad-ink);
    box-shadow: 0 0 0 1px var(--ad-border);
  }
</style>
