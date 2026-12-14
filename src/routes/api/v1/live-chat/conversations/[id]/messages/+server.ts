import type { RequestHandler } from './$types';
import { extractBearerOrHeader, liveChat, type CustomerMessageInput } from '$lib/server/liveChat';
import { readJsonBody, sdkError, sdkOk, sdkOptions } from '$lib/server/liveChatHttp';

/**
 * POST /api/v1/live-chat/conversations/{id}/messages
 * Sends a customer message. Deduplicates retries using `clientMessageId`.
 */
export const OPTIONS: RequestHandler = ({ request }) => sdkOptions(request);

export const POST: RequestHandler = async ({ params, request }) => {
  try {
    const sessionToken = extractBearerOrHeader(request, 'x-diraco-chat-session');
    const body = await readJsonBody<CustomerMessageInput>(request);
    const result = liveChat.sendCustomerMessage(params.id, sessionToken, body);
    return sdkOk(request, result, 201);
  } catch (err) {
    return sdkError(request, err);
  }
};
