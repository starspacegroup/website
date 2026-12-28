import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { fetchMemberCommands, memberCommandList } from '../../src/lib/server/member-commands';

const name = fc.constantFrom('ping', 'help', 'purge', 'spam', 'room');
const command = name.map((n) => ({ name: n, description: n, builtIn: true, options: [] }));
const everyone = fc.uniqueArray(command, { selector: (c) => c.name });
const mine = fc.uniqueArray(name).map((names) => names.map((n) => ({ name: n, source: 'server' })));

const config = { apiUrl: 'https://bot.test/', apiKey: 'sb_live_x' };
const reply = (body: unknown, status = 200) =>
	vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('memberCommandList', () => {
	it('lists exactly what the member can run, marking what not everyone has', () => {
		fc.assert(
			fc.property(everyone, mine, (all, own) => {
				const list = memberCommandList(all, own);
				const open = new Set(all.map((c) => c.name));
				expect(list.map((c) => c.name)).toEqual(own.map((c) => c.name));
				for (const c of list) expect(!!c.restricted).toBe(!open.has(c.name));
			})
		);
	});
});

describe('fetchMemberCommands', () => {
	it('asks about that one account', async () => {
		const fetcher = reply({ member: true, commands: [] });
		expect(await fetchMemberCommands(config, '123456', fetcher as never)).toEqual([]);
		expect((fetcher.mock.calls[0] as unknown[])[0]).toBe(
			'https://bot.test/api/v1/members/123456/commands'
		);
	});

	it('answers null for a non-member, a refusal, or a bad id', async () => {
		const no = async (body: unknown, status?: number, id = '123456') =>
			expect(await fetchMemberCommands(config, id, reply(body, status) as never)).toBeNull();
		await no({ member: false, commands: [] });
		await no({ error: 'scope' }, 403);
		await no({ member: true, commands: [] }, 200, '../stats');
	});
});
