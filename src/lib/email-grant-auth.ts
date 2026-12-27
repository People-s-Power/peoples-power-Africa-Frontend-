import type { NextApiRequest, NextApiResponse } from "next"
import { HTTP_URI, TOKEN_NAME } from "@/utils/constants"

/**
 * Server-side guard for the /api/email/* Nylas proxies.
 *
 * These routes hold the Nylas API key, so a grant id alone must never be enough
 * to read, change or send mail. Every request needs the caller's session token
 * (the `Authorization: Bearer` header the app sends, or the `__ed_KEY` cookie),
 * and the backend must confirm that the caller may use the grant: it is their
 * own grant, or it belongs to an organization they own or operate.
 */

type CacheEntry = { expiresAt: number }

// Only successful checks are cached, briefly, so mailbox views that fire several
// requests at once do not each wait on the backend.
const ALLOW_TTL_MS = 60_000
const MAX_CACHE_ENTRIES = 2_000
const allowCache = new Map<string, CacheEntry>()

function firstValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return String(value[0] || "")
  return String(value || "")
}

export function getRequestToken(req: NextApiRequest): string | null {
  const header = firstValue(req.headers.authorization).trim()
  if (header) {
    const token = header.replace(/^Bearer\s+/i, "").trim()
    if (token && token !== "undefined" && token !== "null") return token
  }

  const cookieToken = String(req.cookies?.[TOKEN_NAME] || "").trim()
  if (cookieToken && cookieToken !== "undefined" && cookieToken !== "null") {
    try {
      return decodeURIComponent(cookieToken)
    } catch {
      return cookieToken
    }
  }
  return null
}

function remember(key: string) {
  if (allowCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = allowCache.keys().next().value
    if (oldest !== undefined) allowCache.delete(oldest)
  }
  allowCache.set(key, { expiresAt: Date.now() + ALLOW_TTL_MS })
}

/**
 * Returns true when the request may use `grantId`. Otherwise it has already sent
 * 401 (no or invalid token), 403 (grant not usable by this caller) or 502
 * (backend unreachable: fail closed) and the handler must stop.
 */
export async function authorizeEmailGrant(
  req: NextApiRequest,
  res: NextApiResponse,
  grantId: string,
): Promise<boolean> {
  const token = getRequestToken(req)
  if (!token) {
    res.status(401).json({ error: "Authentication required" })
    return false
  }

  const cacheKey = `${token}::${grantId}`
  const cached = allowCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return true
  if (cached) allowCache.delete(cacheKey)

  let status = 0
  try {
    const response = await fetch(
      `${HTTP_URI}/email/grant-access?grantId=${encodeURIComponent(grantId)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    status = response.status
  } catch (error) {
    console.error("Email grant check failed:", error)
    res.status(502).json({ error: "Could not verify access to this email account" })
    return false
  }

  if (status >= 200 && status < 300) {
    remember(cacheKey)
    return true
  }
  if (status === 401) {
    res.status(401).json({ error: "Authentication required" })
    return false
  }
  if (status >= 500) {
    res.status(502).json({ error: "Could not verify access to this email account" })
    return false
  }
  res.status(403).json({ error: "You do not have access to this email account" })
  return false
}

/** Exposed for tests. */
export function __clearEmailGrantCache() {
  allowCache.clear()
}
