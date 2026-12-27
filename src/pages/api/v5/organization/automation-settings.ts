import type { NextApiRequest, NextApiResponse } from "next"
import { HTTP_URI, TOKEN_NAME } from "@/utils/constants"

/**
 * BFF route for the org's CRM automation controls.
 *
 * Deliberately narrow rather than a `[...path]` catch-all: this is the only organization
 * endpoint the automation UI needs, and a catch-all here would put the entire organization
 * controller behind a cookie-authenticated browser route.
 *
 * GET  takes `orgId` on the query string.
 * PUT  takes `orgId` in the body (the upstream DTO validates it there) and `userId` on the
 *      query string for the manage-permission check.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const token = req.cookies?.[TOKEN_NAME]
	if (!token) return res.status(401).json({ message: "Unauthorized" })

	const method = (req.method || "GET").toUpperCase()
	if (!["GET", "PUT"].includes(method)) {
		res.setHeader("Allow", "GET, PUT")
		return res.status(405).json({ message: `Method ${method} not allowed` })
	}

	const query = new URLSearchParams()
	Object.entries(req.query).forEach(([key, value]) => {
		;(Array.isArray(value) ? value : [value]).forEach(
			(item) => item !== undefined && query.append(key, String(item)),
		)
	})

	const target = `${HTTP_URI}/organization/automation-settings${query.toString() ? `?${query}` : ""}`

	try {
		const hasBody = method === "PUT" && req.body && Object.keys(req.body).length > 0
		const upstream = await fetch(target, {
			method,
			headers: {
				Authorization: `Bearer ${token}`,
				...(hasBody ? { "Content-Type": "application/json" } : {}),
				...(req.headers["x-acting-as"] ? { "x-acting-as": String(req.headers["x-acting-as"]) } : {}),
			},
			body: hasBody ? JSON.stringify(req.body) : undefined,
		})
		const text = await upstream.text()
		res.status(upstream.status).setHeader("Content-Type", upstream.headers.get("content-type") || "application/json")
		try {
			return res.json(text ? JSON.parse(text) : {})
		} catch {
			return res.send(text)
		}
	} catch (error: any) {
		return res.status(502).json({
			message: "Automation settings proxy failed",
			error: error?.message || String(error),
		})
	}
}
