/* eslint-disable react/react-in-jsx-scope */
/**
 * Compact voice + AI helper for one-line boxes: feed comments and replies, the petition endorsement box and the
 * messaging inbox composer.
 *
 *   <CompactAssist mode="comment" value={content} onChange={setContent} context={{ post: "…" }} />
 *   <CompactAssist mode="message" value={message} onChange={setMessage} context={{ messages: [{ me: false, text: "…" }] }} placement="top" />
 *
 * - Mic icon: dictates into the box (appends), same /api/transcribe or Web Speech fallback as FieldAssist.
 * - AI icon: "Suggest a comment/reply" when the box is empty, otherwise Improve / Shorten / Translate to English.
 *   The answer goes straight into the box for the person to edit (with Undo); nothing is ever sent automatically.
 * Renders nothing unless GET /api/petition-assistant reports enabled (shared cached status check).
 */
import { KeyboardEvent as ReactKeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useAssistantStatus } from "./useAssistantStatus"
import { ASSIST_BUSY, useDictation } from "./useDictation"

export type CompactMode = "comment" | "message"
export type CompactAction = "suggest" | "improve" | "shorten" | "translate_en"
export type ChatLine = { me: boolean; text: string }
export type CompactContext = { post?: string; postType?: string; replyTo?: string; messages?: ChatLine[] }

const MAX_TEXT = 2000
const MAX_POST = 1500
const MAX_LINE = 800
const MAX_LINES = 6

