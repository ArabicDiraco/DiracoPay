<script lang="ts">
  import { page } from '$app/stores';
  import AppShot from '$lib/components/app/AppShot.svelte';
  import ScreenFeature from '$lib/components/app/ScreenFeature.svelte';
  import ScreenRow from '$lib/components/app/ScreenRow.svelte';

  $: t = ($page.data.t ?? {}) as Record<string, string>;

  /** Personal: what the Diraco Pay app does for people, shown with real screens of the app. */
  $: everyday = [
    { screen: 'payments' as const, label: t['personal.ev1Title'], text: t['personal.ev1Text'] },
    { screen: 'cards' as const, label: t['personal.ev2Title'], text: t['personal.ev2Text'] },
    { screen: 'spending' as const, label: t['personal.ev3Title'], text: t['personal.ev3Text'] },
    { screen: 'requests' as const, label: t['personal.ev4Title'], text: t['personal.ev4Text'] }
  ];

  $: help = [
    { screen: 'help' as const, label: t['personal.hlp1Title'], text: t['personal.hlp1Text'] },
    { screen: 'live-chat' as const, label: t['personal.hlp2Title'], text: t['personal.hlp2Text'] },
    { screen: 'report-fraud' as const, label: t['personal.hlp3Title'], text: t['personal.hlp3Text'] },
    { screen: 'notifications' as const, label: t['personal.hlp4Title'], text: t['personal.hlp4Text'] }
  ];
</script>

<svelte:head>
  <title>Personal — Diraco Pay</title>
  <meta name="description" content="Diraco Pay for people: accounts in dirham, euro, dollar and pound, cards, payments, exchange and transfers abroad, in one app." />
</svelte:head>

<div class="frame">
  <section class="split-hero">
    <div>
      <p class="kicker">{t['personal.kicker']}</p>
      <h1>{t['personal.title']}</h1>
      <p class="lead">{t['personal.lead']}</p>
      <ul class="checks">
        <li>{t['personal.check1']}</li>
        <li>{t['personal.check2']}</li>
        <li>{t['personal.check3']}</li>
      </ul>
      <div class="actions">
        <a href="/dashboard" class="btn btn--big">{t['personal.ctaPrimary']}</a>
        <a href="/app" class="btn btn--secondary btn--big">{t['personal.ctaSecondary']}</a>
      </div>
    </div>
    <AppShot screen="home" alt="The Diraco Pay app on the Home screen: balance, quick actions and savings accounts" label={t['personal.shotLabel']} eager />
  </section>

  <ScreenRow title={t['personal.everydayTitle']} text={t['personal.everydayText']} items={everyday} />

  <ScreenFeature
    screen="your-accounts"
    kicker={t['personal.f1Kicker']}
    title={t['personal.f1Title']}
    text={t['personal.f1Text']}
    points={[t['personal.f1P1'], t['personal.f1P2'], t['personal.f1P3']]}
  />

  <ScreenFeature
    screen="send-abroad"
    kicker={t['personal.f2Kicker']}
    title={t['personal.f2Title']}
    text={t['personal.f2Text']}
    points={[t['personal.f2P1'], t['personal.f2P2'], t['personal.f2P3']]}
    reverse
  />

  <ScreenFeature
    screen="card-settings"
    kicker={t['personal.f3Kicker']}
    title={t['personal.f3Title']}
    text={t['personal.f3Text']}
    points={[t['personal.f3P1'], t['personal.f3P2'], t['personal.f3P3']]}
  />

  <ScreenFeature
    screen="security"
    kicker={t['personal.f4Kicker']}
    title={t['personal.f4Title']}
    text={t['personal.f4Text']}
    points={[t['personal.f4P1'], t['personal.f4P2'], t['personal.f4P3']]}
    reverse
  />

  <ScreenRow title={t['personal.helpTitle']} text={t['personal.helpText']} items={help} />

  <section class="cta">
    <h2>{t['personal.bottomTitle']}</h2>
    <p>{t['personal.bottomText']}</p>
    <div class="actions">
      <a href="/app" class="btn btn--big">{t['personal.ctaSecondary']}</a>
      <a href="/business" class="btn btn--secondary btn--big">{t['personal.bottomSecondary']}</a>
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
