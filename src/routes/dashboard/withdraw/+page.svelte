<script lang="ts">
  import { enhance } from '$app/forms';
  import type { ActionData, PageData } from './$types';
  import { ADDRESS_STATUS, amountText, ASSET_NAMES, isCrypto, minutesLeft, NETWORK_NAMES, NETWORKS, shortAddress, WITHDRAWAL_STATUS } from '$lib/bank';
  import SandboxNote from '$lib/components/bank/SandboxNote.svelte';
  import BankGate from '$lib/components/bank/BankGate.svelte';

  /**
   * Send crypto, safely: a security code app, addresses you whitelist (usable after a 60-minute wait counted by the
   * server), a few questions before a first payment, the address typed again with a code, and a phone-call warning.
   * The backend scores the risk and may hold or review a withdrawal; the page only shows what it decided.
   */
  export let data: PageData;
  export let form: ActionData;

  $: active = data.overview?.customer.status === 'active';
  $: sec = data.security;
  $: wallets = (data.overview?.accounts ?? []).filter((a) => isCrypto(a.currency) && a.status === 'active');
  $: ready = data.addresses.filter((a) => a.status === 'active');
  let from = '';
  $: if (!wallets.some((w) => w.id === from)) from = wallets[0]?.id ?? '';
  $: wallet = wallets.find((w) => w.id === from);
  $: usable = ready.filter((a) => (NETWORKS[wallet?.currency ?? ''] ?? []).includes(a.network));
  $: w = data.current;
  $: f = (form ?? {}) as Record<string, any>;
  $: fe = (f.fields ?? {}) as Record<string, string>;

  let busy = false;
  const after = () => {
    busy = true;
    return async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
      busy = false;
      await update({ reset: false });
    };
  };
  const key = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random();

  // Phone-call protection: on the web there is no call detection, so the payer says so; the warning must be read first.
  let onCall = false;
  let understood = false;
  $: if (!onCall) understood = false;

  // Questionnaire: the follow-up questions depend on the purpose and who owns the wallet.
  let owner = '';
  let purpose = '';
  let network = 'ethereum';
  const day = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
</script>

