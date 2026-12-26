/**
 * Browser-side helpers for replays: list cleaning, labels, and the host's recording tickets kept in this
 * browser (so the host can remove their replay later from the replay page). Plain functions, no React.
 */
import { loginHrefFor, signupHrefFor } from "./authLinks"

/** Login link that brings the member back to `path` afterwards (the login page's safe ?next= parameter). */
export const replayLoginHref = loginHrefFor

/**
 * Sign-up link that brings the new member back to `path`: /login?mode=signup keeps ?next= through email
 * verification and the profile steps (sessionStorage pp_onboarding_next, checked with safeNext).
 */
export const replaySignupHref = signupHrefFor

/** How the /live Replays section loads: with the member's token, publicly (REPLAY_LIST_PUBLIC), or not at all. */
export function replayListMode(token: string, listPublic: boolean): "member" | "public" | "login" {
	if (token) return "member"
	return listPublic ? "public" : "login"
}

/** Headers for the replay routes: the sign-in token as Bearer (the __ed_KEY cookie also goes, same origin). */
export function replayHeaders(token: string): Record<string, string> {
	return token ? { accept: "application/json", authorization: `Bearer ${token}` } : { accept: "application/json" }
}

export type ReplayItem = { id: string; title: string; hostName: string; startedAt: string; durationSec: number | null; petitionSlug: string | null; posterUrl: string | null }

/** A poster link from our API (presigned S3 / CDN), or null. Only http(s) URLs are used. */
export const cleanPosterUrl = (v: unknown): string | null => (typeof v === "string" && /^https?:\/\/[^\s"'<>]+$/.test(v) && v.length < 4000 ? v : null)

export const REPLAY_ID_RE = /^r[0-9]{10}[a-z0-9]{8}$/
const REC_KEY = "pp_live_recs"

/** Keeps only well-formed items from GET /api/live/replays. */
export function cleanReplayList(d: any): ReplayItem[] {
	const list = Array.isArray(d?.replays) ? d.replays : []
	return list
		.filter((r: any) => r && typeof r.id === "string" && REPLAY_ID_RE.test(r.id) && typeof r.startedAt === "string" && !Number.isNaN(Date.parse(r.startedAt)))
		.slice(0, 50)
		.map((r: any) => ({
			id: r.id,
			title: String(r.title || "Live stream"),
			hostName: String(r.hostName || "A member"),
			startedAt: r.startedAt,
			durationSec: Number.isFinite(Number(r.durationSec)) && Number(r.durationSec) > 0 ? Math.round(Number(r.durationSec)) : null,
			petitionSlug: typeof r.petitionSlug === "string" ? r.petitionSlug : null,
			posterUrl: cleanPosterUrl(r.posterUrl),
		}))
}

/** 0:42, 12:05, 1:02:09 */
export function formatLength(sec: number | null | undefined): string {
	if (!sec || !Number.isFinite(sec) || sec <= 0) return ""
	const s = Math.round(sec)
	const h = Math.floor(s / 3600)
	const m = Math.floor((s % 3600) / 60)
	const r = s % 60
	const pad = (n: number) => String(n).padStart(2, "0")
	return h ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`
}

/** "26 Dec 2026, 14:05" in the viewer's own time zone. */
export function formatWhen(iso: string): string {
	const d = new Date(iso)
	if (Number.isNaN(d.getTime())) return ""
	try {
		return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
	} catch {
		return d.toISOString().slice(0, 16).replace("T", " ")
	}
}

type Saved = { id: string; rec: string; at: number }
const local = (): Storage | undefined => (typeof window === "undefined" ? undefined : window.localStorage)

function readRecs(store = local()): Saved[] {
	try {
		const v = store ? JSON.parse(store.getItem(REC_KEY) || "[]") : []
		return Array.isArray(v) ? v.filter((x) => x && typeof x.id === "string" && typeof x.rec === "string") : []
	} catch {
		return []
	}
}

/** Remembers the recording ticket of a replay this browser started (last 10, 7 days, like the ticket). */
export function rememberRec(id: string, rec: string, store = local()): void {
	try {
		const week = 7 * 24 * 60 * 60 * 1000
		const list = readRecs(store).filter((x) => x.id !== id && Date.now() - x.at < week)
		store?.setItem(REC_KEY, JSON.stringify([...list, { id, rec, at: Date.now() }].slice(-10)))
	} catch {
		// storage full or blocked: ignore
	}
}

export const recFor = (id: string, store = local()): string | null => readRecs(store).find((x) => x.id === id)?.rec || null

export function forgetRec(id: string, store = local()): void {
	try {
		store?.setItem(REC_KEY, JSON.stringify(readRecs(store).filter((x) => x.id !== id)))
	} catch {
		// ignore
	}
}

/** Studio layout hint for the recording canvas: portrait when the camera picture is taller than wide. */
export function layoutHint(track: { getSettings?: () => { width?: number; height?: number } } | null | undefined, win?: { innerWidth: number; innerHeight: number }): "portrait" | "landscape" {
	try {
		const s = track?.getSettings?.() || {}
		if (s.width && s.height) return s.height >= s.width ? "portrait" : "landscape"
	} catch {
		// fall through
	}
	if (win && win.innerWidth > 0 && win.innerHeight > 0) return win.innerHeight >= win.innerWidth ? "portrait" : "landscape"
	return "landscape"
}
