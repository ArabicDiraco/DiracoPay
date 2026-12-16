<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { gatewayClient, type ClientState } from '$lib/wave/client';

  /** The phone's name from the server, shown before the client has connected. */
  export let phone: string;

  let s: ClientState | null = null;
  let client: ReturnType<typeof gatewayClient> | null = null;

  onMount(() => {
    client = gatewayClient();
    const unsubscribe = client.store.subscribe((value) => (s = value));
    const leave = (reason: string) => void goto(`/gateway?reason=${encodeURIComponent(reason)}`, { replaceState: true });
    client.whenEnded(leave);
    // This page was served because the pairing was valid; if it is not any more (ended while the
    // page loaded, or after a reload), leave the bank at once.
    void client.resume().then((ok) => {
      if (!ok) leave(client?.current.endReason ?? 'expired');
    });
    return () => {
      unsubscribe();
      client?.whenEnded(null);
    };
  });

  const pretty = (code: string | null) => (code && code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : '');

  $: running = (s?.transfers ?? []).filter((t) => ['sending', 'receiving', 'offered', 'verifying', 'hashing'].includes(t.state)).length;
  $: interrupted = (s?.transfers ?? []).some((t) => t.state === 'interrupted');
  $: items = [
    { label: 'Internet', value: s && !s.online ? 'Offline' : 'Online', ok: !s || s.online },
    { label: 'iPhone Gateway', value: s?.channel === 'open' ? (s.phone?.name ?? phone) : s?.phase === 'reconnecting' ? 'Reconnecting…' : 'Connecting…', ok: s?.channel === 'open' },
    { label: 'Authentication', value: s?.phase === 'ended' ? 'Expired' : 'Verified', ok: s?.phase !== 'ended' },
    { label: 'Browser', value: s?.phase === 'ended' ? 'Unpaired' : 'Paired', ok: s?.phase !== 'ended' },
    { label: 'Transfer', value: running ? `Running (${running})` : interrupted ? 'Interrupted' : 'Idle', ok: !interrupted }
  ];
</script>

<div class="gw-bar" data-testid="gateway-bar" aria-live="polite">
  <ul>
    {#each items as item}
      <li class:bad={!item.ok}>
        <span class="dot" aria-hidden="true"></span>
        <span class="k">{item.label}</span>
        <span class="v">{item.value}</span>
      </li>
    {/each}
    {#if s?.rttMs != null}<li class="meta">{Math.round(s.rttMs)} ms</li>{/if}
    {#if s?.sas}<li class="meta" title="The same code is shown in the Diro app">Code {pretty(s.sas)}</li>{/if}
  </ul>
  <button class="end" on:click={() => client?.signOut()}>Disconnect</button>
</div>

{#if s?.phase === 'offline'}
  <div class="gw-offline" role="alertdialog" aria-modal="true" aria-labelledby="gw-offline-title" data-testid="gw-offline-screen">
    <div class="box">
      <span class="icon" aria-hidden="true">!</span>
      <h2 id="gw-offline-title">Your network isn’t working</h2>
      <p>Your bank is hidden on this computer. When the network is back, connect your iPhone again — nothing continues on its own.</p>
    </div>
  </div>
{/if}

<style>
  .gw-offline {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    place-items: center;
    padding: 1.5rem;
    background: #ffffff;
  }
  .gw-offline .box {
    max-width: 26rem;
    text-align: center;
  }
  .gw-offline .icon {
    display: inline-grid;
    place-items: center;
    width: 3rem;
    height: 3rem;
    border-radius: 50%;
    background: var(--ad-fill);
    color: var(--ad-error);
    font-weight: 700;
    font-size: 1.25rem;
  }
  .gw-offline h2 {
    margin: 1rem 0 0.5rem;
    font-size: 1.375rem;
  }
  .gw-offline p {
    margin: 0;
    color: var(--ad-muted);
  }
  .gw-bar {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin: 0 0 1rem;
    padding: 0.5rem 0.75rem;
    border-radius: 0.875rem;
    background: var(--ad-fill);
    font-size: 0.8125rem;
    overflow-x: auto;
  }
  ul {
    display: flex;
    flex-wrap: nowrap;
    gap: 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
    flex: 1;
    white-space: nowrap;
  }
  li {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    color: var(--ad-ink);
  }
  .dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--ad-success);
  }
  li.bad .dot {
    background: #e0a100;
  }
  .k {
    color: var(--ad-muted);
  }
  .v {
    font-weight: 600;
  }
  .meta {
    color: var(--ad-muted);
    font-variant-numeric: tabular-nums;
  }
  .end {
    flex: none;
    border: 0;
    border-radius: 999px;
    padding: 0.35rem 0.8rem;
    background: #ffffff;
    font: inherit;
    font-weight: 600;
    color: var(--ad-ink);
    cursor: pointer;
  }
  .end:hover {
    background: #eaf0f9;
  }
</style>
