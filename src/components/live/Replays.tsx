/**
 * "Replays" on /live (only when replays are on: GET /api/live/status replays: true).
 * Newest first, from GET /api/live/replays. While REPLAY_LIST_PUBLIC (utils/live/replayAccess.ts) is false,
 * members only: signed out (no sign-in token, or a 401 from the API when the session has expired) shows a
 * "Log in to watch replays" card that returns to /live. When it is true, signed-out visitors see the list and
 * each card opens the replay page, where the sign-up pop-up covers the video.
 * Quietly renders nothing if the list cannot be loaded for any other reason.
 */
import Link from "next/link"
import React, { useEffect, useState } from "react"
import { REPLAY_LIST_PUBLIC } from "utils/live/replayAccess"
import { cleanReplayList, formatLength, formatWhen, ReplayItem, replayHeaders, replayListMode, replayLoginHref, replaySignupHref } from "utils/live/replayClient"
import ReplayLogin from "./ReplayLogin"
import { signInToken } from "./useLiveStatus"

export function ReplayCard({ r }: { r: ReplayItem }): JSX.Element {
	const length = formatLength(r.durationSec)
	// Poster picture from the recording when there is one; the light-grey box otherwise (or if it fails to load).
	const [posterFailed, setPosterFailed] = useState(false)
	const poster = r.posterUrl && !posterFailed ? r.posterUrl : null
	return (
		<li className="min-w-0 overflow-hidden rounded-lg border border-[#8FE3A2] bg-white">
			<Link href={`/live/replay/${r.id}`}>
				<a className="block text-gray-900 no-underline" aria-label={`Watch the replay: ${r.title}`}>
					<div className="relative flex items-center justify-center overflow-hidden" style={{ aspectRatio: "16 / 9", background: "linear-gradient(135deg, #F3F4F6 0%, #E5E7EB 55%, #D1D5DB 100%)" }}>
						{poster && (
							<img
								src={poster}
								alt=""
								loading="lazy"
								decoding="async"
								onError={() => setPosterFailed(true)}
								className="absolute inset-0 block h-full w-full object-cover"
								data-testid="replay-poster"
							/>
						)}
						<span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-white text-xl" style={{ color: "#4B5563", boxShadow: "0 2px 8px rgba(0,0,0,0.15)" }} aria-hidden="true">
							▶
						</span>
						<span className="absolute left-2 top-2 rounded bg-black/50 px-2 py-0.5 text-[11px] font-bold uppercase" style={{ color: "#ffffff" }}>
							Replay
						</span>
						{length && (
							<span className="absolute bottom-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-xs font-semibold" style={{ color: "#ffffff" }}>
								{length}
							</span>
						)}
					</div>
					<div className="p-3">
						<p className="m-0 line-clamp-2 break-words text-sm font-bold text-gray-900">{r.title}</p>
						<p className="m-0 mt-1 truncate text-xs text-gray-600">
							{r.hostName} · {formatWhen(r.startedAt)}
						</p>
					</div>
				</a>
			</Link>
		</li>
	)
}

export default function ReplaysSection(): JSX.Element | null {
	const [list, setList] = useState<ReplayItem[] | null>(null)
	const [failed, setFailed] = useState(false)
	const [signedOut, setSignedOut] = useState(false)
	// Public list (REPLAY_LIST_PUBLIC) seen by a signed-out visitor: list shown, plus a small sign-up line.
	const [publicVisitor, setPublicVisitor] = useState(false)

	useEffect(() => {
		let stop = false
		const token = signInToken()
		const mode = replayListMode(token, REPLAY_LIST_PUBLIC)
		if (mode === "login") {
			setSignedOut(true)
			return
		}
		if (mode === "public") setPublicVisitor(true)
		fetch("/api/live/replays", { headers: replayHeaders(token), credentials: "same-origin" })
			.then((r) => {
				if (r.status === 401) {
					if (!stop) setSignedOut(true)
					return null
				}
				return r.ok ? r.json() : Promise.reject()
			})
			.then((d) => d && !stop && setList(cleanReplayList(d)))
			.catch(() => !stop && setFailed(true))
		return () => {
			stop = true
		}
	}, [])

	if (failed) return null
	return (
		<section className="mt-6" aria-label="Replays">
			<h2 className="mb-1 text-lg font-bold">Replays</h2>
			<p className={`${publicVisitor ? "mb-1" : "mb-3"} text-sm text-gray-600`}>Recordings of streams that have ended, newest first.</p>
			{publicVisitor && (
				<p className="mb-3 text-sm text-gray-700" data-testid="replays-signup-line">
					<Link href={replaySignupHref("/live")}>
						<a className="font-bold text-[#0B6E4F] underline underline-offset-2">Sign up free</a>
					</Link>{" "}
					to watch replays. Already a member?{" "}
					<Link href={replayLoginHref("/live")}>
						<a className="font-bold text-[#0B6E4F] underline underline-offset-2">Log in</a>
					</Link>
				</p>
			)}
			{signedOut && (
				<ReplayLogin
					href={replayLoginHref("/live")}
					title="Replays are for People Power members"
					text="Log in to watch recordings of streams that have ended."
					button="Log in to watch replays"
				/>
			)}
			{!signedOut && !list && <p className="text-sm text-gray-600">Loading...</p>}
			{list && list.length === 0 && <p className="text-sm text-gray-600">No replays yet. When a stream ends, its replay appears here.</p>}
			{list && list.length > 0 && (
				<ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-3 p-0 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3">
					{list.map((r) => (
						<ReplayCard key={r.id} r={r} />
					))}
				</ul>
			)}
		</section>
	)
}
