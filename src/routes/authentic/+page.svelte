<script lang="ts">
  import { page } from '$app/stores';
  import AppScreen from '$lib/components/AppScreen.svelte';
  import StoreBadges from '$lib/components/StoreBadges.svelte';

  $: isAr = $page.data.lang?.code === 'ar';

  let activeLightbox: { src: string; title: string; caption: string } | null = null;

  $: steps = isAr
    ? [
        { n: '1', title: 'امسح الرمز', text: 'وجّه هاتف آيفون نحو رمز Dot Code الدائري على الشاشة، أو اضغط تسجيل الدخول عبر AUTHENTIC.' },
        { n: '2', title: 'تحقّق بوضوح', text: 'طابق الرمز القصير والجهاز ومبلغ الدفع قبل تنفيذ أي إجراء.' },
        { n: '3', title: 'وافق بـ Face ID', text: 'تأكيد فوري ببصمة الوجه — بلا كلمات مرور وبلا رسائل SMS.' }
      ]
    : [
        { n: '1', title: 'Scan', text: 'Point your iPhone at the round Dot Code on screen, or tap Log in with AUTHENTIC.' },
        { n: '2', title: 'Check', text: 'Match the short code, device, and payment amount before anything moves.' },
        { n: '3', title: 'Approve', text: 'Confirm with Face ID. No passwords to remember, no SMS codes to wait for.' }
      ];

  $: features = isAr
    ? [
        {
          src: '/authentic/screen-03-approve.png?v=2',
          kicker: 'موافقات Face ID',
          title: 'وافق على الدخول والمدفوعات بثقة تامة.',
          text: 'شاهد بدقة من يطلب الدخول ومن أي جهاز وبأي مبلغ قبل التأكيد. كل موافقة موقّعة تشفيرياً داخل شريحة Secure Enclave في هاتفك.',
          points: ['مطابقة الرمز القصير على الشاشتين', 'عرض واضح للمبلغ والمستلم قبل الدفع', 'حماية تلقائية على الأجهزة الجديدة'],
          reverse: false
        },
        {
          src: '/authentic/screen-06-identity.png?v=2',
          kicker: 'توثيق الهوية',
          title: 'أثبت هويتك، واحتفظ بخصوصية وثائقك.',
          text: 'امسح جواز السفر أو الهوية الإماراتية أو الأوروبية خلال دقيقتين. تُقرأ البيانات محلياً على هاتفك فقط — ولا تُحفظ أو تُرفع صور الوثائق أبداً.',
          points: ['جواز السفر والهوية الإماراتية والأوروبية', 'قراءة محلية بالكامل على جهازك', 'لا يُعتمد التوثيق إلا بعد اجتياز كل الفحوصات'],
          reverse: true
        },
        {
          src: '/authentic/screen-05-devices.png?v=2',
          kicker: 'الأجهزة الموثوقة',
          title: 'كل جهاز تحت سيطرتك الكاملة.',
          text: 'شاهد جميع أجهزة آيفون وآيباد المرتبطة بحسابك في نظرة واحدة هادئة. فقدت جهازاً؟ ألغِ وصوله بلمسة واحدة ليتوقف فوراً.',
          points: ['إلغاء فوري لصلاحية أي جهاز مفقود', 'رموز التحقق تبقى على هاتفك فقط دون مزامنة سحابية', 'مسح تلقائي للرموز المنسوخة بعد 60 ثانية'],
          reverse: false
        }
      ]
    : [
        {
          src: '/authentic/screen-03-approve.png?v=2',
          kicker: 'Face ID approvals',
          title: 'Approve logins and payments with confidence.',
          text: 'See exactly who is asking, from which device, and for what amount before you confirm. Every approval is signed inside your iPhone’s Secure Enclave.',
          points: ['Match the short code on both screens', 'Clear amount and recipient before every payment', 'Built-in safety guard on newly paired devices'],
          reverse: false
        },
        {
          src: '/authentic/screen-06-identity.png?v=2',
          kicker: 'Private identity',
          title: 'Verify who you are. Keep your documents private.',
          text: 'Scan your passport, UAE Emirates ID, or European ID card in about two minutes. Everything is read on your iPhone — photos of your ID are never stored or uploaded.',
          points: ['Passport, UAE Emirates ID and European ID', 'Read locally on your iPhone, never uploaded', 'Nothing marked verified until every check passes'],
          reverse: true
        },
        {
          src: '/authentic/screen-05-devices.png?v=2',
          kicker: 'Trusted devices',
          title: 'Every device, under your control.',
          text: 'See every iPhone and iPad connected to your account in one calm overview. Misplaced a phone? Revoke its access in one tap — it stops working immediately.',
          points: ['One-tap access revocation for lost devices', 'Two-step codes stay in your device Keychain only', 'Copied codes clear from clipboard after 60 seconds'],
          reverse: false
        }
      ];

  $: gallery = isAr
    ? [
        { src: '/authentic/screen-01-home.png?v=2', title: 'أمانك في لمحة', caption: 'الإجراءات السريعة وحالة التوثيق والحسابات المتصلة والنشاط الأخير في شاشة واحدة.' },
        { src: '/authentic/screen-02-codes.png?v=2', title: 'رموز التحقق الثنائي', caption: 'رموز فورية بـ 6–8 أرقام لجميع حساباتك محفوظة على جهازك فقط.' },
        { src: '/authentic/screen-04-scan.png?v=2', title: 'ماسح واحد لكل شيء', caption: 'يتعرّف تلقائياً على رموز إضافة الحسابات ورموز تسجيل الدخول.' }
      ]
    : [
        { src: '/authentic/screen-01-home.png?v=2', title: 'Your security, at a glance', caption: 'Quick actions, verification status, connected accounts and recent activity in one calm view.' },
        { src: '/authentic/screen-02-codes.png?v=2', title: 'Two-step codes', caption: 'Live 6–8 digit codes for GitHub, Google, Slack and more — kept on your iPhone.' },
        { src: '/authentic/screen-04-scan.png?v=2', title: 'One scanner for everything', caption: 'Automatically recognizes both account setup codes and sign-in approvals.' }
      ];

  function onWindowKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') activeLightbox = null;
  }
