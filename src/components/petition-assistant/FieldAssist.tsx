/* eslint-disable react/react-in-jsx-scope */
/**
 * Per-field AI helper toolbar for petition forms (title, aim, target, body).
 *
 *   <FieldAssist field="title" value={title} onChange={setTitle} context={{ aim, target, body, category }} />
 *
 * - Mic: dictates into the field (appends). Server Whisper (/api/transcribe) when available, otherwise the
 *   browser Web Speech API (en-NG). Hidden if neither works.
 * - "AI" menu: Write it for me (empty field) / Improve / Shorten (aim, body) / Translate to English.
 *   The result is shown in a preview with Replace / Insert below (body) / Discard; nothing is overwritten
 *   without a click.
 * Renders nothing unless GET /api/petition-assistant reports enabled (fetched once per page, shared cache).
 * mode="post" (Make a Post, field="post") and mode="event" (Create Event, field="title" | "description") send the
 * same request to the post/event modes of /api/petition-assistant (utils/postEventAssist.ts), with the profile
 * location so the AI can name the right office; petition forms keep the default mode="field" unchanged.
 * Uses fetch with relative URLs on purpose: axios.defaults.baseURL points at the external backend.
 */
import { Check, Loader2, Mic, Sparkles, Square, X } from "lucide-react"
import { KeyboardEvent as ReactKeyboardEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { detectMicMode, getSpeechRecognitionCtor, MicMode, useAssistantStatus } from "./useAssistantStatus"

export type AssistField = "title" | "aim" | "body" | "target" | "message" | "post" | "description"
export type AssistAction = "write" | "improve" | "shorten" | "translate_en"
export type AssistMode = "field" | "post" | "event"
export type AssistContext = {
	title?: string
	aim?: string
	body?: string
	target?: string
	category?: string
	/** Event form only (mode="event"). */
	description?: string
	type?: string
	startDate?: string
	endDate?: string
	time?: string
}

const CONTEXT_KEYS: Record<AssistMode, readonly (keyof AssistContext)[]> = {
	field: ["title", "aim", "body", "target", "category"],
	post: ["category"],
	event: ["title", "description", "type", "startDate", "endDate", "time"],
}
const LONG_FIELDS: AssistField[] = ["body", "message", "post", "description"]

const MAX_CHARS = 6000
const MAX_RECORD_MS = 120000
const BUSY = "AI helper is busy, try again."

export const FIELD_LABELS: Record<AssistField, string> = {
	title: "title",
	aim: "aim",
	body: "petition text",
	target: "addressed to",
	message: "message",
	post: "post",
	description: "description",
}

const ACTION_LABELS: Record<AssistAction, string> = {
	write: "Write it for me",
	improve: "Improve",
	shorten: "Shorten",
	translate_en: "Translate to English",
}

function blobToBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const r = new FileReader()
		r.onloadend = () => resolve(String(r.result || "").replace(/^data:[^,]*,/, ""))
		r.onerror = () => reject(r.error)
		r.readAsDataURL(blob)
	})
}

function errorMessage(code: string | undefined, status: number): string {
	if (code === "text_too_long" || code === "context_too_long") return "This text is too long for the AI helper (max 6,000 characters)."
	if (code === "context_required") return "Add some details in the other boxes first (or type a few words here), then try again."
	if (code === "text_required") return "Type or dictate some text first."
	if (code === "assistant_unavailable") return "The AI helper is not available at the moment."
	if (status === 429) return BUSY
	return BUSY
}

/** Small notice shown once per form. Renders nothing when the assistant is disabled. */
export function AiNotice({ className = "" }: { className?: string }): JSX.Element | null {
	const status = useAssistantStatus()
	if (!status.enabled) return null
	return (
		<p className={`text-[11px] leading-snug text-gray-500 m-0 ${className}`}>
			<Sparkles className="inline w-3 h-3 mr-1 align-[-2px]" aria-hidden="true" />
			AI suggestions can be wrong. Check before posting.
		</p>
	)
}

