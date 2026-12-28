import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { PASSENGER_ROLE_ID, serverStanding, standingFrom } from '../../src/lib/server/submit-gate';

const roleId = fc.oneof(fc.constant(PASSENGER_ROLE_ID), fc.stringMatching(/^[1-9]\d{5,17}$/));
const answer = fc.record(
	{
		member: fc.oneof(fc.boolean(), fc.constant('true')),
		role_ids: fc.oneof(fc.array(roleId), fc.constant(PASSENGER_ROLE_ID))
	},
	{ requiredKeys: [] }
);

describe('who may submit a project', () => {
	it('opens exactly for a member who holds Passenger', () => {
		fc.assert(
			fc.property(fc.option(answer), (a) => {
				const holds = Array.isArray(a?.role_ids) && a.role_ids.includes(PASSENGER_ROLE_ID);
				expect(standingFrom(a) === 'member').toBe(a?.member === true && holds);
			})
		);
	});

	it('tells "could not check" from "lacks the role"', () => {
		expect(standingFrom({ member: true })).toBe('unavailable');
		expect(standingFrom({ member: true, role_ids: [] })).toBe('no-role');
		expect(standingFrom({ member: false, role_ids: [] })).toBe('not-member');
	});

	it('is unavailable when SpaceBot refuses or the id is not one', async () => {
		const config = { apiUrl: 'https://bot.test', apiKey: 'sb_live_x' };
		const ok = vi.fn(
			async () => new Response(JSON.stringify({ member: true, role_ids: [PASSENGER_ROLE_ID] }))
		);
		expect(await serverStanding(config, '123456', ok as never)).toBe('member');
		expect(await serverStanding(config, '../stats', ok as never)).toBe('unavailable');
		const refused = vi.fn(async () => new Response('{}', { status: 403 }));
		expect(await serverStanding(config, '123456', refused as never)).toBe('unavailable');
	});
});
