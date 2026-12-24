import FrontLayout from "layout/FrontLayout"
import SEO from "components/SEO"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useCallback, useEffect, useState } from "react"
import { LiveBadge } from "components/live/LiveRules"
import ReportStream from "components/live/ReportStream"
import { useLiveStatus } from "components/live/useLiveStatus"

const LiveViewer = dynamic(() => import("components/live/LiveViewer"), { ssr: false })

type Stream = { id: string; title: string; hostName: string; petitionSlug: string | null; startedAt: string | null; live: boolean; viewers: number | null }

const WatchPage = (): JSX.Element => {
	const { query, isReady } = useRouter()
	const channel = typeof query.id === "string" ? query.id : ""
	const ticket = typeof query.t === "string" ? query.t : ""
	const status = useLiveStatus()
	const [stream, setStream] = useState<Stream | null>(null)
	const [invalid, setInvalid] = useState(false)

	const load = useCallback(() => {
		if (!channel) return
		const q = `channel=${encodeURIComponent(channel)}${ticket ? `&t=${encodeURIComponent(ticket)}` : ""}`
		fetch(`/api/live/stream?${q}`)
			.then(async (r) => {
				if (r.status === 400) return setInvalid(true)
				if (!r.ok) return
				const d = await r.json()
				setStream(d.stream)
			})
			.catch(() => undefined)
	}, [channel, ticket])

	useEffect(() => {
		if (!isReady || !status.enabled) return
		load()
		const t = setInterval(load, 15000)
		return () => clearInterval(t)
	}, [isReady, status.enabled, load])

	return (
		<FrontLayout showFooter={false}>
			<>
				<SEO title={stream?.title || "Live stream"} description="A live stream on People Power." path="/live" />
				<div className="mx-auto max-w-4xl px-3 py-4">
					<Link href="/live">
						<a className="mb-3 inline-block text-sm">Back to all live streams</a>
					</Link>
					{status.loaded && !status.enabled && <p className="text-gray-700">Live streaming is not available right now.</p>}
					{invalid && <p className="text-gray-700">This link is not a valid live stream link.</p>}
					{!invalid && status.enabled && !stream && <p className="text-gray-600">Loading...</p>}
					{stream && !invalid && (
						<>
							{stream.live ? (
								<LiveViewer channel={stream.id} onNotLive={load} />
							) : (
								<div className="rounded-lg bg-gray-100 p-6 text-center text-sm text-gray-700">
									This stream is not live at the moment. It may have ended. Live streams are not recorded, so there is no replay.
								</div>
							)}
							<div className="mt-3 flex flex-wrap items-center gap-2">
								{stream.live && <LiveBadge />}
								{stream.live && stream.viewers !== null && <span className="text-xs text-gray-600">{stream.viewers} watching</span>}
							</div>
							<h1 className="mb-1 mt-2 text-xl font-bold">{stream.title}</h1>
							<p className="mb-2 text-sm text-gray-600">{stream.hostName}</p>
							{stream.petitionSlug && (
								<p className="mb-3 text-sm">
									<Link href={`/campaigns/${encodeURIComponent(stream.petitionSlug)}`}>
										<a className="font-bold">Read the petition linked to this stream</a>
									</Link>
								</p>
							)}
							<p className="mb-3 text-xs text-gray-600">This stream is not recorded or saved. Moderators may end it at any time.</p>
							<ReportStream channel={stream.id} />
						</>
					)}
				</div>
			</>
		</FrontLayout>
	)
}

export default WatchPage
