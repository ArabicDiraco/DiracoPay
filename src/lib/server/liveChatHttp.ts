import { json, type Cookies } from '@sveltejs/kit';
import { chatCorsHeaders, LiveChatError } from '$lib/server/liveChat';
import { staffToken } from '$lib/server/staff';

export function sdkOk(request: Request, body: unknown, status = 200): Response {
  return json(body, { status, headers: chatCorsHeaders(request) });
}

export function sdkOptions(request: Request): Response {
  return new Response(null, { status: 204, headers: chatCorsHeaders(request) });
}

export function sdkError(request: Request, err: unknown): Response {
  if (err instanceof LiveChatError) {
    return json({ error: err.code, message: err.message }, { status: err.status, headers: chatCorsHeaders(request) });
  }
  return json({ error: 'INTERNAL_ERROR', message: 'Something went wrong.' }, { status: 500, headers: chatCorsHeaders(request) });
}

export async function readJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new LiveChatError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }
}

export async function requireStaff(cookies: Cookies): Promise<{ token: string; email: string; mode: 'diro' | 'local' }> {
  const staff = await staffToken(cookies);
  if (!staff) throw new LiveChatError(401, 'STAFF_REQUIRED', 'Staff sign-in required.');
  return staff;
}

export function adminError(err: unknown): Response {
  if (err instanceof LiveChatError) {
    return json({ error: err.code, message: err.message }, { status: err.status });
  }
  return json({ error: 'INTERNAL_ERROR', message: 'Something went wrong.' }, { status: 500 });
}
