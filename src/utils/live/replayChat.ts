/**
 * Live comments and reactions that continue with the replay ("replay chat").
 *
 * The backend keeps live comments in memory only, so the HOST studio (which receives every live:comment,
 * live:deleted and live:reactions event) builds a transcript and uploads it to S3 chat/<replay id>.json with
 * POST /api/live/record { action: "chat", rec, chat } (about every 30 s while live and once at End). The
 * replay page (members only, GET /api/live/replay-chat) shows each comment when the video reaches its time,
 * and floats the reactions at the moments they happened.
 *
 * Pure functions, safe in the browser and on the server (the server uses sanitizeTranscript).
 */
import { COMMENT_MAX, REACTIONS, ReactionKey, threads } from "./chatShared"

export type ChatAuthor = { name: string; avatar: string }
/** t: seconds since the replay recording started (0.1 s steps). host: written by the stream's host. */
export type ChatComment = { id: string; parentId: string | null; text: string; author: ChatAuthor; t: number; host?: boolean }
export type ReactionTotals = Partial<Record<ReactionKey, { taps: number; people: number }>>
/** One 10-second bucket of the reaction timeline: t = bucket start (seconds), r = taps per reaction in it. */
export type ReactionBucket = { t: number; r: Partial<Record<ReactionKey, number>> }
export type Transcript = { v: 1; comments: ChatComment[]; reactions: ReactionTotals; timeline: ReactionBucket[] }

export const CHAT_MAX_COMMENTS = 2000
/** Serialized size cap (bytes) on the server; the studio trims below CHAT_TARGET_BYTES. */
export const CHAT_MAX_BYTES = 300 * 1024
export const CHAT_TARGET_BYTES = 270 * 1024
export const BUCKET_SEC = 10
/** 24 hours of 10 s buckets. */
export const MAX_BUCKETS = 8640
export const MAX_T = 24 * 60 * 60
export const CHAT_UPLOAD_EVERY_MS = 30000

const REACTION_KEYS: string[] = REACTIONS.map((r) => r.key)
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/

export const emptyTranscript = (): Transcript => ({ v: 1, comments: [], reactions: {}, timeline: [] })

const round1 = (n: number) => Math.round(n * 10) / 10
const clampT = (t: unknown): number | null => {
	const n = Number(t)
	if (!Number.isFinite(n)) return null
	return round1(Math.min(MAX_T, Math.max(0, n)))
}
const nonNegInt = (v: unknown, max = 1e7): number | null => {
	const n = Number(v)
	if (!Number.isFinite(n) || n < 0) return null
	return Math.min(max, Math.floor(n))
}
const cleanAvatar = (v: unknown): string => (typeof v === "string" && /^https:\/\/[^\s"'<>]{1,490}$/.test(v) ? v : "")
const cleanText = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, max) : "")

// ---------------------------------------------------------------- studio side (building the transcript)

/** Seconds since the recording started, for a comment / reaction arriving now. */
export const secondsSince = (startMs: number, nowMs = Date.now()): number => round1(Math.min(MAX_T, Math.max(0, (nowMs - startMs) / 1000)))

/** Adds a live comment (ignored if already there, or when the cap is reached). Returns a new transcript. */
export function addComment(tr: Transcript, c: { id: string; parentId: string | null; text: string; author: { id?: string; name: string; avatar?: string } }, t: number, hostUserId?: string | null): Transcript {
	if (!c || typeof c.id !== "string" || tr.comments.some((x) => x.id === c.id) || tr.comments.length >= CHAT_MAX_COMMENTS) return tr
	const item: ChatComment = {
		id: c.id,
		parentId: c.parentId || null,
		text: cleanText(c.text, COMMENT_MAX),
		author: { name: cleanText(c.author?.name, 80) || "Member", avatar: cleanAvatar(c.author?.avatar) },
		t: clampT(t) ?? 0,
	}
	if (hostUserId && c.author?.id === hostUserId) item.host = true
	return { ...tr, comments: [...tr.comments, item] }
}

