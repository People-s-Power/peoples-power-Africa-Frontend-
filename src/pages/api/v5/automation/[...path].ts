import type { NextApiRequest, NextApiResponse } from "next"
import { HTTP_URI, TOKEN_NAME } from "@/utils/constants"

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const token = req.cookies?.[TOKEN_NAME]
	if (!token) return res.status(401).json({ message: "Unauthorized" })
	const rawPath = req.query.path
	const path = (Array.isArray(rawPath) ? rawPath : [rawPath]).filter(Boolean).join("/")
	const query = new URLSearchParams()
	Object.entries(req.query).forEach(([key, value]) => {
		if (key === "path") return
		;(Array.isArray(value) ? value : [value]).forEach((item) => item !== undefined && query.append(key, String(item)))
	})
	const target = `${HTTP_URI}/automation/${path}${query.toString() ? `?${query}` : ""}`
	try {
		const method = (req.method || "GET").toUpperCase()
		const hasBody = ["POST", "PUT", "PATCH"].includes(method) && req.body && Object.keys(req.body).length > 0
		const upstream = await fetch(target, { method, headers: { Authorization: `Bearer ${token}`, ...(hasBody ? { "Content-Type": "application/json" } : {}), ...(req.headers["x-acting-as"] ? { "x-acting-as": String(req.headers["x-acting-as"]) } : {}) }, body: hasBody ? JSON.stringify(req.body) : undefined })
		const text = await upstream.text()
		res.status(upstream.status).setHeader("Content-Type", upstream.headers.get("content-type") || "application/json")
		try { return res.json(text ? JSON.parse(text) : {}) } catch { return res.send(text) }
	} catch (error: any) {
		return res.status(502).json({ message: "Automation proxy failed", error: error?.message || String(error) })
	}
}
