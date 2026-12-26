/**
 * Log-in / sign-up links that bring the person back to the page they were on (the login page's ?next=,
 * checked there with utils/authFlow safeNext; sign-up keeps it through email verification and the profile
 * steps). Browser-safe.
 */
import { LOGIN_ROUTE } from "utils/siteConfig"

export const loginHrefFor = (path: string): string => `${LOGIN_ROUTE}&next=${encodeURIComponent(path)}`
export const signupHrefFor = (path: string): string => `/login?mode=signup&next=${encodeURIComponent(path)}`

/** The current page as a `next` value: path + query (e.g. /live/<channel>?t=<ticket>), without the #hash. */
export function currentPath(loc: { pathname: string; search: string } | undefined = typeof window === "undefined" ? undefined : window.location): string {
	if (!loc || !loc.pathname) return "/live"
	return `${loc.pathname}${loc.search || ""}`
}

/**
 * Is the viewer signed out, for the watch page's log-in pop-up? Once the comments connection is ready its
 * answer (`me`) decides (covers expired sign-ins); if comments are unavailable, no sign-in token means signed
 * out; while connecting it is not known yet (null).
 */
export function viewerSignedOut(state: "connecting" | "ready" | "unavailable", hasMe: boolean, hasToken: boolean): boolean | null {
	if (state === "ready") return !hasMe
	if (state === "unavailable") return !hasToken
	return null
}

/**
 * Where the watch page's log-in popover goes relative to its anchor (comment box or reactions bar): the
 * preferred side, unless there is no room for the card there and there is room on the other side.
 * `flip: false` keeps the preferred side always (the reactions bar: above it is the video, never covered).
 */
export function popoverPlacement(anchorTop: number, anchorBottom: number, cardHeight: number, viewportHeight: number, prefer: "above" | "below" = "above", flip = true): "above" | "below" {
	const need = cardHeight + 16
	const roomAbove = anchorTop >= need
	const roomBelow = viewportHeight - anchorBottom >= need
	if (!flip) return prefer
	if (prefer === "above") return roomAbove || !roomBelow ? "above" : "below"
	return roomBelow || !roomAbove ? "below" : "above"
}
