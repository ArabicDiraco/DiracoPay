<script lang="ts">
  import InApp from '$lib/components/bank/InApp.svelte';

  /** A business account is opened in the Diro app (the business is checked there first). The website shows it afterwards. */
</script>

<svelte:head>
  <title>Open a business account — Diraco Pay</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="bk-page">
  <header class="bk-head">
    <div>
      <h1>Open a business account</h1>
      <p>Get paid by card and crypto with payment links and QR codes, pay suppliers, and give your team cards.</p>
    </div>
  </header>

  <InApp title="Open your business account in the Diro app"
    text="You register the business and its owners in the Diro app; we check them before money can move. Afterwards you switch to the business here to see its sales, links and team." />
</div>
