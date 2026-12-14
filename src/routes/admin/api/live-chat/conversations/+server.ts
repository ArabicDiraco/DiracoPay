import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { liveChat } from '$lib/server/liveChat';
import { adminError, requireStaff } from '$lib/server/liveChatHttp';

export const GET: RequestHandler = async ({ cookies, url }) => {
  try {
    await requireStaff(cookies);
    const status = url.searchParams.get('status') ?? undefined;
    const search = url.searchParams.get('q') ?? undefined;
    return json({
      ...liveChat.listConversations({ status, search }),
      keys: liveChat.listKeys()
    });
  } catch (err) {
    return adminError(err);
  }
};
