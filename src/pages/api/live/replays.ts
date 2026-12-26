/**
 *   GET /api/live/replays -> { replays: [{ id, title, hostName, petitionSlug, startedAt, endedAt, durationSec, layout }] }
 *
 * Signed-in members only while REPLAY_LIST_PUBLIC (utils/live/replayAccess.ts) is false, the default
 * (Authorization: Bearer <sign-in token> or the __ed_KEY cookie, checked with the backend before the cache
 * and before S3): 401 login_required when signed out, 502 auth_unavailable when the backend cannot be reached.
 * With REPLAY_LIST_PUBLIC true, anyone gets the list (metadata only; watching still needs a member).
 *
 * Newest first, at most 50. Built from the metadata files in S3 (meta/<id>.json; ids sort newest first, see
 * utils/live/recording.ts makeReplayId). Removed replays and replays whose MP4 is not in S3 yet are left out.
 * Recent replays without a known MP4 are looked up in S3 (Agora uploads the MP4 shortly after the stream
 * ends) and their metadata is updated. Cached for 60 seconds per server instance.
 * 503 replays_unavailable when replays are not configured (the /live page then shows no Replays section).
 * Items with a poster picture (poster/<id>.jpg) also carry `posterUrl` (CDN or presigned GET, valid 5-6 h).
 * Never media URLs, host member ids or channels.
 * Errors: 401 login_required, 405, 429, 502 auth_unavailable | replays_failed, 503 replays_unavailable.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { errCode, tooMany } from "utils/live/api"
import { ipKey, limitHit } from "utils/live/auth"
import {
	listMetaPage,
	mp4Keys,
	listPosterIds,
	posterUrlFor,
	publicReplay,
	readMeta,
	REPLAY_ID_RE,
	REPLAY_LIST_PUBLIC,
	replayConfigs,
	replayListCache,
	ReplayMeta,
	requireMember,
	withFiles,
} from "utils/live/recording"

export const config = { maxDuration: 30 }

const MAX_ITEMS = 50
const SCAN_KEYS = 120
const TTL_MS = 60000

/** Runs fn over items with at most `limit` at a time, keeping order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
	const out: R[] = new Array(items.length)
	let next = 0
	const worker = async () => {
		while (next < items.length) {
			const i = next++
			out[i] = await fn(items[i])
		}
	}
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
	return out
}

/** The route, for either list setting (tests use both); the default export follows REPLAY_LIST_PUBLIC. */
export const createReplaysHandler = (listPublic: boolean) => async (req: NextApiRequest, res: NextApiResponse) => {
	const cfg = replayConfigs(req, res)
	if (!cfg) return
	const { c, rc } = cfg
	const wait = limitHit(ipKey(req, "live-replays"), 60, 10 * 60 * 1000)
	if (wait) return tooMany(res, wait)
	// Members only (unless the list is public): checked before the cache, so a cached list is never served
	// to a signed-out caller.
	if (!listPublic && !(await requireMember(req, res, c))) return
	const cached = replayListCache.get(TTL_MS)
	if (cached) return res.status(200).json({ replays: cached })
	try {
		const page = await listMetaPage(rc, SCAN_KEYS)
		const ids = page.objects
			.map((o) => /^meta\/([a-z0-9]+)\.json$/.exec(o.key)?.[1] || "")
			.filter((id) => REPLAY_ID_RE.test(id))
			.sort()
		const metas = await mapLimit(ids, 10, async (id) => {
			const m = await readMeta(rc, id).catch(() => null)
			if (!m || m.removed || m.id !== id) return null
			return withFiles(rc, m)
		})
		const shown = metas.filter((m): m is ReplayMeta => !!m && !m.removed && mp4Keys(m).length > 0).slice(0, MAX_ITEMS)
		// Posters: trust meta.poster; only when some replay lacks the flag (e.g. a poster backfilled by hand),
		// list poster/ once (one call per list build, cached with the list). A failed listing just means no picture.
		const posters = shown.every((m) => m.poster) ? new Set<string>() : await listPosterIds(rc).catch(() => new Set<string>())
		const replays = shown.map((m) => {
			const item: ReturnType<typeof publicReplay> & { posterUrl?: string } = publicReplay(m)
			if (m.poster || posters.has(m.id)) item.posterUrl = posterUrlFor(rc, m.id, m.posterV)
			return item
		})
		replayListCache.set(replays)
		return res.status(200).json({ replays })
	} catch (e) {
		console.error("live replays:", errCode(e))
		return res.status(502).json({ error: "replays_failed" })
	}
}

export default createReplaysHandler(REPLAY_LIST_PUBLIC)
