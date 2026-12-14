import type { LayoutServerLoad } from './$types';
import { TEST_MODE } from '$lib/server/store';
import { accountUrl } from '$lib/server/centralAuth';
import { siteContent } from '$lib/server/siteContent';

export const load: LayoutServerLoad = async ({ locals }) => ({
  testMode: TEST_MODE,
  user: locals.user,
  accountUrl: accountUrl(),
  lang: locals.lang,
  languages: siteContent.enabledLanguages(),
  t: siteContent.getDictionary(locals.lang.code)
});
