<script lang="ts">
  import { formatSiteText, type SiteLanguage } from '$lib/siteContent';
  import LangSwitch from './LangSwitch.svelte';

  export let t: Record<string, string> = {};
  export let lang: SiteLanguage | null = null;
  export let languages: SiteLanguage[] = [];

  $: copyright = formatSiteText(t['footer.copyright'] ?? '© {year} Arabic Diraco Inc | Arabic Diraco L.L.C S.O.C');
</script>

<footer class="footer">
  <div class="container footer-inner">
    <p dir="ltr" class="copyright">{copyright}</p>
    {#if lang}
      <!-- phones only: on wider screens the switch is in the top bar -->
      <div class="footer-lang"><LangSwitch {lang} {languages} /></div>
    {/if}
    <nav aria-label="Footer">
      <a href="/personal">{t['nav.personal'] ?? 'Personal'}</a>
      <a href="/business">{t['nav.business'] ?? 'Business'}</a>
      <a href="/authentic">{t['nav.authentic'] ?? 'Authentic'}</a>
      <a href="/payments">{t['footer.myPayments'] ?? 'My payments'}</a>
      <a href="/blog">{t['footer.blog'] ?? 'Blog'}</a>
      <a href="/help">{t['footer.help'] ?? 'Help'}</a>
      <a href="/app">{t['footer.getApp'] ?? 'Get the App'}</a>
      <a href="https://diraco.com">diraco.com</a>
    </nav>
  </div>
  <div class="container legal">
    <p>
      <strong>{t['footer.disclaimerTitle'] ?? 'Disclaimer.'}</strong>
      {t['footer.disclaimer1'] ?? 'Diraco Pay is DIRACO’s app for paying DIRACO invoices and, in its sandbox, for trying Diraco accounts, cards and crypto wallets. It is not a licensed bank and holds no real money or crypto: balances, cards, crypto and payments in the banking sandbox are simulated, and the self-custodial wallet runs on test networks only. A Diraco Pay receipt confirms a payment to DIRACO; it is not a tax invoice. Always check the invoice number, amount and currency before you confirm.'}
    </p>
    <p>
      {t['footer.disclaimer2'] ?? 'DIRACO will never ask for your password, card details or a payment code by email, phone or chat. Are you unsure whether a payment request is from DIRACO? Do not pay, and check it in the Diraco Pay app or on diraco.com.'}
    </p>
    <p>
      {t['footer.disclaimer3'] ?? 'The information on this site is general and is not financial, legal or tax advice. DIRACO is not liable for payments made with wrong details entered by the payer.'}
    </p>
  </div>
</footer>

<style>
  .footer {
    margin-top: auto;
    background: var(--ad-band);
    border-top: 1px solid var(--ad-line);
    font-size: 0.875rem;
    color: var(--ad-muted);
  }

  .footer-inner {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.75rem;
    padding-block: 1.5rem;
  }

  .footer-lang {
    display: none;
  }

  @media (max-width: 640px) {
    .footer-lang {
      display: block;
      order: -1;
      flex-basis: 100%;
    }
  }

  .footer p {
    margin: 0;
  }

  .legal {
    display: grid;
    gap: 0.625rem;
    padding-block: 1.25rem 1.75rem;
    border-top: 1px dashed var(--ad-line);
    font-size: 0.75rem;
    line-height: 1.6;
  }

  .legal p {
    max-width: 62rem;
  }

  .legal strong {
    color: var(--ad-ink);
    font-weight: 600;
  }

  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
  }

  nav a {
    white-space: nowrap;
  }

  a {
    color: var(--ad-muted);
    text-decoration: none;
  }

  a:hover {
    color: var(--ad-ink);
  }
</style>
