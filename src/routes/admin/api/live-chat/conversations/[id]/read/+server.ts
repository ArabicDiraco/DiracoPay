import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { liveChat } from '$lib/server/liveChat';
import { adminError, requireStaff } from '$lib/server/liveChatHttp';

export const POST: RequestHandler = async ({ cookies, params }) => {
  try {
    await requireStaff(cookies);
    const conversation = liveChat.markRead(params.id, 'agent');
    return json({ conversation });
  } catch (err) {
    return adminError(err);
  }
};
