/**
 *   GET /api/live/poster?id=<replay id>  -> 302 to the replay's poster picture (poster/<id>.jpg)
 *
 * A stable, public link for the cover picture (used as the image of the host's timeline post, which needs a
 * link that does not expire). Redirects to a fresh presigned S3 link (or the CDN link). Public on purpose
 * (owner decision: the picture is visible to everyone); it never reveals media URLs, member ids or channels.
 * Cache-Control: public, max-age=300. Errors: 400 invalid_id, 404 not_found (no poster, unknown or removed
 * replay), 405, 429, 502 poster_failed, 503 replays_unavailable.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { errCode, tooMany } from "utils/live/api"
import { ipKey, limitHit } from "utils/live/auth"
import { hasPoster, posterUrlFor, readMeta, REPLAY_ID_RE, replayConfigs } from "utils/live/recording"

export const config = { maxDuration: 15 }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const cfg = replayConfigs(req, res)
	if (!cfg) return
	const { rc } = cfg
	const wait = limitHit(ipKey(req, "live-poster"), 600, 10 * 60 * 1000)
	if (wait) return tooMany(res, wait)
	const id = typeof req.query.id === "string" ? req.query.id : ""
	if (!REPLAY_ID_RE.test(id)) return res.status(400).json({ error: "invalid_id" })
	try {
		const m = await readMeta(rc, id)
		if (!m || m.removed || m.id !== id || !(await hasPoster(rc, m))) return res.status(404).json({ error: "not_found" })
		res.setHeader("Cache-Control", "public, max-age=300")
		res.setHeader("Location", posterUrlFor(rc, id, m.posterV))
		return res.status(302).end()
	} catch (e) {
		console.error("live poster:", errCode(e))
		return res.status(502).json({ error: "poster_failed" })
	}
}
