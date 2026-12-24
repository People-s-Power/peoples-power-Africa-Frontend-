/* eslint-disable react/react-in-jsx-scope */
/**
 * "Help me write my petition (AI)" assistant.
 *
 * Renders nothing unless GET /api/petition-assistant reports { enabled: true }.
 * Voice input: server Whisper (/api/transcribe) when available, otherwise the browser
 * Web Speech API; hidden if neither works. Transcripts only fill the textarea (never auto-sent).
 *
 * Uses fetch with relative URLs on purpose: axios.defaults.baseURL points at the external backend.
 */
import Link from "next/link"
import { Loader2, Mic, Send, Sparkles, Square, X } from "lucide-react"
import { useCallback, useEffect, useId, useRef, useState } from "react"

export type PetitionDraft = { title: string; body: string; target: string; category?: string }
type Msg = { role: "user" | "assistant"; content: string }
type Lang = "en" | "pcm"
type MicMode = "whisper" | "webspeech" | null

const MAX_MESSAGES = 20
const MAX_MESSAGE_CHARS = 4000
const MAX_TOTAL_CHARS = 20000
const MAX_RECORD_MS = 120000

const GREETING: Record<Lang, string> = {
	en: "Hello! Tell me what happened, in your own words. Where and when did it happen, and who should act on it? I will help you turn it into a clear petition.",
	pcm: "How far! Tell me wetin happen for your own words. Where e happen, when, and who suppose act on am? I go help you write am as clear petition.",
}

/** Keep the request inside the server limits: last N messages, total chars, starting with a user turn. */
function trimForRequest(msgs: Msg[]): Msg[] {
	const out: Msg[] = []
	let total = 0
	for (let i = msgs.length - 1; i >= 0 && out.length < MAX_MESSAGES; i--) {
		const content = msgs[i].content.slice(0, MAX_MESSAGE_CHARS)
		if (total + content.length > MAX_TOTAL_CHARS) break
		total += content.length
		out.unshift({ role: msgs[i].role, content })
	}
	while (out.length && out[0].role !== "user") out.shift()
	return out
}

function draftAsText(d: PetitionDraft): string {
	return `[Draft]\nTitle: ${d.title}\nAddressed to: ${d.target || "[to confirm]"}\n\n${d.body}`
}

function blobToBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const r = new FileReader()
		r.onloadend = () => resolve(String(r.result || "").replace(/^data:[^,]*,/, ""))
		r.onerror = () => reject(r.error)
		r.readAsDataURL(blob)
	})
}

