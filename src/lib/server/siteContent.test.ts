import { describe, expect, it } from 'vitest';
import { SiteContentStore, siteCatalogue } from '$lib/server/siteContent';

function api(snapshot: unknown, calls: { url: string; init?: RequestInit }[] = [], status = 200) {
  return (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (init?.method === 'PUT') return new Response('{}', { status: 200 });
    return new Response(JSON.stringify(snapshot), { status });
  }) as unknown as typeof fetch;
}

const remote = {
  siteKey: 'diraco-pay', defaultLanguage: 'en',
  languages: [{ code: 'en', name: 'English', nativeName: 'English', dir: 'ltr', enabled: true }, { code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl', enabled: true },
    { code: 'nl', name: 'Dutch', nativeName: 'Nederlands', dir: 'ltr', enabled: true }],
  overrides: { en: { 'home.heroTitle': 'Edited in the admin' } }, updatedAt: '2026-12-17T10:00:00Z', updatedBy: 'editor@diraco.com',
};

describe('SiteContentStore (texts from the ArabicDiraco API)', () => {
  it('uses the built-in English and Arabic texts before the API answers', () => {
    const store = new SiteContentStore(() => ({ apiUrl: 'http://api.test', serviceKey: '' }), api(remote));
    expect(store.enabledLanguages().map((l) => l.code)).toEqual(['en', 'ar']);
    expect(store.resolveLanguage('ar').dir).toBe('rtl');
    expect(store.resolveLanguage('unknown').code).toBe('en');
    expect(store.getDictionary('ar')['home.heroTitle']).not.toBe(store.getDictionary('en')['home.heroTitle']);
  });

  it('registers its catalogue with the service key, then shows the editors\' texts and languages', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const store = new SiteContentStore(() => ({ apiUrl: 'http://api.test', serviceKey: 'k'.repeat(40) }), api(remote, calls));
    await store.ensureFresh();
    expect(calls[0].url).toBe('http://api.test/api/v1/sites/diraco-pay/texts/catalogue');
    expect((calls[0].init?.headers as Record<string, string>)['X-Diraco-Pay-Key']).toBe('k'.repeat(40));
    const sent = JSON.parse(String(calls[0].init?.body));
    expect(sent.fields.length).toBe(siteCatalogue().fields.length);
    expect(store.getDictionary('en')['home.heroTitle']).toBe('Edited in the admin');
    expect(store.resolveLanguage('nl').code).toBe('nl');
    // A language without its own texts falls back to English, field by field.
    expect(store.getDictionary('nl')['home.heroTitle']).toBe('Edited in the admin');
    await store.ensureFresh();
    expect(calls.filter((c) => c.init?.method === 'PUT')).toHaveLength(1);
  });

  it('keeps the defaults when the API is down or answers nonsense', async () => {
    for (const fetcher of [api({ nope: true }), api(remote, [], 500), (async () => { throw new Error('offline'); }) as unknown as typeof fetch]) {
      const store = new SiteContentStore(() => ({ apiUrl: 'http://api.test', serviceKey: '' }), fetcher);
      await store.refresh();
      expect(store.enabledLanguages().map((l) => l.code)).toEqual(['en', 'ar']);
      expect(store.getDictionary('en')['home.heroTitle']).toBeTruthy();
    }
  });
});
