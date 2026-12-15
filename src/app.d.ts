// See https://svelte.dev/docs/kit/types#app.d.ts
import type { PayUser } from '$lib/server/authFlow';
import type { SiteLanguage } from '$lib/siteContent';

declare global {
  namespace App {
    interface Error {
      message: string;
    }
    interface Locals {
      /** Signed in through the central DIRACO auth platform (auth.diraco.com), or null. */
      user: PayUser | null;
      /** The live Wireless Gateway pairing on /dashboard pages (null elsewhere). */
      gateway: { pairingId: string; phone: string; state: string } | null;
      /** Active display language resolved from cookie/query/default. */
      lang: SiteLanguage;
    }
  }
}

export {};
