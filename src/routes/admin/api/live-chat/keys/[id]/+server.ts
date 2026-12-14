import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { liveChat } from '$lib/server/liveChat';
import { adminError, requireStaff } from '$lib/server/liveChatHttp';

export const DELETE: RequestHandler = async ({ cookies, params }) => {
  try {
    await requireStaff(cookies);
    const key = liveChat.revokeKey(params.id);
    return json({ key });
  } catch (err) {
    return adminError(err);
  }
};
