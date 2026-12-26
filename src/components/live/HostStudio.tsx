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
import { CANDIDATE_EVERY_MS, captureFrame, CoverCandidate, keepCandidates, POSTER_FIRST_MS, POSTER_RETRY_MS, uploadPoster } from "utils/live/poster"
import axios from "axios"
import { print } from "graphql"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { CREATE_POST } from "apollo/queries/postQuery"
import { SERVER_URL } from "utils/constants"
import { addComment, addReactions, CHAT_UPLOAD_EVERY_MS, emptyTranscript, fitTranscript, removeComments, secondsSince, Transcript } from "utils/live/replayChat"
import { postFailText, replayPostVariables } from "utils/live/replayPost"
import { LiveChatListener, LiveChatMobile, LiveChatSidePanel, ReactionFloats, useLiveChat } from "./LiveChat"
import StudioEndScreen, { PostState, ReplayState } from "./StudioEndScreen"
import CameraPrompt from "./CameraPrompt"
import LiveTitleAssist from "./LiveTitleAssist"
import { LiveBadge, LiveRulesAgree } from "./LiveRules"
import { liveErrorMessage, signInToken, useLiveStatus } from "./useLiveStatus"

type Phase = "setup" | "starting" | "live" | "ending" | "ended"
/** hostKey: only when replays are on; lets the studio start the replay recording (POST /api/live/record). */
type Session = { channel: string; ticket: string; appId: string; uid: number; token: string; hostProof?: string; hostKey?: string }
type Replay = { id: string; rec: string }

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
	// "Turn on your camera" side pop-up (setup only, while the camera is off). "Not now" tucks it away;
	// trying to go live without the camera brings it back.
	const [camPrompt, setCamPrompt] = useState(true)
	const [camBusy, setCamBusy] = useState(false)
	const dismissCamPrompt = useCallback(() => setCamPrompt(false), [])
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
	/** The replay of the current/last stream (recRef is cleared when the recording is stopped). */
	const replayRef = useRef<Replay | null>(null)
	// Why the replay recording did not start (safe code from /api/live/record), shown as a small note while live.
	const [replayFail, setReplayFail] = useState<string | null>(null)
	// Cover picture ("poster") for the replay: camera frames kept in memory as candidates (the first ~15 s in,
	// then every ~45 s; first + last 5); the chosen one is uploaded to poster/<id>.jpg. Never blocks anything.
	const posterRef = useRef<{ rec: string; tries: number } | null>(null)
	const posterTimer = useRef<ReturnType<typeof setTimeout>>()
	const candidateTimer = useRef<ReturnType<typeof setInterval>>()
	const coverSeq = useRef(0)
	const coverKeyRef = useRef<number | null>(null)
	const [covers, setCovers] = useState<CoverCandidate[]>([])
	const [coverKey, setCoverKey] = useState<number | null>(null)
	const [coverBusy, setCoverBusy] = useState<number | null>(null)
	const [coverToast, setCoverToast] = useState<string | null>(null)
	const coverToastTimer = useRef<ReturnType<typeof setTimeout>>()
	const stopPromiseRef = useRef<Promise<boolean> | null>(null)
	// Replay chat transcript: every live comment / deletion / reaction, timed from the start of the recording,
	// uploaded to S3 chat/<id>.json about every 30 s and at End (utils/live/replayChat.ts). In memory otherwise.
	const transcriptRef = useRef<Transcript>(emptyTranscript())
	const transcriptDirty = useRef(false)
	const recStartRef = useRef<number | null>(null)
	const hostUserIdRef = useRef<string | null>(null)
	const chatTimer = useRef<ReturnType<typeof setInterval>>()
	const chatListener = useRef<LiveChatListener>({
		host: (id) => {
			hostUserIdRef.current = id
		},
		comment: (c) => {
			const next = addComment(transcriptRef.current, c, secondsSince(recStartRef.current ?? Date.now()), hostUserIdRef.current)
			if (next !== transcriptRef.current) (transcriptRef.current = next), (transcriptDirty.current = true)
		},
		deleted: (ids) => {
			const next = removeComments(transcriptRef.current, ids)
			if (next !== transcriptRef.current) (transcriptRef.current = next), (transcriptDirty.current = true)
		},
		reactions: (counts, burst) => {
			transcriptRef.current = addReactions(transcriptRef.current, counts, burst, secondsSince(recStartRef.current ?? Date.now()))
			transcriptDirty.current = true
		},
	}).current
	// Automatic timeline post for the replay (host's personal account), created once at End.
	const user = useRecoilValue(UserAtom) as any
	const [post, setPost] = useState<PostState>({ state: "idle" })
	const postingRef = useRef(false)
	const createdPostRef = useRef<string | null>(null)
	const posterUploadedRef = useRef(false)
	const coverUploadRef = useRef<Promise<boolean> | null>(null)
	const titleRef = useRef("")
	// Live comments and reactions while live. The host proof lets the host delete any comment.
	const chat = useLiveChat(phase === "live" && chatFor ? chatFor.channel : "", chatFor?.hostProof, chatListener)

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
		setCamBusy(true)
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
			setCamPrompt(true)
		} finally {
			setCamBusy(false)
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

	/** One camera frame as a cover candidate (kept in memory only), or null when there is no usable frame. */
	const grabCandidate = useCallback((): CoverCandidate | null => {
		const image = captureFrame(camRef.current, previewRef.current?.querySelector("video"))
		if (!image) return null
		const c = { key: ++coverSeq.current, image }
		setCovers((list) => keepCandidates(list, c))
		return c
	}, [])

	/** Uploads a candidate as the replay's cover (replacing the previous one). */
	const applyCover = useCallback(async (c: CoverCandidate): Promise<boolean> => {
		const p = posterRef.current
		if (!p) return false
		setCoverBusy(c.key)
		const upload = uploadPoster(p.rec, c.image)
		coverUploadRef.current = upload
		const ok = await upload
		setCoverBusy(null)
		if (ok) {
			posterUploadedRef.current = true
			coverKeyRef.current = c.key
			setCoverKey(c.key)
		}
		return ok
	}, [])

	/** About 15 s in: first candidate, uploaded as the cover. Camera off (black frame): retry every 10 s, 6 times. */
	const schedulePoster = useCallback(
		(ms: number) => {
			clearTimeout(posterTimer.current)
			posterTimer.current = setTimeout(() => {
				const p = posterRef.current
				if (!p) return
				const c = grabCandidate()
				if (c) {
					if (coverKeyRef.current === null) applyCover(c)
					// Then one more candidate every ~45 s for the end-screen picker.
					clearInterval(candidateTimer.current)
					candidateTimer.current = setInterval(() => posterRef.current && grabCandidate(), CANDIDATE_EVERY_MS)
				} else if (++p.tries < 6) schedulePoster(POSTER_RETRY_MS)
			}, ms)
		},
		[grabCandidate, applyCover],
	)

	const stopPosterTimers = () => {
		clearTimeout(posterTimer.current)
		clearInterval(candidateTimer.current)
	}

	/** "Use this moment as cover": grab the current frame and upload it straight away. */
	const onUseMoment = async () => {
		const c = grabCandidate()
		if (!c) return showCoverToast("No picture yet. Is your camera on?")
		showCoverToast((await applyCover(c)) ? "Cover saved" : "Cover not saved. Please try again.")
	}

	const showCoverToast = (text: string) => {
		setCoverToast(text)
		clearTimeout(coverToastTimer.current)
		coverToastTimer.current = setTimeout(() => setCoverToast(null), 2500)
	}

	/** Sends the replay chat transcript (only when something changed). Best effort. */
	const uploadChat = useCallback(async (force = false): Promise<void> => {
		const r = posterRef.current
		if (!r || (!transcriptDirty.current && !force)) return
		transcriptDirty.current = false
		try {
			const res = await fetch("/api/live/record", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ action: "chat", rec: r.rec, chat: fitTranscript(transcriptRef.current) }),
			})
			if (!res.ok && res.status !== 400 && res.status !== 413) transcriptDirty.current = true
		} catch {
			transcriptDirty.current = true
		}
	}, [])

	const recordCall = async (body: object): Promise<{ status: number; d: any }> => {
		const r = await fetch("/api/live/record", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
		return { status: r.status, d: await r.json().catch(() => null) }
	}

	/**
	 * Posts the replay to the host's own timeline (feed createPost, personal account), once: the saved
	 * meta.postId is checked first, and a post created here is only saved (not created again) on retry.
	 */
	const postToTimeline = async (rep: Replay) => {
		if (postingRef.current) return
		postingRef.current = true
		setPost({ state: "posting" })
		try {
			const check = await recordCall({ action: "post", rec: rep.rec })
			if (check.status === 200 && typeof check.d?.postId === "string") return setPost({ state: "posted", postId: check.d.postId })
			let postId = createdPostRef.current
			if (!postId) {
				const authorId = user?.id || user?._id
				if (!authorId) throw new Error("you are not signed in")
				// Wait (up to 10 s) for the cover upload, so the post has its picture.
				await Promise.race([coverUploadRef.current || Promise.resolve(false), new Promise((r) => setTimeout(r, 10000))])
				const { data } = await axios.post(SERVER_URL + "/graphql", {
					query: print(CREATE_POST),
					variables: replayPostVariables(String(authorId), titleRef.current, rep.id, posterUploadedRef.current),
				})
				if (data?.errors?.length) throw new Error(data.errors[0].message)
				postId = data?.data?.createPost?._id
				if (typeof postId !== "string" || !postId) throw new Error("no post id")
				createdPostRef.current = postId
			}
			const saved = await recordCall({ action: "post", rec: rep.rec, postId })
			if (saved.status === 409 && typeof saved.d?.postId === "string") return setPost({ state: "posted", postId: saved.d.postId })
			// The post exists even if saving its id failed; show it (the replay page just won't link it yet).
			setPost({ state: "posted", postId })
		} catch (e) {
			setPost({ state: "failed", reason: postFailText(e) })
		} finally {
			postingRef.current = false
		}
	}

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
			replayRef.current = { id, rec }
			posterRef.current = { rec, tries: 0 }
			recStartRef.current = Date.now()
			if (sessionRef.current?.channel === s.channel) {
				schedulePoster(POSTER_FIRST_MS)
				clearInterval(chatTimer.current)
				chatTimer.current = setInterval(() => void uploadChat(), CHAT_UPLOAD_EVERY_MS)
			}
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
		// No camera yet: bring the "Turn on your camera" pop-up back (and still say what else is missing).
		const noCamera = !micRef.current || !camRef.current
		if (noCamera) setCamPrompt(true)
		if (!title.trim()) return setError(liveErrorMessage("invalid_title"))
		if (!accepted) return setError(liveErrorMessage("rules_not_accepted"))
		if (noCamera) return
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
		replayRef.current = null
		setReplayFail(null)
		stopPosterTimers()
		posterRef.current = null
		coverKeyRef.current = null
		setCovers([])
		setCoverKey(null)
		clearInterval(chatTimer.current)
		transcriptRef.current = emptyTranscript()
		transcriptDirty.current = false
		recStartRef.current = null
		hostUserIdRef.current = null
		posterUploadedRef.current = false
		coverUploadRef.current = null
		createdPostRef.current = null
		titleRef.current = title.trim()
		setPost({ state: "idle" })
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
		// One last candidate before the camera closes; it becomes the cover if there is none yet (short stream).
		stopPosterTimers()
		if (posterRef.current) {
			const last = grabCandidate()
			if (last && coverKeyRef.current === null) applyCover(last)
		}
		await leaveAgora()
		stopReplay()
		closeTracks()
		// Last transcript upload, then the timeline post (both in the background).
		clearInterval(chatTimer.current)
		const rep = replayRef.current
		if (posterRef.current) void uploadChat(true)
		if (rep) void postToTimeline(rep)
		sessionRef.current = null
		setChatFor(null)
		setPreviewOn(false)
		setPhase("ended")
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [closeTracks, leaveAgora, stopReplay, grabCandidate, applyCover, uploadChat])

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
			clearTimeout(posterTimer.current)
			clearInterval(candidateTimer.current)
			clearTimeout(coverToastTimer.current)
			clearInterval(chatTimer.current)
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
			<StudioEndScreen
				endNote={endNote}
				replay={replay}
				replayState={replayState}
				onRemove={removeReplay}
				covers={covers}
				coverKey={coverKey}
				coverBusy={coverBusy}
				onPickCover={(c) => void applyCover(c)}
				post={post}
				onRetryPost={() => replay && void postToTimeline(replay)}
			/>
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
							<p className="text-sm text-white/60">Your camera preview will appear here.</p>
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
				{live && <LiveChatMobile chat={chat} loginHref="/login" title={titleRef.current} />}
				{previewError && !(phase === "setup" && camPrompt) && <p className="mt-2 text-sm text-red-600">{previewError}</p>}
				<CameraPrompt open={phase === "setup" && !previewOn && camPrompt} busy={camBusy} error={previewError} onTurnOn={startPreview} onDismiss={dismissCamPrompt} />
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
						{live && replay && (
							<button
								type="button"
								onClick={onUseMoment}
								disabled={coverBusy !== null}
								className="rounded-full border border-[#18C73E] bg-white px-4 py-2 text-sm font-semibold text-[#0B6E4F] disabled:opacity-50"
								data-testid="use-moment"
							>
								Use this moment as cover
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
				{coverToast && (
					<p className="mt-2 text-sm font-semibold text-[#0B6E4F]" role="status">
						{coverToast}
					</p>
				)}
				{/* Desktop: live comments directly under the video and its controls. Phones use LiveChatMobile above. */}
				{live && (
					<div className="mt-3">
						<LiveChatSidePanel chat={chat} loginHref="/login" title={titleRef.current} />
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
								? "This stream is being recorded. When you end it, the replay is shown on People Power with its comments and reactions, and posted on your timeline (you can remove the replay)."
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
						<div className="mb-3">
							<label className="block text-sm font-semibold">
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
							{/* Speak the title or let AI suggest one (hidden when the assistant is off). */}
							<LiveTitleAssist title={title} petition={petition} maxLength={TITLE_MAX} onChange={setTitle} />
						</div>
						<label className="mb-3 block text-sm font-semibold">
							Link to a petition (optional)
							<input
								className="mt-1 w-full rounded border border-gray-300 p-2 text-sm font-normal"
								value={petition}
								onChange={(e) => setPetition(e.target.value)}
								placeholder={`${SITE_URL}/campaigns/...`}
							/>
						</label>
						<div className="mb-3">
							<LiveRulesAgree recorded={status.replays} accepted={accepted} onAccept={setAccepted} />
						</div>
						{error && <p className="mb-2 text-sm text-red-600">{error}</p>}
						<button
							type="submit"
							disabled={phase !== "setup"}
							className="w-full rounded-full bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
						>
							{phase === "starting" ? "Starting..." : "Go live now"}
						</button>
					</form>
				)}
			</div>
		</div>
	)
}
