/**
 * Host studio: camera/mic preview, title, optional petition link, safety notice, then go live.
 * Browser-only (loaded with next/dynamic, ssr: false); the Agora SDK is imported on demand.
 */
import Link from "next/link"
import React, { useCallback, useEffect, useRef, useState } from "react"
import { SITE_URL } from "utils/siteConfig"
import { HTTP_URI } from "utils/constants"
import { rememberOwn } from "utils/live/feedLive"
import { forgetRec, layoutHint, rememberRec } from "utils/live/replayClient"
import { replayFailText } from "utils/live/recordFail"
import { LiveChatMobile, LiveChatSidePanel, ReactionFloats, useLiveChat } from "./LiveChat"
import { LiveBadge, LiveRulesList } from "./LiveRules"
import { liveErrorMessage, signInToken, useLiveStatus } from "./useLiveStatus"

type Phase = "setup" | "starting" | "live" | "ending" | "ended"
/** hostKey: only when replays are on; lets the studio start the replay recording (POST /api/live/record). */
type Session = { channel: string; ticket: string; appId: string; uid: number; token: string; hostProof?: string; hostKey?: string }
type Replay = { id: string; rec: string }
type ReplayState = "recording" | "saving" | "saved" | "removing" | "removed" | "remove_failed"

const TITLE_MAX = 100

/**
 * Tells the host's followers that they are live (backend POST /live/notify). Best effort: any
 * failure, including a 404 before the backend has this endpoint, is ignored and never affects the stream.
 */
async function notifyFollowers(title: string, link: string): Promise<number | null> {
	const token = signInToken()
	if (!token) return null
	try {
		const r = await fetch(`${HTTP_URI}/live/notify`, {
			method: "POST",
			headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
			body: JSON.stringify({ title: title.slice(0, TITLE_MAX), link }),
		})
		if (!r.ok) return null
		const d = await r.json().catch(() => null)
		return typeof d?.notified === "number" ? d.notified : null
	} catch {
		return null
	}
}

