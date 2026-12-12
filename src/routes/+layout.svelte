<script lang="ts">
  import '../app.css';
  import Header from '$lib/components/Header.svelte';
  import Footer from '$lib/components/Footer.svelte';
  import TestNotice from '$lib/components/TestNotice.svelte';
  import { page } from '$app/stores';
  import type { LayoutData } from './$types';

  export let data: LayoutData;

  // Public checkout pages (payment links / QR codes) stand on their own: no site navbar or footer.
  $: bare = $page.url.pathname.startsWith('/l/');
</script>

{#if bare}
  <slot />
{:else}
<div class="shell">
  {#if data.testMode}<TestNotice />{/if}
  <Header user={data.user} accountUrl={data.accountUrl} />
  <main>
    <slot />
  </main>
  <Footer />
</div>
{/if}

<style>
  .shell {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }

  main {
    flex: 1;
  }
</style>
