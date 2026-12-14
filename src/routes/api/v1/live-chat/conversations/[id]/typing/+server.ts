import type { RequestHandler } from './$types';
import { extractBearerOrHeader, liveChat } from '$lib/server/liveChat';
import { readJsonBody, sdkError, sdkOk, sdkOptions } from '$lib/server/liveChatHttp';

/**
 * POST /api/v1/live-chat/conversations/{id}/typing
 * Notifies staff that the iOS customer is typing.
 */
export const OPTIONS: RequestHandler = ({ request }) => sdkOptions(request);

export const POST: RequestHandler = async ({ params, request }) => {
  try {
    const sessionToken = extractBearerOrHeader(request, 'x-diraco-chat-session');
    const conv = liveChat.verifyCustomerSession(params.id, sessionToken);
    const body = await readJsonBody<{ isTyping?: boolean }>(request);
    liveChat.setTyping(params.id, 'customer', conv.customer.name, Boolean(body.isTyping));
    return sdkOk(request, { ok: true });
  } catch (err) {
    return sdkError(request, err);
  }
};
