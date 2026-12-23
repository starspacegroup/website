import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { firstSpaceLook, hoodieLink } from '../../src/lib/merch';

const code = fc.stringMatching(/^[0-9A-Z]{1,40}$/);

describe('firstSpaceLook', () => {
	it('returns the first design of the unsold list', () => {
		fc.assert(
			fc.property(fc.array(code, { minLength: 1 }), (codes) => {
				const data = [{ spaceLooks: 1 }, codes.map((_, i) => i + 2), ...codes];
				expect(firstSpaceLook({ nodes: [null, { data }] })).toBe(codes[0]);
			})
		);
	});

	it('never throws, and only ever returns a well-formed code or null', () => {
		fc.assert(
			fc.property(fc.anything(), (body) => {
				const found = firstSpaceLook(body);
				expect(found === null || /^[0-9A-Z]+$/.test(found)).toBe(true);
			})
		);
	});

	it('links to the shop page when there is no design', () => {
		expect(hoodieLink()).toBe('https://davis9001.com/shop/space-random');
	});
});
