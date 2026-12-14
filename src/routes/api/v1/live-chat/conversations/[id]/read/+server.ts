import type { RequestHandler } from './$types';
import { extractBearerOrHeader, liveChat } from '$lib/server/liveChat';
import { sdkError, sdkOk, sdkOptions } from '$lib/server/liveChatHttp';

/**
 * POST /api/v1/live-chat/conversations/{id}/read
 * Marks agent messages as read by the customer.
 */
export const OPTIONS: RequestHandler = ({ request }) => sdkOptions(request);

export const POST: RequestHandler = async ({ params, request }) => {
  try {
    const sessionToken = extractBearerOrHeader(request, 'x-diraco-chat-session');
    liveChat.verifyCustomerSession(params.id, sessionToken);
    const conversation = liveChat.markRead(params.id, 'customer');
    return sdkOk(request, { conversation });
  } catch (err) {
    return sdkError(request, err);
  }
};
