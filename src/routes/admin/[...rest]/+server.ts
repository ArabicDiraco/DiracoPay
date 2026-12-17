import { redirect } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';

/**
 * Diraco Pay is managed in the ArabicDiraco admin (DIRO operations, Live Chat, website texts), not on this website.
 * Old /admin links go there.
 */
const target = () => `${(env.ADMIN_URL || 'https://admin.arabicdiraco.com').replace(/\/$/, '')}/diraco-pay`;

export const GET: RequestHandler = () => redirect(308, target());
export const POST: RequestHandler = () => redirect(308, target());