export default function FieldAssist({
	field,
	value,
	onChange,
	context = {},
	lang = "en",
	className = "",
	ai = true,
	maxLength,
	compact = false,
	mode = "field",
	profile,
}: {
	field: AssistField
	value: string
	/** Receives the full new value of the field. */
	onChange: (next: string) => void
	/** The other fields of the form (used as context; never sent beyond 6,000 chars each). */
	context?: AssistContext
	lang?: "en" | "pcm"
	className?: string
	/** false: only the mic (the Go Live title has its own "Suggest a title"). Default true. */
	ai?: boolean
	/** Cap for dictated text (e.g. 100 for the Go Live title). */
	maxLength?: number
	/** Icon-only mic for tight rows (the live comment box); status in the tooltip, errors in a small card above. */
	compact?: boolean
	/** "field" = petition forms and the live studio (default); "post" = Make a Post; "event" = Create Event. */
	mode?: AssistMode
	/** Profile location (post/event modes only), so the AI can name the right office. */
	profile?: { country?: string; city?: string }
}): JSX.Element | null {
	const status = useAssistantStatus()
	const [micMode, setMicMode] = useState<MicMode>(null)
	const [menuOpen, setMenuOpen] = useState(false)
	const [loading, setLoading] = useState<AssistAction | null>(null)
	const [error, setError] = useState("")
	const [suggestion, setSuggestion] = useState<string | null>(null)
	const [recording, setRecording] = useState(false)
	const [transcribing, setTranscribing] = useState(false)

	const rootRef = useRef<HTMLDivElement>(null)
	const triggerRef = useRef<HTMLButtonElement>(null)
	const menuRef = useRef<HTMLDivElement>(null)
	const previewRef = useRef<HTMLDivElement>(null)
	const recorderRef = useRef<any>(null)
	const recogRef = useRef<any>(null)
	const stopTimerRef = useRef<any>(null)
	const abortRef = useRef<AbortController | null>(null)
	const valueRef = useRef(value)
	valueRef.current = value
	const id = useId()
	const label = FIELD_LABELS[field]

	useEffect(() => {
		if (status.enabled) setMicMode(detectMicMode(status.whisper))
	}, [status.enabled, status.whisper])

	const isEmpty = !(value || "").trim()
	const actions: AssistAction[] = useMemo(() => {
		if (isEmpty) return ["write"]
		const a: AssistAction[] = ["improve"]
		if (field === "body" || field === "aim" || field === "message" || field === "post" || field === "description") a.push("shorten")
		a.push("translate_en")
		return a
	}, [isEmpty, field])

	// ---- dictation -------------------------------------------------------------------------------
	const appendText = useCallback(
		(text: string) => {
			const t = (text || "").trim()
			if (!t) return
			const prev = valueRef.current || ""
			const next = (prev.trim() ? `${prev.replace(/\s+$/, "")} ${t}` : t).slice(0, maxLength || (LONG_FIELDS.includes(field) ? 20000 : MAX_CHARS))
			valueRef.current = next
			onChange(next)
		},
		[onChange, field, maxLength],
	)

	const stopRecording = useCallback(() => {
		if (stopTimerRef.current) clearTimeout(stopTimerRef.current)
		stopTimerRef.current = null
		try {
			if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop()
		} catch {
			/* ignore */
		}
		try {
			recogRef.current?.stop()
		} catch {
			/* ignore */
		}
	}, [])

	useEffect(
		() => () => {
			stopRecording()
			abortRef.current?.abort()
		},
		[stopRecording],
	)

	const startWhisper = async () => {
		setError("")
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
			const MR = (window as any).MediaRecorder
			const preferred = ["audio/webm", "audio/ogg", "audio/mp4"].find((t) => MR.isTypeSupported?.(t))
			const rec = preferred ? new MR(stream, { mimeType: preferred }) : new MR(stream)
			const chunks: Blob[] = []
			rec.ondataavailable = (e: any) => e.data && e.data.size && chunks.push(e.data)
			rec.onstop = async () => {
				stream.getTracks().forEach((t) => t.stop())
				setRecording(false)
				const mime = (rec.mimeType || preferred || "audio/webm").split(";")[0]
				const blob = new Blob(chunks, { type: mime })
				if (!blob.size) return
				if (blob.size > 4 * 1024 * 1024) {
					setError("That recording is too long. Please record a shorter message.")
					return
				}
				setTranscribing(true)
				try {
					const audio = await blobToBase64(blob)
					const r = await fetch("/api/transcribe", {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ audio, mime }),
					})
					const data = await r.json().catch(() => null)
					if (!r.ok) throw new Error(data?.error || "transcription_error")
					appendText(data?.text || "")
				} catch (e: any) {
					setError(
						e?.message === "rate_limited" || e?.message === "daily_cap_reached"
							? BUSY
							: "Sorry, we could not transcribe that. Please type instead.",
					)
				} finally {
					setTranscribing(false)
				}
			}
			recorderRef.current = rec
			rec.start()
			setRecording(true)
			stopTimerRef.current = setTimeout(() => stopRecording(), MAX_RECORD_MS)
		} catch {
			setRecording(false)
			setError("Microphone not available. Please allow microphone access or type instead.")
		}
	}

	const startWebSpeech = () => {
		setError("")
		const Ctor = getSpeechRecognitionCtor()
		if (!Ctor) return
		try {
			const recog = new Ctor()
			recog.lang = "en-NG"
			recog.interimResults = false
			recog.continuous = true
			recog.maxAlternatives = 1
			recog.onresult = (e: any) => {
				let text = ""
				for (let i = e.resultIndex; i < e.results.length; i++) {
					if (e.results[i].isFinal) text += e.results[i][0].transcript + " "
				}
				appendText(text)
			}
			recog.onerror = (e: any) => {
				if (e?.error && e.error !== "no-speech" && e.error !== "aborted") {
					setError("Voice input stopped. Please allow microphone access or type instead.")
				}
			}
			recog.onend = () => setRecording(false)
			recogRef.current = recog
			recog.start()
			setRecording(true)
			stopTimerRef.current = setTimeout(() => stopRecording(), MAX_RECORD_MS)
		} catch {
			setRecording(false)
			setError("Voice input is not available in this browser.")
		}
	}

	const toggleMic = () => {
		if (recording) return stopRecording()
		if (micMode === "whisper") return void startWhisper()
		if (micMode === "webspeech") return startWebSpeech()
	}

	// ---- AI menu ---------------------------------------------------------------------------------
	const closeMenu = useCallback((focusTrigger = true) => {
		setMenuOpen(false)
		if (focusTrigger) setTimeout(() => triggerRef.current?.focus(), 0)
	}, [])

	useEffect(() => {
		if (!menuOpen) return
		setTimeout(() => menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(), 0)
		const onDown = (e: MouseEvent | TouchEvent) => {
			if (rootRef.current && !rootRef.current.contains(e.target as Node)) setMenuOpen(false)
		}
		document.addEventListener("mousedown", onDown)
		document.addEventListener("touchstart", onDown)
		return () => {
			document.removeEventListener("mousedown", onDown)
			document.removeEventListener("touchstart", onDown)
		}
	}, [menuOpen])

	useEffect(() => {
		if (suggestion !== null) setTimeout(() => previewRef.current?.focus(), 0)
	}, [suggestion])

	const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
		const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') || [])
		const idx = items.indexOf(document.activeElement as HTMLElement)
		if (e.key === "Escape") {
			e.preventDefault()
			e.stopPropagation()
			closeMenu()
		} else if (e.key === "ArrowDown") {
			e.preventDefault()
			items[(idx + 1) % items.length]?.focus()
		} else if (e.key === "ArrowUp") {
			e.preventDefault()
			items[(idx - 1 + items.length) % items.length]?.focus()
		} else if (e.key === "Home") {
			e.preventDefault()
			items[0]?.focus()
		} else if (e.key === "End") {
			e.preventDefault()
			items[items.length - 1]?.focus()
		} else if (e.key === "Tab") {
			setMenuOpen(false)
		}
	}

	const run = async (action: AssistAction) => {
		closeMenu(false)
		stopRecording()
		setError("")
		setSuggestion(null)
		const text = (valueRef.current || "").trim()
		if (text.length > MAX_CHARS) {
			setError(errorMessage("text_too_long", 400))
			return
		}
		if (mode === "post" && !text) {
			setError("Type or speak a few words about your post first, then tap AI.")
			return
		}
		const ctx: AssistContext = {}
		CONTEXT_KEYS[mode].forEach((k) => {
			const v = context?.[k]
			if (k !== field && typeof v === "string" && v.trim()) ctx[k] = v.trim().slice(0, MAX_CHARS)
		})
		// Profile cities can be placeholders ("----"): only send values with letters.
		const place = (v?: string) => (typeof v === "string" && /[A-Za-z\u00C0-\u024F]/.test(v) ? v.trim().slice(0, 60) : "")
		abortRef.current?.abort()
		const ctrl = new AbortController()
		abortRef.current = ctrl
		setLoading(action)
		try {
			const r = await fetch("/api/petition-assistant", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(
					mode === "field"
						? { mode: "field", field, action, text, context: ctx, lang }
						: { mode, field, action, text, context: ctx, lang, profile: { country: place(profile?.country), city: place(profile?.city) } },
				),
				signal: ctrl.signal,
			})
			const data = await r.json().catch(() => null)
			if (!r.ok || typeof data?.suggestion !== "string" || !data.suggestion.trim()) {
				setError(errorMessage(data?.error, r.status))
				return
			}
			setSuggestion(data.suggestion)
		} catch (e: any) {
			if (e?.name !== "AbortError") setError(BUSY)
		} finally {
			if (abortRef.current === ctrl) {
				abortRef.current = null
				setLoading(null)
			}
		}
	}

	const discard = () => {
		setSuggestion(null)
		setTimeout(() => triggerRef.current?.focus(), 0)
	}
	const replace = () => {
		if (suggestion === null) return
		valueRef.current = suggestion
		onChange(suggestion)
		discard()
	}
	const insertBelow = () => {
		if (suggestion === null) return
		const prev = (valueRef.current || "").replace(/\s+$/, "")
		const next = prev ? `${prev}\n\n${suggestion}` : suggestion
		valueRef.current = next
		onChange(next)
		discard()
	}

	if (!status.enabled) return null

	const btn =
		"inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium leading-none min-h-[30px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18C73E] disabled:opacity-50"

	return (
		<div ref={rootRef} className={compact ? `pp-field-assist relative inline-flex ${className}` : `pp-field-assist relative mt-1 ${className}`}>
			<div className={compact ? "flex items-center" : "flex flex-wrap items-center gap-1"} role="group" aria-label={`Helpers for ${label}`}>
				{micMode && (
					<button
						type="button"
						onClick={toggleMic}
						disabled={transcribing}
						aria-pressed={recording}
						aria-label={recording ? `Stop dictating ${label}` : `Dictate ${label}`}
						title={transcribing ? "Transcribing…" : recording ? "Listening… tap to stop" : "Speak instead of typing"}
						className={
							compact
								? `flex h-8 w-8 items-center justify-center rounded-full border-0 bg-transparent p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18C73E] disabled:opacity-50 ${recording ? "text-red-600 animate-pulse" : "text-gray-600 hover:bg-gray-100 hover:text-[#0B6E4F]"}`
								: `${btn} ${recording ? "border-red-500 text-red-600 animate-pulse" : "border-gray-300 text-gray-700 bg-white hover:bg-gray-50"}`
						}
					>
						{transcribing ? (
							<Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
						) : recording ? (
							<Square className="w-3.5 h-3.5" aria-hidden="true" />
						) : (
							<Mic className="w-3.5 h-3.5" aria-hidden="true" />
						)}
						{!compact && <span>{transcribing ? "Typing…" : recording ? "Stop" : "Speak"}</span>}
					</button>
				)}
				{ai && <button
					ref={triggerRef}
					type="button"
					onClick={() => (menuOpen ? closeMenu() : setMenuOpen(true))}
					onKeyDown={(e) => {
						if (e.key === "ArrowDown" && !menuOpen) {
							e.preventDefault()
							setMenuOpen(true)
						} else if (e.key === "Escape" && menuOpen) {
							e.preventDefault()
							e.stopPropagation()
							closeMenu()
						}
					}}
					disabled={!!loading}
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					aria-controls={menuOpen ? `${id}-menu` : undefined}
					aria-label={`AI help for ${label}`}
					className={`${btn} border-warning text-warning bg-white hover:bg-[#EBFFEB]`}
				>
					{loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <span aria-hidden="true">✨</span>}
					<span>AI</span>
				</button>}
				{loading && (
					<span role="status" className="text-xs text-gray-500">
						{ACTION_LABELS[loading]}…
					</span>
				)}
				{(recording || transcribing) && !loading && !compact && (
					<span role="status" className="text-xs text-gray-500">
						{transcribing ? "Transcribing… check the text." : "Listening… tap Stop when done."}
					</span>
				)}
			</div>

			{menuOpen && (
				<div
					ref={menuRef}
					id={`${id}-menu`}
					role="menu"
					aria-label={`AI actions for ${label}`}
					onKeyDown={onMenuKeyDown}
					className="absolute left-0 top-full z-[1100] mt-1 w-56 max-w-[90vw] rounded-md border border-gray-200 bg-white py-1 shadow-lg"
				>
					{actions.map((a) => (
						<button
							key={a}
							type="button"
							role="menuitem"
							tabIndex={-1}
							onClick={() => run(a)}
							className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-[#EBFFEB] focus:bg-[#EBFFEB] focus:outline-none"
						>
							{ACTION_LABELS[a]}
						</button>
					))}
					<div className="px-3 pt-1 pb-1 text-[11px] leading-snug text-gray-500" role="none">
						AI suggestions can be wrong. Check before posting.
					</div>
				</div>
			)}

			{error && (
				<div
					role="alert"
					className={
						compact
							? "absolute bottom-full right-0 z-20 mb-1 flex w-64 max-w-[80vw] items-start gap-2 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-700 shadow"
							: "mt-1 flex items-start gap-2 rounded bg-red-50 px-2 py-1 text-xs text-red-700"
					}
				>
					<span className="flex-1">{error}</span>
					<button type="button" onClick={() => setError("")} aria-label="Dismiss message" className="p-0.5">
						<X className="w-3 h-3" aria-hidden="true" />
					</button>
				</div>
			)}

			{suggestion !== null && (
				<div
					ref={previewRef}
					tabIndex={-1}
					role="region"
					aria-label={`AI suggestion for ${label}`}
					onKeyDown={(e) => {
						if (e.key === "Escape") {
							e.preventDefault()
							e.stopPropagation()
							discard()
						}
					}}
					className="mt-1 rounded-md border border-warning bg-[#EBFFEB] p-2 text-sm focus:outline-none"
				>
					<div className="mb-1 text-[11px] uppercase tracking-wide text-gray-500">Suggestion</div>
					<div className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-gray-900">{suggestion}</div>
					<div className="mt-2 flex flex-wrap gap-1">
						<button type="button" onClick={replace} className={`${btn} border-warning bg-warning text-white`} aria-label={`Replace ${label} with suggestion`}>
							<Check className="w-3.5 h-3.5" aria-hidden="true" />
							<span>Replace</span>
						</button>
						{field === "body" && (
							<button type="button" onClick={insertBelow} className={`${btn} border-warning text-warning bg-white`} aria-label="Insert suggestion below the current text">
								<span>Insert below</span>
							</button>
						)}
						<button type="button" onClick={discard} className={`${btn} border-gray-300 text-gray-700 bg-white`} aria-label="Discard suggestion">
							<X className="w-3.5 h-3.5" aria-hidden="true" />
							<span>Discard</span>
						</button>
					</div>
				</div>
			)}
		</div>
	)
}
