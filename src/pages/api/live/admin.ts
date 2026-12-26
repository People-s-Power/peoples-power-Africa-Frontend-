/**
 * Moderator: end a live stream, or remove a replay. Requires the header  x-live-admin-secret: <LIVE_ADMIN_SECRET>.
 *
 *   POST /api/live/admin { channel } -> { ok: true, bannedMinutes }
 *   POST /api/live/admin { replay: "<replay id>" } -> { ok: true, removed: "<replay id>" }
 *
 * Removing a replay sets removed: true in its metadata (the files stay in S3). Errors for replays:
 * 400 invalid_replay, 404 not_found, 502 remove_failed, 503 replays_unavailable.
 *
 * Uses Agora's kicking rule: everyone in the channel (host and viewers) is removed and nobody can join it
 * for 60 minutes. A new stream always gets a new channel name.
 * Errors: 400 invalid_channel, 401 unauthorized, 405, 429, 502 end_failed, 503.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { kickChannel } from "utils/live/agoraRest"
import { adminSecretOk, allowMethods, configOr503, errCode, tooMany } from "utils/live/api"
import { ipKey, limitHit } from "utils/live/auth"
import { parseChannelName } from "utils/live/channel"
import { MODERATOR_BAN_MINUTES } from "utils/live/config"
import { readMeta, recConfig, REPLAY_ID_RE, replayListCache, writeMeta } from "utils/live/recording"

export const config = { api: { bodyParser: { sizeLimit: "4kb" } }, maxDuration: 30 }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const c = configOr503(res)
	if (!c) return
	if (!allowMethods(req, res, ["POST"])) return
	if (!adminSecretOk(req, c)) {
		const wait = limitHit(ipKey(req, "live-admin-fail"), 20, 60 * 60 * 1000)
		if (wait) return tooMany(res, wait)
		return res.status(401).json({ error: "unauthorized" })
	}
	const body = req.body && typeof req.body === "object" ? req.body : {}
	if (body.replay !== undefined) return removeReplay(res, body.replay)
	const info = parseChannelName(body.channel)
	if (!info) return res.status(400).json({ error: "invalid_channel" })
	try {
		await kickChannel(c, info.channel, MODERATOR_BAN_MINUTES)
		console.log("live_admin_end " + JSON.stringify({ channel: info.channel, at: new Date().toISOString() }))
		return res.status(200).json({ ok: true, bannedMinutes: MODERATOR_BAN_MINUTES })
	} catch (e) {
		console.error("live admin:", errCode(e))
		return res.status(502).json({ error: "end_failed" })
	}
}

async function removeReplay(res: NextApiResponse, id: unknown) {
	const rc = recConfig()
	if (!rc) return res.status(503).json({ error: "replays_unavailable" })
	if (typeof id !== "string" || !REPLAY_ID_RE.test(id)) return res.status(400).json({ error: "invalid_replay" })
	try {
		const m = await readMeta(rc, id)
		if (!m) return res.status(404).json({ error: "not_found" })
		if (!m.removed) await writeMeta(rc, { ...m, removed: true, removedBy: "moderator", removedAt: new Date().toISOString() })
		replayListCache.clear()
		console.log("live_replay_removed " + JSON.stringify({ id, by: "moderator", at: new Date().toISOString() }))
		return res.status(200).json({ ok: true, removed: id })
	} catch (e) {
		console.error("live admin replay:", errCode(e))
		return res.status(502).json({ error: "remove_failed" })
	}
}
