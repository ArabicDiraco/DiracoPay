<script lang="ts">
  import { page } from '$app/stores';
  import type { PageData } from './$types';
  import { amountText, ROLES } from '$lib/bank';
  import BankGate from '$lib/components/bank/BankGate.svelte';
  import InApp from '$lib/components/bank/InApp.svelte';

  /** Team of a business account: who may use it and as what, and from which amount a payment needs a second person. */
  export let data: PageData;

  $: active = $page.data.overview?.customer.status === 'active';
  $: business = $page.data.membership?.type === 'business';
  $: me = $page.data.user?.email?.toLowerCase();
  const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('') || '?';
</script>

<svelte:head>
  <title>Team — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  <header class="bk-head rise">
    <div>
      <h1>Team</h1>
      <p>People who can use {$page.data.overview?.customer.displayName ?? 'this business'}’s account, and what each may do.</p>
    </div>
  </header>

  {#if !active || !business}
    <BankGate />
  {:else}

    <div class="layout">
      <section class="bk-panel rise" style="--d: 60ms" aria-labelledby="mem-title">
        <h2 id="mem-title">People <span class="count">{data.members.length}</span></h2>
        <ul class="bk-list">
          {#each data.members as m}
            <li class="bk-row mem">
              <span class="avatar" aria-hidden="true">{initials(m.name || m.email)}</span>
              <span class="bk-what"><b>{m.name || m.email}{m.email.toLowerCase() === me ? ' (you)' : ''}</b><em>{m.email} · {ROLES[m.role] ?? m.role}</em></span>
              <span class="role">{m.role}</span>
            </li>
          {/each}
        </ul>
      </section>

      <div class="side">
        <InApp compact title="Manage your team in the Diro app" text="Adding someone, changing a role and removing someone are done in the Diro app by an owner or admin." />

        <section class="bk-panel bk-panel--band rise" style="--d: 140ms" aria-labelledby="ap-title">
          <h2 id="ap-title">Second approval</h2>
          <p class="muted">Big payments wait until a second person (owner, admin or approver) approves them in the Diro app.</p>
          <p><b>{data.threshold ? `From ${amountText(data.threshold, 'AED')} AED` : 'Off'}</b></p>
        </section>
      </div>
    </div>
  {/if}
</div>

<style>
  .layout { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 1.5rem; align-items: start; }
  .layout > *, .side > * { min-width: 0; }
  .side { display: grid; gap: 1.5rem; }
  .count { display: inline-grid; place-items: center; min-width: 1.5rem; height: 1.5rem; margin-left: 0.25rem; padding: 0 0.375rem; border-radius: 999px; background: var(--ad-fill); font-size: 0.75rem; vertical-align: 0.125rem; }
  .avatar { display: grid; place-items: center; width: 2.375rem; height: 2.375rem; border-radius: 50%; background: var(--ad-ink); color: #ffffff; font-size: 0.8125rem; font-weight: 700; }
  .role { font-size: 0.8125rem; font-weight: 600; text-transform: capitalize; color: var(--ad-muted); }
  .muted { margin: 0 0 1rem; font-size: 0.875rem; color: var(--ad-muted); }

  @media (max-width: 960px) {
    .layout { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 640px) {
    .mem { grid-template-columns: auto minmax(0, 1fr); }
    .role { grid-column: 2; }
  }
</style>
