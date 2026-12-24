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
	__ppAiDailyScoped?: Map<string, { day: string; count: number }>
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

/**
 * Optional per-route limits. Omit for the defaults (20 per IP per 10 minutes, shared AI_DAILY_CAP).
 * `dailyScope` gives the route its own daily counter (with `dailyCap`) instead of the shared one.
 */
export type RateOptions = { max?: number; windowMs?: number; dailyScope?: string; dailyCap?: number }

/** Counts one request for `scope` + client IP. Call only for requests that would hit the AI provider. */
export function checkRateLimit(req: NextApiRequest, scope: string, opts: RateOptions = {}): RateResult {
	const now = Date.now()
	const windowMs = opts.windowMs && opts.windowMs > 0 ? opts.windowMs : WINDOW_MS
	const maxPerWindow = opts.max && opts.max > 0 ? opts.max : MAX_PER_WINDOW

	// Opportunistic cleanup so the map cannot grow without bound.
	if (buckets.size > 5000) {
		buckets.forEach((b, k) => {
			if (b.resetAt <= now) buckets.delete(k)
		})
	}

	const key = `${scope}:${getClientIp(req)}`
	let b = buckets.get(key)
	if (!b || b.resetAt <= now) {
		b = { count: 0, resetAt: now + windowMs }
		buckets.set(key, b)
	}
	if (b.count >= maxPerWindow) {
		return { ok: false, reason: "rate_limited", retryAfter: Math.ceil((b.resetAt - now) / 1000) }
	}

	// Daily cap: shared by all AI routes in this instance, unless the route has its own `dailyScope`.
	const today = new Date().toISOString().slice(0, 10)
	let daily: { day: string; count: number }
	let cap: number
	if (opts.dailyScope) {
		const scoped = g.__ppAiDailyScoped || (g.__ppAiDailyScoped = new Map())
		daily = scoped.get(opts.dailyScope) as { day: string; count: number }
		if (!daily || daily.day !== today) {
			daily = { day: today, count: 0 }
			scoped.set(opts.dailyScope, daily)
		}
		cap = opts.dailyCap && opts.dailyCap > 0 ? opts.dailyCap : dailyCap()
	} else {
		if (!g.__ppAiDaily || g.__ppAiDaily.day !== today) g.__ppAiDaily = { day: today, count: 0 }
		daily = g.__ppAiDaily
		cap = dailyCap()
	}
	if (daily.count >= cap) {
		const tomorrow = new Date(today + "T00:00:00Z").getTime() + 24 * 3600 * 1000
		return { ok: false, reason: "daily_cap_reached", retryAfter: Math.ceil((tomorrow - now) / 1000) }
	}

	b.count += 1
	daily.count += 1
	return { ok: true }
}
