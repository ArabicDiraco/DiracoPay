<script lang="ts">
  import { onMount } from 'svelte';
  import { gatewayClient, type ClientState } from '$lib/wave/client';
  import { OFFER_PROBLEM_TEXT } from '$lib/wave/policy';
  import type { TransferInfo } from '$lib/wave/transfer';

  let s: ClientState | null = null;
  let client: ReturnType<typeof gatewayClient> | null = null;
  let input: HTMLInputElement;
  let dragging = false;
  let problems: string[] = [];

  onMount(() => {
    client = gatewayClient();
    return client.store.subscribe((value) => (s = value));
  });

  const ACCEPT = '.pdf,.png,.jpg,.jpeg,.heic,.heif,.csv';

  async function send(files: FileList | File[] | null) {
    if (!files || !client) return;
    const results = await client.sendFiles(files);
    problems = results
      .filter((r) => r.error)
      .map((r) => `${r.name}: ${r.error === 'not_connected' ? 'your iPhone is not connected right now.' : (OFFER_PROBLEM_TEXT as Record<string, string>)[r.error!] ?? 'could not be sent.'}`);
    if (input) input.value = '';
  }

  function download(t: TransferInfo) {
    const blob = client?.received(t.tid);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = t.name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  const size = (n: number) =>
    n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`;

  const STATE: Record<string, string> = {
    hashing: 'Checking',
    queued: 'Waiting',
    offered: 'Waiting for the other side',
    sending: 'Sending',
    receiving: 'Receiving',
    verifying: 'Verifying',
    done: 'Verified',
    failed: 'Failed',
    rejected: 'Declined',
    cancelled: 'Cancelled',
    interrupted: 'Interrupted — resumes when reconnected'
  };
  const REASON: Record<string, string> = {
    integrity: 'the SHA-256 check failed, the file was discarded',
    type: 'the content does not match the file type',
    duplicate: 'already received',
    quota: 'not enough space',
    too_large: 'larger than 100 MB',
    interrupted: 'the connection ended'
  };

  $: transfers = s?.transfers ?? [];
  $: incoming = transfers.filter((t) => t.direction === 'in' && t.state === 'done');
  $: connected = s?.channel === 'open';
</script>

<svelte:head><title>Files — Diraco Pay</title></svelte:head>

<div class="bk-page">
<header class="bk-head">
  <h1>Files</h1>
  <p class="bk-sub">Statements, receipts and documents go directly between your iPhone and this computer — encrypted, never through our servers.</p>
</header>

<div class="bk-grid2">
  <section class="bk-panel">
    <h2>Send to your iPhone</h2>
    <label
      class="drop"
      class:dragging
      class:off={!connected}
      on:dragover|preventDefault={() => (dragging = true)}
      on:dragleave={() => (dragging = false)}
      on:drop|preventDefault={(e) => {
        dragging = false;
        void send(e.dataTransfer?.files ?? null);
      }}
    >
      <input bind:this={input} type="file" multiple accept={ACCEPT} disabled={!connected} on:change={() => send(input.files)} data-testid="file-input" />
      <strong>{connected ? 'Drop files here or choose files' : 'Waiting for your iPhone…'}</strong>
      <span>PDF, PNG, JPEG, HEIC or CSV · up to 100 MB each</span>
    </label>
    {#each problems as p}<p class="problem">{p}</p>{/each}
  </section>

  <section class="bk-panel">
    <h2>From your iPhone</h2>
    {#if incoming.length}
      <ul class="incoming">
        {#each incoming as t (t.tid)}
          <li>
            <span class="name">{t.name}</span>
            <span class="muted">{size(t.size)}</span>
            <button class="btn btn--secondary" on:click={() => download(t)} data-testid="download">Download</button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">In the Diro app, open <b>Wireless Gateway</b> and tap <b>Send a file</b>. Files you receive stay in this browser until you disconnect, so download them first.</p>
    {/if}
  </section>
</div>

<section class="bk-panel">
  <h2>Transfers</h2>
  {#if transfers.length}
    <ul class="transfers" data-testid="transfers">
      {#each transfers as t (t.tid)}
        <li data-state={t.state}>
          <div class="row">
            <span class="dir" aria-label={t.direction === 'in' ? 'from iPhone' : 'to iPhone'}>{t.direction === 'in' ? '←' : '→'}</span>
            <span class="name">{t.name}</span>
            <span class="muted">{size(t.size)}</span>
            <span class="state" class:ok={t.state === 'done'} class:bad={['failed', 'rejected'].includes(t.state)}>{STATE[t.state] ?? t.state}</span>
            {#if ['queued', 'offered', 'sending', 'receiving', 'hashing'].includes(t.state)}
              <button class="link" on:click={() => client?.cancelTransfer(t.tid)}>Cancel</button>
            {/if}
          </div>
          <div class="bar"><span style="width:{Math.round((t.bytes / Math.max(1, t.size)) * 100)}%"></span></div>
          <p class="muted small">
            {#if t.sha256}SHA-256 {t.sha256.slice(0, 16)}…{/if}
            {#if t.state === 'done' && t.throughput} · {size(t.throughput)}/s{/if}
            {#if t.reason} · {REASON[t.reason] ?? t.reason}{/if}
          </p>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted">No transfers yet.</p>
  {/if}
</section>
</div>

<style>
  h2 {
    margin: 0 0 0.75rem;
    font-size: 1rem;
  }
  .drop {
    display: grid;
    gap: 0.3rem;
    place-items: center;
    padding: 2rem 1rem;
    border-radius: 0.875rem;
    background: #ffffff;
    text-align: center;
    cursor: pointer;
  }
  .drop.dragging {
    background: #eaf0f9;
  }
  .drop.off {
    cursor: default;
    opacity: 0.7;
  }
  .drop input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
  .drop span,
  .muted {
    color: var(--ad-muted);
    font-size: 0.875rem;
  }
  .small {
    margin: 0.25rem 0 0;
    font-size: 0.75rem;
  }
  .problem {
    margin: 0.5rem 0 0;
    color: var(--ad-error);
    font-size: 0.875rem;
  }
  .incoming,
  .transfers {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.6rem;
  }
  .incoming li {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.6rem 0.75rem;
    border-radius: 0.75rem;
    background: #ffffff;
  }
  .incoming .name {
    flex: 1;
  }
  .transfers li {
    padding: 0.7rem 0.8rem;
    border-radius: 0.75rem;
    background: #ffffff;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }
  .name {
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
    min-width: 0;
  }
  .dir {
    font-weight: 700;
    color: var(--ad-palm);
  }
  .state {
    font-size: 0.8125rem;
    color: var(--ad-muted);
  }
  .state.ok {
    color: var(--ad-success);
  }
  .state.bad {
    color: var(--ad-error);
  }
  .bar {
    height: 4px;
    margin-top: 0.5rem;
    border-radius: 2px;
    background: var(--ad-fill);
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--ad-palm);
    transition: width 0.2s;
  }
  .link {
    border: 0;
    background: none;
    font: inherit;
    font-size: 0.8125rem;
    color: var(--ad-muted);
    cursor: pointer;
  }
</style>
