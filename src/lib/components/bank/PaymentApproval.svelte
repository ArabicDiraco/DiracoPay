<script lang="ts">
  import { createEventDispatcher, onDestroy, onMount } from 'svelte';

  /**
   * AUTHENTIC payment approval: the Dot Code, the code to compare, the exact line the app shows,
   * a 2-minute countdown and Cancel. Polls /dashboard/send/approval and fires "approved" once.
   */
  export let approval: { svg: string; displayCode: string; appLink: string; expiresAt: string; line: string };
  const dispatch = createEventDispatcher<{ approved: void; cancel: void }>();

  let status = 'pending';
  let left = 120;
  let timer: ReturnType<typeof setInterval> | null = null;
  let poller: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  const isPhone = typeof navigator !== 'undefined' && /iphone|ipad/i.test(navigator.userAgent);

  function tick() {
    left = Math.max(0, Math.round((Date.parse(approval.expiresAt) - Date.now()) / 1000));
    if (left === 0 && status !== 'approved') finish('expired');
  }

  function finish(s: string) {
    status = s;
    stopped = true;
    if (timer) clearInterval(timer);
    if (poller) clearTimeout(poller);
  }

  async function poll() {
    if (stopped) return;
    try {
      const r = await fetch('/dashboard/send/approval', { headers: { accept: 'application/json' } });
      const body = (await r.json()) as { status: string };
      if (body.status === 'approved') {
        finish('approved');
        dispatch('approved');
        return;
      }
      if (['rejected', 'expired'].includes(body.status)) return finish(body.status);
      status = body.status === 'claimed' ? 'claimed' : 'pending';
    } catch {
      /* keep trying until the countdown ends */
    }
    poller = setTimeout(poll, 2000);
  }

  async function cancel() {
    finish('cancelled');
    await fetch('/dashboard/send/approval', { method: 'DELETE' }).catch(() => {});
    dispatch('cancel');
  }

  onMount(() => {
    tick();
    timer = setInterval(tick, 1000);
    poll();
  });
  onDestroy(() => finish(status));

  $: mmss = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
</script>

<div class="approve" aria-live="polite">
  <h2>Approve in AUTHENTIC</h2>
  <p class="sub">Scan with the AUTHENTIC app and approve with Face ID. Nothing is sent before that.</p>
  <p class="line"><span>You approve</span><strong>{approval.line}</strong></p>

  {#if status === 'pending' || status === 'claimed'}
    <div class="code" aria-label="AUTHENTIC code">{@html approval.svg}</div>
    {#if isPhone}<a class="btn btn--secondary" href={approval.appLink}>Open AUTHENTIC</a>{/if}
    <p class="check">Check that the app shows this code:</p>
    <p class="serial">{approval.displayCode}</p>
    <p class="muted">{status === 'claimed' ? 'Scanned. Waiting for your approval…' : `Expires in ${mmss}`}</p>
    <button type="button" class="link" on:click={cancel}>Cancel</button>
  {:else if status === 'approved'}
    <p class="ok">Approved. Sending…</p>
  {:else}
    <p class="alert alert--error" role="alert">
      {status === 'rejected' ? 'The payment was declined in AUTHENTIC. Nothing was sent.' : status === 'expired' ? 'The approval expired. Nothing was sent.' : 'Cancelled. Nothing was sent.'}
    </p>
    <button type="button" class="btn btn--secondary" on:click={() => dispatch('cancel')}>Back</button>
  {/if}
</div>

<style>
  .approve {
    display: grid;
    justify-items: center;
    gap: 0.5rem;
    text-align: center;
  }

  h2 {
    margin: 0;
    font-size: 1.375rem;
  }

  .sub,
  .muted,
  .check {
    margin: 0;
    color: var(--ad-muted);
    font-size: 0.9375rem;
  }

  .line {
    display: grid;
    gap: 0.125rem;
    margin: 0.5rem 0;
    padding: 0.75rem 1rem;
    border-radius: var(--radius-md, 0.75rem);
    background: var(--ad-fill);
    font-size: 0.9375rem;
  }

  .line span {
    color: var(--ad-muted);
    font-size: 0.8125rem;
  }

  .code {
    width: 13.5rem;
    height: 13.5rem;
    margin: 0.5rem 0;
  }

  .code :global(svg) {
    width: 100%;
    height: 100%;
  }

  .serial {
    margin: 0;
    font-family: var(--ad-heading-font);
    font-size: 1.75rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: var(--ad-ink);
  }

  .link {
    margin-top: 0.5rem;
    border: 0;
    background: none;
    font: inherit;
    font-weight: 600;
    color: var(--ad-ink);
    cursor: pointer;
  }

  .ok {
    margin: 1rem 0;
    font-weight: 600;
  }
</style>
