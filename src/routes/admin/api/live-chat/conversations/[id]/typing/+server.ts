import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { liveChat } from '$lib/server/liveChat';
import { adminError, readJsonBody, requireStaff } from '$lib/server/liveChatHttp';

export const POST: RequestHandler = async ({ cookies, params, request }) => {
  try {
    const staff = await requireStaff(cookies);
    const body = await readJsonBody<{ isTyping?: boolean }>(request);
    liveChat.setTyping(params.id, 'agent', staff.email, Boolean(body.isTyping));
    return json({ ok: true });
  } catch (err) {
    return adminError(err);
  }
};
