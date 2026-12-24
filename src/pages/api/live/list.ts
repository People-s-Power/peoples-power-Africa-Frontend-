/**
 *   GET /api/live/list -> { live: [{ id, title, hostName, viewers }] }
 *
 * Built from Agora's channel list: every stream channel (see utils/live/channel.ts) whose host is
 * currently in it. Titles here are the short versions carried in the channel name.
 * Cached for 15 seconds per server instance to limit Agora API calls.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { channelUsers, listChannels } from "utils/live/agoraRest"
import { allowMethods, configOr503, errCode } from "utils/live/api"
import { parseChannelName } from "utils/live/channel"

export const config = { maxDuration: 30 }

type Item = { id: string; title: string; hostName: string; viewers: number }
const g = globalThis as unknown as { __ppLiveList?: { at: number; live: Item[] } }
const TTL_MS = 15000
const MAX_CHANNELS = 30

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const c = configOr503(res)
	if (!c) return
	if (!allowMethods(req, res, ["GET"])) return
	if (g.__ppLiveList && Date.now() - g.__ppLiveList.at < TTL_MS) return res.status(200).json({ live: g.__ppLiveList.live })
	try {
		const streams = (await listChannels(c)).map(parseChannelName).filter(Boolean).slice(0, MAX_CHANNELS)
		const checked = await Promise.all(
			streams.map(async (s) => {
				const u = await channelUsers(c, s!.channel).catch(() => null)
				return u && u.hostPresent ? { id: s!.channel, title: s!.title, hostName: s!.hostName, viewers: u.audience } : null
			}),
		)
		const live = checked.filter(Boolean) as Item[]
		g.__ppLiveList = { at: Date.now(), live }
		return res.status(200).json({ live })
	} catch (e) {
		console.error("live list:", errCode(e))
		return res.status(502).json({ error: "live_list_failed" })
	}
}
