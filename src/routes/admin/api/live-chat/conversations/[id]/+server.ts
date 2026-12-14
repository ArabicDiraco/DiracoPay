import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { ChatConversationStatus } from '$lib/liveChat';
import { liveChat } from '$lib/server/liveChat';
import { adminError, readJsonBody, requireStaff } from '$lib/server/liveChatHttp';

export const GET: RequestHandler = async ({ cookies, params }) => {
  try {
    await requireStaff(cookies);
    const conversation = liveChat.getConversation(params.id);
    const messages = liveChat.getMessages(params.id, { includeInternal: true });
    return json({ conversation, messages });
  } catch (err) {
    return adminError(err);
  }
};

export const PATCH: RequestHandler = async ({ cookies, params, request }) => {
  try {
    const staff = await requireStaff(cookies);
    const body = await readJsonBody<{ status?: ChatConversationStatus; assignedAgent?: string | null; subject?: string }>(request);
    const conversation = liveChat.updateConversation(params.id, body, staff.email);
    return json({ conversation });
  } catch (err) {
    return adminError(err);
  }
};
