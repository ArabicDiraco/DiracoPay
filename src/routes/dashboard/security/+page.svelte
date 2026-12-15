<script lang="ts">
  import { onMount } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import { gatewayClient, type ClientState } from '$lib/wave/client';
  import type { PageData } from './$types';

  export let data: PageData;

  let s: ClientState | null = null;
  let now = Date.now();

  onMount(() => {
    const unsubscribe = gatewayClient().store.subscribe((value) => (s = value));
    const tick = setInterval(() => (now = Date.now()), 1000);
    const refresh = setInterval(() => void invalidateAll(), 15_000);
    return () => {
      unsubscribe();
      clearInterval(tick);
      clearInterval(refresh);
    };
  });

  async function revoke(id: string, current: boolean) {
    if (current) {
      await gatewayClient().signOut();
      return;
    }
    await fetch('/api/gateway/revoke', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pairingId: id })
    });
    await invalidateAll();
  }

  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  const ago = (iso: string) => {
    const sec = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
    return sec < 60 ? `${sec} s ago` : sec < 3600 ? `${Math.floor(sec / 60)} min ago` : when(iso);
  };
  const uptime = (iso: string) => {
    const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
  };
  const SCOPE: Record<string, string> = {
    'wave:connect': 'Connect to your iPhone',
    'wave:device:read': 'See which devices are connected',
    'wave:transfer:read': 'Receive files from your iPhone',
    'wave:transfer:write': 'Send files to your iPhone',
    'bank:account:read': 'View accounts and activity',
    'bank:statement:read': 'View statements'
  };
  const STATE: Record<string, string> = {
    active: 'Connected',
    reconnecting: 'Reconnecting',
    connecting: 'Connecting',
    ended: 'Ended'
  };

  $: o = data.overview;
  $: done = (s?.transfers ?? []).filter((t) => t.state === 'done');
  $: failed = (s?.transfers ?? []).filter((t) => ['failed', 'rejected'].includes(t.state)).length;
  $: throughput = done.length ? Math.round(done.reduce((n, t) => n + (t.throughput ?? 0), 0) / done.length) : null;
</script>

<svelte:head><title>Security — Diraco Pay</title></svelte:head>

<div class="bk-page">
  <header class="bk-head">
    <div>
      <h1>Security</h1>
      <p>Your iPhone gateway, the browsers connected to it, and what happened.</p>
    </div>
  </header>

  {#if data.security && data.security.state !== 'ok'}
    <p class="bk-panel warn">
      {#if data.security.state === 'blocked'}
        Wireless is blocked and sending money is paused while our fraud team reviews case <b>{data.security.caseRef}</b>.
      {:else}
        Wireless is locked until {when(data.security.until)} after a failed attempt.
      {/if}
    </p>
  {/if}

  <div class="bk-grid2">
    <section class="bk-panel" data-testid="gw-device">
      <h2>iPhone gateway</h2>
      {#if o.gateway}
        <dl class="bk-kv">
          <dt>Device</dt><dd>{o.gateway.device} · Diro {o.gateway.app}</dd>
          <dt>Fingerprint</dt><dd class="mono">{o.gateway.fingerprint ?? '—'}</dd>
          <dt>Gateway</dt><dd>{o.gateway.channel === 'open' ? 'Connected' : o.gateway.channel === 'connecting' ? 'Connecting' : 'Waiting'} · on for {uptime(o.gateway.startedAt)}</dd>
          <dt>Last check-in</dt><dd>{ago(o.gateway.lastSeenAt)}</dd>
          <dt>Network</dt>
          <dd>
            Internet {o.gateway.status.internet ? 'available' : 'unavailable'} · Local network {o.gateway.status.localNetwork ? 'allowed' : 'off'} ·
            Bank {o.gateway.status.bank ? 'available' : 'unavailable'} · AUTHENTIC {o.gateway.status.authentic ? 'available' : 'unavailable'}
          </dd>
        </dl>
      {:else}
        <p class="bk-empty">Wireless Gateway is off.</p>
      {/if}
    </section>

    <section class="bk-panel" data-testid="gw-diagnostics">
      <h2>Connection</h2>
      <dl class="bk-kv">
        <dt>Round trip</dt><dd>{s?.rttMs != null ? `${Math.round(s.rttMs)} ms` : '—'}</dd>
        <dt>Code</dt><dd class="mono">{s?.sas ? `${s.sas.slice(0, 3)} ${s.sas.slice(3)}` : '—'}</dd>
        <dt>Reconnects</dt><dd>{s?.reconnects ?? 0}</dd>
        <dt>Transfers</dt><dd>{done.length} verified · {failed} failed</dd>
        <dt>Average speed</dt><dd>{throughput ? `${(throughput / 1024 / 1024).toFixed(1)} MB/s` : '—'}</dd>
        <dt>Encryption</dt><dd>WebRTC (DTLS) + DWP/1 (P-256, HMAC-SHA256)</dd>
      </dl>
    </section>
  </div>

  <section class="bk-panel" data-testid="gw-sessions">
    <h2>Browser sessions</h2>
    {#if o.sessions.length}
      <ul class="bk-list sessions">
        {#each o.sessions as x (x.id)}
          <li>
            <div class="top">
              <b>{x.browser}</b>
              {#if x.current}<span class="bk-status">This browser</span>{/if}
              <span class="muted">{STATE[x.state] ?? x.state}{x.endReason ? ` (${x.endReason.replace('_', ' ')})` : ''}</span>
              {#if x.state !== 'ended'}
                <button class="btn btn--secondary" on:click={() => revoke(x.id, x.current)}>{x.current ? 'Disconnect' : 'Revoke'}</button>
              {/if}
            </div>
            <p class="muted small">
              {x.ip} · fingerprint <span class="mono">{x.fingerprint ?? '—'}</span> · connected {when(x.activeAt)} · last seen {ago(x.lastSeenAt)}
            </p>
            <p class="muted small">May: {x.scopes.map((sc) => SCOPE[sc] ?? sc).join(' · ')}. Never: send money or change settings — that happens only in the Diro app.</p>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="bk-empty">No browser sessions yet.</p>
    {/if}
  </section>

  <section class="bk-panel" data-testid="gw-events">
    <h2>Security events</h2>
    {#if o.events.length}
      <ul class="bk-list events">
        {#each o.events as e}
          <li class:bad={['failed_attempt', 'locked', 'blocked'].includes(e.type)}>
            <span class="muted">{when(new Date(e.at).toISOString())}</span>
            <span>{e.detail}</span>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="bk-empty">Nothing yet.</p>
    {/if}
  </section>
</div>

<style>
  .warn {
    background: #fff7e8;
  }
  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.875rem;
  }
  .muted {
    color: var(--ad-muted);
  }
  .small {
    margin: 0.25rem 0 0;
    font-size: 0.8125rem;
  }
  .sessions,
  .events {
    gap: 0.6rem;
  }
  .sessions li,
  .events li {
    padding: 0.75rem 0.9rem;
    border-radius: 0.75rem;
    background: #ffffff;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }
  .top .btn {
    margin-inline-start: auto;
  }
  .events li {
    display: grid;
    grid-template-columns: 11rem minmax(0, 1fr);
    gap: 0.75rem;
    font-size: 0.875rem;
  }
  .events li.bad span:last-child {
    color: var(--ad-error);
  }
  @media (max-width: 640px) {
    .events li {
      grid-template-columns: 1fr;
      gap: 0.2rem;
    }
  }
</style>
