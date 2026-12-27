/**
 * What can actually be done to a piece of published content, and how to do it.
 *
 * The row actions menu asks this module two kinds of question:
 *
 *   1. "What may I offer for this row?"  — `capabilitiesFor`
 *   2. "Do it."                          — `deleteContent`, `setContentPaused`
 *
 * Keeping both in one place is what stops the menu from offering an action the
 * backend cannot honour. The five content types share a table but not a schema:
 * each has its own delete mutation with its own argument name, only petitions have
 * a promotable slug, and only petitions and posts have a status that any read path
 * actually respects. A menu that ignored those differences would show buttons that
 * silently do nothing — which is what the previous Promote button did.
 */

import { apollo } from "apollo"

import {
	DELETE_ADVERT_CONTENT,
	DELETE_EVENT,
	DELETE_PETITION,
	DELETE_POST_CONTENT,
	DELETE_VICTORY_CONTENT,
	SET_PETITION_STATUS,
	SET_POST_STATUS,
} from "apollo/queries/contentActions"

export type ContentKind = "Petition" | "Post" | "Event" | "Advert" | "Victory"

export const CONTENT_KINDS: ContentKind[] = ["Petition", "Post", "Event", "Advert", "Victory"]

/** The shape the actions need. Anything wider is the table's business, not ours. */
export interface ActionableContent {
	__typename?: string
	_id?: string | null
	slug?: string | null
	status?: string | null
	/** The owning profile — a user or an organisation. Needed to act as the right one. */
	author?: { _id?: string | null; id?: string | null } | null
	authorId?: string | null
}

export const PAUSED = "Paused"
export const ACTIVE = "Active"

export const kindOfContent = (camp: ActionableContent | null | undefined): ContentKind | null => {
	const typename = camp?.__typename
	return CONTENT_KINDS.includes(typename as ContentKind) ? (typename as ContentKind) : null
}

/**
 * Pausing hides content from public listings. That only means anything where a
 * read path filters on status:
 *
 *   - Petitions: `findAllActive`, `findAllActiveOtherRegions` and the promoted
 *     feed all select `status: Active`, so a paused petition drops out of public
 *     listings and the author still sees it on their dashboard.
 *   - Posts: the six public read paths share one `PUBLICLY_VISIBLE_STATUS` filter
 *     that excludes `Paused`, while the author's own list does not.
 *
 * Events, adverts and victories carry a `status` column in Mongo that no read path
 * consults, so setting it would change nothing a visitor could see. Offering
 * "Pause" there would be a button that lies. Wiring it up means deciding what a
 * paused advert does to its billed duration, and whether paused events notify the
 * people who marked themselves interested — product questions, not plumbing.
 */
export const canPauseKind = (kind: ContentKind | null): boolean => kind === "Petition" || kind === "Post"

export const isPaused = (camp: ActionableContent | null | undefined): boolean => camp?.status === PAUSED

/** Only petitions have a slug, and `/promote` resolves a slug rather than an id. */
export const canPromote = (camp: ActionableContent | null | undefined): boolean =>
	kindOfContent(camp) === "Petition" && Boolean(camp?.slug)

/**
 * Every type has a working update path, so editing is offered on all five. Each one
 * reuses the same modal that created the item, which is what keeps the edit form and
 * the create form from drifting apart.
 *
 * The catch is that all five update paths are full replacements, not patches: they
 * resend every field and overwrite whatever they were not given. So a row can only
 * be edited safely if the query that fetched it selected everything the modal
 * resends — otherwise saving a retitled event blanks its meeting link, and saving a
 * post drops its hashtags. The `MY_*` queries were widened to cover this; see
 * `apollo/queries/` for which fields exist for that reason alone.
 */
export const canEditKind = (kind: ContentKind | null): boolean => kind !== null

export interface ContentCapabilities {
	kind: ContentKind | null
	canPause: boolean
	canDelete: boolean
	canEdit: boolean
	isPaused: boolean
}

export const capabilitiesFor = (camp: ActionableContent | null | undefined): ContentCapabilities => {
	const kind = kindOfContent(camp)
	return {
		kind,
		// Every type has a working delete mutation, but only once we know which type
		// it is — there is no generic fallback that could guess the argument name.
		canDelete: Boolean(kind && camp?._id),
		canPause: canPauseKind(kind) && Boolean(camp?._id),
		canEdit: canEditKind(kind) && Boolean(camp?._id),
		isPaused: isPaused(camp),
	}
}

// ─── Media ─────────────────────────────────────────────────────────────────

export interface MediaAsset {
	url: string
	type: string
}

/**
 * The media a create/edit modal should start from.
 *
 * Content carries media twice: `asset` is the current `[{ url, type }]` shape, and
 * `image` is a legacy `[String]` of bare URLs still populated for older rows. Every
 * update mutation takes `[AssetInput!]`, and three of the edit modals seeded their
 * preview state from `image` — so a list of strings was sent where objects were
 * required, the mutation failed validation, and the media was dropped. Reading
 * `asset` first and lifting stray strings into objects makes both generations of
 * stored media round-trip through an edit unchanged.
 */
