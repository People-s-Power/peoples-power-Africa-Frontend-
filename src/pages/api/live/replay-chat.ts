/**
 *   GET /api/live/replay-chat?id=<replay id>  -> { chat: { v, comments, reactions, timeline } | null }
 *
 * The live comments and reactions of a replay (chat/<id>.json, uploaded by the host studio), for the replay
 * page's "Live chat replay". Signed-in members only (Authorization: Bearer <sign-in token> or the __ed_KEY
 * cookie, checked with the backend before any S3 call); never sent to signed-out visitors.
 * chat is null when the stream had no transcript. Errors: 400 invalid_id, 401 login_required, 404 not_found
 * (unknown or removed replay), 405, 429, 502 auth_unavailable | chat_failed, 503 replays_unavailable.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { errCode, tooMany } from "utils/live/api"
import { ipKey, limitHit } from "utils/live/auth"
import { readChat, readMeta, REPLAY_ID_RE, replayConfigs, requireMember } from "utils/live/recording"
import { sanitizeTranscript } from "utils/live/replayChat"

export const config = { maxDuration: 30 }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const cfg = replayConfigs(req, res)
	if (!cfg) return
	const { c, rc } = cfg
	const wait = limitHit(ipKey(req, "live-replay-chat"), 120, 10 * 60 * 1000)
	if (wait) return tooMany(res, wait)
	const id = typeof req.query.id === "string" ? req.query.id : ""
	if (!REPLAY_ID_RE.test(id)) return res.status(400).json({ error: "invalid_id" })
	if (!(await requireMember(req, res, c))) return
	try {
		const m = await readMeta(rc, id)
		if (!m || m.removed || m.id !== id) return res.status(404).json({ error: "not_found" })
		const raw = await readChat(rc, id)
		const checked = raw ? sanitizeTranscript(raw) : null
		return res.status(200).json({ chat: checked && checked.ok === true ? checked.chat : null })
	} catch (e) {
		console.error("live replay chat:", errCode(e))
		return res.status(502).json({ error: "chat_failed" })
	}
}