<svelte:head>
  <title>Send crypto — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  <header class="bk-head">
    <div>
      <h1>Send crypto</h1>
      <p>To a wallet address you have whitelisted. Crypto sent to the wrong place usually can’t be brought back.</p>
    </div>
  </header>

  {#if !active}
    <BankGate />
  {:else if data.loadError}
    <p class="alert alert--error">{data.loadError}</p>
  {:else if sec}
    {#if f.done}<p class="alert alert--success">{f.done}</p>{/if}
    {#if f.message && f.errorCode !== 'RISK_CONFIRMATION_REQUIRED'}<p class="alert alert--error">{f.message}</p>{/if}

    {#if sec.locked}
      <section class="bk-panel warn">
        <h2>Crypto sending is locked</h2>
        <p>{sec.lockReason ?? 'Your account is locked.'}{sec.unlockAtUtc ? ` It unlocks in about ${minutesLeft(sec.unlockAtUtc, sec.serverTimeUtc)} minutes.` : ''}</p>
      </section>
    {/if}

    {#if w}
      <!-- One withdrawal, step by step -->
      <section class="bk-panel" aria-labelledby="w-title">
        <p class="back"><a href="/dashboard/withdraw">← Send crypto</a></p>
        <div class="title-row">
          <h2 id="w-title">{amountText(w.amount, w.currency)} {w.currency}</h2>
          <span class="bk-status {w.status}">{WITHDRAWAL_STATUS[w.status] ?? w.status}</span>
        </div>
        <dl class="bk-kv">
          <dt>To</dt><dd><code>{w.address}</code></dd>
          <dt>Network</dt><dd>{NETWORK_NAMES[w.network] ?? w.network}</dd>
          <dt>Reference</dt><dd>{w.reference}</dd>
          {#if w.statusReason}<dt>Why</dt><dd>{w.statusReason}</dd>{/if}
        </dl>

        {#if w.status === 'questionnaire_pending'}
          <form method="POST" action="?/questionnaire" use:enhance={after} class="questions">
            <input type="hidden" name="id" value={w.id} />
            <h3>A few questions before your first payment to this address</h3>
            <p class="note">Scammers often tell people what to answer. Answer for yourself: Arabic Diraco will never call you to ask for a crypto transfer.</p>
            <label>Who owns the receiving wallet?
              <select name="owner" class="input" bind:value={owner} required>
                <option value="" disabled>Choose…</option>
                <option value="own_wallet">Me (my own wallet)</option><option value="known_person">Someone I know personally</option>
                <option value="business">A business</option><option value="exchange">An exchange account</option><option value="unknown">I don’t know</option>
              </select>{#if fe.owner}<span class="err">{fe.owner}</span>{/if}</label>
            <label>What is the purpose of this transfer?
              <select name="purpose" class="input" bind:value={purpose} required>
                <option value="" disabled>Choose…</option>
                <option value="personal">Personal</option><option value="investment">An investment</option><option value="goods_services">Buying goods or services</option>
                <option value="business">A business payment</option><option value="exchange_deposit">A deposit to an exchange</option><option value="other">Something else</option>
              </select>{#if fe.purpose}<span class="err">{fe.purpose}</span>{/if}</label>
            <label>How did you get the receiving address?
              <select name="addressSource" class="input" required>
                <option value="" disabled selected>Choose…</option>
                <option value="from_recipient">From the recipient directly</option><option value="official_website">An official website</option>
                <option value="official_exchange_app">An official exchange app</option><option value="social_media">Social media</option>
                <option value="chat_app">A chat app (WhatsApp, Telegram…)</option><option value="email">An email</option><option value="other">Somewhere else</option>
              </select>{#if fe.addressSource}<span class="err">{fe.addressSource}</span>{/if}</label>
            {#each [['pressured', 'Has anyone instructed or pressured you to make this payment?'], ['identityVerified', 'Have you independently verified the recipient’s identity?'], ['understandsIrreversible', 'Do you understand that crypto transfers usually can’t be reversed?']] as [k, q]}
              <fieldset class="yn"><legend>{q}</legend>
                <label><input type="radio" name={k} value="yes" required /> Yes</label><label><input type="radio" name={k} value="no" /> No</label>
                {#if fe[k]}<span class="err">{fe[k]}</span>{/if}</fieldset>
            {/each}
            <fieldset class="yn"><legend>Is anyone promising you guaranteed crypto profits?</legend>
              <label><input type="radio" name="guaranteedProfit" value="no" required /> No</label><label><input type="radio" name="guaranteedProfit" value="yes" /> Yes</label><label><input type="radio" name="guaranteedProfit" value="not_sure" /> Not sure</label>
            </fieldset>
            {#if purpose === 'investment'}
              <label>What investment are you buying?<input name="investmentWhat" class="input" maxlength="200" required /></label>
              <fieldset class="yn"><legend>Is the investment provider regulated?</legend>
                <label><input type="radio" name="investmentRegulated" value="yes" required /> Yes</label><label><input type="radio" name="investmentRegulated" value="no" /> No</label><label><input type="radio" name="investmentRegulated" value="not_sure" /> Not sure</label></fieldset>
              <fieldset class="yn"><legend>Have you checked the provider yourself?</legend>
                <label><input type="radio" name="investmentProviderVerified" value="yes" required /> Yes</label><label><input type="radio" name="investmentProviderVerified" value="no" /> No</label></fieldset>
            {/if}
            {#if purpose === 'business'}
              <label>The business’s name<input name="businessName" class="input" maxlength="200" required /></label>
              <label>Invoice or payment reference<input name="invoiceReference" class="input" maxlength="100" required /></label>
              <label>The business’s country<input name="businessCountry" class="input" maxlength="100" required /></label>
            {/if}
            {#if purpose === 'exchange_deposit' || owner === 'exchange'}
              <label>The exchange’s name<input name="exchangeName" class="input" maxlength="100" required /></label>
              <label>The deposit network<input name="exchangeNetwork" class="input" maxlength="50" required /></label>
              <fieldset class="yn"><legend>Is the exchange account yours?</legend>
                <label><input type="radio" name="exchangeAccountOwned" value="yes" required /> Yes</label><label><input type="radio" name="exchangeAccountOwned" value="no" /> No</label></fieldset>
            {/if}
            {#if purpose === 'other'}<label>Tell us more <span class="opt">(optional)</span><input name="otherDetail" class="input" maxlength="300" /></label>{/if}
            <button class="btn" disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
          </form>
        {:else if w.status === 'verification_pending'}
          {#if w.questionnaire?.warning}<div class="warn-box"><b>Please stop and think</b><p>{w.questionnaire.warningText}</p></div>{/if}
          {#if f.errorCode === 'RISK_CONFIRMATION_REQUIRED'}
            <div class="warn-box">
              <b>{f.message}</b>
              {#if f.factors?.length}<ul>{#each f.factors as x}<li>{x}</li>{/each}</ul>{/if}
              {#if f.warning}<p>{f.warning}</p>{/if}
            </div>
          {/if}
          <form method="POST" action="?/confirm" use:enhance={after} class="questions">
            <input type="hidden" name="id" value={w.id} />
            <label>Type the receiving address again<input name="confirmAddress" class="input mono" required autocomplete="off" spellcheck="false" /></label>
            <label>Code from your security code app<input name="code" class="input" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required /></label>
            {#if f.errorCode === 'RISK_CONFIRMATION_REQUIRED'}
              <label class="check"><input type="checkbox" name="acceptRisk" required /> I read why this needs extra care and still want to send it</label>
            {/if}
            <button class="btn" disabled={busy}>{busy ? 'Sending…' : `Send ${amountText(w.amount, w.currency)} ${w.currency}`}</button>
          </form>
        {:else if w.status === 'security_hold'}
          <p class="note">For your safety this withdrawal waits{w.holdUntilUtc ? ` about ${minutesLeft(w.holdUntilUtc, w.serverTimeUtc)} more minutes` : ''}. It is checked again before it leaves, and stopped if the risk went up. You can cancel it until then.</p>
        {:else if w.status === 'risk_review'}
          <p class="note">Our fraud team checks this withdrawal before it can leave. Two people must agree to release it. We may contact you on the number you gave us — never to ask for codes.</p>
        {:else if w.status === 'confirmed' || w.status === 'broadcast'}
          <p class="note">Sent. Sandbox: no real crypto moved.</p>
        {/if}

        {#if w.canCancel}
          <form method="POST" action="?/cancel" use:enhance={after} class="cancel"><input type="hidden" name="id" value={w.id} /><button class="btn btn--secondary" disabled={busy}>Cancel this withdrawal</button></form>
        {/if}
      </section>
    {:else}
      <section class="bk-grid2">
        <!-- Send -->
        <div class="bk-panel">
          <h2>Send</h2>
          {#if !sec.mfaOn}
            <p class="note">First set up your security code app below. Every address and every withdrawal is confirmed with a code from it.</p>
          {:else if !wallets.length}
            <p class="bk-empty">You don’t have a crypto wallet yet. <a href="/dashboard/accounts">Add USDC, BTC or ETH</a></p>
          {:else if !ready.length}
            <p class="note">Add an address below. It can be used 60 minutes after you confirm it.</p>
          {:else}
            <form method="POST" action="?/start" use:enhance={after} class="questions">
              <input type="hidden" name="key" value={key} />
              <label>From wallet
                <select name="from" class="input" bind:value={from}>
                  {#each wallets as a}<option value={a.id}>{ASSET_NAMES[a.currency]} · {amountText(a.balance.available, a.currency)} {a.currency}</option>{/each}
                </select></label>
              <label>To address
                <select name="address" class="input" required>
                  {#each usable as a}<option value={a.id}>{a.label} · {NETWORK_NAMES[a.network]} · {shortAddress(a.address)}</option>{/each}
                </select>
                {#if !usable.length}<span class="err">No ready address on a network for {wallet?.currency}.</span>{/if}</label>
              <label>Amount in {wallet?.currency ?? ''}<input name="amount" class="input" inputmode="decimal" required placeholder="0.00" aria-invalid={!!fe.amount} />{#if fe.amount}<span class="err">{fe.amount}</span>{/if}</label>
              <label class="check"><input type="checkbox" name="onCall" bind:checked={onCall} /> I’m on a phone call right now</label>

              {#if onCall && !understood}
                <div class="call" role="alert">
                  <h3>ARE YOU ON A PHONE CALL?</h3>
                  <p><b>Someone may be trying to manipulate you into sending cryptocurrency.</b></p>
                  <p>Arabic Diraco will NEVER:</p>
                  <ul>
                    <li>Call you to request a crypto transfer.</li><li>Ask for your recovery phrase.</li><li>Ask for your private keys.</li>
                    <li>Ask you to share your screen.</li><li>Pressure you to transfer funds.</li>
                  </ul>
                  <p class="rule">Never send cryptocurrency while someone is pressuring or guiding you on a phone call.</p>
                  <div class="call-actions">
                    <a class="btn" href="/dashboard">CANCEL MY TRANSACTION</a>
                    <button class="btn btn--secondary" type="submit" formaction="?/lock" formnovalidate>SECURE MY ACCOUNT</button>
                    <button class="btn btn--secondary" type="button" on:click={() => (understood = true)}>I UNDERSTAND</button>
                  </div>
                </div>
              {:else}
                <button class="btn btn--block" disabled={busy || !usable.length}>{busy ? 'Checking…' : `Continue`}</button>
              {/if}
            </form>
          {/if}
        </div>

        <!-- Security code app -->
        <div class="bk-panel bk-panel--band">
          <h2>Security code app</h2>
          {#if sec.mfaOn}
            <p class="note good">On. Codes from your authenticator app confirm addresses and withdrawals.</p>
          {:else if f.setup}
            <p class="note">Add Diraco Pay to an authenticator app (Google Authenticator, 1Password, Authy…): scan or open the link, or type the key. It is shown only now.</p>
            <p><a href={f.setup.otpAuthUri}>Open in your authenticator app</a></p>
            <div class="bk-address"><code>{f.setup.secret}</code></div>
            <form method="POST" action="?/mfaConfirm" use:enhance={after} class="questions">
              <label>The 6-digit code it shows<input name="code" class="input" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required /></label>
              <button class="btn" disabled={busy}>Turn on</button>
            </form>
          {:else}
            <p class="note">Needed before any crypto can leave your account.</p>
            <form method="POST" action="?/mfaStart" use:enhance={after}><button class="btn" disabled={busy}>Set up</button></form>
          {/if}
          <SandboxNote />
        </div>
      </section>

      <!-- Addresses -->
      <section class="bk-panel" aria-labelledby="addr-title">
        <h2 id="addr-title">Your withdrawal addresses</h2>
        <p class="note">New addresses wait {sec.addressHoldMinutes} minutes after you confirm them, by our server’s clock. If someone else added one, you have time to stop it.</p>
        {#if data.addresses.length}
          <ul class="bk-list">
            {#each data.addresses as a}
              <li class="bk-row">
                <span class="bk-what"><b>{a.label} · {NETWORK_NAMES[a.network] ?? a.network}</b><em><code>{a.address}</code></em></span>
                <span class="right">
                  <span class="bk-status {a.status === 'security_hold' ? 'pending' : a.status}">{ADDRESS_STATUS[a.status] ?? a.status}{a.status === 'security_hold' && a.activatesAtUtc ? ` · ${minutesLeft(a.activatesAtUtc, sec.serverTimeUtc)} min` : ''}</span>
                  {#if a.status === 'pending' && sec.mfaOn}
                    <form method="POST" action="?/verifyAddress" use:enhance={after} class="inline">
                      <input type="hidden" name="id" value={a.id} />
                      <input name="code" class="input small" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="Code" aria-label="Code for {a.label}" required />
                      <button class="btn btn--secondary" disabled={busy}>Confirm</button>
                    </form>
                  {/if}
                  <form method="POST" action="?/removeAddress" use:enhance={after}><input type="hidden" name="id" value={a.id} /><button class="link" disabled={busy}>Remove</button></form>
                </span>
              </li>
            {/each}
          </ul>
        {/if}
        {#if sec.mfaOn}
          <form method="POST" action="?/addAddress" use:enhance={after} class="add">
            <label>Network
              <select name="network" class="input" bind:value={network}>
                {#each Object.entries(NETWORK_NAMES) as [k, v]}<option value={k}>{v}</option>{/each}
              </select></label>
            <label class="grow">Address<input name="address" class="input mono" required autocomplete="off" spellcheck="false" placeholder={network === 'bitcoin' ? 'bc1…' : network === 'solana' ? 'Solana address' : '0x…'} aria-invalid={!!fe.address} />{#if fe.address}<span class="err">{fe.address}</span>{/if}</label>
            <label>Name<input name="label" class="input" maxlength="60" placeholder="My exchange" /></label>
            <button class="btn" disabled={busy}>Add address</button>
          </form>
        {/if}
      </section>

      {#if data.withdrawals.length}
        <section class="bk-panel" aria-labelledby="hist-title">
          <h2 id="hist-title">Recent withdrawals</h2>
          <ul class="bk-list">
            {#each data.withdrawals.slice(0, 20) as x}
              <li class="bk-row">
                <span class="bk-what"><b><a href="?w={x.id}">{amountText(x.amount, x.currency)} {x.currency}</a></b><em>{shortAddress(x.address)} · {day(x.createdAtUtc)}</em></span>
                <span class="bk-status {x.status}">{WITHDRAWAL_STATUS[x.status] ?? x.status}</span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .note { margin: 0.25rem 0 0.75rem; color: var(--ad-muted); font-size: 0.9375rem; }
  .note.good { color: #1d5737; font-weight: 600; }
  .title-row { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
  .title-row h2 { margin: 0; }
  .back { margin: 0 0 0.5rem; font-size: 0.875rem; }
  .back a { color: var(--ad-ink); }
  .questions { display: grid; gap: 0.875rem; margin-top: 1rem; max-width: 38rem; }
  .questions label, .add label { display: grid; gap: 0.375rem; font-size: 0.9375rem; font-weight: 600; color: var(--ad-ink); }
  .questions h3 { margin: 0.5rem 0 0; font-size: 1rem; }
  .yn { margin: 0; padding: 0; border: 0; display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; font-size: 0.9375rem; }
  .yn legend { width: 100%; margin-bottom: 0.375rem; font-weight: 600; color: var(--ad-ink); }
  .yn label { display: flex; gap: 0.375rem; align-items: center; font-weight: 400; }
  .check { display: flex !important; grid-auto-flow: column; gap: 0.5rem !important; align-items: flex-start; font-weight: 400 !important; }
  .err { color: #8e1c1c; font-size: 0.8125rem; font-weight: 400; }
  .opt { font-weight: 400; color: var(--ad-muted); }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .warn, .warn-box, .call { background: var(--ad-notice-bg); color: #5b4a2c; }
  .warn-box { margin-top: 1rem; padding: 1rem; border-radius: 12px; font-size: 0.9375rem; }
  .warn-box p, .warn-box ul { margin: 0.375rem 0 0; }
  .call { padding: 1.25rem; border-radius: 12px; }
  .call h3 { margin: 0 0 0.5rem; font-size: 1.25rem; color: var(--ad-ink); }
  .call p, .call ul { margin: 0.375rem 0; font-size: 0.9375rem; }
  .call .rule { font-weight: 700; }
  .call-actions { display: grid; gap: 0.5rem; margin-top: 1rem; }
  .cancel { margin-top: 1rem; }
  .right { display: grid; justify-items: end; gap: 0.375rem; }
  .inline { display: flex; gap: 0.375rem; align-items: center; }
  .input.small { width: 6.5rem; }
  .link { border: 0; background: none; padding: 0; font: inherit; font-size: 0.8125rem; font-weight: 600; color: var(--ad-ink); text-decoration: underline; cursor: pointer; }
  .add { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: end; margin-top: 1rem; }
  .add .grow { flex: 1 1 18rem; }
</style>
