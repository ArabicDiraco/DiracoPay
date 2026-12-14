import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SiteContentError, SiteContentStore } from '$lib/server/siteContent';

const tempDirs: string[] = [];

function makeTempFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'diraco-site-content-'));
  tempDirs.push(dir);
  return join(dir, 'site-content.json');
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('SiteContentStore', () => {
  it('provides built-in English and Arabic dictionaries and resolves active language safely', () => {
    const store = new SiteContentStore(makeTempFile());
    expect(store.enabledLanguages().map((l) => l.code)).toEqual(['en', 'ar']);
    expect(store.resolveLanguage('ar').dir).toBe('rtl');
    expect(store.resolveLanguage('unknown').code).toBe('en');

    const en = store.getDictionary('en');
    const ar = store.getDictionary('ar');
    expect(en['home.heroTitle']).toBeTruthy();
    expect(ar['home.heroTitle']).toBeTruthy();
    expect(ar['home.heroTitle']).not.toBe(en['home.heroTitle']);
  });

  it('persists custom edits, supports adding/toggling languages, and resets sections cleanly', () => {
    const file = makeTempFile();
    const store = new SiteContentStore(file);

    store.updateTranslations('en', { 'home.heroTitle': 'Custom Headline' }, 'admin@diraco.com');
    expect(store.getDictionary('en')['home.heroTitle']).toBe('Custom Headline');

    // Reload from disk and verify persistence
    const reloaded = new SiteContentStore(file);
    expect(reloaded.getDictionary('en')['home.heroTitle']).toBe('Custom Headline');

    // Add Dutch and fall back to English for untranslated keys
    reloaded.addLanguage({ code: 'nl', name: 'Dutch', nativeName: 'Nederlands', dir: 'ltr' }, 'admin@diraco.com');
    expect(reloaded.resolveLanguage('nl').nativeName).toBe('Nederlands');
    expect(reloaded.getDictionary('nl')['home.heroTitle']).toBe('Custom Headline');

    // Cannot disable the default language
    expect(() => reloaded.toggleLanguage('en', false, 'admin@diraco.com')).toThrow(SiteContentError);

    // Can switch default to ar and then disable en
    reloaded.setDefaultLanguage('ar', 'admin@diraco.com');
    reloaded.toggleLanguage('en', false, 'admin@diraco.com');
    expect(reloaded.resolveLanguage(null).code).toBe('ar');

    // Reset section restores default
    reloaded.resetSection('en', 'home', 'admin@diraco.com');
    expect(reloaded.getDictionary('en')['home.heroTitle']).toBe('Paying DIRACO invoices made easy.');
  });
});
