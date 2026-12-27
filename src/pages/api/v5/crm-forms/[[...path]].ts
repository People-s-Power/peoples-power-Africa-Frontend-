import type { NextApiRequest, NextApiResponse } from "next"
import { HTTP_URI, TOKEN_NAME } from "@/utils/constants"

const joinPath = (segments: string[]) => segments.filter(Boolean).join("/")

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
  const fullPath = path ? `/${path}` : ""
  return `${HTTP_URI}/crm-forms${fullPath}${qs ? `?${qs}` : ""}`
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const pathParam = req.query.path
  const segments = Array.isArray(pathParam) ? pathParam : typeof pathParam === "string" ? [pathParam] : []
  
  // Public routes that don't require authentication
  const isPublic = segments[0] === "public" || segments[0] === "submit"

  const token = getToken(req)
  if (!token && !isPublic) {
    return res.status(401).json({ message: "Unauthorized: missing session token." })
  }

  const targetUrl = buildTargetUrl(req)
  const actingAs = req.headers["x-acting-as"]

  try {
    const method = (req.method || "GET").toUpperCase()
    const supportsBody = ["POST", "PUT", "PATCH"].includes(method)
    const rawBody = (req as any).body
    const hasBody =
      supportsBody &&
      typeof rawBody !== "undefined" &&
      !(typeof rawBody === "string" && rawBody.trim() === "") &&
      !(typeof rawBody === "object" && rawBody && Object.keys(rawBody).length === 0)
    const body = hasBody ? JSON.stringify(rawBody) : undefined

    const upstreamRes = await fetch(targetUrl, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
        ...(typeof actingAs !== "undefined" ? { "x-acting-as": Array.isArray(actingAs) ? actingAs[0] : String(actingAs) } : {}),
      },
      body,
    })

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
    return res.status(502).json({ message: "CRM forms proxy failed", error: error?.message || String(error) })
  }
}
