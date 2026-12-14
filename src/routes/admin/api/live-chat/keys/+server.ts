import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { liveChat } from '$lib/server/liveChat';
import { adminError, readJsonBody, requireStaff } from '$lib/server/liveChatHttp';

export const GET: RequestHandler = async ({ cookies }) => {
  try {
    await requireStaff(cookies);
    return json({ keys: liveChat.listKeys() });
  } catch (err) {
    return adminError(err);
  }
};

export const POST: RequestHandler = async ({ cookies, request }) => {
  try {
    const staff = await requireStaff(cookies);
    const body = await readJsonBody<{ name: string }>(request);
    const created = liveChat.createKey(body.name, staff.email);
    return json(created, { status: 201 });
  } catch (err) {
    return adminError(err);
  }
};