/** Deleted comments leave the transcript (and replies to them). */
export function removeComments(tr: Transcript, ids: string[]): Transcript {
	const gone = new Set(ids)
	if (!tr.comments.some((c) => gone.has(c.id) || (c.parentId && gone.has(c.parentId)))) return tr
	return { ...tr, comments: tr.comments.filter((c) => !gone.has(c.id) && !(c.parentId && gone.has(c.parentId))) }
}

/** Final counts (latest live:reactions) plus the burst added to the 10 s bucket of time t. */
export function addReactions(tr: Transcript, counts: Record<string, { taps: number; people: number }> | null | undefined, burst: Record<string, number> | null | undefined, t: number): Transcript {
	const reactions: ReactionTotals = { ...tr.reactions }
	for (const k of REACTION_KEYS) {
		const c = counts?.[k]
		if (c && (c.taps || c.people)) reactions[k as ReactionKey] = { taps: nonNegInt(c.taps) || 0, people: nonNegInt(c.people) || 0 }
	}
	let timeline = tr.timeline
	const add = Object.entries(burst || {}).filter(([k, n]) => REACTION_KEYS.includes(k) && Number(n) > 0)
	if (add.length) {
		const start = Math.floor((clampT(t) ?? 0) / BUCKET_SEC) * BUCKET_SEC
		const last = timeline[timeline.length - 1]
		const bucket: ReactionBucket = last && last.t === start ? { t: start, r: { ...last.r } } : { t: start, r: {} }
		for (const [k, n] of add) bucket.r[k as ReactionKey] = (bucket.r[k as ReactionKey] || 0) + (nonNegInt(n, 1e6) || 0)
		timeline = last && last.t === start ? [...timeline.slice(0, -1), bucket] : [...timeline, bucket].slice(-MAX_BUCKETS)
	}
	return { ...tr, reactions, timeline }
}

export const transcriptBytes = (tr: Transcript): number => new TextEncoder().encode(JSON.stringify(tr)).length

/** Keeps the upload below maxBytes: first drops avatar links, then the newest comments (replay starts complete). */
export function fitTranscript(tr: Transcript, maxBytes = CHAT_TARGET_BYTES): Transcript {
	if (transcriptBytes(tr) <= maxBytes) return tr
	let out: Transcript = { ...tr, comments: tr.comments.map((c) => ({ ...c, author: { ...c.author, avatar: "" } })) }
	while (out.comments.length && transcriptBytes(out) > maxBytes) out = { ...out, comments: out.comments.slice(0, Math.floor(out.comments.length * 0.9)) }
	if (transcriptBytes(out) > maxBytes) out = { ...out, timeline: out.timeline.slice(0, Math.floor(out.timeline.length / 2)) }
	return out
}

// ---------------------------------------------------------------- server side (checking an upload)

export type SanitizeResult = { ok: true; chat: Transcript; bytes: number } | { ok: false; error: "invalid_chat" | "too_large" }

/**
 * Checks an uploaded transcript and keeps only the known fields: comments (id, parentId, text, author { name,
 * avatar (https only) }, t, host), reaction totals for the known reaction keys, 10 s buckets. Bad items are
 * dropped; a wrong overall shape is refused. At most CHAT_MAX_COMMENTS comments and CHAT_MAX_BYTES.
 */
