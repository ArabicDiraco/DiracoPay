<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { gatewayClient, type ClientState } from '$lib/wave/client';
  import type { PageData } from './$types';

  export let data: PageData;

  let s: ClientState | null = null;
  let now = Date.now();
  let client: ReturnType<typeof gatewayClient> | null = null;

  const REASONS: Record<string, string> = {
    expired: 'The code expired before it was approved.',
    rejected: 'The pairing was declined in AUTHENTIC.',
    cancelled: 'Pairing was cancelled.',
    no_gateway: 'Wireless Gateway was not turned on in time on your iPhone.',
    unreachable:
      'This computer could not reach your iPhone. Put both on the same Wi‑Fi, or connect this computer to your iPhone’s Personal Hotspot.',
    phone_offline: 'Your iPhone went offline, so your bank closed here. Check the network on your iPhone and connect again.',
    browser_gone: 'This page was away for too long, so your bank closed. Connect again.',
    connection_lost: 'The connection to your iPhone was lost, so your bank closed. Connect again.',
    network_lost: 'Your network dropped, so your bank closed here for your safety. Connect again.',
    stopped: 'Wireless Gateway was turned off on your iPhone.',
    signed_out: 'You disconnected this browser.',
    not_me: '“This wasn’t me” was tapped on your iPhone, so this browser was disconnected.',
    key_mismatch: 'The secure connection could not be verified, so it was refused.',
    replaced: 'Another browser was connected to your iPhone.',
    verification_failed: 'The approval could not be verified. Try again.',
    max_age: 'Connections end after 8 hours. Connect again.'
  };

  onMount(() => {
    client = gatewayClient();
    const unsubscribe = client.store.subscribe((value) => (s = value));
    client.whenActive(() => void goto(data.returnTo, { replaceState: true }));
    const tick = setInterval(() => (now = Date.now()), 1000);
    void (async () => {
      const resumed = await client!.resume();
      const showReason = data.reason && data.reason !== 'not_paired';
      if (!resumed && !showReason && data.authenticConfigured && navigator.onLine) await client!.startPairing();
    })();
    return () => {
      unsubscribe();
      clearInterval(tick);
    };
  });

  function left(iso: string | null | undefined): string {
    if (!iso) return '';
    const sec = Math.max(0, Math.round((Date.parse(iso) - now) / 1000));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  }

  function clock(iso: string | undefined): string {
    return iso ? new Date(iso).toLocaleString(undefined, { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) : '';
  }

  const pretty = (code: string | null) => (code && code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code ?? '');

  $: phase = s?.phase ?? 'idle';
  $: reason = (s && s.phase === 'ended' ? s.endReason : null) ?? (phase === 'idle' ? data.reason : null);
  $: security = s?.security ?? null;
  $: locked = security?.state === 'locked' || reason === 'locked';
  $: blocked = security?.state === 'blocked' || reason === 'blocked';
  $: expired = phase === 'authenticating' && s?.expiresAt && Date.parse(s.expiresAt) <= now;
  $: offline = phase === 'offline' || (s && !s.online);
  $: step = phase === 'waiting_gateway' ? 1 : phase === 'authenticating' || phase === 'starting' ? 2 : phase === 'connecting' || phase === 'reconnecting' || phase === 'active' ? 3 : 0;
</script>

<svelte:head>
  <title>Connect your iPhone — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<section class="gw-wrap">
  <div class="gw-card">
    <p class="eyebrow">Wireless Gateway</p>
    <h1>Connect your iPhone</h1>
    <p class="lead">
      Your bank opens on this computer only while it is connected to the Diro app on your iPhone — over the same Wi‑Fi or your
      iPhone’s Personal Hotspot.
    </p>

    {#if !data.authenticConfigured}
      <div class="note">
        <strong>Pairing is not available on this server yet</strong>
        <p>AUTHENTIC is not configured. Set <code>AUTHENTIC_CLIENT_ID</code> and <code>AUTHENTIC_CLIENT_SECRET</code>.</p>
      </div>
    {:else if blocked}
      <div class="note note--danger" data-testid="gw-blocked">
        <strong>Wireless is blocked for your safety</strong>
        <p>
          A second pairing attempt failed. Our fraud team has been told and will call or email you. Until they have spoken with
          you, money can’t be sent — also not in the Diro app. This takes at least 3 hours and at most 30 days.
        </p>
        {#if security?.caseRef}<p class="ref">Reference <b>{security.caseRef}</b></p>{/if}
      </div>
    {:else if locked}
      <div class="note note--warn" data-testid="gw-locked">
        <strong>Wireless is locked{security?.until ? ` until ${clock(security.until)}` : ' for 1 hour'}</strong>
        <p>
          A pairing attempt failed: it was declined, or the secure connection could not be verified. Wait and try again. A second
          failed attempt blocks Wireless and pauses sending money until our fraud team has spoken with you.
        </p>
      </div>
    {:else if offline}
      <div class="note note--warn" data-testid="gw-offline">
        <strong>Your network isn’t working</strong>
        <p>Your bank closed because the connection dropped. Check your internet connection, then connect again.</p>
        <button class="btn btn--primary" on:click={() => client?.startPairing()}>Connect again</button>
      </div>
    {:else if phase === 'authenticating' || phase === 'starting'}
      <div class="code-box" data-testid="gw-qr">
        {#if s?.qrSvg && !expired}
          <div class="qr" aria-label="AUTHENTIC code">{@html s.qrSvg}</div>
          {#if s.scanned}
            <p class="small ok">Scanned — approve in AUTHENTIC on your iPhone.</p>
          {:else}
            <p class="small">Scan with the AUTHENTIC app</p>
          {/if}
          <p class="code" data-testid="gw-code">{s.displayCode}</p>
          <p class="small">Check that the app shows this code · Expires in {left(s.expiresAt)}</p>
          <button class="link" on:click={() => client?.cancel()}>Cancel</button>
        {:else if expired}
          <p class="small">The code expired.</p>
          <button class="btn btn--primary" on:click={() => client?.startPairing()}>New code</button>
        {:else}
          <p class="small">Preparing a code…</p>
        {/if}
      </div>
    {:else if phase === 'waiting_gateway'}
      <div class="note" data-testid="gw-waiting">
        <strong>Approved. Now turn on Wireless Gateway</strong>
        <p>On your iPhone, open <b>Diro</b> › <b>Wireless Gateway</b> and tap <b>Turn on</b>. Waiting {left(s?.waitUntil)}…</p>
        <button class="link" on:click={() => client?.cancel()}>Cancel</button>
      </div>
    {:else if phase === 'connecting' || phase === 'reconnecting' || phase === 'active'}
      <div class="note" data-testid="gw-connecting">
        <strong>{phase === 'reconnecting' ? 'Reconnecting to' : phase === 'active' ? 'Connected to' : 'Connecting to'} {s?.phone?.name ?? 'your iPhone'}</strong>
        <ul class="checks">
          <li class="done">Approved with AUTHENTIC</li>
          <li class:done={s?.channel === 'open'}>Direct connection over your local network</li>
          <li class:done={!!s?.sas}>Encrypted and verified{s?.sas ? ` · code ${pretty(s.sas)}` : ''}</li>
        </ul>
        {#if s?.message && s.channel === 'closed'}<p class="small err">{s.message}</p>{/if}
        <button class="link" on:click={() => client?.cancel()}>Cancel</button>
      </div>
    {:else}
      {#if reason && REASONS[reason]}
        <p class="note note--warn" data-testid="gw-reason">{REASONS[reason]}</p>
      {:else if s?.message}
        <p class="note note--warn">{s.message}</p>
      {/if}
      <button class="btn btn--primary wide" data-testid="gw-start" on:click={() => client?.startPairing()}>Connect with AUTHENTIC</button>
    {/if}

    {#if !blocked}
      <ol class="steps">
        <li class:now={step === 1}>On your iPhone, open <b>Diro › Wireless Gateway</b> and turn it on.</li>
        <li class:now={step === 2}>Scan the code with the <b>AUTHENTIC</b> app and approve with Face ID.</li>
        <li class:now={step === 3}>Your bank opens here, through your iPhone. Files go directly between the two.</li>
      </ol>
    {/if}

    <p class="fine">
      Files and the connection never pass through our servers: they go straight from your iPhone to this computer, encrypted.
      This browser can only look and exchange files; payments and changes are made in the Diro app.
    </p>
  </div>
</section>

<style>
  .gw-wrap {
    min-height: calc(100vh - 10rem);
    display: grid;
    place-items: center;
    padding: 3rem var(--gutter);
    background: #ffffff;
  }
  .gw-card {
    width: 100%;
    max-width: 28rem;
    padding: 2rem 1.5rem;
    text-align: center;
  }
  .eyebrow {
    margin: 0 0 0.5rem;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--ad-palm);
    letter-spacing: 0.02em;
  }
  h1 {
    margin: 0;
    font-size: clamp(1.5rem, 3vw, 1.85rem);
    letter-spacing: -0.03em;
    color: var(--ad-ink);
  }
  .lead {
    margin: 0.75rem auto 1.5rem;
    max-width: 24rem;
    font-size: 0.9375rem;
    line-height: 1.5;
    color: var(--ad-muted);
  }
  .code-box {
    padding: 0.5rem 0 0.25rem;
  }
  .qr {
    width: 240px;
    height: 240px;
    margin: 0 auto 0.75rem;
  }
  .qr :global(svg) {
    width: 100%;
    height: 100%;
    display: block;
  }
  .code {
    margin: 0.25rem 0;
    font-size: 1.625rem;
    font-weight: 700;
    letter-spacing: 2px;
    color: #112e40;
    font-variant-numeric: tabular-nums;
  }
  .small {
    margin: 0.25rem 0;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: #858b95;
  }
  .ok {
    color: #00794f;
  }
  .err {
    color: #d92d4a;
  }
  .note {
    margin: 0 0 1rem;
    padding: 1rem 1.125rem;
    border-radius: 0.875rem;
    background: var(--ad-fill);
    text-align: start;
    font-size: 0.875rem;
    color: var(--ad-ink);
  }
  .note p {
    margin: 0.45rem 0 0;
    color: var(--ad-muted);
    line-height: 1.5;
  }
  .note--warn {
    background: #fff7e8;
  }
  .note--danger {
    background: var(--ad-error-bg);
  }
  .note .btn {
    margin-top: 0.875rem;
  }
  .ref {
    color: var(--ad-ink) !important;
  }
  .checks {
    list-style: none;
    margin: 0.75rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
    color: var(--ad-muted);
  }
  .checks li::before {
    content: '';
    display: inline-block;
    width: 0.55rem;
    height: 0.55rem;
    margin-inline-end: 0.55rem;
    border-radius: 50%;
    background: #c9ccd2;
    vertical-align: middle;
  }
  .checks li.done {
    color: var(--ad-ink);
  }
  .checks li.done::before {
    background: var(--ad-success);
  }
  .link {
    margin-top: 0.75rem;
    border: 0;
    background: none;
    font: inherit;
    font-size: 0.9375rem;
    color: var(--ad-muted);
    cursor: pointer;
  }
  .wide {
    width: 100%;
  }
  .steps {
    margin: 1.5rem auto 0;
    max-width: 24rem;
    padding-inline-start: 1.25rem;
    text-align: start;
    font-size: 0.9375rem;
    line-height: 1.6;
    color: var(--ad-muted);
  }
  .steps li.now {
    color: var(--ad-ink);
    font-weight: 600;
  }
  .fine {
    margin: 1.25rem auto 0;
    max-width: 24rem;
    font-size: 0.8125rem;
    line-height: 1.5;
    color: #858b95;
    text-align: start;
  }
</style>
