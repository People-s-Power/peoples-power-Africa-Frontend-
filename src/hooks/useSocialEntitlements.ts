import { useCallback, useEffect, useState } from "react"
import { useRecoilValue } from "recoil"
import { ActiveProfileAtom } from "@/atoms/ActiveProfileAtom"
import {
	ALL_CHANNEL_IDS,
	CONNECT_PLATFORM_TO_IDS,
	MESSAGING_CHANNEL_TO_ID,
	POSTING_PLATFORM_TO_ID,
	SocialBillingStatus,
	hasAuthToken,
	socialBillingApi,
} from "@/lib/social-billing"

/**
 * GET /social-billing/status for the current owner, cached in module scope (60s) and
 * shared by every component on the page. On ANY error, or when signed out, we assume
 * everything is entitled, so a billing outage can never lock people out. Gating UI must
 * only show when `enforcement` is true (it ships off).
 */

const TTL_MS = 60_000

export const OPEN_STATUS: SocialBillingStatus = {
	exempt: false,
	enforcement: false,
	status: "none",
	channels: [],
	entitled: ALL_CHANNEL_IDS,
}

type Entry = { at: number; data: SocialBillingStatus; failed: boolean }
const cache = new Map<string, Entry>()
const inflight = new Map<string, Promise<Entry>>()
const listeners = new Set<() => void>()

const keyFor = (orgId?: string | null) => (orgId ? `org:${orgId}` : "user")

const load = (orgId?: string | null, force = false): Promise<Entry> => {
	const key = keyFor(orgId)
	const hit = cache.get(key)
	if (!force && hit && Date.now() - hit.at < TTL_MS) return Promise.resolve(hit)
	const running = inflight.get(key)
	if (running) return running
	const p = socialBillingApi
		.status(orgId)
		.then((data): Entry => {
			const ok = data && typeof data === "object" && Array.isArray((data as any).entitled)
			return ok ? { at: Date.now(), data, failed: false } : { at: Date.now(), data: OPEN_STATUS, failed: true }
		})
		.catch((): Entry => ({ at: Date.now(), data: OPEN_STATUS, failed: true }))
		.then((entry) => {
			cache.set(key, entry)
			inflight.delete(key)
			return entry
		})
	inflight.set(key, p)
	return p
}

/** Drop the cache (e.g. after checkout or a channel change) and re-fetch for every mounted hook. */
export const refreshSocialEntitlements = () => {
	cache.clear()
	listeners.forEach((fn) => fn())
}

/**
 * @param orgId  the org being acted as; `null` = personal; `undefined` = follow the active profile.
 */
export function useSocialEntitlements(orgId?: string | null) {
	const activeProfile = useRecoilValue(ActiveProfileAtom)
	const resolvedOrgId = orgId === undefined ? (activeProfile?.type === "org" ? activeProfile.id : null) : orgId || null
	const key = keyFor(resolvedOrgId)
	const [entry, setEntry] = useState<Entry | null>(() => cache.get(key) || null)
	const [tick, setTick] = useState(0)

	useEffect(() => {
		const fn = () => setTick((t) => t + 1)
		listeners.add(fn)
		return () => {
			listeners.delete(fn)
		}
	}, [])

	useEffect(() => {
		let alive = true
		if (!hasAuthToken()) {
			setEntry({ at: Date.now(), data: OPEN_STATUS, failed: false })
			return
		}
		setEntry(cache.get(key) || null)
		load(resolvedOrgId).then((e) => {
			if (alive) setEntry(e)
		})
		return () => {
			alive = false
		}
	}, [key, tick])

	const status = entry?.data || OPEN_STATUS
	const enforcement = status.enforcement === true
	const entitled = Array.isArray(status.entitled) ? status.entitled : ALL_CHANNEL_IDS

	/** True only when enforcement is on and a sold catalog channel isn't on the plan. */
	const isLocked = useCallback(
		(channelId?: string | null) => Boolean(enforcement && channelId && ALL_CHANNEL_IDS.includes(channelId) && !entitled.includes(channelId)),
		[enforcement, entitled],
	)
	const isPostingLocked = useCallback((platformKey: string) => isLocked(POSTING_PLATFORM_TO_ID[platformKey]), [isLocked])
	const isMessagingLocked = useCallback((channelKey: string) => isLocked(MESSAGING_CHANNEL_TO_ID[channelKey]), [isLocked])
	const isConnectLocked = useCallback(
		(platformKey: string) => {
			const ids = CONNECT_PLATFORM_TO_IDS[platformKey]
			return Boolean(ids && ids.length && ids.every((id) => isLocked(id)))
		},
		[isLocked],
	)

	return {
		status,
		loading: entry === null,
		failed: Boolean(entry?.failed),
		enforcement,
		entitled,
		orgId: resolvedOrgId,
		isLocked,
		isPostingLocked,
		isMessagingLocked,
		isConnectLocked,
		refresh: refreshSocialEntitlements,
	}
}

export default useSocialEntitlements
