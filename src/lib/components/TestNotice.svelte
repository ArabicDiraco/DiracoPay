<script lang="ts">
  export let t: Record<string, string> = {};
</script>

<div class="notice" role="note">
  <div class="container">
    <strong>{t['global.sandboxLabel'] ?? 'Sandbox.'}</strong>
    {t['global.sandboxNotice'] ?? 'Diraco Pay is not connected to a bank, card network or payment provider yet, and the crypto wallet runs on test networks only. No real money or crypto moves.'}
  </div>
</div>

<style>
  .notice {
    background: var(--ad-notice-bg);
    color: #6d5428;
    font-size: 0.8125rem;
    padding-block: 0.5rem;
  }
</style>