export const mediaAssetsOf = (camp: any): MediaAsset[] => {
	const raw = Array.isArray(camp?.asset) && camp.asset.length ? camp.asset : camp?.image
	if (!Array.isArray(raw)) return []

	return raw
		.map((item: any) => {
			if (typeof item === "string") {
				// Only the extension is available for a bare URL. Videos are the exception
				// worth detecting; everything else renders fine as an image.
				return { url: item, type: /\.(mp4|mov|webm|m4v)(\?|$)/i.test(item) ? "video" : "image" }
			}
			if (item?.url) return { url: String(item.url), type: String(item.type || "image") }
			return null
		})
		.filter(Boolean) as MediaAsset[]
}

// ─── Acting context ────────────────────────────────────────────────────────

/**
 * Tells the API which profile the caller is acting as.
 *
 * This is not optional decoration — without it these actions fail on every piece of
 * organisation content, which is most of what this dashboard shows.
 *
 * The server resolves the acting profile from the request and checks ownership
 * against *that*, never against an id the client supplies as an argument. With no
 * hint, it falls back to the signed-in user, so deleting an org's post compares the
 * org's id against the operator's and refuses. The mutations used here take no author
 * argument for the resolver to infer one from either, so the hint has to be explicit.
 *
 * Passing the content's own author is safe because the server verifies it rather than
 * trusting it: an org id is accepted only if the signed-in user owns or operates that
 * org, and any other user's id is rejected outright. So this says "act as this item's
 * owner" and the server decides whether that is true — it cannot be used to borrow
 * someone else's authority.
 */
const actingContextFor = (camp: any): Record<string, string> => {
	const ownerId = camp?.author?._id || camp?.author?.id || camp?.authorId
	if (!ownerId) return {}
	// `org:` covers both cases: the server looks the id up and falls back to treating
	// it as a user profile when it is not an organisation.
	return { "x-acting-as": `org:${String(ownerId)}` }
}

// ─── Performing the actions ────────────────────────────────────────────────

const DELETE_BY_KIND: Record<ContentKind, { document: any; variablesFor: (id: string) => Record<string, string> }> = {
	Petition: { document: DELETE_PETITION, variablesFor: (id) => ({ id }) },
	Post: { document: DELETE_POST_CONTENT, variablesFor: (id) => ({ postId: id }) },
	Event: { document: DELETE_EVENT, variablesFor: (id) => ({ eventId: id }) },
	Advert: { document: DELETE_ADVERT_CONTENT, variablesFor: (id) => ({ advertId: id }) },
	Victory: { document: DELETE_VICTORY_CONTENT, variablesFor: (id) => ({ id }) },
}

const STATUS_BY_KIND: Partial<
	Record<ContentKind, { document: any; variablesFor: (id: string, status: string) => Record<string, string> }>
> = {
	Petition: { document: SET_PETITION_STATUS, variablesFor: (id, status) => ({ petitionId: id, status }) },
	Post: { document: SET_POST_STATUS, variablesFor: (id, status) => ({ postId: id, status }) },
}

/**
 * Errors are allowed to propagate. Apollo throws on a GraphQL error, which is the
 * reason these go through the client rather than a raw `axios.post` to /graphql:
 * GraphQL reports failures inside a 200 response body, so an axios call resolves
 * successfully on a failed mutation and the caller cheerfully reports success.
 */
export const deleteContent = async (camp: ActionableContent): Promise<void> => {
	const kind = kindOfContent(camp)
	const id = camp?._id
	if (!kind || !id) throw new Error("This item cannot be identified, so it cannot be deleted.")

	const { document, variablesFor } = DELETE_BY_KIND[kind]
	await apollo.mutate({
		mutation: document,
		variables: variablesFor(String(id)),
		context: { headers: actingContextFor(camp) },
	})

	// The deleted object would otherwise stay in the normalised cache and be
	// re-served to any query that references it.
	apollo.cache.evict({ id: apollo.cache.identify({ __typename: kind, _id: id } as any) })
	apollo.cache.gc()
}

/** Returns the status the server confirmed, so callers never assume the write landed. */
export const setContentPaused = async (camp: ActionableContent, paused: boolean): Promise<string> => {
	const kind = kindOfContent(camp)
	const id = camp?._id
	if (!kind || !id) throw new Error("This item cannot be identified, so it cannot be updated.")

	const entry = STATUS_BY_KIND[kind]
	if (!entry) throw new Error(`${kind.toLowerCase()}s cannot be paused.`)

	const nextStatus = paused ? PAUSED : ACTIVE
	const { data } = await apollo.mutate({
		mutation: entry.document,
		variables: entry.variablesFor(String(id), nextStatus),
		context: { headers: actingContextFor(camp) },
	})

	const confirmed = kind === "Petition" ? data?.setPetitionStatus?.status : data?.setPostStatus?.status
	return confirmed ?? nextStatus
}

/**
 * Wording for the delete confirmation. Naming the type and the consequence beats a
 * generic "Are you sure?" — the point of the dialog is that the reader can tell
 * what they are about to lose, including the parts that are not obviously content.
 */
export const deleteConsequence = (kind: ContentKind | null): string => {
	switch (kind) {
		case "Petition":
			return "This permanently deletes the petition and every endorsement collected on it. This cannot be undone."
		case "Event":
			return "This permanently deletes the event. Anyone who marked themselves interested will no longer see it. This cannot be undone."
		case "Advert":
			return "This permanently deletes the advert and stops it being shown. This cannot be undone."
		case "Post":
			return "This permanently deletes the post, along with its comments and likes. This cannot be undone."
		case "Victory":
			return "This permanently deletes the victory. This cannot be undone."
		default:
			return "This permanently deletes this item. This cannot be undone."
	}
}
