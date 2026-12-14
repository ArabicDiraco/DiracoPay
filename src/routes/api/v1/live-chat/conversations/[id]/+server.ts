import type { RequestHandler } from './$types';
import { extractBearerOrHeader, liveChat } from '$lib/server/liveChat';
import { sdkError, sdkOk, sdkOptions } from '$lib/server/liveChatHttp';

/**
 * GET /api/v1/live-chat/conversations/{id}?after={messageId}
 * Fetches conversation metadata and messages (internal staff notes excluded).
 * Auth: `Authorization: Bearer <sessionToken>` or `X-Diraco-Chat-Session: <sessionToken>`.
 */
export const OPTIONS: RequestHandler = ({ request }) => sdkOptions(request);

export const GET: RequestHandler = async ({ params, request, url }) => {
  try {
    const sessionToken = extractBearerOrHeader(request, 'x-diraco-chat-session');
    liveChat.verifyCustomerSession(params.id, sessionToken);
    const afterId = url.searchParams.get('after') ?? undefined;
    const conversation = liveChat.getConversation(params.id);
    const messages = liveChat.getMessages(params.id, { includeInternal: false, afterId });
    return sdkOk(request, { conversation, messages });
  } catch (err) {
    return sdkError(request, err);
  }
};
