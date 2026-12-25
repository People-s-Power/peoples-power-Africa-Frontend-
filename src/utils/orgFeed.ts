import { gql } from "@apollo/client"
import { apollo } from "apollo"
import { MY_ADVERTS } from "apollo/queries/advertsQuery"
import { MY_EVENT } from "apollo/queries/eventQuery"
import { MY_PETITION } from "apollo/queries/petitionQuery"
import { GET_USER_POSTS } from "apollo/queries/postQuery"
import { MY_VICTORIES } from "apollo/queries/victories"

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

/** An organisation's own posts, petitions, events, victories and adverts (same queries as its page), newest first. */
export async function loadOrgFeed(orgId: string): Promise<any[]> {
	const run = (query: any, key: string) =>
		apollo
			.query({ query, variables: { authorId: orgId }, fetchPolicy: "network-only" })
			.then(({ data }) => (data?.[key] || []) as any[])
			.catch(() => [] as any[])
	const parts = await Promise.all([
		run(GET_USER_POSTS, "myPosts"),
		run(MY_PETITION, "myPetition"),
		run(MY_EVENT, "authorEvents"),
		run(MY_VICTORIES, "myVictories"),
		run(MY_ADVERTS, "myAdverts"),
	])
	return parts
		.flat()
		.filter(Boolean)
		.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}
