import axios from "axios"
import { DocumentNode, print } from "graphql"
import cookie from "js-cookie"
import { BASEURL, HTTP_URI, SERVER_URL, TOKEN_NAME } from "utils/constants"

/** The profile (member or organisation) a like, comment, share or follow is made as. */
export interface InteractionActor {
	id: string
	type: "user" | "org"
}

export type ShareNetwork = "facebook" | "twitter" | "whatsapp"

/** Carries a message that is safe to show to the member. */
export class InteractionError extends Error {
	constructor(message: string) {
		super(message)
		this.name = "InteractionError"
		// Needed for `instanceof` because the project compiles to ES5.
		Object.setPrototypeOf(this, InteractionError.prototype)
	}
}

export const LOGIN_MESSAGE = "Please log in to do this."

const readToken = (): string => {
	const token = cookie.get(TOKEN_NAME)
	return token && token !== "undefined" && token !== "null" ? token : ""
}

/** The sign-in token, and the profile to act as. The server checks the member may use that profile. */
const headersFor = (actor: InteractionActor): Record<string, string> => {
	const headers: Record<string, string> = { "X-Acting-As": `${actor.type}:${actor.id}` }
	headers.Authorization = ["Bearer", readToken()].join(" ")
	return headers
}

/** Turns a server message into plain words. Unknown messages use the caller's fallback. */
const describe = (raw: unknown, fallback: string): string => {
	const message = String(raw || "").toLowerCase()
	if (/unauthori[sz]ed|jwt|invalid token/.test(message)) return "Your session has ended. Please log in again."
	if (/acting profile|act as|not allowed|forbidden|permission/.test(message)) return "The selected profile can't do this. Switch profile and try again."
	if (/not found|can't find/.test(message)) return "This item is no longer available."
	return fallback
}

export const interactionMessage = (error: any, fallback: string): string => {
	if (error instanceof InteractionError) return error.message
	if (error?.response) {
		const body = error.response.data
		const raw = Array.isArray(body?.message) ? body.message.join(" ") : body?.message || body?.error
		return describe(raw || (error.response.status === 401 ? "unauthorized" : ""), fallback)
	}
	if (error?.isAxiosError) return "Connection problem. Please check your internet and try again."
	return fallback
}

/**
 * Runs one mutation and returns its result, or throws.
 *
 * GraphQL reports a refused mutation inside an HTTP 200 answer, so a plain `axios.post` resolves
 * even though nothing was saved. Every interaction goes through here so the page only changes
 * after a real success.
 */
export const runInteraction = async <T = any>(
	document: DocumentNode,
	field: string,
	variables: Record<string, any>,
	actor: InteractionActor,
	fallback: string
): Promise<T> => {
	if (!readToken()) throw new InteractionError(LOGIN_MESSAGE)
	const { data } = await axios.post(`${SERVER_URL}/graphql`, { query: print(document), variables }, { headers: headersFor(actor) })
	const result = data?.data?.[field]
	if (data?.errors?.length || result === null || result === undefined) {
		throw new InteractionError(describe(data?.errors?.[0]?.message, fallback))
	}
	// Older servers answer "Failed" when they cannot find the item.
	if (typeof result === "string" && /^failed/i.test(result)) throw new InteractionError(fallback)
	return result as T
}

/** Likes arrive as ids, or as profile objects, or as null for a deleted account. */
const likeId = (like: any): string => String((like && typeof like === "object" ? like._id || like.id : like) || "")

export const toLikeIds = (likes: any): string[] => (Array.isArray(likes) ? likes.map(likeId) : [])

/** Adds or removes one profile, keeping the entries whose id is unknown. */
export const withLike = (ids: string[], id: string, liked: boolean): string[] => {
	const others = ids.filter((entry) => entry !== id)
	return liked ? [...others, id] : others
}

/** An item already shared on the timeline points at the original, which is what gets shared and opened. */
export const shareTargetOf = (item: any): { id: string; kind: string; slug?: string } => {
	if (item?.itemId && item?.itemType) return { id: String(item.itemId), kind: String(item.itemType) }
	return { id: String(item?._id || item?.id || ""), kind: String(item?.__typename || (item?.slug ? "Petition" : "Post")), slug: item?.slug }
}

export const shareUrlOf = (item: any): string => {
	const { id, kind, slug } = shareTargetOf(item)
	return kind === "Petition" && slug ? `${BASEURL}/campaigns/${encodeURIComponent(slug)}` : `${BASEURL}/${kind}?page=${encodeURIComponent(id)}`
}

/** Shares to the timeline of the chosen profile. */
export const shareToTimeline = async (item: any, body: string, actor: InteractionActor): Promise<void> => {
	if (!readToken()) throw new InteractionError(LOGIN_MESSAGE)
	const { data } = await axios.post(
		`${HTTP_URI}/share`,
		{
			// Sharing without a comment is normal, but older servers refuse an empty text.
			body: body.trim() || " ",
			author: actor.id,
			authorId: actor.id,
			itemId: shareTargetOf(item).id,
		},
		{ headers: headersFor(actor) }
	)
	// Older servers answer an unknown item with an empty 201.
	if (!data) throw new InteractionError("We couldn't share this. Please try again.")
}

/**
 * Records a Facebook, X or WhatsApp share and returns the new total, or null.
 *
 * It never throws and never shows an error, because the share itself does not depend on it.
 * `keepalive` lets the request finish when a phone switches to the WhatsApp app.
 */
export const countExternalShare = async (item: any, network: ShareNetwork, actor: InteractionActor | null): Promise<number | null> => {
	const itemId = shareTargetOf(item).id
	if (!actor || !itemId || !readToken()) return null
	try {
		const response = await fetch(`${HTTP_URI}/share/external`, {
			method: "POST",
			keepalive: true,
			headers: { "Content-Type": "application/json", ...headersFor(actor) },
			body: JSON.stringify({ itemId, network }),
		})
		if (!response.ok) return null
		const data = await response.json()
		return typeof data?.shares === "number" ? data.shares : null
	} catch {
		return null
	}
}
