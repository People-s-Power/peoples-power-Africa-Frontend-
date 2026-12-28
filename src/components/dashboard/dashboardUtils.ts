import dayjs from "dayjs"
import relativeTime from "dayjs/plugin/relativeTime"

dayjs.extend(relativeTime)

/**
 * Helpers for the Dashboard (/mycamp).
 * Signing a petition is endorsing it: each signature is one entry in `Petition.endorsements`,
 * so the signature count of a petition is `endorsements.length`.
 */
export const signaturesOf = (petition: any): number =>
	typeof petition?.endorsementCount === "number"
		? petition.endorsementCount
		: Array.isArray(petition?.endorsements)
		? petition.endorsements.length
		: 0

export const totalSignatures = (petitions: any[]): number =>
	(petitions || []).reduce((sum, p) => sum + signaturesOf(p), 0)

/** Followers of the account shown on the dashboard, or null when the record does not say. */
export const followersOf = (account: any): number | null => {
	if (Array.isArray(account?.followers)) return account.followers.length
	const n = Number(account?.followersCount)
	return Number.isFinite(n) && account?.followersCount !== undefined && account?.followersCount !== null ? n : null
}

/** Accounts the member follows, or null when the record does not say. */
export const followingOf = (account: any): number | null => {
	if (Array.isArray(account?.following)) return account.following.length
	const n = Number(account?.followingCount)
	return Number.isFinite(n) && account?.followingCount !== undefined && account?.followingCount !== null ? n : null
}

/**
 * Petitions have no numeric signature goal (`target` is who the petition is addressed to),
 * so progress bars show the next round-number milestone instead.
 */
const MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000]
export const nextMilestone = (n: number): number => {
	const m = MILESTONES.find((x) => x > n)
	if (m) return m
	return Math.ceil((n + 1) / 1000000) * 1000000
}

export const formatCount = (n: number): string => {
	if (n >= 1000000) return (n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1).replace(/\.0$/, "") + "M"
	if (n >= 10000) return (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1).replace(/\.0$/, "") + "k"
	return n.toLocaleString("en-US")
}

export const timeAgo = (date?: string): string => (date && dayjs(date).isValid() ? dayjs(date).fromNow() : "")

const time = (x: any) => {
	const t = new Date(x?.createdAt || x?.updatedAt || 0).getTime()
	return Number.isFinite(t) ? t : 0
}
/** Newest first (stable, so the list does not jump between renders). */
export const newestFirst = <T,>(items: T[]): T[] => [...(items || [])].sort((a, b) => time(b) - time(a))

/** Short display title for any content item (petition, post, event, advert, victory). */
export const titleOf = (item: any): string => {
	const t = item?.title || item?.name || item?.caption || item?.body || ""
	return t.length > 90 ? t.slice(0, 87).trimEnd() + "…" : t
}

export const TYPE_LABEL: Record<string, string> = {
	Petition: "Petition",
	Post: "Post",
	Event: "Event",
	Advert: "Advert",
	Victory: "Victory",
}

/** First picture of a content item, if any. */
export const imageOf = (item: any): string => {
	const img = Array.isArray(item?.image) ? item.image[0] : item?.image
	const asset = (item?.asset || []).find((a: any) => a?.url && a?.type !== "video")
	return img || asset?.url || ""
}