function getSpeechRecognitionCtor(): any {
	if (typeof window === "undefined") return null
	const w = window as any
	return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

export default function PetitionAssistant({
	onUseDraft,
	inline = false,
	className = "",
}: {
	onUseDraft: (draft: PetitionDraft) => void
	/** Render the panel inline (e.g. inside another modal) instead of as a full-screen dialog. */
	inline?: boolean
	className?: string
}): JSX.Element | null {
	const [enabled, setEnabled] = useState(false)
	const [micMode, setMicMode] = useState<MicMode>(null)
	const [open, setOpen] = useState(false)
	const [lang, setLang] = useState<Lang>("en")
	const [messages, setMessages] = useState<Msg[]>([])
	const [input, setInput] = useState("")
	const [sending, setSending] = useState(false)
	const [error, setError] = useState("")
	const [draft, setDraft] = useState<PetitionDraft | null>(null)
	const [recording, setRecording] = useState(false)
	const [transcribing, setTranscribing] = useState(false)

	const panelRef = useRef<HTMLDivElement>(null)
	const triggerRef = useRef<HTMLButtonElement>(null)
	const textareaRef = useRef<HTMLTextAreaElement>(null)
	const listRef = useRef<HTMLDivElement>(null)
	const recorderRef = useRef<any>(null)
	const recogRef = useRef<any>(null)
	const stopTimerRef = useRef<any>(null)
	const titleId = useId()
	const noticeId = useId()

	// Feature detection: hide entirely if the server says disabled or the check fails.
	useEffect(() => {
		let cancelled = false
		fetch("/api/petition-assistant", { method: "GET", headers: { accept: "application/json" } })
			.then((r) => (r.ok ? r.json() : null))
			.then((data) => {
				if (cancelled || !data || data.enabled !== true) return
				setEnabled(true)
				const hasRecorder =
					typeof window !== "undefined" &&
					typeof (window as any).MediaRecorder !== "undefined" &&
					!!navigator.mediaDevices?.getUserMedia
				if (data.whisper === true && hasRecorder) setMicMode("whisper")
				else if (getSpeechRecognitionCtor()) setMicMode("webspeech")
				else setMicMode(null)
			})
			.catch(() => undefined)
		return () => {
			cancelled = true
		}
	}, [])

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

	const close = useCallback(() => {
		stopRecording()
		setOpen(false)
		setTimeout(() => triggerRef.current?.focus(), 0)
	}, [stopRecording])

	// Escape to close + focus trap (modal mode).
	useEffect(() => {
		if (!open) return
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.stopPropagation()
				close()
				return
			}
			if (e.key !== "Tab" || inline || !panelRef.current) return
			const focusables = Array.from(
				panelRef.current.querySelectorAll<HTMLElement>(
					'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
				),
			)
			if (!focusables.length) return
			const first = focusables[0]
			const last = focusables[focusables.length - 1]
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault()
				last.focus()
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault()
				first.focus()
			}
		}
		const el = panelRef.current
		// In inline mode listen on the panel only, so Escape doesn't also close a surrounding modal.
		const target: any = inline ? el : document
		target?.addEventListener("keydown", onKey, true)
		setTimeout(() => textareaRef.current?.focus(), 0)
		return () => target?.removeEventListener("keydown", onKey, true)
	}, [open, inline, close])

	useEffect(() => {
		if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
	}, [messages, draft, sending])

	useEffect(() => () => stopRecording(), [stopRecording])

	const appendTranscript = (text: string) => {
		const t = (text || "").trim()
		if (!t) return
		setInput((prev) => (prev ? `${prev.trimEnd()} ${t}` : t).slice(0, MAX_MESSAGE_CHARS))
		textareaRef.current?.focus()
	}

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
					appendTranscript(data?.text || "")
				} catch (e: any) {
					setError(
						e?.message === "rate_limited" || e?.message === "daily_cap_reached"
							? "Too many requests. Please wait a little and try again."
							: "Sorry, we could not transcribe that. Please type your message instead.",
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
			setError("Microphone not available. Please allow microphone access or type your message.")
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
				appendTranscript(text)
			}
			recog.onerror = (e: any) => {
				if (e?.error && e.error !== "no-speech" && e.error !== "aborted") {
					setError("Voice input stopped. Please allow microphone access or type your message.")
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

	const send = async () => {
		const text = input.trim()
		if (!text || sending) return
		if (text.length > MAX_MESSAGE_CHARS) {
			setError(`Please keep each message under ${MAX_MESSAGE_CHARS} characters.`)
			return
		}
		stopRecording()
		setError("")
		const next: Msg[] = [...messages, { role: "user", content: text }]
		setMessages(next)
		setInput("")
		setSending(true)
		try {
			const r = await fetch("/api/petition-assistant", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ messages: trimForRequest(next), lang }),
			})
			const data = await r.json().catch(() => null)
			if (!r.ok) {
				const code = data?.error
				setError(
					code === "rate_limited" || code === "daily_cap_reached"
						? "The assistant is busy right now. Please wait a few minutes and try again."
						: code === "assistant_unavailable"
						? "The assistant is not available at the moment."
						: "Sorry, something went wrong. Please try again.",
				)
				return
			}
			const reply: string = typeof data?.reply === "string" ? data.reply : ""
			const d: PetitionDraft | null =
				data?.draft && typeof data.draft.title === "string" && typeof data.draft.body === "string"
					? {
							title: data.draft.title,
							body: data.draft.body,
							target: typeof data.draft.target === "string" ? data.draft.target : "",
							...(typeof data.draft.category === "string" && data.draft.category ? { category: data.draft.category } : {}),
					  }
					: null
			// Keep the draft in the history so the model can revise it on the next turn.
			const content = [reply, d ? draftAsText(d) : ""].filter(Boolean).join("\n\n") || "…"
			setMessages((m) => [...m, { role: "assistant", content }])
			if (d) setDraft(d)
		} catch {
			setError("Network error. Please check your connection and try again.")
		} finally {
			setSending(false)
		}
	}

	const onKeyDownInput = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
			e.preventDefault()
			send()
		}
	}

	if (!enabled) return null

	const displayed = (m: Msg) => (m.role === "assistant" ? m.content.split("\n\n[Draft]\n")[0] : m.content)

	const panel = (
		<div
			ref={panelRef}
			role="dialog"
			aria-modal={inline ? undefined : true}
			aria-labelledby={titleId}
			aria-describedby={noticeId}
			className={
				inline
					? "mt-2 w-full rounded-lg border border-gray-300 bg-white shadow-sm flex flex-col max-h-[70vh]"
					: "w-full sm:max-w-lg h-[100dvh] sm:h-auto sm:max-h-[90vh] bg-white sm:rounded-xl shadow-xl flex flex-col"
			}
		>
			<div className="flex items-center justify-between gap-2 border-b border-gray-200 px-4 py-3">
				<h2 id={titleId} className="text-base font-semibold m-0 flex items-center gap-2">
					<Sparkles className="w-4 h-4 text-warning" aria-hidden="true" /> Petition assistant
				</h2>
				<div className="flex items-center gap-2">
					<div role="group" aria-label="Assistant language" className="flex rounded-full border border-gray-300 overflow-hidden text-xs">
						{(["en", "pcm"] as Lang[]).map((l) => (
							<button
								key={l}
								type="button"
								aria-pressed={lang === l}
								onClick={() => setLang(l)}
								className={`px-3 py-1 ${lang === l ? "bg-warning text-white" : "bg-white text-gray-700"}`}
							>
								{l === "en" ? "English" : "Pidgin"}
							</button>
						))}
					</div>
					<button type="button" onClick={close} aria-label="Close petition assistant" className="p-1 rounded hover:bg-gray-100">
						<X className="w-5 h-5" aria-hidden="true" />
					</button>
				</div>
			</div>

			<div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-[180px]" aria-live="polite">
				<div className="max-w-[85%] rounded-lg bg-gray-100 px-3 py-2 text-sm whitespace-pre-wrap">{GREETING[lang]}</div>
				{messages.map((m, i) => (
					<div
						key={i}
						className={`max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${
							m.role === "user" ? "ml-auto bg-warning text-white" : "bg-gray-100"
						}`}
					>
						<span className="sr-only">{m.role === "user" ? "You: " : "Assistant: "}</span>
						{displayed(m)}
					</div>
				))}
				{sending && (
					<div className="flex items-center gap-2 text-sm text-gray-500">
						<Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Thinking…
					</div>
				)}
				{draft && (
					<section aria-label="Draft petition" className="rounded-lg border border-warning bg-yellow-50 p-3 text-sm">
						<div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Draft petition</div>
						<div className="font-semibold mb-1">{draft.title}</div>
						{draft.target && (
							<div className="mb-2">
								<span className="text-gray-500">Addressed to:</span> {draft.target}
							</div>
						)}
						<div className="whitespace-pre-wrap max-h-60 overflow-y-auto">{draft.body}</div>
						<div className="mt-3 flex flex-wrap gap-2">
							<button
								type="button"
								onClick={() => {
									onUseDraft(draft)
									setDraft(null)
									close()
								}}
								className="px-3 py-2 rounded-md bg-warning text-white font-semibold"
							>
								Use this draft
							</button>
							<button
								type="button"
								onClick={() => {
									setDraft(null)
									textareaRef.current?.focus()
								}}
								className="px-3 py-2 rounded-md border border-warning text-warning"
							>
								Keep editing
							</button>
						</div>
					</section>
				)}
			</div>

			{error && (
				<div role="alert" className="mx-4 mb-2 rounded bg-red-50 px-3 py-2 text-xs text-red-700">
					{error}
				</div>
			)}

			<div className="border-t border-gray-200 px-4 py-3">
				<label htmlFor={`${titleId}-input`} className="sr-only">
					Your message
				</label>
				<div className="flex items-end gap-2">
					<textarea
						id={`${titleId}-input`}
						ref={textareaRef}
						value={input}
						onChange={(e) => setInput(e.target.value)}
						onKeyDown={onKeyDownInput}
						maxLength={MAX_MESSAGE_CHARS}
						rows={3}
						placeholder={lang === "pcm" ? "Type wetin happen…" : "Type what happened…"}
						className="flex-1 resize-none rounded-md border border-gray-400 p-2 text-sm"
					/>
					<div className="flex flex-col gap-2">
						{micMode && (
							<button
								type="button"
								onClick={toggleMic}
								disabled={transcribing}
								aria-pressed={recording}
								aria-label={recording ? "Stop voice input" : "Start voice input"}
								title={recording ? "Stop recording" : "Speak instead of typing"}
								className={`p-2 rounded-md border ${recording ? "border-red-500 text-red-600 animate-pulse" : "border-gray-400 text-gray-700"}`}
							>
								{transcribing ? (
									<Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
								) : recording ? (
									<Square className="w-5 h-5" aria-hidden="true" />
								) : (
									<Mic className="w-5 h-5" aria-hidden="true" />
								)}
							</button>
						)}
						<button
							type="button"
							onClick={send}
							disabled={sending || !input.trim()}
							aria-label="Send message"
							className="p-2 rounded-md bg-warning text-white disabled:opacity-50"
						>
							<Send className="w-5 h-5" aria-hidden="true" />
						</button>
					</div>
				</div>
				{(recording || transcribing) && (
					<div className="mt-1 text-xs text-gray-500" aria-live="polite">
						{transcribing ? "Transcribing… check the text before sending." : "Listening… tap stop when you are done."}
					</div>
				)}
				<p id={noticeId} className="mt-2 mb-0 text-[11px] leading-snug text-gray-500">
					AI assistant: what you type is processed by an AI service to help draft your petition. Don&apos;t share passwords or bank
					details. Check the draft before posting — you are responsible for what you publish.{" "}
					<Link href="/privacy">
						<a className="underline" target="_blank" rel="noopener">
							Privacy policy
						</a>
					</Link>
				</p>
			</div>
		</div>
	)

	return (
		<div className={className}>
			<button
				ref={triggerRef}
				type="button"
				onClick={() => (open ? close() : setOpen(true))}
				aria-expanded={open}
				aria-haspopup="dialog"
				className="inline-flex items-center gap-2 rounded-md border border-warning px-3 py-2 text-sm font-semibold text-warning hover:bg-yellow-50"
			>
				<Sparkles className="w-4 h-4" aria-hidden="true" /> Help me write my petition (AI)
			</button>
			{open &&
				(inline ? (
					panel
				) : (
					<div
						className="fixed inset-0 z-[2000] flex items-end sm:items-center justify-center bg-black/50"
						onMouseDown={(e) => {
							if (e.target === e.currentTarget) close()
						}}
					>
						{panel}
					</div>
				))}
		</div>
	)
}
