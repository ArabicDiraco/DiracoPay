import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';

/**
 * Live Chat for the apps (sdk/ios/DiracoLiveChat) and websites, kept at this address so existing apps keep working.
 * The chats themselves live in the ArabicDiraco API (/api/v1/live-chat) and staff answer them in the ArabicDiraco admin;
 * this route only passes requests and the live stream through. Keys and sessions are checked by the API.
 */
const FORWARD_HEADERS = ['content-type', 'authorization', 'x-diraco-chat-key', 'x-diraco-chat-session', 'accept', 'last-event-id'];
const PATH = /^[A-Za-z0-9_\-/]{1,200}$/;

function cors(request: Request): Record<string, string> {
  return {
    'access-control-allow-origin': request.headers.get('origin') || '*',
    'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
    'access-control-allow-headers': 'Content-Type, Authorization, X-Diraco-Chat-Key, X-Diraco-Chat-Session',
    'access-control-max-age': '86400',
    vary: 'Origin',
  };
}

function apiUrl(): string {
  return (env.DIRACO_PAY_API_URL || env.ARABICDIRACO_API_URL || 'http://localhost:5000').replace(/\/$/, '');
}

const pass: RequestHandler = async ({ params, request, url }) => {
  if (!PATH.test(params.path) || params.path.includes('..')) {
    return new Response(JSON.stringify({ error: 'NOT_FOUND', message: 'Not found.' }), { status: 404, headers: { 'content-type': 'application/json', ...cors(request) } });
  }
  const headers = new Headers();
  for (const h of FORWARD_HEADERS) {
    const v = request.headers.get(h);
    if (v) headers.set(h, v);
  }
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) headers.set('x-forwarded-for', forwardedFor);

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  let upstream: Response;
  try {
    upstream = await fetch(`${apiUrl()}/api/v1/live-chat/${params.path}${url.search}`, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      signal: request.signal,
    });
  } catch {
    return new Response(JSON.stringify({ error: 'CHAT_UNAVAILABLE', message: 'Live chat is not reachable right now. Try again in a moment.' }), {
      status: 503, headers: { 'content-type': 'application/json', ...cors(request) },
    });
  }

  const out = new Headers(cors(request));
  for (const h of ['content-type', 'cache-control', 'retry-after']) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  if (out.get('content-type')?.startsWith('text/event-stream')) {
    out.set('cache-control', 'no-cache, no-transform');
    out.set('x-accel-buffering', 'no');
  }
  return new Response(upstream.body, { status: upstream.status, headers: out });
};

export const OPTIONS: RequestHandler = ({ request }) => new Response(null, { status: 204, headers: cors(request) });
export const GET = pass;
export const POST = pass;
export const PATCH = pass;
