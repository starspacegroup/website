import { json } from '@sveltejs/kit';
import { SHOP, firstSpaceLook } from '$lib/merch';
import { cached } from '$lib/server/read-cache';
import type { RequestHandler } from './$types';

const A_DAY = 86_400;

/**
 * GET /api/merch → { code }: one unsold *space hoodie design, or null.
 * The shop is asked about once a day, and a failed read is never kept.
 */
export const GET: RequestHandler = async ({ fetch }) => {
	let code: string | null = null;
	try {
		code = await cached(
			'merch:hoodie',
			async () => {
				const res = await fetch(`${SHOP}/space-random/__data.json`, {
					signal: AbortSignal.timeout(4000)
				});
				const found = res.ok ? firstSpaceLook(await res.json()) : null;
				if (!found) throw new Error('no unsold design read from the shop');
				return found;
			},
			A_DAY
		);
	} catch {
		// The shop being away only costs the picture.
	}
	return json({ code }, { headers: { 'cache-control': 'no-store' } });
};
