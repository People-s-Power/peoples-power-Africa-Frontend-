/**
 * Report a live stream (no login needed).
 *
 *   POST /api/live/report { channel, reason, details? (<= 500 chars), replay? (replay id) } -> { ok: true }
 *   reason: privacy | accusation | children | violence | other
 *
 * Nothing is stored by the site: the report is written to the server log as one JSON line starting with
 * "live_report" (Vercel > Project > Logs), where moderators can find it and end the stream with
 * /api/live/admin. The reporter's IP address and account are not logged.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { allowMethods, configOr503, tooMany } from "utils/live/api"
import { ipKey, limitHit } from "utils/live/auth"
import { parseChannelName } from "utils/live/channel"
import { REPLAY_ID_RE } from "utils/live/recording"

export const config = { api: { bodyParser: { sizeLimit: "4kb" } }, maxDuration: 30 }

const REPORT_REASONS = ["privacy", "accusation", "children", "violence", "other"]

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const c = configOr503(res)
	if (!c) return
	if (!allowMethods(req, res, ["POST"])) return
	const body = req.body && typeof req.body === "object" ? req.body : {}
	const info = parseChannelName(body.channel)
	if (!info) return res.status(400).json({ error: "invalid_channel" })
	if (!REPORT_REASONS.includes(body.reason)) return res.status(400).json({ error: "invalid_reason" })
	if (body.details !== undefined && body.details !== null && typeof body.details !== "string") return res.status(400).json({ error: "invalid_details" })
	const details = typeof body.details === "string" ? body.details.replace(/\s+/g, " ").trim() : ""
	if (details.length > 500) return res.status(400).json({ error: "details_too_long" })
	const wait = limitHit(ipKey(req, "live-report"), 10, 60 * 60 * 1000)
	if (wait) return tooMany(res, wait)
	// replay: set when the report is about a replay, so moderators can remove it with /api/live/admin { replay }.
	const replay = typeof body.replay === "string" && REPLAY_ID_RE.test(body.replay) ? body.replay : undefined
	console.log("live_report " + JSON.stringify({ channel: info.channel, title: info.title, reason: body.reason, details, replay, at: new Date().toISOString() }))
	return res.status(200).json({ ok: true })
}
