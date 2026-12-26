/**
 * Live comment box helpers (watch page and host studio): a small mic (the petition form's own voice input,
 * components/petition-assistant/FieldAssist in compact mode: /api/transcribe or the browser's speech recognition)
 * and a small AI button: "Suggest a comment" when the box is empty, "Improve my comment" when it has text
 * (POST /api/petition-assistant { mode: "live_comment" }, the stream title as context). The result is put in the
 * box for the person to edit; nothing is ever sent automatically. Both are hidden when the assistant is off.
 */
import React, { useEffect, useRef, useState } from "react"
import FieldAssist from "components/petition-assistant/FieldAssist"
import { useAssistantStatus } from "components/petition-assistant/useAssistantStatus"
import { COMMENT_MAX } from "utils/live/chatShared"

const BUSY = "AI helper is busy, try again."

export function commentAiError(code: string | undefined): string {
	if (code === "context_required" || code === "text_required") return "Type or say a few words first, then try again."
	if (code === "text_too_long" || code === "context_too_long") return `Comments can be up to ${COMMENT_MAX} characters. Shorten it and try again.`
	if (code === "assistant_unavailable") return "The AI helper is not available at the moment."
	return BUSY
}

/** Sparkle icon (inline SVG). */
export function SparkleIcon({ className = "h-4 w-4" }: { className?: string }): JSX.Element {
	return (
		<svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
			<path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
		</svg>
	)
}

/** Mic icon (inline SVG), for the signed-out look-alike buttons. */
export function MicIcon({ className = "h-4 w-4" }: { className?: string }): JSX.Element {
	return (
		<svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<rect x="9" y="2" width="6" height="12" rx="3" />
			<path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4" />
		</svg>
	)
}

export const iconBtn =
	"flex h-8 w-8 flex-none items-center justify-center rounded-full border-0 bg-transparent p-0 text-gray-600 hover:bg-gray-100 hover:text-[#0B6E4F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18C73E] disabled:opacity-50"

/** Is the AI assistant on (same cached status check as the petition form)? */
export const useCommentAssistOn = (): boolean => useAssistantStatus().enabled

export function CommentMic({ text, onChange }: { text: string; onChange: (t: string) => void }): JSX.Element | null {
	// FieldAssist appends what was said to the text; COMMENT_MAX * 2 matches the box's own input cap.
	return <FieldAssist field="message" value={text} onChange={onChange} ai={false} compact maxLength={COMMENT_MAX * 2} />
}

export function CommentAI({ text, title, replyTo, onResult }: { text: string; title?: string; replyTo?: string; onResult: (t: string) => void }): JSX.Element | null {
	const on = useCommentAssistOn()
	const [busy, setBusy] = useState(false)
	const [err, setErr] = useState("")
	const abortRef = useRef<AbortController | null>(null)
	useEffect(() => () => abortRef.current?.abort(), [])
	useEffect(() => {
		if (!err) return
		const t = setTimeout(() => setErr(""), 6000)
		return () => clearTimeout(t)
	}, [err])
	if (!on) return null
	const improve = !!text.trim()
	const run = async () => {
		setErr("")
		abortRef.current?.abort()
		const ctrl = new AbortController()
		abortRef.current = ctrl
		setBusy(true)
		try {
			const r = await fetch("/api/petition-assistant", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					mode: "live_comment",
					action: improve ? "improve" : "suggest",
					text: text.trim(),
					title: (title || "").slice(0, 200),
					replyTo: replyTo ? Array.from(replyTo).slice(0, COMMENT_MAX).join("") : undefined,
				}),
				signal: ctrl.signal,
			})
			const d = await r.json().catch(() => null)
			const s = typeof d?.suggestion === "string" ? d.suggestion.trim() : ""
			if (!r.ok || !s) return setErr(commentAiError(d?.error))
			onResult(Array.from(s).slice(0, COMMENT_MAX).join(""))
		} catch (e: any) {
			if (e?.name !== "AbortError") setErr(BUSY)
		} finally {
			if (abortRef.current === ctrl) {
				abortRef.current = null
				setBusy(false)
			}
		}
	}
	const label = improve ? "Improve my comment with AI" : "Suggest a comment with AI"
	return (
		<span className="relative inline-flex">
			<button type="button" onClick={run} disabled={busy} aria-label={label} title={label} className={`${iconBtn} ${busy ? "animate-pulse text-[#0B6E4F]" : ""}`} data-testid="comment-ai">
				<SparkleIcon />
			</button>
			{err && (
				<span role="alert" className="absolute bottom-full right-0 z-20 mb-1 w-64 max-w-[80vw] rounded border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-700 shadow">
					{err}
				</span>
			)}
		</span>
	)
}
