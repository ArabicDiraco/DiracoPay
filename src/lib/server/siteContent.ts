import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  DEFAULT_LANGUAGES,
  DEFAULT_TEXTS,
  SITE_TEXT_FIELDS,
  type SiteContentSection,
  type SiteDirection,
  type SiteLanguage
} from '$lib/siteContent';

/**
 * Persistent server-side CMS store for Diraco Pay page copy and multi-language settings.
 * Stores overrides cleanly in `.data/site-content.json` (or `SITE_CONTENT_DATA_FILE`) and
 * falls back to built-in EN/AR defaults so no string is ever missing.
 */

export const LANG_COOKIE = 'diraco_lang';

const VALID_KEYS = new Set(SITE_TEXT_FIELDS.map((f) => f.key));
const MAX_TEXT_LENGTH = 2000;

interface PersistedSiteContent {
  version: 1;
  defaultLanguage: string;
  languages: SiteLanguage[];
  /** Custom text overrides keyed by language code -> text key -> string. */
  overrides: Record<string, Record<string, string>>;
  updatedAt: string | null;
  updatedBy: string | null;
}

export class SiteContentError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'SiteContentError';
  }
}

export interface SiteContentSnapshot {
  defaultLanguage: string;
  languages: SiteLanguage[];
  overrides: Record<string, Record<string, string>>;
  updatedAt: string | null;
  updatedBy: string | null;
}

function cloneDefaultLanguages(): SiteLanguage[] {
  return DEFAULT_LANGUAGES.map((l) => ({ ...l }));
}

function cleanLangCode(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z-]/g, '').slice(0, 10);
}

export class SiteContentStore {
  private readonly filePath: string | null;
  private state: PersistedSiteContent;

  constructor(filePath: string | null) {
    this.filePath = filePath;
    this.state = this.load();
  }

  private load(): PersistedSiteContent {
    if (this.filePath && existsSync(this.filePath)) {
      try {
        const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<PersistedSiteContent>;
        if (parsed && parsed.version === 1 && Array.isArray(parsed.languages) && parsed.languages.length > 0) {
          return {
            version: 1,
            defaultLanguage: typeof parsed.defaultLanguage === 'string' ? parsed.defaultLanguage : 'en',
            languages: parsed.languages,
            overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
            updatedAt: parsed.updatedAt ?? null,
            updatedBy: parsed.updatedBy ?? null
          };
        }
      } catch {
        // Fall back to defaults if file is corrupted
      }
    }
    return {
      version: 1,
      defaultLanguage: 'en',
      languages: cloneDefaultLanguages(),
      overrides: {},
      updatedAt: null,
      updatedBy: null
    };
  }

  private save() {
    if (!this.filePath) return;
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    renameSync(tmp, this.filePath);
  }

  getSnapshot(): SiteContentSnapshot {
    return {
      defaultLanguage: this.state.defaultLanguage,
      languages: this.state.languages.map((l) => ({ ...l })),
      overrides: JSON.parse(JSON.stringify(this.state.overrides)) as Record<string, Record<string, string>>,
      updatedAt: this.state.updatedAt,
      updatedBy: this.state.updatedBy
    };
  }

  enabledLanguages(): SiteLanguage[] {
    const enabled = this.state.languages.filter((l) => l.enabled);
    return enabled.length > 0 ? enabled.map((l) => ({ ...l })) : [cloneDefaultLanguages()[0]];
  }

