/**
 * "Live now" on the feed: a polling hook, the strip of live streams, the sidebar count badge and a
 * small "<Name> is live" toast for streams that start while the user is on the page.
 * The list comes from GET /api/live/list (relative fetch: axios.defaults.baseURL is the backend).
 */
import Link from "next/link"
import React, { useEffect, useRef, useState } from "react"
import { cleanLiveList, LiveItem, newStreams, readOwn, readSeen, writeSeen } from "utils/live/feedLive"
import { useLiveStatus } from "./useLiveStatus"

const POLL_MS = 30000

export type LiveList = { live: LiveItem[]; loaded: boolean }

/** Live streams, refreshed every 30 seconds while the tab is visible. Empty when the feature is off. */
export function useLiveList(): LiveList {
	const status = useLiveStatus()
	const [state, setState] = useState<LiveList>({ live: [], loaded: false })
	useEffect(() => {
		if (!status.enabled) {
			setState({ live: [], loaded: false })
			return
		}
		let stop = false
		let timer: ReturnType<typeof setInterval> | null = null
		const load = () =>
			fetch("/api/live/list", { headers: { accept: "application/json" } })
				.then((r) => (r.ok ? r.json() : Promise.reject()))
				.then((d) => !stop && setState({ live: cleanLiveList(d), loaded: true }))
				.catch(() => undefined) // keep what we had; try again next time
		const startTimer = () => {
			if (!timer) timer = setInterval(load, POLL_MS)
		}
		const stopTimer = () => {
			if (timer) clearInterval(timer)
			timer = null
		}
		const onVisibility = () => {
			if (document.visibilityState === "visible") {
				load()
				startTimer()
			} else stopTimer()
		}
		if (document.visibilityState === "visible") {
			load()
			startTimer()
		}
		document.addEventListener("visibilitychange", onVisibility)
		return () => {
			stop = true
			stopTimer()
			document.removeEventListener("visibilitychange", onVisibility)
		}
	}, [status.enabled])
	return state
}

export function PulsingLiveBadge({ count }: { count?: number }): JSX.Element {
	return (
		<span className="inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none text-white">
			<span className="relative flex h-2 w-2" aria-hidden="true">
				<span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
				<span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
			</span>
			Live{typeof count === "number" ? ` ${count}` : ""}
		</span>
	)
}

/** Horizontally scrollable cards, one per live stream. Renders nothing when nobody is live. */
export function LiveNowStrip({ live }: { live: LiveItem[] }): JSX.Element | null {
	if (!live.length) return null
	return (
		<section className="mt-3 rounded-lg border border-gray-200 bg-white p-3" aria-label="Live now">
			<div className="mb-2 flex items-center justify-between">
				<h2 className="m-0 text-sm font-bold">Live now</h2>
				<Link href="/live">
					<a className="text-xs text-warning no-underline">See all</a>
				</Link>
			</div>
			<ul className="m-0 flex list-none gap-3 overflow-x-auto p-0 pb-1">
				{live.map((s) => (
					<li key={s.id} className="w-44 flex-none">
						<Link href={`/live/${s.id}`}>
							<a className="block h-full rounded-lg border border-red-200 bg-red-50 p-2 text-gray-900 no-underline hover:border-red-400">
								<div className="mb-1 flex items-center justify-between gap-2">
									<PulsingLiveBadge />
									<span className="text-[11px] text-gray-600">{s.viewers} watching</span>
								</div>
								<p className="m-0 line-clamp-2 break-words text-sm font-bold">{s.title}</p>
								<p className="m-0 truncate text-xs text-gray-600">{s.hostName}</p>
							</a>
						</Link>
					</li>
				))}
			</ul>
		</section>
	)
}

/**
 * Shows "<Name> is live: <title> - Watch" when a stream appears that this tab has not seen before
 * and that the user did not start. Only for signed-in users (enabled = true).
 */
export function LiveToast({ list, enabled }: { list: LiveList; enabled: boolean }): JSX.Element | null {
	const [toast, setToast] = useState<LiveItem | null>(null)
	const hideRef = useRef<ReturnType<typeof setTimeout> | null>(null)
	const { live, loaded } = list

	useEffect(() => {
		if (!enabled || !loaded) return
		// The first list this tab session only creates the "seen" record (see newStreams).
		const seen = readSeen()
		const fresh = newStreams(live, seen, readOwn())
		writeSeen([...(seen || []), ...live.map((s) => s.id)])
		if (fresh.length) {
			setToast(fresh[0])
			if (hideRef.current) clearTimeout(hideRef.current)
			hideRef.current = setTimeout(() => setToast(null), 15000)
		}
	}, [live, loaded, enabled])

	useEffect(() => () => {
		if (hideRef.current) clearTimeout(hideRef.current)
	}, [])

	if (!toast) return null
	return (
		<div className="fixed bottom-4 left-1/2 z-[1050] w-[92%] max-w-md -translate-x-1/2" role="status" aria-live="polite">
			<div className="flex items-center gap-3 rounded-lg border border-red-200 bg-white p-3 shadow-lg">
				<PulsingLiveBadge />
				<p className="m-0 min-w-0 flex-1 truncate text-sm">
					<span className="font-bold">{toast.hostName}</span> is live: {toast.title}
				</p>
				<Link href={`/live/${toast.id}`}>
					<a className="rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white no-underline" onClick={() => setToast(null)}>
						Watch
					</a>
				</Link>
				<button type="button" className="text-lg leading-none text-gray-500" aria-label="Close" onClick={() => setToast(null)}>
					&times;
				</button>
			</div>
		</div>
	)
}
