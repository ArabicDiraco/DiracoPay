<script lang="ts">
  import { browser } from '$app/environment';
  import '../app.css';
  import Header from '$lib/components/Header.svelte';
  import Footer from '$lib/components/Footer.svelte';
  import TestNotice from '$lib/components/TestNotice.svelte';
  import type { LayoutData } from './$types';

  export let data: LayoutData;

  $: if (browser && data.lang) {
    document.documentElement.lang = data.lang.code;
    document.documentElement.dir = data.lang.dir;
  }
</script>

<div class="shell">
  {#if data.testMode}<TestNotice t={data.t} />{/if}
  <Header user={data.user} accountUrl={data.accountUrl} lang={data.lang} languages={data.languages} t={data.t} />
  <main>
    <slot />
  </main>
  <Footer t={data.t} lang={data.lang} languages={data.languages} />
</div>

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
