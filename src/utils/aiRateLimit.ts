/**
 * Simple in-memory rate limiting for the AI routes (petition assistant, transcription).
 *
 * BEST-EFFORT ONLY: on serverless hosts (Vercel) each lambda instance has its own memory,
 * instances are recycled at any time, and several can run in parallel. These limits
 * therefore reduce casual abuse and runaway cost but are NOT a hard guarantee.
 * For strict limits use a shared store (e.g. Upstash Redis / Vercel KV) and set a
 * spending cap on the AI provider account.
 */
import type { NextApiRequest } from "next"

const WINDOW_MS = 10 * 60 * 1000 // 10 minutes
const MAX_PER_WINDOW = 20

type Bucket = { count: number; resetAt: number }

// Keep state on globalThis so it survives hot reloads in dev.
const g = globalThis as unknown as {
	__ppAiBuckets?: Map<string, Bucket>
	__ppAiDaily?: { day: string; count: number }
}
const buckets: Map<string, Bucket> = g.__ppAiBuckets || (g.__ppAiBuckets = new Map())

export function getClientIp(req: NextApiRequest): string {
	const fwd = req.headers["x-forwarded-for"]
	const raw = Array.isArray(fwd) ? fwd[0] : fwd
	if (raw) return raw.split(",")[0].trim()
	const real = req.headers["x-real-ip"]
	if (typeof real === "string" && real) return real
	return req.socket?.remoteAddress || "unknown"
}

function dailyCap(): number {
	const n = parseInt(process.env.AI_DAILY_CAP || "", 10)
	return Number.isFinite(n) && n > 0 ? n : 500
}

export type RateResult = { ok: true } | { ok: false; reason: "rate_limited" | "daily_cap_reached"; retryAfter: number }

/** Counts one request for `scope` + client IP. Call only for requests that would hit the AI provider. */
export function checkRateLimit(req: NextApiRequest, scope: string): RateResult {
	const now = Date.now()

	// Opportunistic cleanup so the map cannot grow without bound.
	if (buckets.size > 5000) {
		buckets.forEach((b, k) => {
			if (b.resetAt <= now) buckets.delete(k)
		})
	}

	const key = `${scope}:${getClientIp(req)}`
	let b = buckets.get(key)
	if (!b || b.resetAt <= now) {
		b = { count: 0, resetAt: now + WINDOW_MS }
		buckets.set(key, b)
	}
	if (b.count >= MAX_PER_WINDOW) {
		return { ok: false, reason: "rate_limited", retryAfter: Math.ceil((b.resetAt - now) / 1000) }
	}

	// Global daily cap (shared by all AI routes in this instance).
	const today = new Date().toISOString().slice(0, 10)
	if (!g.__ppAiDaily || g.__ppAiDaily.day !== today) g.__ppAiDaily = { day: today, count: 0 }
	if (g.__ppAiDaily.count >= dailyCap()) {
		const tomorrow = new Date(today + "T00:00:00Z").getTime() + 24 * 3600 * 1000
		return { ok: false, reason: "daily_cap_reached", retryAfter: Math.ceil((tomorrow - now) / 1000) }
	}

	b.count += 1
	g.__ppAiDaily.count += 1
	return { ok: true }
}
