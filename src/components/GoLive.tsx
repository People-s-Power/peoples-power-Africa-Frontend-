import React, { useCallback, useEffect, useRef, useState } from "react"
import axios from "axios"
import { print } from "graphql"
import { toast } from "react-toastify"
import { CREATE_POST } from "apollo/queries/postQuery"
import { HTTP_URI, SERVER_URL } from "utils/constants"
import { useLiveStatus } from "components/live/useLiveStatus"

/**
 * "Go Live": record an event straight from the phone camera and post it automatically.
 *
 * - Tap Go Live -> camera opens -> 3 second countdown (flip camera if needed) -> recording starts.
 * - While recording, the video is uploaded to Cloudinary in pieces (chunked upload), so the
 *   recording is mostly online by the time the person taps Stop.
 * - Every piece is also kept on the phone (IndexedDB) until the post is made, so a dead battery,
 *   a closed tab or a lost connection never loses the recording: next visit offers to post it.
 * - Stop -> the last piece is uploaded -> the post is created with no form to fill in.
 */

type Ticket = {
	cloudName: string
	apiKey: string
	timestamp: number
	signature: string
	folder: string
	publicId: string
	tags: string
	uploadUrl: string
	maxBytes: number
}

type Phase = "idle" | "starting" | "countdown" | "recording" | "finishing" | "posting" | "done" | "error"

const VIDEO_BPS = 1_000_000
const AUDIO_BPS = 64_000
const CHUNK_BYTES = 6 * 1024 * 1024 // Cloudinary: every piece but the last must be > 5 MB
const DB_NAME = "pp-golive"

// ---------- small IndexedDB helper (one recording at a time) ----------
function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, 1)
		req.onupgradeneeded = () => {
			const db = req.result
			if (!db.objectStoreNames.contains("chunks")) db.createObjectStore("chunks", { autoIncrement: true })
			if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta")
		}
		req.onsuccess = () => resolve(req.result)
		req.onerror = () => reject(req.error)
	})
}
async function dbDo<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
	const db = await openDb()
	return new Promise((resolve, reject) => {
		const tx = db.transaction(store, mode)
		const r = fn(tx.objectStore(store))
		tx.oncomplete = () => resolve(r.result)
		tx.onerror = () => reject(tx.error)
	})
}
const saveChunk = (b: Blob) => dbDo("chunks", "readwrite", (s) => s.add(b)).catch(() => undefined)
const allChunks = () => dbDo<Blob[]>("chunks", "readonly", (s) => s.getAll() as IDBRequest<Blob[]>).catch(() => [] as Blob[])
const saveMeta = (m: any) => dbDo("meta", "readwrite", (s) => s.put(m, "current")).catch(() => undefined)
const readMeta = () => dbDo<any>("meta", "readonly", (s) => s.get("current")).catch(() => null)
async function clearRecording() {
	await dbDo("chunks", "readwrite", (s) => s.clear()).catch(() => undefined)
	await dbDo("meta", "readwrite", (s) => s.delete("current")).catch(() => undefined)
}

// ---------- upload helpers ----------
async function getTicket(): Promise<Ticket> {
	const { data } = await axios.post(`${HTTP_URI}/live/recording/sign`, {})
	return data
}

function pickMime(): string {
	const options = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4;codecs=avc1,mp4a", "video/mp4"]
	if (typeof MediaRecorder === "undefined") return ""
	return options.find((m) => (MediaRecorder as any).isTypeSupported?.(m)) || ""
}

async function sendPiece(t: Ticket, uploadId: string, blob: Blob, start: number, total: number | null) {
	const end = start + blob.size - 1
	const form = new FormData()
	form.append("file", blob)
	form.append("api_key", t.apiKey)
	form.append("timestamp", String(t.timestamp))
	form.append("signature", t.signature)
	form.append("folder", t.folder)
	form.append("public_id", t.publicId)
	form.append("tags", t.tags)
	let lastErr: any
	for (let attempt = 0; attempt < 6; attempt++) {
		try {
			const res = await fetch(t.uploadUrl, {
				method: "POST",
				headers: {
					"X-Unique-Upload-Id": uploadId,
					"Content-Range": `bytes ${start}-${end}/${total === null ? -1 : total}`,
				},
				body: form,
			})
			const json = await res.json().catch(() => ({}))
			if (!res.ok) throw new Error(json?.error?.message || `Upload failed (${res.status})`)
			return json
		} catch (e) {
			lastErr = e
			await new Promise((r) => setTimeout(r, Math.min(15000, 1000 * 2 ** attempt)))
		}
	}
	throw lastErr
}

