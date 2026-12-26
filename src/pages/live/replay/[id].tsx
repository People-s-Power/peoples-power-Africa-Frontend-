import FrontLayout from "layout/FrontLayout"
import SEO from "components/SEO"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useCallback, useEffect, useRef, useState } from "react"
import ReportStream from "components/live/ReportStream"
import ReplaySignUp from "components/live/ReplaySignUp"
import ReplayChat, { useReplayFloats } from "components/live/ReplayChat"
import ReplayComments from "components/live/ReplayComments"
import { ReactionFloats } from "components/live/LiveChat"
import { cleanTranscript, Transcript } from "utils/live/replayChat"
import { signInToken, useLiveStatus } from "components/live/useLiveStatus"
import { cleanPosterUrl, forgetRec, formatLength, formatWhen, recFor, REPLAY_ID_RE, replayHeaders, replayLoginHref, replaySignupHref } from "utils/live/replayClient"

type Replay = {
	id: string
	title: string
	hostName: string
	petitionSlug: string | null
	startedAt: string
	endedAt: string | null
	durationSec: number | null
	layout: "portrait" | "landscape"
	/** Signed out (or expired session): public fields only, no channel, no media URL. */
	locked?: boolean
	channel?: string
	ready?: boolean
	url: string | null
	parts: string[]
	/** Picture from the recording (shown to everyone), when the replay has one. */
	posterUrl?: string | null
	/** Members: a live chat transcript exists (GET /api/live/replay-chat). */
	hasChat?: boolean
	/** Members: the host's timeline post for this replay. */
	postId?: string | null
}

