/**
 * Server-side checks for the live routes: who is calling (verified via the backend) and simple rate limits.
 */
import type { NextApiRequest } from "next"
import { getClientIp } from "utils/aiRateLimit"
import { LiveConfig } from "./config"
import { fetchWithTimeout } from "./agoraRest"

const TOKEN_COOKIE = "__ed_KEY"

export type LiveUser = { id: string; name: string; emailVerified: boolean; isActive: boolean }

/** The backend sign-in token: "Authorization: Bearer ..." header, or the site's sign-in cookie. */
export function backendToken(req: NextApiRequest, bodyToken?: unknown): string {
	const h = req.headers.authorization
	if (typeof h === "string" && /^Bearer\s+\S+/i.test(h)) {
		const t = h.replace(/^Bearer\s+/i, "").trim()
		if (t && t !== "undefined" && t !== "null") return t
	}
	if (typeof bodyToken === "string" && bodyToken.length > 0 && bodyToken.length < 4096) return bodyToken
	const c = req.cookies?.[TOKEN_COOKIE]
	return typeof c === "string" ? c : ""
}

export type AuthResult = { ok: true; user: LiveUser } | { ok: false; status: number; error: string }

/**
 * Asks the backend who owns the token (GET /auth/me, the same call the site makes on load).
 * Only what the backend returns is trusted; nothing the browser says about the user is.
 */
export async function verifyBackendUser(c: LiveConfig, token: string): Promise<AuthResult> {
	if (!token || token.length > 4096) return { ok: false, status: 401, error: "login_required" }
	let r: Response
	try {
		r = await fetchWithTimeout(`${c.backendUrl}/auth/me`, {
			headers: { authorization: `Bearer ${token}`, accept: "application/json" },
		}, 8000)
	} catch {
		return { ok: false, status: 502, error: "auth_unavailable" }
	}
	if (r.status === 401 || r.status === 403) return { ok: false, status: 401, error: "login_required" }
	if (!r.ok) return { ok: false, status: 502, error: "auth_unavailable" }
	const j: any = await r.json().catch(() => null)
	const u = j && typeof j === "object" ? (j.user && typeof j.user === "object" ? j.user : j) : null
	const id = u && (u.id || u._id)
	if (!id) return { ok: false, status: 401, error: "login_required" }
	const name =
		String(u.name || [u.firstName, u.lastName].filter(Boolean).join(" ") || "People Power member")
			.replace(/\s+/g, " ")
			.trim()
			.slice(0, 80) || "People Power member"
	return {
		ok: true,
		user: { id: String(id), name, emailVerified: u.emailVerified === true, isActive: u.isActive !== false },
	}
}

type Bucket = { count: number; resetAt: number }
const g = globalThis as unknown as { __ppLiveBuckets?: Map<string, Bucket> }
const buckets: Map<string, Bucket> = g.__ppLiveBuckets || (g.__ppLiveBuckets = new Map())

/**
 * Best-effort in-memory limiter (per serverless instance, like utils/aiRateLimit).
 * Returns seconds to wait, or 0 when the request is allowed (and counted).
 */
export function limitHit(key: string, max: number, windowMs: number): number {
	const now = Date.now()
	if (buckets.size > 5000) buckets.forEach((b, k) => b.resetAt <= now && buckets.delete(k))
	let b = buckets.get(key)
	if (!b || b.resetAt <= now) {
		b = { count: 0, resetAt: now + windowMs }
		buckets.set(key, b)
	}
	if (b.count >= max) return Math.max(1, Math.ceil((b.resetAt - now) / 1000))
	b.count += 1
	return 0
}

export const ipKey = (req: NextApiRequest, scope: string) => `${scope}:ip:${getClientIp(req)}`