/** Upload a whole recording that is already complete (used when recovering after a crash). */
async function uploadWhole(blob: Blob) {
	const t = await getTicket()
	const uploadId = `${t.publicId}-r${Date.now()}`
	let start = 0
	let res: any
	while (start < blob.size) {
		const piece = blob.slice(start, Math.min(blob.size, start + CHUNK_BYTES))
		const last = start + piece.size >= blob.size
		res = await sendPiece(t, uploadId, piece, start, last ? blob.size : null)
		start += piece.size
	}
	return res
}

function playableUrl(secureUrl: string) {
	// Android records WebM; iPhones play MP4 more reliably. Cloudinary converts on request.
	return secureUrl.replace(/\.(webm|mkv)$/i, ".mp4")
}

async function createLivePost(authorId: string, authorName: string, url: string, startedAt: number) {
	const when = new Date(startedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
	const body = `🔴 Live recording${authorName ? ` by ${authorName}` : ""} · ${when}`
	let data: any
	try {
		;({ data } = await axios.post(SERVER_URL + "/graphql", {
			query: print(CREATE_POST),
			variables: { authorId, body, assets: [{ url, type: "video" }], categories: ["Human Rights Action"] },
		}))
	} catch (e: any) {
		// Show the server's reason instead of "Request failed with status code 400".
		const msg = e?.response?.data?.errors?.[0]?.message || e?.response?.data?.message
		throw new Error(msg ? `Could not post: ${msg}` : e?.message || "Could not post")
	}
	if (data?.errors?.length) throw new Error(data.errors[0].message)
	return data?.data?.createPost
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`

export default function GoLive({
	authorId,
	authorName,
	onPosted,
	onStreamLive,
}: {
	authorId?: string
	authorName?: string
	onPosted?: () => void
	/** When set, Go Live opens a small menu: "Record and post" (this component) or "Stream live" (live broadcast). */
	onStreamLive?: () => void
}) {
	const [phase, setPhase] = useState<Phase>("idle")
	const [menuOpen, setMenuOpen] = useState(false)
	const liveStatus = useLiveStatus()
	const menuRef = useRef<HTMLDivElement>(null)
	useEffect(() => {
		if (!menuOpen) return
		const close = (e: MouseEvent) => {
			if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
		}
		const esc = (e: KeyboardEvent) => {
			if (e.key === "Escape") setMenuOpen(false)
		}
		document.addEventListener("mousedown", close)
		document.addEventListener("keydown", esc)
		return () => {
			document.removeEventListener("mousedown", close)
			document.removeEventListener("keydown", esc)
		}
	}, [menuOpen])
	const [facing, setFacing] = useState<"environment" | "user">("environment")
	const [count, setCount] = useState(3)
	const [elapsed, setElapsed] = useState(0)
	const [maxSecs, setMaxSecs] = useState(600)
	const [progress, setProgress] = useState("")
	const [error, setError] = useState("")
	const [pending, setPending] = useState<any>(null)

	const videoRef = useRef<HTMLVideoElement>(null)
	const streamRef = useRef<MediaStream | null>(null)
	const recRef = useRef<MediaRecorder | null>(null)
	const ticketRef = useRef<Ticket | null>(null)
	const uploadIdRef = useRef("")
	const bufRef = useRef<Blob[]>([])
	const bufSizeRef = useRef(0)
	const sentRef = useRef(0)
	const queueRef = useRef<Promise<any>>(Promise.resolve())
	const startedRef = useRef(0)
	const timerRef = useRef<any>(null)
	const wakeRef = useRef<any>(null)
	const mimeRef = useRef("")
	const cancelledRef = useRef(false)

	// Offer to post a recording left unfinished last time.
	useEffect(() => {
		if (typeof indexedDB === "undefined") return
		readMeta().then(async (m) => {
			if (!m || !m.authorId) return
			const chunks = await allChunks()
			if (chunks.length) setPending(m)
			else clearRecording()
		})
	}, [])

	const stopCamera = () => {
		streamRef.current?.getTracks().forEach((t) => t.stop())
		streamRef.current = null
		try { wakeRef.current?.release?.() } catch (e) { }
		wakeRef.current = null
		clearInterval(timerRef.current)
	}
	useEffect(() => () => stopCamera(), [])

	// The preview element only exists while the overlay is open: attach the camera once it does.
	useEffect(() => {
		const v = videoRef.current
		if (v && streamRef.current && v.srcObject !== streamRef.current) {
			v.srcObject = streamRef.current
			v.play().catch(() => undefined)
		}
	})

	useEffect(() => {
		if (phase !== "recording" && phase !== "finishing") return
		const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = "" }
		window.addEventListener("beforeunload", warn)
		return () => window.removeEventListener("beforeunload", warn)
	}, [phase])

	const openCamera = useCallback(async (mode: "environment" | "user") => {
		streamRef.current?.getTracks().forEach((t) => t.stop())
		const stream = await navigator.mediaDevices.getUserMedia({
			video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
			audio: { echoCancellation: true, noiseSuppression: true },
		})
		streamRef.current = stream
		if (videoRef.current) {
			videoRef.current.srcObject = stream
			videoRef.current.play().catch(() => undefined)
		}
	}, [])

	const flushPieces = (final: boolean) => {
		const t = ticketRef.current
		if (!t) return
		let parts = bufRef.current
		if (!final) {
			// Keep the newest piece back so the final upload is never empty.
			const last = parts[parts.length - 1]
			if (!last || bufSizeRef.current - last.size < CHUNK_BYTES) return
			parts = parts.slice(0, -1)
			bufRef.current = [last]
			bufSizeRef.current = last.size
		} else {
			bufRef.current = []
			bufSizeRef.current = 0
		}
		if (!parts.length) return
		const blob = new Blob(parts, { type: mimeRef.current || "video/webm" })
		const start = sentRef.current
		sentRef.current += blob.size
		const total = final ? sentRef.current : null
		queueRef.current = queueRef.current.then(() => sendPiece(t, uploadIdRef.current, blob, start, total))
	}

	const start = async () => {
		if (!authorId) {
			toast.info("Please sign in to go live")
			return
		}
		if (!navigator.mediaDevices?.getUserMedia || !pickMime()) {
			toast.warn("This browser can't record video. Please use Chrome or Safari on your phone.")
			return
		}
		setError("")
		setElapsed(0)
		setPhase("starting")
		cancelledRef.current = false
		try {
			const [ticket] = await Promise.all([getTicket(), openCamera(facing)])
			ticketRef.current = ticket
			const secs = Math.floor((ticket.maxBytes * 0.9 * 8) / (VIDEO_BPS + AUDIO_BPS))
			setMaxSecs(Math.max(60, secs))
			setCount(3)
			setPhase("countdown")
		} catch (e: any) {
			stopCamera()
			const denied = e?.name === "NotAllowedError"
			setError(denied ? "Please allow the camera and microphone to go live." : e?.response?.data?.message || e?.message || "Could not start the camera.")
			setPhase("error")
		}
	}

	// 3-2-1, then record.
	useEffect(() => {
		if (phase !== "countdown") return
		if (count <= 0) {
			beginRecording()
			return
		}
		const id = setTimeout(() => setCount((c) => c - 1), 1000)
		return () => clearTimeout(id)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [phase, count])

	const beginRecording = async () => {
		const stream = streamRef.current
		const t = ticketRef.current
		if (!stream || !t) return
		await clearRecording()
		mimeRef.current = pickMime()
		uploadIdRef.current = `${t.publicId}-${Math.random().toString(36).slice(2, 10)}`
		bufRef.current = []
		bufSizeRef.current = 0
		sentRef.current = 0
		queueRef.current = Promise.resolve()
		startedRef.current = Date.now()
		await saveMeta({ authorId, authorName, startedAt: startedRef.current, mime: mimeRef.current })
		const rec = new MediaRecorder(stream, { mimeType: mimeRef.current, videoBitsPerSecond: VIDEO_BPS, audioBitsPerSecond: AUDIO_BPS })
		rec.ondataavailable = (ev) => {
			if (!ev.data || !ev.data.size || cancelledRef.current) return
			saveChunk(ev.data)
			bufRef.current.push(ev.data)
			bufSizeRef.current += ev.data.size
			flushPieces(false)
			// Phones don't always keep to the requested bitrate: stop before the file gets too big.
			const t = ticketRef.current
			if (t && sentRef.current + bufSizeRef.current >= t.maxBytes * 0.95) {
				toast.info("Maximum recording length reached. Posting now.")
				stop()
			}
		}
		rec.onstop = () => finish()
		recRef.current = rec
		rec.start(1000)
		try { wakeRef.current = await (navigator as any).wakeLock?.request?.("screen") } catch (e) { }
		setPhase("recording")
		timerRef.current = setInterval(() => {
			const s = (Date.now() - startedRef.current) / 1000
			setElapsed(s)
			if (s >= maxSecsRef.current) stop()
		}, 500)
	}
	const maxSecsRef = useRef(600)
	useEffect(() => { maxSecsRef.current = maxSecs }, [maxSecs])

	const stop = () => {
		clearInterval(timerRef.current)
		if (recRef.current && recRef.current.state !== "inactive") {
			setPhase("finishing")
			recRef.current.stop()
		}
	}

	const finish = async () => {
		stopCamera()
		if (cancelledRef.current) return
		setPhase("finishing")
		setProgress("Uploading the last part…")
		try {
			flushPieces(true)
			const res = await queueRef.current
			if (!res?.secure_url) throw new Error("The upload did not finish")
			setPhase("posting")
			await createLivePost(authorId as string, authorName || "", playableUrl(res.secure_url), startedRef.current)
			await clearRecording()
			setPhase("done")
			toast.success("Your live recording has been posted")
			onPosted?.()
			setTimeout(() => setPhase("idle"), 1500)
		} catch (e: any) {
			setError("We couldn't finish posting. Your recording is saved on this phone; tap \"Post it\" to try again.")
			setPhase("error")
			setPending(await readMeta())
		}
	}

	const cancel = async () => {
		if (phase === "recording" && !window.confirm("Discard this recording?")) return
		cancelledRef.current = true
		clearInterval(timerRef.current)
		try { recRef.current?.state !== "inactive" && recRef.current?.stop() } catch (e) { }
		stopCamera()
		await clearRecording()
		setPhase("idle")
	}

	const flip = async () => {
		const next = facing === "environment" ? "user" : "environment"
		setFacing(next)
		try { await openCamera(next) } catch (e) { toast.warn("Could not switch camera") }
	}

	const postPending = async () => {
		if (!pending) return
		setPhase("posting")
		setProgress("Uploading your saved recording…")
		try {
			const chunks = await allChunks()
			if (!chunks.length) throw new Error("Nothing was saved")
			const blob = new Blob(chunks, { type: pending.mime || "video/webm" })
			const res = await uploadWhole(blob)
			await createLivePost(pending.authorId, pending.authorName || "", playableUrl(res.secure_url), pending.startedAt || Date.now())
			await clearRecording()
			setPending(null)
			setPhase("done")
			toast.success("Your live recording has been posted")
			onPosted?.()
			setTimeout(() => setPhase("idle"), 1500)
		} catch (e: any) {
			setError(e?.response?.data?.message || e?.message || "Upload failed. Check your connection and try again.")
			setPhase("error")
		}
	}

	const discardPending = async () => {
		if (!window.confirm("Delete the saved recording?")) return
		await clearRecording()
		setPending(null)
		setPhase("idle")
	}

	const overlay = phase !== "idle"

	return (
		<>
			<div
				className="relative"
				ref={menuRef}
				onMouseEnter={() => onStreamLive && setMenuOpen(true)}
				onMouseLeave={() => onStreamLive && setMenuOpen(false)}
			>
				<div
					className="flex cursor-pointer"
					onClick={() => (onStreamLive ? setMenuOpen(true) : start())}
					title={onStreamLive ? undefined : "Record an event live and post it"}
					role="button"
					aria-haspopup={onStreamLive ? "menu" : undefined}
					aria-expanded={onStreamLive ? menuOpen : undefined}
				>
					<span className="relative my-auto w-6 h-6 flex items-center justify-center">
						<span className="absolute inline-flex w-4 h-4 rounded-full bg-red-500 opacity-40 animate-ping" />
						<span className="relative inline-flex w-3 h-3 rounded-full bg-red-600" />
					</span>
					<div className="my-auto text-sm ml-2 text-red-600 font-semibold">Go Live</div>
				</div>
				{onStreamLive && menuOpen && (
					<div role="menu" className="absolute right-0 top-full pt-2 z-[55] w-64 text-left">
					<div className="bg-white border border-gray-200 rounded-lg shadow-lg py-1">
						<button
							type="button"
							role="menuitem"
							className="w-full text-left px-3 py-2 hover:bg-gray-50"
							onClick={() => {
								setMenuOpen(false)
								start()
							}}
						>
							<div className="text-sm font-semibold">Record and post</div>
							<div className="text-xs text-gray-500">Record an event. It is posted to your feed when you stop.</div>
						</button>
						<button
							type="button"
							role="menuitem"
							className="w-full text-left px-3 py-2 hover:bg-gray-50"
							onClick={() => {
								setMenuOpen(false)
								onStreamLive()
							}}
						>
							<div className="text-sm font-semibold">Stream live</div>
							<div className="text-xs text-gray-500">
								{liveStatus.replays ? "Broadcast now. People watch in real time. A replay is saved on People Power." : "Broadcast now. People watch in real time. Not recorded."}
							</div>
						</button>
					</div>
					</div>
				)}
			</div>

			{pending && phase === "idle" && (
				<div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] bg-white shadow-lg border border-red-200 rounded-lg p-3 text-sm flex items-center gap-3 w-[92%] max-w-md">
					<span className="w-3 h-3 rounded-full bg-red-600 shrink-0" />
					<span className="flex-1">Your last live recording wasn't posted.</span>
					<button className="bg-red-600 text-white px-3 py-1 rounded" onClick={postPending}>Post it</button>
					<button className="text-gray-500 px-2" onClick={discardPending}>Delete</button>
				</div>
			)}

			{overlay && (
				<div className="pp-golive fixed inset-0 z-[9999] bg-black text-white flex flex-col">
					{/* The site's global styles colour text dark; keep everything on the camera screen white. */}
					<style>{`.pp-golive, .pp-golive * { color: #fff !important; } .pp-golive .pp-shadow { text-shadow: 0 1px 3px rgba(0,0,0,.8); }`}</style>
					<video ref={videoRef} muted playsInline autoPlay className={`absolute inset-0 w-full h-full object-cover ${facing === "user" ? "-scale-x-100" : ""}`} />

					<div className="pp-shadow relative flex items-center justify-between p-4 bg-gradient-to-b from-black/70 to-transparent">
						{phase === "recording" ? (
							<div className="flex items-center gap-2 font-semibold">
								<span className="w-3 h-3 rounded-full bg-red-600 animate-pulse" /> LIVE REC {fmt(elapsed)}
								<span className="text-xs font-normal opacity-80">/ max {fmt(maxSecs)}</span>
							</div>
						) : (
							<div className="font-semibold">Go Live</div>
						)}
						{(phase === "countdown" || phase === "recording" || phase === "starting" || phase === "error") && (
							<button onClick={cancel} className="text-sm bg-white/20 px-3 py-1 rounded">Cancel</button>
						)}
					</div>

					<div className="pp-shadow relative flex-1 flex items-center justify-center">
						{phase === "starting" && <div className="text-lg">Opening camera…</div>}
						{phase === "countdown" && (
							<div className="text-center">
								<div className="text-7xl font-bold">{count}</div>
								<div className="mt-2 text-sm opacity-90">Recording starts automatically</div>
							</div>
						)}
						{(phase === "finishing" || phase === "posting") && (
							<div className="bg-black/70 rounded-lg px-6 py-4 text-center">
								<div className="text-lg">{phase === "posting" ? "Posting…" : "Finishing…"}</div>
								<div className="text-sm opacity-80 mt-1">{progress}</div>
							</div>
						)}
						{phase === "done" && <div className="bg-black/70 rounded-lg px-6 py-4 text-lg">Posted ✓</div>}
						{phase === "error" && (
							<div className="bg-black/80 rounded-lg px-6 py-4 text-center max-w-xs">
								<div className="mb-3">{error}</div>
								<div className="flex gap-2 justify-center">
									{pending && <button className="bg-red-600 px-4 py-2 rounded" onClick={postPending}>Post it</button>}
									<button className="bg-white/20 px-4 py-2 rounded" onClick={() => setPhase("idle")}>Close</button>
								</div>
							</div>
						)}
					</div>

					<div className="relative flex items-center justify-center gap-8 p-6 pb-10 bg-gradient-to-t from-black/70 to-transparent">
						{(phase === "countdown" || phase === "starting") && (
							<button onClick={flip} className="bg-white/20 rounded-full px-4 py-2 text-sm">Flip camera</button>
						)}
						{phase === "countdown" && (
							<button onClick={() => setCount(0)} className="bg-red-600 rounded-full px-5 py-2 text-sm font-semibold">Start now</button>
						)}
						{phase === "recording" && (
							<button onClick={stop} aria-label="Stop and post" className="flex flex-col items-center">
								<span className="w-16 h-16 rounded-full border-4 border-white flex items-center justify-center">
									<span className="w-7 h-7 bg-red-600 rounded-sm" />
								</span>
								<span className="text-sm mt-1">Stop &amp; post</span>
							</button>
						)}
					</div>
				</div>
			)}
		</>
	)
}
