/**
 * Browser-side helpers for the "Live now" strip on /feeds, the "is live" toast and live notifications.
 * Plain functions (no React) so they can be tested on their own.
 */
export type LiveItem = { id: string; title: string; hostName: string; viewers: number }

const SEEN_KEY = "pp_live_seen"
const OWN_KEY = "pp_live_own"
const CHANNEL_RE = /^[A-Za-z0-9_-]{1,64}$/

/** Keeps only well-formed items from GET /api/live/list. */
export function cleanLiveList(d: any): LiveItem[] {
	const list = Array.isArray(d?.live) ? d.live : []
	return list
		.filter((s: any) => s && typeof s.id === "string" && CHANNEL_RE.test(s.id))
		.map((s: any) => ({
			id: s.id,
			title: String(s.title || "Live stream"),
			hostName: String(s.hostName || "A member"),
			viewers: Number.isFinite(Number(s.viewers)) ? Math.max(0, Number(s.viewers)) : 0,
		}))
}

/**
 * Streams to announce: not seen before (in this browser tab session) and not the user's own.
 * When there is no "seen" record yet (first look this session), nothing is announced: the strip
 * already shows what is live, so the toast is only for streams that start while the user is here.
 */
export function newStreams(list: LiveItem[], seen: string[] | null, own: string[]): LiveItem[] {
	if (seen === null) return []
	return list.filter((s) => !seen.includes(s.id) && !own.includes(s.id))
}

function readList(store: Storage | undefined, key: string): string[] | null {
	try {
		const v = store ? JSON.parse(store.getItem(key) || "null") : null
		return Array.isArray(v) ? v.filter((x) => typeof x === "string") : null
	} catch {
		return null
	}
}

function writeList(store: Storage | undefined, key: string, v: string[], max: number) {
	try {
		store?.setItem(key, JSON.stringify(v.slice(-max)))
	} catch {
		// storage full or blocked: ignore
	}
}

const session = (): Storage | undefined => (typeof window === "undefined" ? undefined : window.sessionStorage)
const local = (): Storage | undefined => (typeof window === "undefined" ? undefined : window.localStorage)

export const readSeen = (): string[] | null => readList(session(), SEEN_KEY)
export const writeSeen = (ids: string[]): void => writeList(session(), SEEN_KEY, Array.from(new Set(ids)), 200)

/** Channels this browser started (set by the host studio), so the host is not told about their own stream. */
export const readOwn = (): string[] => readList(local(), OWN_KEY) || []
export const rememberOwn = (channel: string): void => writeList(local(), OWN_KEY, [...readOwn().filter((c) => c !== channel), channel], 10)

/** Path to open for a live notification: the stored peoplespower.live link, or /live/<channel>. */
export function liveNoticePath(item: any): string {
	const link = String(item?.metadata?.liveLink || "")
	const m = /^(?:https:\/\/(?:www\.)?peoplespower\.live)?(\/live\/[A-Za-z0-9_-]{1,64}(?:\?t=[^#\s]*)?)$/.exec(link)
	if (m) return m[1]
	const id = String(item?.itemId || "")
	return CHANNEL_RE.test(id) ? `/live/${id}` : "/live"
}
