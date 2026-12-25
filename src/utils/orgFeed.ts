import { gql } from "@apollo/client"
import { print } from "graphql"
import { apollo } from "apollo"
import { GET_ALL } from "apollo/queries/generalQuery"

/** Every organisation on the platform (public query), only the fields the feed dropdown needs. */
export const ALL_ORGS_FOR_FEED = gql`
	query getOrganzations {
		getOrganzations {
			_id
			name
			image
			category
		}
	}
`

/**
 * Owner rule: only organisations registered as an NGO or as law ("Human Rights Lawyer") appear in the
 * feed dropdown and get an organisation feed. Older records use "LEGAL" for law, so it counts too.
 */
const ALLOWED = ["ngo", "law", "legal"]
export function isNgoOrLaw(org: any): boolean {
	const cats: any[] = Array.isArray(org?.category) ? org.category : org?.category ? [org.category] : []
	return cats.some((c) => typeof c === "string" && ALLOWED.includes(c.trim().toLowerCase()))
}

export async function loadFeedOrgs(): Promise<any[]> {
	const { data } = await apollo.query({ query: ALL_ORGS_FOR_FEED, fetchPolicy: "network-only" })
	return (data?.getOrganzations || [])
		.filter((o: any) => o && o._id && isNgoOrLaw(o))
		.sort((a: any, b: any) => String(a.name || "").localeCompare(String(b.name || "")))
}

/**
 * One profile's posts, petitions, events, victories and adverts (`profileContents`), with the same
 * fields as the timeline. The server applies the visibility rules: the organisation must be an
 * NGO / law organisation and be in the viewer's country or followed by the viewer; otherwise
 * every list comes back empty. (The per-author "my*" queries only work for the profile's own
 * operators, so they are not used here.)
 */
export const PROFILE_CONTENTS = gql(
	print(GET_ALL).replace(
		/mutation timeline\([^)]*\)\s*\{\s*timeline\([^)]*\)/,
		"query profileContents($profileId: ID!) {\n  profileContents(profileId: $profileId)",
	),
)

const FEED_KEYS = ["posts", "petitions", "events", "victories", "adverts", "updates"]

/** Flatten a General payload into one newest-first list. */
export function flattenGeneral(general: any): any[] {
	if (!general) return []
	return FEED_KEYS.flatMap((k) => (Array.isArray(general[k]) ? general[k] : []))
		.filter(Boolean)
		.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

/** An organisation's own content as visible to the signed-in viewer, newest first. */
export async function loadOrgFeed(orgId: string): Promise<any[]> {
	try {
		const { data } = await apollo.query({
			query: PROFILE_CONTENTS,
			variables: { profileId: orgId },
			fetchPolicy: "network-only",
		})
		return flattenGeneral(data?.profileContents)
	} catch {
		return []
	}
}