export default function HostStudio({ initialPetition }: { initialPetition?: string }): JSX.Element {
	const previewRef = useRef<HTMLDivElement>(null)
	const agoraRef = useRef<any>(null)
	const clientRef = useRef<any>(null)
	const micRef = useRef<any>(null)
	const camRef = useRef<any>(null)
	const sessionRef = useRef<Session | null>(null)
	const facingRef = useRef<"user" | "environment">("user")

	const [phase, setPhase] = useState<Phase>("setup")
	const [previewOn, setPreviewOn] = useState(false)
	const [previewError, setPreviewError] = useState("")
	const [title, setTitle] = useState("")
	const [petition, setPetition] = useState(initialPetition ? `${SITE_URL}/campaigns/${initialPetition}` : "")
	const [accepted, setAccepted] = useState(false)
	const [error, setError] = useState("")
	const [micMuted, setMicMuted] = useState(false)
	const [copied, setCopied] = useState(false)
	const copiedTimer = useRef<any>(null)
	useEffect(() => () => clearTimeout(copiedTimer.current), [])
	const [camOff, setCamOff] = useState(false)
	const [cameraCount, setCameraCount] = useState(0)
	const [viewers, setViewers] = useState<number | null>(null)
	const [endNote, setEndNote] = useState("")
	const [shareLink, setShareLink] = useState("")
	const [streamQuery, setStreamQuery] = useState("")
	const [notified, setNotified] = useState<number | null>(null)
	const [chatFor, setChatFor] = useState<{ channel: string; hostProof?: string } | null>(null)
	const status = useLiveStatus()
	// Replay recording (only when replays are on and the server started one). Any failure just means no replay.
	const [replay, setReplay] = useState<Replay | null>(null)
	const [replayState, setReplayState] = useState<ReplayState>("recording")
	const recRef = useRef<Replay | null>(null)
	// Why the replay recording did not start (safe code from /api/live/record), shown as a small note while live.
	const [replayFail, setReplayFail] = useState<string | null>(null)
	const stopPromiseRef = useRef<Promise<boolean> | null>(null)
	// Live comments and reactions while live. The host proof lets the host delete any comment.
	const chat = useLiveChat(phase === "live" && chatFor ? chatFor.channel : "", chatFor?.hostProof)

	const closeTracks = useCallback(() => {
		try {
			micRef.current?.close()
			camRef.current?.close()
		} catch {
			// ignore
		}
		micRef.current = null
		camRef.current = null
	}, [])

	const startPreview = async () => {
		setPreviewError("")
		try {
			const AgoraRTC = agoraRef.current || (await import("agora-rtc-sdk-ng")).default
			agoraRef.current = AgoraRTC
			AgoraRTC.setLogLevel(3)
			const [mic, cam] = await AgoraRTC.createMicrophoneAndCameraTracks({}, { encoderConfig: "720p_1", facingMode: "user" } as any)
			micRef.current = mic
			camRef.current = cam
			if (previewRef.current) cam.play(previewRef.current, { mirror: true })
			setPreviewOn(true)
			AgoraRTC.getCameras()
				.then((list: any[]) => setCameraCount(list.length))
				.catch(() => setCameraCount(0))
		} catch (e: any) {
			const name = String(e?.name || e?.code || "")
			setPreviewError(
				/PERMISSION|NotAllowed/i.test(name) || /PERMISSION_DENIED/i.test(String(e?.message))
					? "Your browser blocked the camera or microphone. Allow access in your browser settings and try again."
					: "We could not start your camera and microphone. Check that no other app is using them and try again.",
			)
		}
	}

	const leaveAgora = useCallback(async () => {
		try {
			await clientRef.current?.leave()
		} catch {
			// ignore
		}
		clientRef.current = null
	}, [])

	/** Asks the server to stop the recording (once). Never blocks the end screen. */
	const stopReplay = useCallback((): Promise<boolean> | null => {
		const r = recRef.current
		if (!r) return stopPromiseRef.current
		recRef.current = null
		setReplayState("saving")
		stopPromiseRef.current = fetch("/api/live/record", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ action: "stop", rec: r.rec }),
		})
			.then((res) => res.ok)
			.catch(() => false)
			.then((ok) => {
				setReplayState((s) => (s === "saving" ? "saved" : s))
				return ok
			})
		return stopPromiseRef.current
	}, [])

	/** Starts the replay recording once the host is live. Best effort: the stream never waits for it. */
	const startReplay = async (s: Session) => {
		if (!s.hostKey) return
		try {
			const r = await fetch("/api/live/record", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					action: "start",
					channel: s.channel,
					ticket: s.ticket,
					hostKey: s.hostKey,
					layout: layoutHint(camRef.current?.getMediaStreamTrack?.(), window),
				}),
			})
			const d = await r.json().catch(() => null)
			if (!r.ok) {
				if (sessionRef.current?.channel === s.channel) setReplayFail(replayFailText(d, r.status))
				return
			}
			const id = d?.replay?.id
			const rec = d?.replay?.rec
			if (typeof id !== "string" || typeof rec !== "string") {
				if (sessionRef.current?.channel === s.channel) setReplayFail("bad_response")
				return
			}
			rememberRec(id, rec)
			recRef.current = { id, rec }
			setReplayState("recording")
			setReplay({ id, rec })
			// The host ended the stream while the recording was starting: stop it straight away.
			if (sessionRef.current?.channel !== s.channel) stopReplay()
		} catch {
			// no replay for this stream
			if (sessionRef.current?.channel === s.channel) setReplayFail("network")
		}
	}

	const removeReplay = async () => {
		if (!replay || !window.confirm("Remove your replay? It will no longer be shown on People Power.")) return
		setReplayState("removing")
		await (stopPromiseRef.current || Promise.resolve(true))
		try {
			const r = await fetch("/api/live/record", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ action: "remove", rec: replay.rec }),
			})
			if (r.ok) {
				forgetRec(replay.id)
				setReplayState("removed")
			} else setReplayState("remove_failed")
		} catch {
			setReplayState("remove_failed")
		}
	}

	const goLive = async () => {
		setError("")
		if (!title.trim()) return setError(liveErrorMessage("invalid_title"))
		if (!accepted) return setError(liveErrorMessage("rules_not_accepted"))
		if (!micRef.current || !camRef.current) return setError("Turn on your camera and microphone first.")
		setPhase("starting")
		let session: Session
		try {
			const token = signInToken()
			const r = await fetch("/api/live/start", {
				method: "POST",
				headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
				body: JSON.stringify({ title: title.trim(), petition: petition.trim() || undefined, acceptedRules: true }),
			})
			const d = await r.json().catch(() => ({}))
			if (!r.ok) {
				setPhase("setup")
				return setError(liveErrorMessage(d?.error))
			}
			session = d as Session
		} catch {
			setPhase("setup")
			return setError(liveErrorMessage(undefined))
		}
		sessionRef.current = session
		setStreamQuery(`channel=${encodeURIComponent(session.channel)}&t=${encodeURIComponent(session.ticket)}`)
		const link = `${SITE_URL}/live/${session.channel}?t=${encodeURIComponent(session.ticket)}`
		setShareLink(link)
		setNotified(null)
		setReplay(null)
		setReplayFail(null)
		recRef.current = null
		stopPromiseRef.current = null
		rememberOwn(session.channel)
		try {
			const AgoraRTC = agoraRef.current
			const client = AgoraRTC.createClient({ mode: "live", codec: "vp8" })
			clientRef.current = client
			client.on("connection-state-change", (cur: string, _prev: string, reason?: string) => {
				if (cur === "DISCONNECTED" && reason && /BANNED/i.test(reason)) {
					setEndNote("A moderator ended this stream.")
					finish()
				}
			})
			await client.setClientRole("host")
			await client.join(session.appId, session.channel, session.token, session.uid)
			await client.publish([micRef.current, camRef.current])
			setChatFor({ channel: session.channel, hostProof: typeof session.hostProof === "string" ? session.hostProof : undefined })
			setPhase("live")
			startReplay(session)
			notifyFollowers(title.trim(), link).then((n) => {
				if (sessionRef.current?.channel === session.channel) setNotified(n)
			})
		} catch {
			await leaveAgora()
			sessionRef.current = null
			setPhase("setup")
			setError("We could not connect to the live service. Please check your connection and try again.")
		}
	}

	// Ending a stream is leaving the channel. When a replay is being recorded, the recording is stopped too
	// (in the background; the end screen does not wait for it).
	const finish = useCallback(async () => {
		if (!sessionRef.current) return
		setPhase("ending")
		await leaveAgora()
		stopReplay()
		closeTracks()
		sessionRef.current = null
		setChatFor(null)
		setPreviewOn(false)
		setPhase("ended")
	}, [closeTracks, leaveAgora, stopReplay])

	// Viewer count.
	useEffect(() => {
		if (phase !== "live" || !streamQuery) return
		let stop = false
		const poll = async () => {
			try {
				const r = await fetch(`/api/live/stream?${streamQuery}`)
				if (stop || !r.ok) return
				const d = await r.json()
				setViewers(typeof d?.stream?.viewers === "number" ? d.stream.viewers : null)
			} catch {
				// try again next time
			}
		}
		poll()
		const t = setInterval(poll, 15000)
		return () => {
			stop = true
			clearInterval(t)
		}
	}, [phase, streamQuery])

	// Leave the channel when the page is closed or left, so the stream ends straight away.
	useEffect(() => {
		const onHide = () => {
			clientRef.current?.leave().catch(() => undefined)
			// Stop the replay recording too (otherwise it ends by itself 60 seconds after the host has gone).
			const r = recRef.current
			if (r && typeof navigator !== "undefined" && navigator.sendBeacon) {
				recRef.current = null
				try {
					navigator.sendBeacon("/api/live/record", new Blob([JSON.stringify({ action: "stop", rec: r.rec })], { type: "application/json" }))
				} catch {
					// ignore
				}
			}
		}
		window.addEventListener("pagehide", onHide)
		return () => {
			window.removeEventListener("pagehide", onHide)
			onHide()
			closeTracks()
		}
	}, [closeTracks])

	const toggleMic = async () => {
		if (!micRef.current) return
		await micRef.current.setMuted(!micMuted)
		setMicMuted(!micMuted)
	}
	const toggleCam = async () => {
		if (!camRef.current) return
		await camRef.current.setMuted(!camOff)
		setCamOff(!camOff)
	}
	const switchCamera = async () => {
		const cam = camRef.current
		if (!cam) return
		const next = facingRef.current === "user" ? "environment" : "user"
		try {
			await cam.setDevice({ facingMode: next })
			facingRef.current = next
		} catch {
			try {
				const list: any[] = await agoraRef.current.getCameras()
				if (list.length > 1) {
					const current = cam.getTrackLabel?.()
					const idx = list.findIndex((d) => d.label === current)
					await cam.setDevice(list[(idx + 1) % list.length].deviceId)
				}
			} catch {
				// keep the current camera
			}
		}
	}

	if (phase === "ended") {
		return (
			<div className="mx-auto max-w-xl rounded-lg border border-gray-200 bg-white p-5">
				<h1 className="mb-2 text-xl font-bold">Your stream has ended</h1>
				{endNote && <p className="text-sm text-gray-700">{endNote}</p>}
				{replay ? (
					<div className="mt-2 rounded border border-[#8FE3A2] bg-[#EBFFEB] p-3">
						{replayState === "removed" ? (
							<p className="m-0 text-sm text-gray-800">Your replay has been removed. It is not shown on People Power.</p>
						) : (
							<>
								<p className="m-0 text-sm font-bold text-[#0B6E4F]">{replayState === "saving" ? "Saving your replay…" : "Your replay is being saved"}</p>
								<p className="m-0 mt-1 text-sm text-gray-800">It will be ready on People Power in a few minutes.</p>
								<div className="mt-3 flex flex-wrap items-center gap-3">
									<Link href={`/live/replay/${replay.id}`}>
										<a className="rounded-full bg-[#18C73E] px-4 py-2 text-sm font-bold text-gray-900 no-underline hover:bg-[#12A833]">Open your replay</a>
									</Link>
									<button
										type="button"
										onClick={removeReplay}
										disabled={replayState === "removing"}
										className="rounded-full border border-red-600 bg-white px-4 py-2 text-sm font-bold text-red-700 disabled:opacity-50"
									>
										{replayState === "removing" ? "Removing..." : "Remove replay"}
									</button>
								</div>
								{replayState === "remove_failed" && <p className="m-0 mt-2 text-sm text-red-600">The replay could not be removed. Please try again.</p>}
							</>
						)}
					</div>
				) : (
					<p className="text-sm text-gray-700">Your stream was not recorded or saved.</p>
				)}
				<div className="mt-3 flex flex-wrap gap-3">
					<Link href="/live">
						<a className="rounded-full border border-gray-300 px-4 py-2 text-sm no-underline">All live streams</a>
					</Link>
				</div>
			</div>
		)
	}

	const live = phase === "live"

	const copyShareLink = async () => {
		let ok = false
		try {
			if (navigator.clipboard?.writeText) {
				await navigator.clipboard.writeText(shareLink)
				ok = true
			}
		} catch {
			ok = false
		}
		if (!ok) {
			// Fallback for browsers that block the Clipboard API (older phones, non-secure frames).
			try {
				const ta = document.createElement("textarea")
				ta.value = shareLink
				ta.setAttribute("readonly", "")
				ta.style.position = "fixed"
				ta.style.opacity = "0"
				document.body.appendChild(ta)
				ta.select()
				ok = document.execCommand("copy")
				document.body.removeChild(ta)
			} catch {
				ok = false
			}
		}
		if (ok) {
			setCopied(true)
			clearTimeout(copiedTimer.current)
			copiedTimer.current = setTimeout(() => setCopied(false), 2500)
		} else {
			window.prompt("Copy this link:", shareLink)
		}
	}
	return (
		<div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-[3fr_2fr]">
			<div>
				<div className="relative w-full overflow-hidden rounded-lg bg-black" style={{ aspectRatio: "16 / 9" }}>
					<div ref={previewRef} className="absolute inset-0" />
					{!previewOn && (
						<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center text-white">
							<p className="text-sm">Your camera preview will appear here.</p>
							<button type="button" onClick={startPreview} className="rounded-full bg-white px-4 py-2 text-sm font-bold text-gray-900">
								Turn on camera and microphone
							</button>
						</div>
					)}
					{live && (
						<div className="absolute left-2 top-2 flex items-center gap-2">
							<LiveBadge />
							{viewers !== null && <span className="rounded bg-black/60 px-2 py-0.5 text-xs text-white">{viewers} watching</span>}
						</div>
					)}
					{camOff && previewOn && <div className="absolute inset-0 flex items-center justify-center text-sm text-white">Camera is off</div>}
					{live && <ReactionFloats floats={chat.floats} />}
				</div>
				{live && <LiveChatMobile chat={chat} loginHref="/login" />}
				{previewError && <p className="mt-2 text-sm text-red-600">{previewError}</p>}
				{previewOn && (
					<div className="mt-3 flex flex-wrap gap-2">
						<button type="button" onClick={toggleMic} className="rounded-full border border-gray-300 px-4 py-2 text-sm">
							{micMuted ? "Unmute microphone" : "Mute microphone"}
						</button>
						<button type="button" onClick={toggleCam} className="rounded-full border border-gray-300 px-4 py-2 text-sm">
							{camOff ? "Turn camera on" : "Turn camera off"}
						</button>
						{cameraCount > 1 && (
							<button type="button" onClick={switchCamera} className="rounded-full border border-gray-300 px-4 py-2 text-sm">
								Switch camera
							</button>
						)}
						{live && (
							<button
								type="button"
								onClick={() => window.confirm("End your live stream now?") && finish()}
								className="rounded-full bg-red-600 px-4 py-2 text-sm font-bold text-white"
							>
								End stream
							</button>
						)}
					</div>
				)}
				{/* Desktop: live comments directly under the video and its controls. Phones use LiveChatMobile above. */}
				{live && (
					<div className="mt-3">
						<LiveChatSidePanel chat={chat} loginHref="/login" />
					</div>
				)}
			</div>

			<div className="rounded-lg border border-gray-200 bg-white p-4">
				{live ? (
					<>
						<h2 className="mb-1 text-lg font-bold">You are live</h2>
						<p className="mb-2 text-sm text-gray-700">{title}</p>
						<p className="text-sm text-gray-700">
							Share this link:{" "}
							<a className="break-all" href={shareLink} target="_blank" rel="noreferrer">
								{shareLink}
							</a>
						</p>
						<button
							type="button"
							className={`mt-2 rounded-full border px-3 py-1 text-xs ${copied ? "border-green-600 bg-green-50 text-green-700 font-semibold" : "border-gray-300"}`}
							onClick={() => copyShareLink()}
							aria-live="polite"
						>
							{copied ? "✓ Link copied" : "Copy link"}
						</button>
						{notified !== null && notified > 0 && (
							<p className="mt-2 text-xs text-gray-600">
								We let your {notified === 1 ? "follower" : `${notified} followers`} know that you are live.
							</p>
						)}
						<p className="mt-2 text-xs text-gray-600">
							{replay
								? "This stream is being recorded. When you end it, the replay is shown on People Power (you can remove it). Comments are not saved after the stream ends."
								: "This stream is not recorded or saved. When you end it, it is gone. Comments are not saved after the stream ends."}
						</p>
						{!replay && replayFail && (
							<p className="mt-1 text-xs text-gray-500" role="status" data-testid="replay-fail">
								Replay recording didn&apos;t start ({replayFail}). Your live stream is not affected.
							</p>
						)}
						{chat.isHost && <p className="mt-1 text-xs text-gray-600">You can delete any comment on your stream.</p>}
					</>
				) : (
					<form
						onSubmit={(e) => {
							e.preventDefault()
							goLive()
						}}
					>
						<h2 className="mb-3 text-lg font-bold">Go live</h2>
						<label className="mb-3 block text-sm font-semibold">
							Title (required)
							<input
								className="mt-1 w-full rounded border border-gray-300 p-2 text-sm font-normal"
								value={title}
								maxLength={TITLE_MAX}
								onChange={(e) => setTitle(e.target.value)}
								placeholder="What is happening?"
								required
							/>
							<span className="text-xs font-normal text-gray-500">
								{title.length}/{TITLE_MAX}
							</span>
						</label>
						<label className="mb-3 block text-sm font-semibold">
							Link to a petition (optional)
							<input
								className="mt-1 w-full rounded border border-gray-300 p-2 text-sm font-normal"
								value={petition}
								onChange={(e) => setPetition(e.target.value)}
								placeholder={`${SITE_URL}/campaigns/...`}
							/>
						</label>
						<div className="mb-3 rounded border border-[#8FE3A2] bg-[#EBFFEB] p-3">
							<p className="mb-2 text-sm font-bold">Before you go live</p>
							<LiveRulesList recorded={status.replays} />
							<label className="mt-3 flex items-start gap-2 text-sm">
								<input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-1" />
								<span>I have read these rules and I will follow them.</span>
							</label>
						</div>
						{error && <p className="mb-2 text-sm text-red-600">{error}</p>}
						<button
							type="submit"
							disabled={phase !== "setup" || !previewOn}
							className="w-full rounded-full bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
						>
							{phase === "starting" ? "Starting..." : "Go live now"}
						</button>
						{!previewOn && <p className="mt-2 text-xs text-gray-600">Turn on your camera and microphone to continue.</p>}
					</form>
				)}
			</div>
		</div>
	)
}