</script>

<svelte:window on:keydown={onWindowKeydown} />

<svelte:head>
  <title>AUTHENTIC — Diraco Pay</title>
  <meta
    name="description"
    content="One look. You’re in. AUTHENTIC is the calm iOS authenticator for Diraco Pay — Face ID approvals, device-only two-step codes, and private ID verification."
  />
</svelte:head>

<div class="frame">
  <!-- Calm Split Hero (exact Home / frame with pure AppScreen content) -->
  <section class="hero">
    <div class="hero-text">
      <div class="brand-lockup" dir="ltr">
        <img src="/authentic/wordmark.svg?v=4" alt="AUTHENTIC" class="wordmark" />
      </div>

      <h1>{isAr ? 'نظرة واحدة، وأنت بالداخل.' : 'One look. You’re in.'}</h1>
      <p class="lead">
        {#if isAr}
          وافق على تسجيل الدخول والمدفوعات ببصمة الوجه Face ID، واحتفظ برموز التحقق بأمان على جهاز آيفون فقط، ووثّق هويتك خلال دقيقتين.
        {:else}
          Approve logins and payments with Face ID, keep your two-step codes safely on your iPhone, and verify your identity in minutes.
        {/if}
      </p>

      <StoreBadges ariaLabel="Download AUTHENTIC" />
    </div>

    <div class="hero-art" aria-hidden="true">
      <div class="grid-lines">
        <span class="gl gl-1"></span><span class="gl gl-2"></span><span class="gl gl-3"></span>
        <span class="gl gl-4"></span><span class="gl gl-5"></span><span class="gl gl-6"></span>
      </div>
      <div class="phone">
        <AppScreen
          src="/authentic/screen-02-codes.png?v=2"
          alt="AUTHENTIC two-step codes screen"
          width={786}
          height={1598}
          eager
        />
      </div>
    </div>
  </section>

  <!-- Simple 3-Step Story -->
  <section id="how" class="steps-band" aria-labelledby="how-heading">
    <div class="steps-head">
      <p class="kicker">{isAr ? 'كيف يعمل' : 'How it works'}</p>
      <h2 id="how-heading">{isAr ? 'دخول وموافقة بلا كلمات مرور.' : 'Sign in without passwords.'}</h2>
    </div>

    <ol class="steps-grid">
      {#each steps as step}
        <li>
          <span class="step-num">{step.n}</span>
          <h3>{step.title}</h3>
          <p>{step.text}</p>
        </li>
      {/each}
    </ol>
  </section>

  <!-- AUTHENTIC Dot Code v3 Showcase -->
  <section class="feature">
    <div class="dotcode-art">
      <img
        src="/authentic/dot-code.gif"
        alt="The AUTHENTIC Dot Code: rings of blue pixels, two bullseyes, two squares, and the AUTHENTIC mark"
        width="320"
        height="320"
        loading="lazy"
      />
    </div>
    <div class="text">
      <p class="kicker">AUTHENTIC Dot Code</p>
      <h2>{isAr ? 'رمز دائري لا يقرأه إلا AUTHENTIC.' : 'A round sign-in code only AUTHENTIC can read.'}</h2>
      <p class="body">
        {#if isAr}
          تستبدل صفحات تسجيل الدخول عبر AUTHENTIC رمز QR التقليدي برمز Dot Code الدائري — حلقات من النقاط الزرقاء مع تصحيح أخطاء أقوى وقراءة فورية من أي زاوية.
        {:else}
          Log in with AUTHENTIC pages show the AUTHENTIC Dot Code instead of a square QR code — concentric blue rings with stronger error correction that scan straight, rotated, or tilted.
        {/if}
      </p>
      <ul class="checks">
        <li>{isAr ? 'يقرأه تطبيق AUTHENTIC فقط — بلا روابط عشوائية في الكاميرا' : 'Read only by the AUTHENTIC app — never generic camera redirects'}</li>
        <li>{isAr ? 'تصحيح أخطاء قوي للقراءة من أي زاوية أو ميل' : 'Strong Reed–Solomon error correction at any angle'}</li>
        <li>{isAr ? 'يحمل نفس تحدي تسجيل الدخول لمرة واحدة لمدة دقيقتين' : 'Carries the same 2-minute one-time sign-in challenge'}</li>
      </ul>
    </div>
  </section>

  <!-- 3 Calm Alternating Feature Showcases -->
  {#each features as feat}
    <section class="feature" class:reverse={feat.reverse}>
      <button
        type="button"
        class="art"
        on:click={() => (activeLightbox = { src: feat.src, title: feat.title, caption: feat.text })}
        aria-label="Inspect {feat.title}"
      >
        <div class="feat-phone">
          <AppScreen src={feat.src} alt="" width={786} height={1600} />
        </div>
      </button>

      <div class="text">
        <p class="kicker">{feat.kicker}</p>
        <h2>{feat.title}</h2>
        <p class="body">{feat.text}</p>
        <ul class="checks">
          {#each feat.points as point}<li>{point}</li>{/each}
        </ul>
      </div>
    </section>
  {/each}

  <!-- Compact 3-Screen Overview Row -->
  <section class="peek-section" aria-labelledby="peek-heading">
    <div class="peek-head">
      <h2 id="peek-heading">{isAr ? 'هادئ، واضح، ومصمم لآيفون.' : 'Calm, clear, and built for iPhone.'}</h2>
      <p>{isAr ? 'كل أدوات الأمان اليومية في تطبيق واحد بسيط.' : 'All your everyday security tools in one quiet app.'}</p>
    </div>

    <div class="peek-grid">
      {#each gallery as item (item.src)}
        <article class="peek-card">
          <button
            type="button"
            class="peek-shot"
            on:click={() => (activeLightbox = { src: item.src, title: item.title, caption: item.caption })}
            aria-label="Enlarge {item.title}"
          >
            <div class="peek-phone">
              <AppScreen src={item.src} alt={item.title} width={786} height={1600} />
            </div>
          </button>
          <h3>{item.title}</h3>
          <p>{item.caption}</p>
        </article>
      {/each}
    </div>
  </section>

  <!-- Minimalist Closing CTA -->
  <section class="cta">
    <h2>{isAr ? 'أمان لا يقف في طريقك.' : 'Security that stays out of your way.'}</h2>
    <p>
      {isAr
        ? 'مصمم لتطبيق Diraco Pay ولكل حساب يهمّك — حصرياً لنظام iOS.'
        : 'Built for Diraco Pay and every account you care about — designed for iPhone.'}
    </p>
    <div class="actions">
      <a href="/app" class="btn btn--big">{isAr ? 'احصل على Diraco Pay' : 'Get Diraco Pay'}</a>
      <a href="/help" class="btn btn--secondary btn--big">{isAr ? 'مركز المساعدة' : 'Visit Help'}</a>
    </div>
  </section>
</div>

{#if activeLightbox}
  <div
    class="lightbox"
    role="dialog"
    aria-modal="true"
    aria-label={activeLightbox.title}
    tabindex="-1"
    on:click={() => (activeLightbox = null)}
    on:keydown={(e) => e.key === 'Escape' && (activeLightbox = null)}
  >
    <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-noninteractive-element-interactions -->
    <div class="lightbox-inner" role="document" on:click|stopPropagation>
      <button type="button" class="lightbox-close" on:click={() => (activeLightbox = null)} aria-label="Close preview">✕</button>
      <img src={activeLightbox.src} alt={activeLightbox.title} />
      <div class="lightbox-caption">
        <strong>{activeLightbox.title}</strong>
        <p>{activeLightbox.caption}</p>
      </div>
    </div>
  </div>
{/if}

<style>
  /* ---------- Hero (same clean frame as Home /) ---------- */
  .hero {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    gap: 2.5rem;
    min-height: 33rem;
    padding: 0 var(--gutter);
    background: var(--ad-band);
    border-bottom: 1px solid var(--ad-line);
    overflow: hidden;
  }

  .hero-text {
    padding-block: 3.5rem;
  }

  .brand-lockup {
    display: inline-flex;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1.75rem;
  }

  .wordmark {
    height: 1.4rem;
    width: auto;
    display: block;
  }

  h1 {
    margin: 0;
    font-size: clamp(2.5rem, 4.8vw, 3.6rem);
    line-height: 1.03;
    letter-spacing: -0.035em;
  }

  .lead {
    margin: 1.25rem 0 0;
    max-width: 28rem;
    font-size: 1.0625rem;
    line-height: 1.55;
    color: var(--ad-muted);
  }

  .btn--big {
    min-height: 3.25rem;
    padding: 0.875rem 1.75rem;
    font-size: 1.0625rem;
  }

  .hero-art {
    position: relative;
    align-self: stretch;
    display: flex;
    justify-content: center;
    align-items: flex-end;
    padding-top: 3.5rem;
  }

  .grid-lines {
    position: absolute;
    inset: 2.5rem -2rem 0;
  }

  .gl {
    position: absolute;
    border: 1px dashed #d9dade;
    border-radius: 2px;
  }

  .gl-1 { left: 0; top: 0; width: 34%; height: 34%; }
  .gl-2 { left: 14%; top: 18%; width: 30%; height: 40%; border-radius: 50%; }
  .gl-3 { right: 0; top: 6%; width: 28%; height: 30%; }
  .gl-4 { left: 4%; top: 52%; width: 40%; height: 30%; }
  .gl-5 { right: 6%; top: 44%; width: 26%; height: 40%; }
  .gl-6 { right: 18%; top: 22%; width: 22%; height: 22%; border-radius: 50%; }

  .phone {
    position: relative;
    width: 18.5rem;
    height: 30rem;
    padding: 0 0.5rem;
    overflow: hidden;
    margin-bottom: -1px;
  }

  /* ---------- 3-Step Story ---------- */
  .steps-band {
    padding: 4.5rem var(--gutter);
    border-bottom: 1px dashed var(--ad-line);
    scroll-margin-top: 5rem;
  }

  .steps-head {
    margin-bottom: 2.5rem;
  }

  .steps-head h2 {
    margin: 0;
    font-size: clamp(1.875rem, 3.4vw, 2.5rem);
    letter-spacing: -0.03em;
    line-height: 1.08;
  }

  .steps-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 2.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .step-num {
    display: inline-grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    background: var(--ad-ink);
    color: #ffffff;
    font-family: var(--ad-heading-font);
    font-size: 0.875rem;
    font-weight: 700;
    margin-bottom: 1rem;
  }

  .steps-grid h3 {
    margin: 0 0 0.5rem;
    font-size: 1.1875rem;
    letter-spacing: -0.015em;
  }

  .steps-grid p {
    margin: 0;
    font-size: 0.95rem;
    line-height: 1.6;
    color: var(--ad-muted);
    max-width: 22rem;
  }

  /* ---------- Alternating Feature Showcases (matches ScreenFeature.svelte) ---------- */
  .feature {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4.5rem;
    align-items: center;
    padding: 4.75rem var(--gutter);
    border-bottom: 1px dashed var(--ad-line);
  }

  .reverse .art {
    order: 2;
  }

  .art {
    display: flex;
    justify-content: center;
    align-items: flex-start;
    width: 100%;
    height: 28rem;
    padding: 2.5rem 2rem 0;
    border-radius: var(--radius-xl);
    background: var(--ad-fill);
    border: 1px solid var(--ad-card-line);
    overflow: hidden;
    cursor: zoom-in;
    transition: border-color 160ms ease;
  }

  .art:hover {
    border-color: var(--ad-border-strong);
  }

  .feat-phone {
    width: 17rem;
    max-width: 100%;
  }

  .dotcode-art {
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 2.5rem;
    border-radius: var(--radius-xl);
    background: #ffffff;
    border: 1px solid var(--ad-card-line);
  }

  .dotcode-art img {
    width: min(17.5rem, 100%);
    height: auto;
    display: block;
    border-radius: 1rem;
  }

  .text h2 {
    margin: 0;
    font-size: clamp(1.875rem, 3.4vw, 2.5rem);
    line-height: 1.08;
    letter-spacing: -0.03em;
  }

  .body {
    margin: 1.125rem 0 0;
    max-width: 30rem;
    font-size: 1.0625rem;
    line-height: 1.6;
    color: var(--ad-muted);
  }

  .text .checks {
    margin-top: 1.75rem;
  }

  /* ---------- Compact 3-Screen Row ---------- */
  .peek-section {
    padding: 4.75rem var(--gutter);
    border-bottom: 1px dashed var(--ad-line);
  }

  .peek-head {
    max-width: 34rem;
    margin-bottom: 2.5rem;
  }

  .peek-head h2 {
    margin: 0;
    font-size: clamp(1.875rem, 3.4vw, 2.5rem);
    line-height: 1.08;
    letter-spacing: -0.03em;
  }

  .peek-head p {
    margin: 0.65rem 0 0;
    font-size: 1.0625rem;
    color: var(--ad-muted);
  }

  .peek-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 2rem 1.5rem;
  }

  .peek-shot {
    width: 100%;
    height: 23rem;
    padding: 1.75rem 1.75rem 0;
    border-radius: var(--radius-lg);
    background: var(--ad-fill);
    border: 1px solid var(--ad-card-line);
    overflow: hidden;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    cursor: zoom-in;
    transition: border-color 160ms ease, transform 160ms ease;
  }

  .peek-shot:hover {
    border-color: var(--ad-border-strong);
    transform: translateY(-2px);
  }

  .peek-phone {
    width: 100%;
    max-width: 15.5rem;
  }

  .peek-card h3 {
    margin: 1.125rem 0 0.35rem;
    font-size: 1.0625rem;
  }

  .peek-card p {
    margin: 0;
    font-size: 0.9375rem;
    line-height: 1.55;
    color: var(--ad-muted);
  }

  /* ---------- Closing CTA ---------- */
  .cta {
    padding: 5rem var(--gutter);
    text-align: center;
  }

  .cta h2 {
    margin: 0;
    font-size: clamp(1.875rem, 3.4vw, 2.5rem);
    letter-spacing: -0.03em;
  }

  .cta p {
    margin: 0.75rem auto 0;
    max-width: 30rem;
    color: var(--ad-muted);
    font-size: 1.0625rem;
  }

  .cta .actions {
    justify-content: center;
    margin-top: 2rem;
  }

  /* ---------- Lightbox ---------- */
  .lightbox {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(12, 16, 24, 0.8);
    display: grid;
    place-items: center;
    padding: 1.5rem;
  }

  .lightbox-inner {
    position: relative;
    max-width: 24rem;
    width: 100%;
    background: #ffffff;
    border-radius: 22px;
    overflow: hidden;
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.35);
  }

  .lightbox-inner img {
    display: block;
    width: 100%;
    max-height: 74vh;
    object-fit: contain;
    background: #f5f7fa;
  }

  .lightbox-close {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    width: 2rem;
    height: 2rem;
    border: 0;
    border-radius: 50%;
    background: rgba(18, 20, 23, 0.8);
    color: #ffffff;
    font-size: 0.9rem;
    cursor: pointer;
    display: grid;
    place-items: center;
  }

  .lightbox-caption {
    padding: 1rem 1.25rem;
  }

  .lightbox-caption strong {
    display: block;
    font-size: 0.95rem;
    color: var(--ad-ink);
  }

  .lightbox-caption p {
    margin: 0.25rem 0 0;
    font-size: 0.85rem;
    color: var(--ad-muted);
  }

  @media (max-width: 900px) {
    .hero,
    .feature {
      grid-template-columns: 1fr;
      gap: 2.25rem;
    }

    .hero {
      min-height: 0;
      padding-top: 2rem;
    }

    .hero-text {
      padding-block: 1rem 0;
    }

    .hero-art {
      padding-top: 2rem;
    }

    .phone {
      width: 16rem;
      height: 25rem;
    }

    .reverse .art {
      order: 0;
    }

    .art {
      height: 23rem;
      padding-top: 2rem;
    }

    .feat-phone {
      width: 14.5rem;
    }

    .steps-grid,
    .peek-grid {
      grid-template-columns: 1fr;
      gap: 2rem;
    }
  }

  @media (max-width: 640px) {
    .steps-band,
    .feature,
    .peek-section,
    .cta {
      padding: 3.25rem var(--gutter);
    }
  }
</style>
