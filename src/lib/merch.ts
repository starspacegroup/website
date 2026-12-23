/**
 * The *space hoodies are one of one: the davis9001.com shop draws a set of
 * designs ahead and drops each one once somebody buys it. This reads an unsold
 * one out of the shop's own page data, which is already filtered and shuffled.
 */
export const SHOP = 'https://davis9001.com/shop';

export const hoodieLink = (code?: string) => `${SHOP}/space-random${code ? `?design=${code}` : ''}`;

export const hoodieImage = (code: string) => `${SHOP}/unique/looks/${code}.webp`;

/**
 * The first unsold *space design in a SvelteKit `__data.json` body, or null.
 * That format is flat: `spaceLooks` holds the index of a list of indices.
 */
export function firstSpaceLook(body: unknown): string | null {
	const nodes = (body as { nodes?: unknown } | null)?.nodes;
	if (!Array.isArray(nodes)) return null;
	for (const node of nodes) {
		const data: unknown = node?.data;
		if (!Array.isArray(data)) continue;
		const at = data[0]?.spaceLooks;
		const list: unknown = typeof at === 'number' ? data[at] : undefined;
		if (!Array.isArray(list)) continue;
		const code: unknown = data[list[0]];
		if (typeof code === 'string' && /^[0-9A-Z]+$/.test(code)) return code;
	}
	return null;
}

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * The same design on a black or a white hoodie. As in the shop, the ground is
 * the low bit of the code's eighth character.
 */
export function onGround(code: string, ground: 'dark' | 'light'): string {
	const i = ALPHABET.indexOf(code[7]);
	if (i < 0) return code;
	const at = ground === 'light' ? i | 1 : i & ~1;
	return code.slice(0, 7) + ALPHABET[at] + code.slice(8);
}
