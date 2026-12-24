/**
 *   GET /api/live/stream?channel=<stream channel>&t=<optional share-link ticket>
 *     -> { stream: { id, title, hostName, petitionSlug, startedAt, live, viewers } }
 *
 * For the watch page and the host studio. With a valid ticket the full title, host name and petition link
 * are returned; without one, the short title and first name carried in the channel name.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { channelUsers } from "utils/live/agoraRest"
import { allowMethods, configOr503, errCode, tooMany } from "utils/live/api"
import { ipKey, limitHit } from "utils/live/auth"
import { parseChannelName } from "utils/live/channel"
import { verifyTicket } from "utils/live/ticket"

export const config = { maxDuration: 30 }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const c = configOr503(res)
	if (!c) return
	if (!allowMethods(req, res, ["GET"])) return
	const wait = limitHit(ipKey(req, "live-stream"), 120, 10 * 60 * 1000)
	if (wait) return tooMany(res, wait)
	const info = parseChannelName(req.query.channel)
	if (!info) return res.status(400).json({ error: "invalid_channel" })
	const t = verifyTicket(c.appCertificate, req.query.t, info.channel)
	try {
		const u = await channelUsers(c, info.channel)
		return res.status(200).json({
			stream: {
				id: info.channel,
				title: t ? t.t : info.title,
				hostName: t ? t.h : info.hostName,
				petitionSlug: t ? t.p : null,
				startedAt: t && t.s ? new Date(t.s * 1000).toISOString() : null,
				live: u.hostPresent,
				viewers: u.hostPresent ? u.audience : null,
			},
		})
	} catch (e) {
		console.error("live stream:", errCode(e))
		return res.status(502).json({ error: "live_check_failed" })
	}
}
