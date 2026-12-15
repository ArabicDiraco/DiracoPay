import type { PageServerLoad } from './$types';
import { hub, securityState } from '$lib/server/gateway';
import { BROWSER_SCOPES } from '$lib/server/gateway/hub';

/** Security Center: the phone gateway, this person's browser sessions with their permissions, and security events. */
export const load: PageServerLoad = async ({ locals }) => {
  const user = locals.user!;
  const overview = hub.overview(user.id, locals.gateway?.pairingId ?? null);
  const security = await securityState({ id: user.id, email: user.email }).catch(() => null);
  return { overview, security, scopes: [...BROWSER_SCOPES] };
};
