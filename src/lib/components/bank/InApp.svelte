<script lang="ts">
  /**
   * Where a form used to be: the website only shows the bank. Every change to money or settings is made in the Diro
   * iOS app, so it is confirmed on the phone (Face ID) and the website can't move money.
   */
  export let title = 'Make changes in the Diro app';
  export let text = 'The website shows your accounts. Sending, exchanging, card settings and every other change are done in the Diro app on your iPhone, so your money stays safe.';
  export let compact = false;
</script>

<section class="in-app" class:compact aria-label={title}>
  <span class="ic" aria-hidden="true">
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>
  </span>
  <div class="tx">
    <h2>{title}</h2>
    <p>{text}</p>
    <slot />
  </div>
  <a href="/app" class="btn get">Get the Diro app</a>
</section>

<style>
  .in-app { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 1rem 1.25rem; padding: 1.25rem 1.5rem; border-radius: var(--radius-xl); background: #f4f5f7; }
  .ic { display: grid; place-items: center; width: 2.75rem; height: 2.75rem; border-radius: 999px; background: #ffffff; color: #2b57a0; }
  h2 { margin: 0; font-size: 1rem; letter-spacing: -0.01em; }
  p { margin: 0.25rem 0 0; font-size: 0.875rem; line-height: 1.5; color: var(--ad-muted); max-width: 44rem; }
  .get { white-space: nowrap; }
  .compact { grid-template-columns: auto minmax(0, 1fr); }
  .compact .get { grid-column: 1 / -1; justify-self: start; }
  @media (max-width: 720px) {
    .in-app { grid-template-columns: auto minmax(0, 1fr); padding: 1.125rem; }
    .get { grid-column: 1 / -1; justify-self: stretch; text-align: center; }
  }
</style>
