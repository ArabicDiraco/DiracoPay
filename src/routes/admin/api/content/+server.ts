import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { SiteContentSection, SiteDirection } from '$lib/siteContent';
import { readJsonBody, requireStaff } from '$lib/server/liveChatHttp';
import { LiveChatError } from '$lib/server/liveChat';
import { siteContent, SiteContentError } from '$lib/server/siteContent';

function handleError(err: unknown): Response {
  if (err instanceof SiteContentError || err instanceof LiveChatError) {
    return json({ error: err.code, message: err.message }, { status: err.status });
  }
  return json({ error: 'INTERNAL_ERROR', message: 'Something went wrong.' }, { status: 500 });
}

export const GET: RequestHandler = async ({ cookies }) => {
  try {
    await requireStaff(cookies);
    const snapshot = siteContent.getSnapshot();
    const dictionaries: Record<string, Record<string, string>> = {};
    for (const lang of snapshot.languages) {
      dictionaries[lang.code] = siteContent.getDictionary(lang.code);
    }
    return json({ snapshot, dictionaries });
  } catch (err) {
    return handleError(err);
  }
};

export const PUT: RequestHandler = async ({ cookies, request }) => {
  try {
    const staff = await requireStaff(cookies);
    const body = await readJsonBody<{ lang: string; entries: Record<string, string> }>(request);
    const snapshot = siteContent.updateTranslations(body.lang, body.entries ?? {}, staff.email);
    const dictionaries: Record<string, Record<string, string>> = {};
    for (const lang of snapshot.languages) {
      dictionaries[lang.code] = siteContent.getDictionary(lang.code);
    }
    return json({ snapshot, dictionaries });
  } catch (err) {
    return handleError(err);
  }
};

type ContentActionBody =
  | { action: 'addLanguage'; code: string; name: string; nativeName: string; dir: SiteDirection }
  | { action: 'toggleLanguage'; code: string; enabled: boolean }
  | { action: 'setDefaultLanguage'; code: string }
  | { action: 'resetSection'; lang: string; section: SiteContentSection };

export const POST: RequestHandler = async ({ cookies, request }) => {
  try {
    const staff = await requireStaff(cookies);
    const body = await readJsonBody<ContentActionBody>(request);
    let snapshot;

    switch (body.action) {
      case 'addLanguage':
        snapshot = siteContent.addLanguage(
          { code: body.code, name: body.name, nativeName: body.nativeName, dir: body.dir },
          staff.email
        );
        break;
      case 'toggleLanguage':
        snapshot = siteContent.toggleLanguage(body.code, body.enabled, staff.email);
        break;
      case 'setDefaultLanguage':
        snapshot = siteContent.setDefaultLanguage(body.code, staff.email);
        break;
      case 'resetSection':
        snapshot = siteContent.resetSection(body.lang, body.section, staff.email);
        break;
      default:
        throw new SiteContentError(400, 'UNKNOWN_ACTION', 'Unknown content action.');
    }

    const dictionaries: Record<string, Record<string, string>> = {};
    for (const lang of snapshot.languages) {
      dictionaries[lang.code] = siteContent.getDictionary(lang.code);
    }
    return json({ snapshot, dictionaries });
  } catch (err) {
    return handleError(err);
  }
};
