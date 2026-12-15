<script lang="ts">
  export let href = '/app';
  export let ariaLabel = 'Download the app';
</script>

<div class="store-badges" aria-label={ariaLabel}>
  <a {href} class="store-badge" dir="ltr" aria-label="Download on the App Store">
    <svg class="store-icon" viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.79-.96 2.84 1.04.08 2.09-.52 2.72-1.3Z" />
    </svg>
    <span class="store-text">
      <small>Download on the</small>
      <strong>App Store</strong>
    </span>
  </a>

  <a {href} class="store-badge" dir="ltr" aria-label="Get it on Google Play">
    <svg class="store-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path fill="#4285F4" d="M3.6 2.4c-.3.3-.5.8-.5 1.4v16.4c0 .6.2 1.1.5 1.4l.1.1 9.2-9.2v-.2L3.7 2.3l-.1.1Z" />
      <path fill="#34A853" d="m16 15.6-3.1-3.1v-.2L16 9.2l.1.1 3.6 2.1c1 .6 1 1.5 0 2.1l-3.6 2.1-.1 0Z" />
      <path fill="#FBBC05" d="m16.1 15.5-3.2-3.2-9.3 9.3c.3.4.9.4 1.6 0l10.9-6.1Z" />
      <path fill="#EA4335" d="M16.1 9.3 5.2 3.2c-.7-.4-1.3-.3-1.6 0l9.3 9.3 3.2-3.2Z" />
    </svg>
    <span class="store-text">
      <small>GET IT ON</small>
      <strong>Google Play</strong>
    </span>
  </a>
</div>

<style>
  .store-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 2rem;
  }

  .store-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.55rem 1.1rem;
    min-height: 3.25rem;
    border-radius: 10px;
    background: #0b0d10;
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.14);
    text-decoration: none;
    transition: transform 140ms ease, background-color 140ms ease;
  }

  .store-badge:hover {
    background: #1b1f25;
    transform: translateY(-1px);
  }

  .store-icon {
    flex: none;
    display: block;
  }

  .store-text {
    display: flex;
    flex-direction: column;
    line-height: 1.1;
    text-align: left;
  }

  .store-text small {
    font-size: 0.62rem;
    font-weight: 500;
    letter-spacing: 0.02em;
    opacity: 0.85;
  }

  .store-text strong {
    font-family: var(--ad-heading-font);
    font-size: 1.05rem;
    font-weight: 600;
    letter-spacing: -0.01em;
    margin-top: 0.1rem;
  }
</style>
