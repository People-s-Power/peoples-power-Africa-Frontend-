import FrontLayout from "layout/FrontLayout"
import SEO from "components/SEO"
import Link from "next/link"
import React, { useEffect, useState } from "react"
import { useGoLive } from "components/live/GoLive"
import { LiveBadge } from "components/live/LiveRules"
import ReplaysSection from "components/live/Replays"
import { useLiveStatus } from "components/live/useLiveStatus"

type Item = { id: string; title: string; hostName: string; viewers: number }

const LivePage = (): JSX.Element => {
	const status = useLiveStatus()
	const { start, modal } = useGoLive()
	const [live, setLive] = useState<Item[] | null>(null)
	const [failed, setFailed] = useState(false)

	useEffect(() => {
		if (!status.enabled) return
		let stop = false
		const load = () =>
			fetch("/api/live/list")
				.then((r) => (r.ok ? r.json() : Promise.reject()))
				.then((d) => {
					if (stop) return
					setLive(Array.isArray(d.live) ? d.live : [])
					setFailed(false)
				})
				.catch(() => !stop && setFailed(true))
		load()
		const t = setInterval(load, 30000)
		return () => {
			stop = true
			clearInterval(t)
		}
	}, [status.enabled])

	return (
		<FrontLayout showFooter={false}>
			<>
				<SEO title="Live" description="Watch live streams from People Power members." path="/live" />
				<div className="mx-auto max-w-5xl px-3 py-4">
					<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
						<h1 className="m-0 text-2xl font-bold">Live</h1>
						{status.enabled && (
							<button type="button" onClick={() => start()} className="rounded-full border border-red-600 px-4 py-2 text-sm font-bold text-red-700">
								🔴 Go Live
							</button>
						)}
					</div>
					{modal}
					{status.loaded && !status.enabled && <p className="text-gray-700">Live streaming is not available right now.</p>}
					{status.enabled && (
						<>
							<h2 className="mb-2 text-lg font-bold">Live now</h2>
							{failed && <p className="text-sm text-red-600">We could not load the streams. Please try again later.</p>}
							{!live && !failed && <p className="text-sm text-gray-600">Loading...</p>}
							{live && live.length === 0 && <p className="mb-6 text-sm text-gray-600">Nobody is live at the moment.</p>}
							{live && live.length > 0 && (
								<ul className="mb-6 grid list-none gap-3 p-0 sm:grid-cols-2">
									{live.map((s) => (
										<li key={s.id} className="rounded-lg border border-gray-200 bg-white p-3">
											<div className="mb-1 flex items-center gap-2">
												<LiveBadge />
												<span className="text-xs text-gray-600">{s.viewers} watching</span>
											</div>
											<p className="mb-1 font-bold">{s.title}</p>
											<p className="mb-2 text-sm text-gray-600">{s.hostName}</p>
											<Link href={`/live/${s.id}`}>
												<a className="rounded-full bg-warning px-4 py-1.5 text-sm font-bold text-white no-underline">Watch</a>
											</Link>
										</li>
									))}
								</ul>
							)}
							{status.replays ? (
								<ReplaysSection />
							) : (
								<>
									<h2 className="mb-1 mt-6 text-lg font-bold">Replays</h2>
									<p className="text-sm text-gray-600">Replays are coming soon. For now, live streams are not recorded or saved.</p>
								</>
							)}
						</>
					)}
				</div>
			</>
		</FrontLayout>
	)
}

export default LivePage
