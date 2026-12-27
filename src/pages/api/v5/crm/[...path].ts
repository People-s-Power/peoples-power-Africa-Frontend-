import type { NextApiRequest, NextApiResponse } from "next"
import { HTTP_URI, TOKEN_NAME } from "@/utils/constants"

const joinPath = (segments: string[]) => segments.filter(Boolean).join("/")

/**
 * Upstream budget for a single CRM request. Deliberately below the serverless
 * function limit so a slow API surfaces as a clean, typed 504 payload instead
 * of the platform killing the invocation and returning an opaque
 * FUNCTION_INVOCATION_TIMEOUT page the client cannot interpret.
 */
const UPSTREAM_TIMEOUT_MS = 25_000

/** Reads are safe to retry once; writes must never be replayed automatically. */
const RETRYABLE_METHODS = new Set(["GET", "HEAD"])

/** Upstream statuses worth one more attempt — transient infrastructure faults only. */
const RETRYABLE_STATUSES = new Set([502, 503, 504])

function getToken(req: NextApiRequest): string | undefined {
  const value = req.cookies?.[TOKEN_NAME]
  if (!value || value === "undefined" || value === "null") return undefined
  return value
}

function buildTargetUrl(req: NextApiRequest): string {
  const pathParam = req.query.path
  const segments = Array.isArray(pathParam) ? pathParam : typeof pathParam === "string" ? [pathParam] : []
  const path = joinPath(segments)

  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(req.query)) {
    if (key === "path") continue
    if (Array.isArray(value)) value.forEach((v) => search.append(key, String(v)))
    else if (typeof value !== "undefined") search.set(key, String(value))
  }

  const qs = search.toString()
  return `${HTTP_URI}/crm/${path}${qs ? `?${qs}` : ""}`
}

/**
 * Performs the upstream call under an abort deadline. Node's fetch has no
 * built-in timeout, so without this the invocation simply waits until the
 * platform kills it.
 */
async function fetchUpstream(targetUrl: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)
  try {
    return await fetch(targetUrl, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const token = getToken(req)
  if (!token) {
    return res.status(401).json({ message: "Unauthorized: missing session token." })
  }

  const targetUrl = buildTargetUrl(req)
  const actingAs = req.headers["x-acting-as"]
  const method = (req.method || "GET").toUpperCase()

  try {
    const supportsBody = ["POST", "PUT", "PATCH"].includes(method)
    const rawBody = (req as any).body
    const hasBody =
      supportsBody &&
      typeof rawBody !== "undefined" &&
      !(typeof rawBody === "string" && rawBody.trim() === "") &&
      !(typeof rawBody === "object" && rawBody && Object.keys(rawBody).length === 0)
    const body = hasBody ? JSON.stringify(rawBody) : undefined

    const init: RequestInit = {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
        ...(typeof actingAs !== "undefined" ? { "x-acting-as": Array.isArray(actingAs) ? actingAs[0] : String(actingAs) } : {}),
      },
      body,
    }

    let upstreamRes = await fetchUpstream(targetUrl, init)

    // One retry for idempotent reads that hit a transient gateway fault. This
    // absorbs the cold-start and rolling-deploy blips that otherwise blank the
    // pipeline board, without ever replaying a mutation.
    if (RETRYABLE_METHODS.has(method) && RETRYABLE_STATUSES.has(upstreamRes.status)) {
      upstreamRes = await fetchUpstream(targetUrl, init)
    }

    const text = await upstreamRes.text()
    res.status(upstreamRes.status)
    res.setHeader("Content-Type", upstreamRes.headers.get("content-type") || "application/json; charset=utf-8")

    try {
      const json = text ? JSON.parse(text) : {}
      return res.json(json)
    } catch {
      return res.send(text)
    }
  } catch (error: any) {
    const aborted = error?.name === "AbortError"

    // A typed timeout body lets the client distinguish "slow upstream, safe to
    // retry" from a genuine failure, and keeps the user's data untouched.
    if (aborted) {
      return res.status(504).json({
        message: "The CRM service took too long to respond.",
        error: "UPSTREAM_TIMEOUT",
        retryable: true,
      })
    }

    return res.status(502).json({
      message: "CRM proxy failed",
      error: error?.message || String(error),
      retryable: RETRYABLE_METHODS.has(method),
    })
  }
}
