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
 *   Public fields only: never a media URL, never the host's member id or the channel.
 *   The watch page then shows the "Sign up to watch this replay" pop-up over the video frame.
 *
 * Both answers carry `posterUrl` (poster/<id>.jpg: CDN or presigned GET, valid 5-6 h) when the replay has a
 * poster picture (meta.poster, else one ListObjectsV2 check for its key); otherwise the field is left out.
 *
 * Members also get `hasChat` (a live chat transcript exists: GET /api/live/replay-chat) and `postId` (the
 * host's timeline post for the replay, or null).
 *
 * Unknown replays: 404 not_found; removed replays: 404 removed (signed in or not).
 * Errors: 400 invalid_id, 404 not_found, 405, 429, 502 replay_failed, 503 replays_unavailable.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { errCode, tooMany } from "utils/live/api"
import { ipKey, limitHit } from "utils/live/auth"
import { hasPoster, memberCheck, mp4Keys, posterUrlFor, publicReplay, readMeta, REPLAY_ID_RE, replayConfigs, replayUrl, withFiles } from "utils/live/recording"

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
		if (!first || first.id !== id) return res.status(404).json({ error: "not_found" })
		// Removed (by the host or a moderator): 404 with its own code so the page can say so (e.g. from the post).
		if (first.removed) return res.status(404).json({ error: "removed" })
		// The poster picture is shown to everyone (owner decision), signed in or not.
		const poster = (await hasPoster(rc, first)) ? { posterUrl: posterUrlFor(rc, id, first.posterV) } : {}
		if (!member) return res.status(200).json({ replay: { ...publicReplay(first), ...poster, locked: true, url: null, parts: [] } })
		const m = await withFiles(rc, first, true)
		if (m.removed) return res.status(404).json({ error: "removed" })
		const parts = mp4Keys(m).map((k) => replayUrl(rc, k))
		return res.status(200).json({
			replay: {
				...publicReplay(m),
				...poster,
				channel: m.channel,
				locked: false,
				ready: parts.length > 0,
				url: parts[0] || null,
				parts,
				hasChat: m.chat === true,
				postId: m.postId || null,
			},
		})
	} catch (e) {
		console.error("live replay:", errCode(e))
		return res.status(502).json({ error: "replay_failed" })
	}
}
