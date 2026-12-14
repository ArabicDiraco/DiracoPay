import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { liveChat } from '$lib/server/liveChat';
import { adminError, readJsonBody, requireStaff } from '$lib/server/liveChatHttp';

export const POST: RequestHandler = async ({ cookies, params, request }) => {
  try {
    const staff = await requireStaff(cookies);
    const body = await readJsonBody<{ body: string; internal?: boolean; clientMessageId?: string }>(request);
    const result = liveChat.sendAgentMessage(params.id, {
      body: body.body,
      agentName: staff.email,
      internal: body.internal,
      clientMessageId: body.clientMessageId
    });
    return json(result, { status: 201 });
  } catch (err) {
    return adminError(err);
  }
};
