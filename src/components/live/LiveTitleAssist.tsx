/**
 * Go Live studio title helpers (owner: "voice the title or let AI pick one, like when creating a petition").
 * - Speak: the petition form's own mic (FieldAssist with ai={false}: /api/transcribe or the browser's speech
 *   recognition, same permissions, messages and limits), capped at the 100-character title limit.
 * - "Suggest a title": POST /api/petition-assistant { mode: "live_title", text, petition } -> up to 4 titles as
 *   tappable chips; tapping one fills the title (still editable).
 * Renders nothing when the assistant is off (same GET /api/petition-assistant status check as the petition form).
 */
import React, { useEffect, useRef, useState } from "react"
import FieldAssist from "components/petition-assistant/FieldAssist"
import { useAssistantStatus } from "components/petition-assistant/useAssistantStatus"

const BUSY = "AI helper is busy, try again."

export function liveTitleError(code: string | undefined, status: number): string {
	if (code === "context_required") return "Type or say a few words about your stream (or add a petition link), then try again."
	if (code === "text_too_long" || code === "context_too_long") return "That is too long for the AI helper. Shorten it and try again."
	if (code === "assistant_unavailable") return "The AI helper is not available at the moment."
	if (status === 429) return BUSY
	return BUSY
}

export default function LiveTitleAssist({ title, petition, maxLength, onChange }: { title: string; petition: string; maxLength: number; onChange: (t: string) => void }): JSX.Element | null {
	const status = useAssistantStatus()
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState("")
	const [chips, setChips] = useState<string[]>([])
	const abortRef = useRef<AbortController | null>(null)
	useEffect(() => () => abortRef.current?.abort(), [])

	if (!status.enabled) return null
	const canSuggest = !!(title.trim() || petition.trim())

	const suggest = async () => {
		setError("")
		if (!canSuggest) return setError(liveTitleError("context_required", 400))
		abortRef.current?.abort()
		const ctrl = new AbortController()
		abortRef.current = ctrl
		setLoading(true)
		try {
			const r = await fetch("/api/petition-assistant", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ mode: "live_title", text: title.trim().slice(0, 6000), petition: petition.trim().slice(0, 300) }),
				signal: ctrl.signal,
			})
			const data = await r.json().catch(() => null)
			const list = Array.isArray(data?.suggestions) ? data.suggestions.filter((s: unknown) => typeof s === "string" && s.trim()).map((s: string) => s.trim().slice(0, maxLength)) : []
			if (!r.ok || !list.length) return setError(liveTitleError(data?.error, r.status))
			setChips(list.slice(0, 4))
		} catch (e: any) {
			if (e?.name !== "AbortError") setError(BUSY)
		} finally {
			if (abortRef.current === ctrl) {
				abortRef.current = null
				setLoading(false)
			}
		}
	}

	return (
		<div className="mt-1" data-testid="live-title-assist">
			<div className="flex flex-wrap items-start gap-1">
				<FieldAssist field="title" value={title} onChange={(t) => onChange(t.slice(0, maxLength))} ai={false} maxLength={maxLength} className="!mt-0" />
				<button
					type="button"
					onClick={suggest}
					disabled={loading}
					className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[#18C73E] bg-white px-2 py-1 text-xs font-semibold leading-none text-[#0B6E4F] hover:bg-[#EBFFEB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18C73E] disabled:opacity-60"
					data-testid="live-title-suggest"
				>
					<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
						<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
						<path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
					</svg>
					<span>{loading ? "Thinking…" : chips.length ? "More ideas" : "Suggest a title"}</span>
				</button>
			</div>
			{error && (
				<p role="alert" className="m-0 mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-700">
					{error}
				</p>
			)}
			{chips.length > 0 && (
				<div className="mt-2" role="group" aria-label="Suggested titles">
					<p className="m-0 mb-1 text-[11px] text-gray-500">Tap a title to use it. You can still edit it. AI suggestions can be wrong.</p>
					<div className="flex flex-wrap gap-1.5">
						{chips.map((c) => (
							<button
								key={c}
								type="button"
								onClick={() => onChange(c)}
								aria-pressed={title.trim() === c}
								className={`max-w-full rounded-full border px-3 py-1.5 text-left text-xs leading-snug ${
									title.trim() === c ? "border-[#18C73E] bg-[#18C73E] font-semibold text-gray-900" : "border-[#8FE3A2] bg-[#EBFFEB] text-gray-800 hover:border-[#18C73E]"
								}`}
								data-testid="live-title-chip"
							>
								{c}
							</button>
						))}
					</div>
				</div>
			)}
		</div>
	)
}
