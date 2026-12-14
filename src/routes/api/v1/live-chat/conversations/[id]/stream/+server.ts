import type { RequestHandler } from './$types';
import { chatCorsHeaders, createSseResponse, extractBearerOrHeader, liveChat } from '$lib/server/liveChat';
import { sdkError, sdkOptions } from '$lib/server/liveChatHttp';

/**
 * GET /api/v1/live-chat/conversations/{id}/stream
 * Real-time Server-Sent Events (SSE) stream for the iOS SDK.
 * Auth: `Authorization: Bearer <sessionToken>` or `X-Diraco-Chat-Session: <sessionToken>`
 * (or `?session=<sessionToken>` for browser EventSource fallback).
 */
export const OPTIONS: RequestHandler = ({ request }) => sdkOptions(request);

export const GET: RequestHandler = async ({ params, request, url }) => {
  try {
    const sessionToken = extractBearerOrHeader(request, 'x-diraco-chat-session') ?? url.searchParams.get('session');
    liveChat.verifyCustomerSession(params.id, sessionToken);
    return createSseResponse(
      (push) => liveChat.subscribeConversation(params.id, push),
      request.signal,
      chatCorsHeaders(request)
    );
  } catch (err) {
    return sdkError(request, err);
  }
};
