import type { RequestHandler } from './$types';
import type { ChatCustomer } from '$lib/liveChat';
import { extractBearerOrHeader, liveChat } from '$lib/server/liveChat';
import { readJsonBody, sdkError, sdkOk, sdkOptions } from '$lib/server/liveChatHttp';

/**
 * PATCH /api/v1/live-chat/conversations/{id}/customer
 * Updates customer profile, device details, APNs push token, or custom metadata.
 */
export const OPTIONS: RequestHandler = ({ request }) => sdkOptions(request);

export const PATCH: RequestHandler = async ({ params, request }) => {
  try {
    const sessionToken = extractBearerOrHeader(request, 'x-diraco-chat-session');
    const patch = await readJsonBody<Partial<ChatCustomer>>(request);
    const conversation = liveChat.updateCustomerProfile(params.id, sessionToken, patch);
    return sdkOk(request, { conversation });
  } catch (err) {
    return sdkError(request, err);
  }
};