export function sanitizeTranscript(input: unknown): SanitizeResult {
	if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "invalid_chat" }
	const raw = input as any
	if (raw.comments !== undefined && !Array.isArray(raw.comments)) return { ok: false, error: "invalid_chat" }
	if (raw.timeline !== undefined && !Array.isArray(raw.timeline)) return { ok: false, error: "invalid_chat" }
	if (raw.reactions !== undefined && (typeof raw.reactions !== "object" || raw.reactions === null || Array.isArray(raw.reactions))) return { ok: false, error: "invalid_chat" }
	const comments: ChatComment[] = []
	const seen = new Set<string>()
	for (const c of (raw.comments || []) as any[]) {
		if (comments.length >= CHAT_MAX_COMMENTS) break
		if (!c || typeof c !== "object" || typeof c.id !== "string" || !ID_RE.test(c.id) || seen.has(c.id)) continue
		const parentId = c.parentId === null || c.parentId === undefined ? null : typeof c.parentId === "string" && ID_RE.test(c.parentId) ? c.parentId : undefined
		if (parentId === undefined) continue
		const text = cleanText(c.text, COMMENT_MAX)
		const t = clampT(c.t)
		if (!text.trim() || t === null) continue
		const item: ChatComment = { id: c.id, parentId, text, author: { name: cleanText(c.author?.name, 80) || "Member", avatar: cleanAvatar(c.author?.avatar) }, t }
		if (c.host === true) item.host = true
		seen.add(c.id)
		comments.push(item)
	}
	const reactions: ReactionTotals = {}
	for (const k of REACTION_KEYS) {
		const v = raw.reactions?.[k]
		if (!v || typeof v !== "object") continue
		const taps = nonNegInt(v.taps)
		const people = nonNegInt(v.people)
		if (taps === null || people === null) continue
		reactions[k as ReactionKey] = { taps, people }
	}
	const timeline: ReactionBucket[] = []
	for (const b of (raw.timeline || []) as any[]) {
		if (timeline.length >= MAX_BUCKETS) break
		const t = clampT(b?.t)
		if (t === null || !b?.r || typeof b.r !== "object") continue
		const r: ReactionBucket["r"] = {}
		for (const k of REACTION_KEYS) {
			const n = nonNegInt(b.r[k], 1e6)
			if (n) r[k as ReactionKey] = n
		}
		if (Object.keys(r).length) timeline.push({ t: Math.floor(t / BUCKET_SEC) * BUCKET_SEC, r })
	}
	timeline.sort((a, b) => a.t - b.t)
	const chat: Transcript = { v: 1, comments: comments.sort((a, b) => a.t - b.t), reactions, timeline }
	const bytes = new TextEncoder().encode(JSON.stringify(chat)).length
	if (bytes > CHAT_MAX_BYTES) return { ok: false, error: "too_large" }
	return { ok: true, chat, bytes }
}

// ---------------------------------------------------------------- replay page (showing it in sync)

/** Comments up to video time `t`, as threads (replies under their parent; orphans shown as top-level). */
export function visibleThreads(tr: Transcript | null, t: number): { comment: ChatComment; replies: ChatComment[] }[] {
	if (!tr) return []
	const shown = tr.comments.filter((c) => c.t <= t)
	const ids = new Set(shown.map((c) => c.id))
	const asLive = shown.map((c) => ({ ...c, parentId: c.parentId && ids.has(c.parentId) ? c.parentId : null, createdAt: "", author: { ...c.author, id: "" } }))
	return threads(asLive as any).map(({ comment, replies }) => ({ comment: comment as unknown as ChatComment, replies: replies as unknown as ChatComment[] }))
}

/** Reaction taps whose bucket starts in (from, to]: what to float when playback moves from `from` to `to`. */
export function reactionsBetween(tr: Transcript | null, from: number, to: number): Partial<Record<ReactionKey, number>> {
	const out: Partial<Record<ReactionKey, number>> = {}
	if (!tr || !(to > from)) return out
	for (const b of tr.timeline) {
		if (b.t > from && b.t <= to) for (const [k, n] of Object.entries(b.r)) out[k as ReactionKey] = (out[k as ReactionKey] || 0) + (n || 0)
	}
	return out
}

/** Cleans a transcript received from our API before showing it (same rules as the server). */
export function cleanTranscript(d: unknown): Transcript | null {
	try {
		const r = sanitizeTranscript(d)
		return r.ok === true ? r.chat : null
	} catch {
		return null
	}
}
