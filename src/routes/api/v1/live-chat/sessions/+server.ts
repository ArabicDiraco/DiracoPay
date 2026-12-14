import type { RequestHandler } from './$types';
import { extractBearerOrHeader, liveChat, type CreateSessionInput } from '$lib/server/liveChat';
import { readJsonBody, sdkError, sdkOk, sdkOptions } from '$lib/server/liveChatHttp';

/**
 * POST /api/v1/live-chat/sessions
 * Starts a new iOS/mobile live chat session or resumes an existing one.
 * Auth: `X-Diraco-Chat-Key: dlive_pk_...` (or `Authorization: Bearer dlive_pk_...`).
 */
export const OPTIONS: RequestHandler = ({ request }) => sdkOptions(request);

export const POST: RequestHandler = async ({ request }) => {
  try {
    const sdkKey = extractBearerOrHeader(request, 'x-diraco-chat-key');
    const body = await readJsonBody<CreateSessionInput>(request);
    const result = liveChat.createOrResumeSession(sdkKey, body);
    return sdkOk(request, result, result.resumed ? 200 : 201);
  } catch (err) {
    return sdkError(request, err);
  }
};
