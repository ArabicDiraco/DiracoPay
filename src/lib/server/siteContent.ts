import { env } from '$env/dynamic/private';
import { DEFAULT_LANGUAGES, DEFAULT_TEXTS, SITE_SECTIONS, SITE_TEXT_FIELDS, type SiteLanguage } from '$lib/siteContent';

/**
 * The website's texts and languages, managed in the ArabicDiraco admin (Diraco Pay → Website texts) and served by the
 * ArabicDiraco API (GET /api/v1/sites/diraco-pay/texts). The fields and their English/Arabic defaults stay in code
 * ($lib/siteContent): this website registers them with the API (PUT …/texts/catalogue, with DIRACO_PAY_API_KEY), so the
 * admin knows what to show. Editors' changes arrive within a minute. When the API can't be reached, the last texts that
 * did arrive are used, and before any arrived the built-in defaults: no string is ever missing.
 */

export const LANG_COOKIE = 'diraco_lang';
export const SITE_KEY = 'diraco-pay';

const REFRESH_MS = 60_000;
const RETRY_MS = 15_000;
const FIRST_WAIT_MS = 1_500;

export interface SiteContentSnapshot {
  defaultLanguage: string;
  languages: SiteLanguage[];
  overrides: Record<string, Record<string, string>>;
  updatedAt: string | null;
  updatedBy: string | null;
}

type Fetch = typeof fetch;

function cleanLangCode(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z-]/g, '').slice(0, 10);
}

function builtIn(): SiteContentSnapshot {
  return { defaultLanguage: 'en', languages: DEFAULT_LANGUAGES.map((l) => ({ ...l })), overrides: {}, updatedAt: null, updatedBy: null };
}

/** The catalogue the admin edits: sections, fields, defaults and the languages to start with. */
export function siteCatalogue() {
  return {
    sections: SITE_SECTIONS.map((s) => ({ id: s.id, label: s.label, description: s.description })),
    fields: SITE_TEXT_FIELDS.map((f) => ({ key: f.key, section: f.section, label: f.label, multiline: f.multiline ?? null })),
    defaults: DEFAULT_TEXTS,
    languages: DEFAULT_LANGUAGES,
  };
}

function isSnapshot(v: unknown): v is SiteContentSnapshot {
  const s = v as SiteContentSnapshot;
  return !!s && typeof s.defaultLanguage === 'string' && Array.isArray(s.languages) && s.languages.length > 0 && typeof s.overrides === 'object';
}

export class SiteContentStore {
  private state: SiteContentSnapshot = builtIn();
  private fetchedAt = 0;
  private failedAt = 0;
  private inFlight: Promise<void> | null = null;
  private registered = false;

  constructor(
    private readonly config: () => { apiUrl: string; serviceKey: string },
    private readonly http: Fetch = fetch,
  ) {}

  /**
   * Keeps the texts fresh. Before the first answer it waits briefly (so the first page shows edited texts); after that
   * a refresh runs in the background and pages never wait for the API.
   */
  async ensureFresh(): Promise<void> {
    const now = Date.now();
    const stale = now - this.fetchedAt > REFRESH_MS && now - this.failedAt > RETRY_MS;
    if (stale && !this.inFlight) this.inFlight = this.refresh().finally(() => (this.inFlight = null));
    if (this.fetchedAt === 0 && this.inFlight) {
      await Promise.race([this.inFlight, new Promise((r) => setTimeout(r, FIRST_WAIT_MS))]);
    }
  }

  async refresh(): Promise<void> {
    const { apiUrl, serviceKey } = this.config();
    try {
      if (!this.registered && serviceKey) await this.register(apiUrl, serviceKey);
      const res = await this.http(`${apiUrl}/api/v1/sites/${SITE_KEY}/texts`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`texts ${res.status}`);
      const data = (await res.json()) as unknown;
      if (!isSnapshot(data)) throw new Error('texts: unexpected answer');
      this.state = {
        defaultLanguage: data.defaultLanguage,
        languages: data.languages.map((l) => ({ code: l.code, name: l.name, nativeName: l.nativeName, dir: l.dir === 'rtl' ? 'rtl' : 'ltr', enabled: !!l.enabled })),
        overrides: data.overrides ?? {},
        updatedAt: data.updatedAt ?? null,
        updatedBy: data.updatedBy ?? null,
      };
      this.fetchedAt = Date.now();
    } catch {
      this.failedAt = Date.now();
    }
  }

  /** Tells the API which fields and defaults this version of the website has. Once per start. */
  private async register(apiUrl: string, serviceKey: string): Promise<void> {
    const res = await this.http(`${apiUrl}/api/v1/sites/${SITE_KEY}/texts/catalogue`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Diraco-Pay-Key': serviceKey },
      body: JSON.stringify(siteCatalogue()),
      signal: AbortSignal.timeout(8000),
    });
    // A wrong or missing key is a setup problem; keep showing texts and don't try on every refresh.
    if (res.ok || res.status === 401 || res.status === 503) this.registered = true;
  }

  getSnapshot(): SiteContentSnapshot {
    return structuredClone(this.state);
  }

  enabledLanguages(): SiteLanguage[] {
    const enabled = this.state.languages.filter((l) => l.enabled);
    return enabled.length > 0 ? enabled.map((l) => ({ ...l })) : [{ ...DEFAULT_LANGUAGES[0] }];
  }

  resolveLanguage(requested?: string | null): SiteLanguage {
    const enabled = this.enabledLanguages();
    if (requested) {
      const match = enabled.find((l) => l.code === cleanLangCode(requested));
      if (match) return match;
    }
    return enabled.find((l) => l.code === this.state.defaultLanguage) ?? enabled[0];
  }

  getDictionary(langCode: string): Record<string, string> {
    const code = cleanLangCode(langCode) || this.state.defaultLanguage;
    const enDefaults = DEFAULT_TEXTS.en ?? {};
    const enOverrides = this.state.overrides.en ?? {};
    const langDefaults = DEFAULT_TEXTS[code] ?? {};
    const langOverrides = this.state.overrides[code] ?? {};
    const merged: Record<string, string> = {};
    for (const { key } of SITE_TEXT_FIELDS) merged[key] = langOverrides[key] ?? langDefaults[key] ?? enOverrides[key] ?? enDefaults[key] ?? '';
    return merged;
  }
}

export const siteContent = new SiteContentStore(() => ({
  apiUrl: (env.DIRACO_PAY_API_URL || env.ARABICDIRACO_API_URL || 'http://localhost:5000').replace(/\/$/, ''),
  serviceKey: (env.DIRACO_PAY_API_KEY ?? '').trim(),
}));