  resolveLanguage(requested?: string | null): SiteLanguage {
    const enabled = this.enabledLanguages();
    if (requested) {
      const code = cleanLangCode(requested);
      const match = enabled.find((l) => l.code === code);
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
    for (const field of SITE_TEXT_FIELDS) {
      const k = field.key;
      merged[k] = langOverrides[k] ?? langDefaults[k] ?? enOverrides[k] ?? enDefaults[k] ?? '';
    }
    return merged;
  }

  updateTranslations(langCode: string, entries: Record<string, string>, actor: string): SiteContentSnapshot {
    const code = cleanLangCode(langCode);
    if (!this.state.languages.some((l) => l.code === code)) {
      throw new SiteContentError(404, 'LANGUAGE_NOT_FOUND', `Language "${langCode}" does not exist.`);
    }

    const bucket = (this.state.overrides[code] ??= {});
    const defaults = DEFAULT_TEXTS[code] ?? {};

    for (const [key, rawVal] of Object.entries(entries)) {
      if (!VALID_KEYS.has(key)) continue;
      if (typeof rawVal !== 'string') continue;
      const trimmed = rawVal.trim().slice(0, MAX_TEXT_LENGTH);
      if (!trimmed || trimmed === defaults[key]) {
        delete bucket[key];
      } else {
        bucket[key] = trimmed;
      }
    }

    if (Object.keys(bucket).length === 0) {
      delete this.state.overrides[code];
    }

    this.state.updatedAt = new Date().toISOString();
    this.state.updatedBy = actor;
    this.save();
    return this.getSnapshot();
  }

  resetSection(langCode: string, section: SiteContentSection, actor: string): SiteContentSnapshot {
    const code = cleanLangCode(langCode);
    const bucket = this.state.overrides[code];
    if (bucket) {
      for (const field of SITE_TEXT_FIELDS) {
        if (field.section === section) delete bucket[field.key];
      }
      if (Object.keys(bucket).length === 0) delete this.state.overrides[code];
    }
    this.state.updatedAt = new Date().toISOString();
    this.state.updatedBy = actor;
    this.save();
    return this.getSnapshot();
  }

  addLanguage(input: { code: string; name: string; nativeName: string; dir: SiteDirection }, actor: string): SiteContentSnapshot {
    const code = cleanLangCode(input.code);
    if (code.length < 2) {
      throw new SiteContentError(400, 'INVALID_CODE', 'Language code must be at least 2 letters (e.g. nl, fr, de).');
    }
    if (this.state.languages.some((l) => l.code === code)) {
      throw new SiteContentError(409, 'LANGUAGE_EXISTS', `Language "${code}" already exists.`);
    }
    const name = input.name.trim().slice(0, 48);
    const nativeName = (input.nativeName || name).trim().slice(0, 48);
    if (!name) throw new SiteContentError(400, 'INVALID_NAME', 'Enter a language name.');
    const dir: SiteDirection = input.dir === 'rtl' ? 'rtl' : 'ltr';

    this.state.languages.push({ code, name, nativeName, dir, enabled: true });
    this.state.updatedAt = new Date().toISOString();
    this.state.updatedBy = actor;
    this.save();
    return this.getSnapshot();
  }

  toggleLanguage(langCode: string, enabled: boolean, actor: string): SiteContentSnapshot {
    const code = cleanLangCode(langCode);
    const lang = this.state.languages.find((l) => l.code === code);
    if (!lang) throw new SiteContentError(404, 'LANGUAGE_NOT_FOUND', `Language "${langCode}" does not exist.`);

    if (!enabled) {
      if (this.state.defaultLanguage === code) {
        throw new SiteContentError(400, 'DEFAULT_LANGUAGE', 'Change the default language before disabling this one.');
      }
      const otherEnabled = this.state.languages.filter((l) => l.enabled && l.code !== code);
      if (otherEnabled.length === 0) {
        throw new SiteContentError(400, 'LAST_LANGUAGE', 'At least one language must stay enabled.');
      }
    }

    lang.enabled = Boolean(enabled);
    this.state.updatedAt = new Date().toISOString();
    this.state.updatedBy = actor;
    this.save();
    return this.getSnapshot();
  }

  setDefaultLanguage(langCode: string, actor: string): SiteContentSnapshot {
    const code = cleanLangCode(langCode);
    const lang = this.state.languages.find((l) => l.code === code);
    if (!lang) throw new SiteContentError(404, 'LANGUAGE_NOT_FOUND', `Language "${langCode}" does not exist.`);
    lang.enabled = true;
    this.state.defaultLanguage = code;
    this.state.updatedAt = new Date().toISOString();
    this.state.updatedBy = actor;
    this.save();
    return this.getSnapshot();
  }
}

const defaultContentFile = resolve(process.cwd(), process.env.SITE_CONTENT_DATA_FILE?.trim() || '.data/site-content.json');
export const siteContent = new SiteContentStore(defaultContentFile);