/** Plain text from post/petition fields (petition bodies can hold HTML or markdown). */
export function plainText(...parts: unknown[]): string {
	return parts
		.filter((p) => typeof p === "string" && p.trim())
		.map((p) =>
			String(p)
				.replace(/<[^>]*>/g, " ")
				.replace(/&nbsp;/g, " ")
				.replace(/[*_#>`]+/g, "")
				.replace(/\s+/g, " ")
				.trim(),
		)
		.filter(Boolean)
		.join("\n")
		.slice(0, MAX_POST)
}

/** The last few text messages of a conversation, marked mine/theirs; no names, ids or files. */
export function lastLines(messages: any[] | undefined, myId: string | undefined, n = MAX_LINES): ChatLine[] {
	if (!Array.isArray(messages)) return []
	return messages
		.filter((m) => m && typeof m.text === "string" && m.text.trim())
		.slice(-n)
		.map((m) => ({ me: !!myId && m.from === myId, text: m.text.trim().slice(0, MAX_LINE) }))
}

function errorText(code: string | undefined, status: number): string {
	if (code === "context_required") return "Type a few words first, then tap AI."
	if (code === "text_required") return "Type or dictate some text first."
	if (code === "text_too_long" || code === "context_too_long") return "This text is too long for the AI helper."
	if (code === "assistant_unavailable") return "The AI helper is not available at the moment."
	if (status === 429) return ASSIST_BUSY
	return ASSIST_BUSY
}

const MicIcon = () => (
	<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
		<rect x="9" y="2" width="6" height="12" rx="3" />
		<path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8" />
	</svg>
)
const StopIcon = () => (
	<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
		<rect x="6" y="6" width="12" height="12" rx="2" />
	</svg>
)
const SparkIcon = () => (
	<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
		<path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9L12 2z" />
		<path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
	</svg>
)
const Spinner = () => (
	<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" className="animate-spin" aria-hidden="true">
		<path d="M12 3a9 9 0 1 0 9 9" strokeLinecap="round" />
	</svg>
)

export default function CompactAssist({
	mode,
	value,
	onChange,
	context = {},
	profile,
	placement = "bottom",
	className = "",
	label,
	noticeSlotId,
}: {
	mode: CompactMode
	value: string
	onChange: (next: string) => void
	context?: CompactContext
	profile?: { country?: string; city?: string }
	/** Where the menu and notices open: "top" for composers fixed at the bottom of the screen. */
	placement?: "top" | "bottom"
	className?: string
	/** For screen readers, e.g. "comment", "reply", "message". */
	label?: string
	/**
	 * id of an element outside the text box (e.g. a strip above an inbox composer). When it exists, status and
	 * "Added… Undo" notices render there instead of as a popover, so they never cover the text being edited.
	 */
	noticeSlotId?: string
}): JSX.Element | null {
	const status = useAssistantStatus()
	const [slot, setSlot] = useState<HTMLElement | null>(null)
	useEffect(() => {
		setSlot(noticeSlotId ? document.getElementById(noticeSlotId) : null)
	}, [noticeSlotId])
	const valueRef = useRef(value)
	valueRef.current = value
	const name = label || mode
	const append = useCallback(
		(t: string) => {
			const prev = valueRef.current || ""
			const next = (prev.trim() ? `${prev.replace(/\s+$/, "")} ${t}` : t).slice(0, MAX_TEXT * 2)
			valueRef.current = next
			onChange(next)
		},
		[onChange],
	)
	const mic = useDictation(append)
	const [menuOpen, setMenuOpen] = useState(false)
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState("")
	const [undo, setUndo] = useState<string | null>(null)
	const rootRef = useRef<HTMLDivElement>(null)
	const menuRef = useRef<HTMLDivElement>(null)
	const triggerRef = useRef<HTMLButtonElement>(null)
	const abortRef = useRef<AbortController | null>(null)
	const undoTimer = useRef<any>(null)
	const id = useId()

	useEffect(
		() => () => {
			abortRef.current?.abort()
			if (undoTimer.current) clearTimeout(undoTimer.current)
		},
		[],
	)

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

	const isEmpty = !(value || "").trim()
	const hasContext = mode === "comment" ? !!(context.post || context.replyTo) : !!context.messages?.length
	const actions: CompactAction[] = isEmpty ? ["suggest"] : ["improve", "shorten", "translate_en"]
	const actionLabel = (a: CompactAction) =>
		a === "suggest"
			? mode === "comment" && !context.replyTo
				? context.postType === "petition"
					? "Suggest a reason"
					: "Suggest a comment"
				: "Suggest a reply"
			: a === "improve"
				? mode === "message"
					? "Improve my message"
					: "Improve my comment"
				: a === "shorten"
					? "Shorten"
					: "Translate to English"

	const closeMenu = (focus = true) => {
		setMenuOpen(false)
		if (focus) setTimeout(() => triggerRef.current?.focus(), 0)
	}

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
		} else if (e.key === "Tab") setMenuOpen(false)
	}

	const run = async (action: CompactAction) => {
		closeMenu(false)
		mic.stop()
		setError("")
		setUndo(null)
		const text = (valueRef.current || "").trim()
		if (action === "suggest" && !hasContext) {
			setError("Type a few words first, then tap AI.")
			return
		}
		if (text.length > MAX_TEXT) {
			setError(errorText("text_too_long", 400))
			return
		}
		const place = (v?: string) => (typeof v === "string" && /[A-Za-z\u00C0-\u024F]/.test(v) ? v.trim().slice(0, 60) : "")
		const ctx =
			mode === "comment"
				? {
						...(context.post ? { post: context.post.slice(0, MAX_POST) } : {}),
						...(context.postType ? { postType: context.postType } : {}),
						...(context.replyTo ? { replyTo: context.replyTo.slice(0, MAX_LINE) } : {}),
					}
				: { messages: (context.messages || []).slice(-MAX_LINES).map((m) => ({ me: !!m.me, text: String(m.text || "").slice(0, MAX_LINE) })) }
		abortRef.current?.abort()
		const ctrl = new AbortController()
		abortRef.current = ctrl
		setLoading(true)
		try {
			const r = await fetch("/api/petition-assistant", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ mode, action, text, context: ctx, profile: { country: place(profile?.country), city: place(profile?.city) } }),
				signal: ctrl.signal,
			})
			const data = await r.json().catch(() => null)
			if (!r.ok || typeof data?.suggestion !== "string" || !data.suggestion.trim()) {
				setError(errorText(data?.error, r.status))
				return
			}
			const prev = valueRef.current || ""
			valueRef.current = data.suggestion
			onChange(data.suggestion)
			setUndo(prev)
			if (undoTimer.current) clearTimeout(undoTimer.current)
			undoTimer.current = setTimeout(() => setUndo(null), 15000)
		} catch (e: any) {
			if (e?.name !== "AbortError") setError(ASSIST_BUSY)
		} finally {
			if (abortRef.current === ctrl) {
				abortRef.current = null
				setLoading(false)
			}
		}
	}

	if (!status.enabled) return null

	const btn =
		"inline-flex h-8 w-8 items-center justify-center rounded-full border bg-white p-0 leading-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18C73E] disabled:opacity-50"
	const panel = `absolute right-0 z-[1100] w-60 max-w-[80vw] rounded-md border border-gray-200 bg-white shadow-lg ${placement === "top" ? "bottom-full mb-1" : "top-full mt-1"}`
	const notice = mic.error || error
	const busyText = loading ? "Writing…" : mic.transcribing ? "Typing what you said…" : mic.recording ? "Listening… tap stop when done." : ""
	const showNotice = !menuOpen && !!(notice || busyText || undo !== null)
	const noticeBody = notice ? (
		<div className="flex items-start gap-2 text-red-700">
			<span className="flex-1">{notice}</span>
			<button
				type="button"
				onClick={() => {
					setError("")
					mic.setError("")
				}}
				aria-label="Dismiss message"
				className="px-1 text-red-700"
			>
				×
			</button>
		</div>
	) : busyText ? (
		<span className="text-gray-600">{busyText}</span>
	) : (
		<div className="flex items-center gap-2 text-gray-700">
			<span className="flex-1">Added to the box. Edit it before sending.</span>
			<button
				type="button"
				className="font-medium text-[#0B6E4F] underline"
				onClick={() => {
					const prev = undo || ""
					valueRef.current = prev
					onChange(prev)
					setUndo(null)
				}}
			>
				Undo
			</button>
		</div>
	)

	return (
		<div ref={rootRef} className={`pp-compact-assist ${/\b(absolute|fixed)\b/.test(className) ? "" : "relative"} inline-flex items-center gap-1 ${className}`} role="group" aria-label={`Voice and AI help for ${name}`}>
			{mic.micMode && (
				<button
					type="button"
					onClick={mic.toggle}
					disabled={mic.transcribing}
					aria-pressed={mic.recording}
					aria-label={mic.recording ? `Stop dictating ${name}` : `Speak your ${name}`}
					title={mic.recording ? "Stop recording" : "Speak instead of typing"}
					className={`${btn} ${mic.recording ? "border-red-500 text-red-600 animate-pulse" : "border-gray-300 text-[#0B6E4F] hover:bg-[#EBFFEB]"}`}
				>
					{mic.transcribing ? <Spinner /> : mic.recording ? <StopIcon /> : <MicIcon />}
				</button>
			)}
			<button
				ref={triggerRef}
				type="button"
				onClick={() => (menuOpen ? closeMenu() : setMenuOpen(true))}
				disabled={loading}
				aria-haspopup="menu"
				aria-expanded={menuOpen}
				aria-controls={menuOpen ? `${id}-menu` : undefined}
				aria-label={`AI help for ${name}`}
				title="AI help"
				className={`${btn} border-[#8FE3A2] text-[#0B6E4F] hover:bg-[#EBFFEB]`}
			>
				{loading ? <Spinner /> : <SparkIcon />}
			</button>

			{menuOpen && (
				<div ref={menuRef} id={`${id}-menu`} role="menu" aria-label={`AI actions for ${name}`} onKeyDown={onMenuKeyDown} className={`${panel} py-1`}>
					{actions.map((a) => (
						<button
							key={a}
							type="button"
							role="menuitem"
							tabIndex={-1}
							onClick={() => run(a)}
							className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-[#EBFFEB] focus:bg-[#EBFFEB] focus:outline-none"
						>
							{actionLabel(a)}
						</button>
					))}
					<div className="px-3 pt-1 pb-1 text-[11px] leading-snug text-gray-500" role="none">
						AI suggestions can be wrong. Check before sending.
					</div>
				</div>
			)}

			{showNotice && !slot && (
				<div className={`${panel} px-2 py-1.5 text-xs`} role={notice ? "alert" : "status"}>
					{noticeBody}
				</div>
			)}
			{showNotice &&
				slot &&
				createPortal(
					<div className="pp-compact-assist-notice border-t border-gray-200 bg-white px-2 py-1 text-xs" role={notice ? "alert" : "status"}>
						{noticeBody}
					</div>,
					slot,
				)}
		</div>
	)
}
