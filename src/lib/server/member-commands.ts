/**
 * The commands one signed-in member can run, for their own view of `/guide`.
 *
 * SpaceBot works it out from their roles (`GET /api/v1/members/:id/commands`,
 * scopes `members:read` and `commands:read`), the same way `/help` does. As in
 * `member-profile.ts`, the id comes from `oauth_accounts` for the session and
 * never from the request. Any failure answers null, and the page shows the
 * list everyone sees.
 */

import type { DirectoryCommand } from './guild-directory';

const REQUEST_TIMEOUT_MS = 4000;

/** What SpaceBot says about this member, or null when it could not be asked. */
export async function fetchMemberAnswer(
	config: { apiUrl?: string; apiKey?: string },
	discordUserId: string,
	fetcher: typeof fetch = fetch
): Promise<Record<string, unknown> | null> {
	const { apiUrl, apiKey } = config;
	if (!apiUrl || !apiKey || !/^\d{5,32}$/.test(discordUserId)) return null;
	try {
		const res = await fetcher(
			`${apiUrl.replace(/\/$/, '')}/api/v1/members/${discordUserId}/commands`,
			{
				headers: { Authorization: `Bearer ${apiKey}`, accept: 'application/json' },
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
			}
		);
		if (!res.ok) return null;
		return (await res.json()) as Record<string, unknown> | null;
	} catch {
		return null;
	}
}

export async function fetchMemberCommands(
	config: { apiUrl?: string; apiKey?: string },
	discordUserId: string,
	fetcher: typeof fetch = fetch
): Promise<unknown[] | null> {
	const body = await fetchMemberAnswer(config, discordUserId, fetcher);
	return body?.member === true && Array.isArray(body.commands) ? body.commands : null;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * The member's list, using the public entry where there is one (it names the
 * options). A public command they cannot run drops out.
 */
export function memberCommandList(
	everyone: DirectoryCommand[],
	mine: unknown[]
): DirectoryCommand[] {
	const known = new Map(everyone.map((command) => [command.name, command]));
	return mine.flatMap((raw): DirectoryCommand[] => {
		const row = (raw ?? {}) as Record<string, unknown>;
		const name = text(row.name);
		if (!name) return [];
		const shared = known.get(name);
		if (shared) return [shared];
		const subcommands = Array.isArray(row.subcommands) ? row.subcommands : [];
		return [
			{
				name,
				description: text(row.description),
				builtIn: row.source === 'built-in',
				options: subcommands.map(text).filter(Boolean)
			}
		];
	});
}
