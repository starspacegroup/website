/**
 * Who may put a project forward: a server member who holds Passenger.
 *
 * SpaceBot reads the roles from Discord (`role_ids` on
 * `GET /api/v1/members/:id/commands`). As in `member-profile.ts`, the id comes
 * from `oauth_accounts` for the session and never from the request. No answer,
 * or an answer without roles, is "could not check", and the form stays closed.
 */

import { fetchMemberAnswer } from './member-commands';

/** The *Space "Passenger" role. An id, so a rename or a namesake changes nothing. */
export const PASSENGER_ROLE_ID = '1080083207938117732';

export type ServerStanding = 'unavailable' | 'not-member' | 'no-role' | 'member';

export function standingFrom(answer: Record<string, unknown> | null): ServerStanding {
	if (!answer) return 'unavailable';
	if (answer.member === false) return 'not-member';
	if (answer.member !== true || !Array.isArray(answer.role_ids)) return 'unavailable';
	return answer.role_ids.includes(PASSENGER_ROLE_ID) ? 'member' : 'no-role';
}

export async function serverStanding(
	config: { apiUrl?: string; apiKey?: string },
	discordUserId: string,
	fetcher: typeof fetch = fetch
): Promise<ServerStanding> {
	return standingFrom(await fetchMemberAnswer(config, discordUserId, fetcher));
}
