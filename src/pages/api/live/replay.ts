/**
 *   GET /api/live/replay?id=<replay id>
 *
 * Signed-in member (Authorization: Bearer <sign-in token> or the __ed_KEY cookie, checked with the backend):
 *   -> { replay: { id, title, hostName, petitionSlug, startedAt, endedAt, durationSec, layout, channel,
 *                  locked: false, ready, url, parts } }
 *   `url` is the first MP4 part: https://REPLAY_CDN_DOMAIN/<key> when that is set, otherwise a presigned S3
 *   link valid for 6 hours. `parts` lists every MP4 part (Agora starts a new file after about 3 hours).
 *   `ready: false` (url null) while the MP4 has not reached S3 yet: the page then says the replay is being
 *   saved. `channel` is the stream's channel name (for Report this replay).
 *
 * Signed out, expired session, or the sign-in check is unavailable (the page must still render):
 *   -> { replay: { id, title, hostName, petitionSlug, startedAt, endedAt, durationSec, layout,
 *                  locked: true, url: null, parts: [] } }
 *   Public fields only: never a media URL or presigned link, never the host's member id or the channel.
 *   The watch page then shows the "Sign up to watch this replay" pop-up over the video frame.
 *
 * Removed or unknown replays: 404 not_found (signed in or not).
 * Errors: 400 invalid_id, 404 not_found, 405, 429, 502 replay_failed, 503 replays_unavailable.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { errCode, tooMany } from "utils/live/api"
import { ipKey, limitHit } from "utils/live/auth"
import { memberCheck, mp4Keys, publicReplay, readMeta, REPLAY_ID_RE, replayConfigs, replayUrl, withFiles } from "utils/live/recording"

export const config = { maxDuration: 30 }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const cfg = replayConfigs(req, res)
	if (!cfg) return
	const { c, rc } = cfg
	const wait = limitHit(ipKey(req, "live-replay"), 120, 10 * 60 * 1000)
	if (wait) return tooMany(res, wait)
	const id = typeof req.query.id === "string" ? req.query.id : ""
	if (!REPLAY_ID_RE.test(id)) return res.status(400).json({ error: "invalid_id" })
	// Watching needs a signed-in member. Checked before any presigned link or file lookup. If the backend
	// cannot say, treat the caller as signed out (locked) so the page still renders.
	const member = (await memberCheck(req, c)) === "member"
	try {
		const first = await readMeta(rc, id)
		if (!first || first.removed || first.id !== id) return res.status(404).json({ error: "not_found" })
		if (!member) return res.status(200).json({ replay: { ...publicReplay(first), locked: true, url: null, parts: [] } })
		const m = await withFiles(rc, first, true)
		if (m.removed) return res.status(404).json({ error: "not_found" })
		const parts = mp4Keys(m).map((k) => replayUrl(rc, k))
		return res.status(200).json({ replay: { ...publicReplay(m), channel: m.channel, locked: false, ready: parts.length > 0, url: parts[0] || null, parts } })
	} catch (e) {
		console.error("live replay:", errCode(e))
		return res.status(502).json({ error: "replay_failed" })
	}
}