const ReplayPage = (): JSX.Element => {
	const { query, isReady } = useRouter()
	const id = typeof query.id === "string" ? query.id : ""
	const status = useLiveStatus()
	const [replay, setReplay] = useState<Replay | null>(null)
	// Signed out or expired: the API answers locked (no media URL) and the sign-up pop-up covers the video frame.
	const [state, setState] = useState<"loading" | "ok" | "not_found" | "removed" | "error">("loading")
	// Live chat replay (members): the transcript and the video's current time (seconds into the whole recording).
	const [chat, setChat] = useState<Transcript | null>(null)
	const [time, setTime] = useState(0)
	const partStarts = useRef<number[]>([0])
	const videoRef = useRef<HTMLVideoElement>(null)
	const [part, setPart] = useState(0)
	const [videoLength, setVideoLength] = useState<number | null>(null)
	const [videoError, setVideoError] = useState(false)
	const [myRec, setMyRec] = useState<string | null>(null)
	const [removeState, setRemoveState] = useState<"idle" | "removing" | "removed" | "failed">("idle")

	const load = useCallback(() => {
		if (!REPLAY_ID_RE.test(id)) return setState("not_found")
		fetch(`/api/live/replay?id=${encodeURIComponent(id)}`, { headers: replayHeaders(signInToken()), credentials: "same-origin" })
			.then(async (r) => {
				if (r.status === 404) {
					const e = await r.json().catch(() => null)
					return setState(e?.error === "removed" ? "removed" : "not_found")
				}
				if (r.status === 400) return setState("not_found")
				if (!r.ok) return setState("error")
				const d = await r.json()
				if (!d?.replay || d.replay.id !== id) return setState("error")
				// Never keep a media URL for a locked answer, whatever it says.
				const posterUrl = cleanPosterUrl(d.replay.posterUrl)
				setReplay(d.replay.locked ? { ...d.replay, posterUrl, locked: true, url: null, parts: [], channel: undefined } : { ...d.replay, posterUrl })
				setState("ok")
			})
			.catch(() => setState("error"))
	}, [id])

	useEffect(() => {
		if (!isReady || !status.loaded) return
		if (!status.replays) return setState("not_found")
		load()
		setMyRec(recFor(id))
	}, [isReady, status.loaded, status.replays, load, id])

	// Members: load the live chat transcript once (never for signed-out visitors).
	const wantChat = state === "ok" && !!replay && !replay.locked && !!replay.hasChat
	useEffect(() => {
		if (!wantChat) return
		let stop = false
		fetch(`/api/live/replay-chat?id=${encodeURIComponent(id)}`, { headers: replayHeaders(signInToken()), credentials: "same-origin" })
			.then((r) => (r.ok ? r.json() : null))
			.then((d) => !stop && setChat(cleanTranscript(d?.chat)))
			.catch(() => undefined)
		return () => {
			stop = true
		}
	}, [wantChat, id])
	const floats = useReplayFloats(chat, time)

	// While the MP4 is still being saved, check again every 20 seconds.
	useEffect(() => {
		if (state !== "ok" || !replay || replay.locked || replay.ready) return
		const t = setInterval(load, 20000)
		return () => clearInterval(t)
	}, [state, replay, load])

	const remove = async () => {
		if (!myRec || !window.confirm("Remove your replay? It will no longer be shown on People Power.")) return
		setRemoveState("removing")
		try {
			const r = await fetch("/api/live/record", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ action: "remove", rec: myRec }),
			})
			if (r.ok) {
				forgetRec(id)
				setRemoveState("removed")
			} else setRemoveState("failed")
		} catch {
			setRemoveState("failed")
		}
	}

	const locked = !!replay?.locked
	const src = locked ? "" : replay?.parts?.[part] || replay?.url || ""
	const here = `/live/replay/${id}`
	const length = formatLength(videoLength || replay?.durationSec || null)
	const portrait = replay?.layout === "portrait"

	return (
		<FrontLayout showFooter={false}>
			<>
				<SEO title={replay?.title ? `Replay: ${replay.title}` : "Replay"} description="A replay of a live stream on People Power." path={id ? `/live/replay/${id}` : "/live"} />
				<div className={`mx-auto ${chat ? "max-w-6xl" : "max-w-4xl"} px-3 py-4`}>
					<Link href="/live">
						<a className="mb-3 inline-block text-sm font-semibold text-[#0B6E4F]">← Back to Live</a>
					</Link>
					{state === "loading" && <p className="text-gray-600">Loading...</p>}
					{state === "removed" && (
						<div className="rounded-lg border border-gray-200 bg-white p-5 text-sm text-gray-700" data-testid="replay-removed">
							This replay was removed. It is no longer shown on People Power.
						</div>
					)}
					{state === "not_found" && (
						<div className="rounded-lg border border-gray-200 bg-white p-5 text-sm text-gray-700">This replay is not available. It may have been removed.</div>
					)}
					{state === "error" && (
						<div className="rounded-lg border border-gray-200 bg-white p-5 text-sm text-gray-700">We could not load this replay. Please try again later.</div>
					)}
					{state === "ok" && replay && removeState === "removed" && (
						<div className="rounded-lg border border-[#8FE3A2] bg-[#EBFFEB] p-5 text-sm text-gray-800">Your replay has been removed. It is not shown on People Power.</div>
					)}
					{state === "ok" && replay && removeState !== "removed" && (
						<div className={chat ? "grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" : ""}>
							<div className="min-w-0">
								{locked ? (
									<ReplaySignUp title={replay.title} portrait={portrait} signupHref={replaySignupHref(here)} loginHref={replayLoginHref(here)} posterUrl={replay.posterUrl} />
								) : replay.ready && src ? (
									<div className="relative mx-auto overflow-hidden rounded-lg bg-[#E5E7EB]" style={portrait ? { maxWidth: 420 } : undefined}>
										{chat && <ReactionFloats floats={floats} />}
										<video
											key={src}
											src={src}
											poster={replay.posterUrl || undefined}
											controls
											playsInline
											preload="metadata"
											className="block w-full bg-[#E5E7EB]"
											style={{ aspectRatio: portrait ? "9 / 16" : "16 / 9", maxHeight: "80vh" }}
											ref={videoRef}
											onLoadedMetadata={(e) => {
												const d = (e.currentTarget as HTMLVideoElement).duration
												if (Number.isFinite(d) && d > 0 && replay.parts.length <= 1) setVideoLength(d)
												// Start of the next part in recording time (Agora starts a new MP4 after about 3 hours).
												if (Number.isFinite(d) && d > 0) partStarts.current[part + 1] = (partStarts.current[part] ?? part * 10800) + d
											}}
											onTimeUpdate={(e) => setTime((partStarts.current[part] ?? part * 10800) + (e.currentTarget as HTMLVideoElement).currentTime)}
											onSeeked={(e) => setTime((partStarts.current[part] ?? part * 10800) + (e.currentTarget as HTMLVideoElement).currentTime)}
											onError={() => setVideoError(true)}
										/>
									</div>
								) : (
									<div
										className="flex items-center justify-center rounded-lg p-6 text-center"
										style={{ aspectRatio: "16 / 9", background: "linear-gradient(135deg, #F3F4F6 0%, #E5E7EB 55%, #D1D5DB 100%)" }}
									>
										<div>
											<p className="m-0 text-base font-bold" style={{ color: "#1F2937" }}>
												Saving this replay…
											</p>
											<p className="m-0 mt-1 text-sm" style={{ color: "#4B5563" }}>
												It will be ready in a few minutes. This page checks again by itself.
											</p>
										</div>
									</div>
								)}
								{videoError && <p className="mt-2 text-sm text-red-600">The video could not be played. Reload the page to try again.</p>}
								{/* Phones: the live chat replay right under the video. Desktop: in the side column. */}
								{chat && (
									<div className="mt-3 md:hidden">
										<ReplayChat chat={chat} time={time} totalsAt="bottom" />
									</div>
								)}
								{!locked && replay.parts.length > 1 && (
									<div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Parts of this replay">
										{replay.parts.map((_p, i) => (
											<button
												key={i}
												type="button"
												onClick={() => {
													setPart(i)
													setVideoError(false)
												}}
												className={`rounded-full border px-3 py-1 text-xs font-semibold ${i === part ? "border-[#18C73E] bg-[#18C73E] text-gray-900" : "border-gray-300 bg-white text-gray-800"}`}
											>
												Part {i + 1}
											</button>
										))}
									</div>
								)}
								<div className="mt-3">
									<span className="inline-block rounded bg-[#EBFFEB] px-2 py-0.5 text-xs font-bold uppercase text-[#0B6E4F]">Replay</span>
									<h1 className="mb-1 mt-2 break-words text-xl font-bold text-gray-900">{replay.title}</h1>
									<p className="mb-2 text-sm text-gray-600">
										{replay.hostName} · {formatWhen(replay.startedAt)}
										{length && ` · ${length}`}
									</p>
									{replay.petitionSlug && (
										<p className="mb-3 text-sm">
											<Link href={`/campaigns/${encodeURIComponent(replay.petitionSlug)}`}>
												<a className="font-bold text-[#0B6E4F]">Read the petition linked to this stream</a>
											</Link>
										</p>
									)}
									<p className="mb-3 text-xs text-gray-600">This is a recording of a live stream on People Power. Moderators may remove it at any time.</p>
									<div className="flex flex-wrap items-start gap-4">
										{!locked && replay.channel && <ReportStream channel={replay.channel} replayId={replay.id} />}
										{!locked && myRec && (
											<button
												type="button"
												onClick={remove}
												disabled={removeState === "removing"}
												className="text-sm font-semibold text-red-700 underline disabled:opacity-50"
											>
												{removeState === "removing" ? "Removing..." : "Remove my replay"}
											</button>
										)}
									</div>
									{removeState === "failed" && <p className="mt-2 text-sm text-red-600">The replay could not be removed. Please try again.</p>}
								</div>
								{!locked && replay.postId && <ReplayComments postId={replay.postId} />}
							</div>
							{chat && (
								<div className="hidden min-w-0 md:block">
									<ReplayChat chat={chat} time={time} />
								</div>
							)}
						</div>
					)}
				</div>
			</>
		</FrontLayout>
	)
}

export default ReplayPage
