<script lang="ts">
  import { page } from '$app/stores';
  import AppShot from '$lib/components/app/AppShot.svelte';
  import ScreenFeature from '$lib/components/app/ScreenFeature.svelte';
  import ScreenRow from '$lib/components/app/ScreenRow.svelte';

  $: t = ($page.data.t ?? {}) as Record<string, string>;

  /**
   * Business: what Diraco Pay does for companies (the business dashboard: Get paid, Online payments, Sales,
   * Payouts, Cards, Team), shown with real screens of the app.
   */
  $: steps = [
    { screen: 'receive-money' as const, label: t['business.step1Title'], text: t['business.step1Text'] },
    { screen: 'pay-a-link' as const, label: t['business.step2Title'], text: t['business.step2Text'] },
    { screen: 'activity' as const, label: t['business.step3Title'], text: t['business.step3Text'] },
    { screen: 'transaction' as const, label: t['business.step4Title'], text: t['business.step4Text'] }
  ];
</script>

<svelte:head>
  <title>Business — Diraco Pay</title>
  <meta name="description" content="Diraco Pay for business: get paid with payment links and QR codes, pay suppliers at home and abroad, and give your team cards." />
</svelte:head>

<div class="frame">
  <section class="split-hero">
    <div>
      <p class="kicker">{t['business.kicker']}</p>
      <h1>{t['business.title']}</h1>
      <p class="lead">{t['business.lead']}</p>
      <ul class="checks">
        <li>{t['business.check1']}</li>
        <li>{t['business.check2']}</li>
        <li>{t['business.check3']}</li>
      </ul>
      <div class="actions">
        <a href="/dashboard/business" class="btn btn--big">{t['business.ctaPrimary']}</a>
      </div>
    </div>
    <AppShot screen="receive-money" alt="The Diraco Pay app on the Receive money screen: a pay link with its QR code" eager />
  </section>

  <div id="how">
    <ScreenRow title={t['business.howTitle']} text={t['business.howText']} items={steps} />
  </div>

  <ScreenFeature
    screen="send-abroad"
    kicker={t['business.f1Kicker']}
    title={t['business.f1Title']}
    text={t['business.f1Text']}
    points={[t['business.f1P1'], t['business.f1P2'], t['business.f1P3']]}
    href="/dashboard/send"
    linkLabel={t['business.f1Link']}
  />

  <ScreenFeature
    screen="virtual-card"
    kicker={t['business.f2Kicker']}
    title={t['business.f2Title']}
    text={t['business.f2Text']}
    points={[t['business.f2P1'], t['business.f2P2'], t['business.f2P3']]}
    href="/dashboard/card"
    linkLabel={t['business.f2Link']}
    reverse
  />

  <ScreenFeature
    screen="direct-debits"
    kicker={t['business.f3Kicker']}
    title={t['business.f3Title']}
    text={t['business.f3Text']}
    points={[t['business.f3P1'], t['business.f3P2'], t['business.f3P3']]}
  />

  <ScreenFeature
    screen="security"
    kicker={t['business.f4Kicker']}
    title={t['business.f4Title']}
    text={t['business.f4Text']}
    points={[t['business.f4P1'], t['business.f4P2'], t['business.f4P3']]}
    href="/dashboard/team"
    linkLabel={t['business.f4Link']}
    reverse
  />

  <section class="cta">
    <h2>{t['business.bottomTitle']}</h2>
    <p>{t['business.bottomText']}</p>
    <div class="actions">
      <a href="/dashboard/business" class="btn btn--big">{t['business.ctaPrimary']}</a>
      <a href="/personal" class="btn btn--secondary btn--big">{t['business.bottomSecondary']}</a>
    </div>
  </section>
</div>

<style>
  .split-hero .actions {
    margin-top: 2rem;
  }

  .btn--big {
    min-height: 3.25rem;
    padding: 0.875rem 1.75rem;
    font-size: 1.0625rem;
  }

  .cta {
    padding: 4.5rem var(--gutter);
    text-align: center;
  }

  .cta h2 {
    margin: 0;
    font-size: clamp(1.875rem, 3.4vw, 2.5rem);
    letter-spacing: -0.03em;
  }

  .cta p {
    margin: 0.75rem 0 0;
    color: var(--ad-muted);
  }

  .cta .actions {
    justify-content: center;
    margin-top: 2rem;
  }
</style>
