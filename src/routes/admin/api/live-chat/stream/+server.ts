import type { RequestHandler } from './$types';
import { createSseResponse, liveChat } from '$lib/server/liveChat';
import { adminError, requireStaff } from '$lib/server/liveChatHttp';

export const GET: RequestHandler = async ({ cookies, request }) => {
  try {
    await requireStaff(cookies);
    return createSseResponse((push) => liveChat.subscribeAdmin(push), request.signal);
  } catch (err) {
    return adminError(err);
  }
};
