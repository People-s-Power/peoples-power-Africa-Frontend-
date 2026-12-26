/**
 * Cached check for the live-streaming feature (GET /api/live/status, at most once per 10 minutes per page load).
 * Uses fetch with a relative URL on purpose: axios.defaults.baseURL points at the external backend.
 */
import { useEffect, useState } from "react"

/** replays: streams are recorded and replays are shown (all LIVE_REC_* set on the server). */
export type LiveStatus = { enabled: boolean; loaded: boolean; replays: boolean }

const TTL_MS = 10 * 60 * 1000
let cached: { value: LiveStatus; at: number } | null = null
let inflight: Promise<LiveStatus> | null = null

export function fetchLiveStatus(): Promise<LiveStatus> {
	if (cached && Date.now() - cached.at < TTL_MS) return Promise.resolve(cached.value)
	if (inflight) return inflight
	inflight = fetch("/api/live/status", { headers: { accept: "application/json" } })
		.then((r) => (r.ok ? r.json() : null))
		.catch(() => null)
		.then((d) => {
			const value = { enabled: d?.enabled === true, loaded: true, replays: d?.enabled === true && d?.replays === true }
			cached = { value, at: Date.now() }
			inflight = null
			return value
		})
	return inflight
}

export function useLiveStatus(): LiveStatus {
	const [s, setS] = useState<LiveStatus>(() => (cached && Date.now() - cached.at < TTL_MS ? cached.value : { enabled: false, loaded: false, replays: false }))
	useEffect(() => {
		let off = false
		fetchLiveStatus().then((v) => !off && setS(v))
		return () => {
			off = true
		}
	}, [])
	return s
}

/** The People Power sign-in token kept by the site in a cookie, sent to our own API routes only. */
export function signInToken(): string {
	if (typeof document === "undefined") return ""
	const m = document.cookie.split("; ").find((p) => p.startsWith("__ed_KEY="))
	return m ? decodeURIComponent(m.slice("__ed_KEY=".length)) : ""
}

/** Short, plain error messages for the live API error codes. */
export function liveErrorMessage(code: string | undefined): string {
	switch (code) {
		case "login_required":
			return "Please log in again to go live."
		case "email_not_verified":
			return "Verify your email address before you go live."
		case "account_inactive":
			return "Your account cannot go live at the moment."
		case "rate_limited":
			return "Too many attempts. Please wait a few minutes and try again."
		case "title_too_long":
			return "The title can be at most 100 characters."
		case "invalid_title":
			return "Please add a title."
		case "rules_not_accepted":
			return "Please read and accept the rules first."
		case "invalid_petition":
			return "The petition link is not valid. Paste a peoplespower.live/campaigns/... link or leave it empty."
		case "live_unavailable":
			return "Live streaming is not available right now."
		default:
			return "Something went wrong. Please try again."
	}
}
