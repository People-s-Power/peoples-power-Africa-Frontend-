/** Small helpers shared by the /api/live/* routes. */
import crypto from "crypto"
import type { NextApiRequest, NextApiResponse } from "next"
import { LiveConfig, liveConfig } from "./config"

/** Returns the config, or sends 503 live_unavailable and returns null. Also sets no-store. */
export function configOr503(res: NextApiResponse): LiveConfig | null {
	res.setHeader("Cache-Control", "no-store")
	const c = liveConfig()
	if (!c) {
		res.status(503).json({ error: "live_unavailable" })
		return null
	}
	return c
}

export function allowMethods(req: NextApiRequest, res: NextApiResponse, methods: string[]): boolean {
	if (methods.includes(req.method || "")) return true
	res.setHeader("Allow", methods.join(", "))
	res.status(405).json({ error: "method_not_allowed" })
	return false
}

export function tooMany(res: NextApiResponse, retryAfter: number) {
	res.setHeader("Retry-After", String(retryAfter))
	return res.status(429).json({ error: "rate_limited" })
}

/** Constant-time comparison of the x-live-admin-secret header with LIVE_ADMIN_SECRET. */
export function adminSecretOk(req: NextApiRequest, c: LiveConfig): boolean {
	const h = req.headers["x-live-admin-secret"]
	const given = typeof h === "string" ? h : ""
	if (!given || !c.adminSecret) return false
	const a = crypto.createHash("sha256").update(given).digest()
	const b = crypto.createHash("sha256").update(c.adminSecret).digest()
	return crypto.timingSafeEqual(a, b)
}

/** Logs only a short error code, never request content, tokens or keys. */
export function errCode(err: any): string {
	const m = String(err?.message || "")
	if (err?.name === "AbortError") return "timeout"
	return /^[a-z0-9_]{1,60}$/.test(m) ? m : "unknown"
}

/** Accepts a petition slug or a peoplespower.live/campaigns/<slug> link. Returns the slug or null. */
export function petitionSlugFrom(v: unknown): string | null | undefined {
	if (v === undefined || v === null || v === "") return null
	if (typeof v !== "string" || v.length > 300) return undefined
	let s = v.trim()
	const m = /^(?:https?:\/\/)?(?:www\.)?peoplespower\.live\/campaigns\/([^/?#]+)/i.exec(s)
	if (m) {
		try {
			s = decodeURIComponent(m[1])
		} catch {
			return undefined
		}
	} else if (/^(https?:)?\/\//i.test(s) || s.includes("/")) return undefined
	// Real slugs can contain characters such as ":" "(" ")" (e.g. "end-the-darkness-:-demanding-..."),
	// so allow anything except whitespace, URL separators and characters that could break HTML/JS.
	return /^[^\s/?#<>"'`\\]{1,200}$/.test(s) ? s : undefined
}
