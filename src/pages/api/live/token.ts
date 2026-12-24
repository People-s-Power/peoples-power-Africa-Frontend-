/**
 * Viewer token (no login needed).
 *
 *   GET /api/live/token?channel=<stream channel> -> { appId, channel, uid, token, role: "audience", expiresIn }
 *
 * Only issued while the host is in the channel. The token only allows joining (subscriber privileges);
 * it cannot publish audio or video.
 * Errors: 400 invalid_channel, 409 not_live, 405, 429 rate_limited, 502 live_check_failed, 503.
 */
import crypto from "crypto"
import type { NextApiRequest, NextApiResponse } from "next"
import { channelUsers } from "utils/live/agoraRest"
import { buildRtcToken } from "utils/live/agoraToken"
import { allowMethods, configOr503, errCode, tooMany } from "utils/live/api"
import { ipKey, limitHit } from "utils/live/auth"
import { parseChannelName } from "utils/live/channel"
import { TOKEN_TTL_SEC } from "utils/live/config"

export const config = { maxDuration: 30 }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const c = configOr503(res)
	if (!c) return
	if (!allowMethods(req, res, ["GET"])) return
	const wait = limitHit(ipKey(req, "live-token"), 30, 10 * 60 * 1000)
	if (wait) return tooMany(res, wait)
	const info = parseChannelName(req.query.channel)
	if (!info) return res.status(400).json({ error: "invalid_channel" })
	try {
		const users = await channelUsers(c, info.channel)
		if (!users.hostPresent) return res.status(409).json({ error: "not_live" })
	} catch (e) {
		console.error("live token:", errCode(e))
		return res.status(502).json({ error: "live_check_failed" })
	}
	const uid = crypto.randomInt(100000, 2147483647)
	const token = buildRtcToken(c.appId, c.appCertificate, info.channel, uid, "subscriber", TOKEN_TTL_SEC)
	return res.status(200).json({ appId: c.appId, channel: info.channel, uid, token, role: "audience", expiresIn: TOKEN_TTL_SEC })
}
