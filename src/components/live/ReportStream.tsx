import React, { useState } from "react"

const REASONS: { value: string; label: string }[] = [
	{ value: "privacy", label: "Shows someone's face or private details without consent" },
	{ value: "accusation", label: "Accuses a named person of a crime" },
	{ value: "children", label: "Shows children" },
	{ value: "violence", label: "Violence, threats or hate" },
	{ value: "other", label: "Something else" },
]

/** "Report this stream" button and form. Sends the report to /api/live/report for moderators. Pass replayId on a replay page. */
export default function ReportStream({ channel, replayId }: { channel: string; replayId?: string }): JSX.Element {
	const what = replayId ? "replay" : "stream"
	const [open, setOpen] = useState(false)
	const [reason, setReason] = useState("")
	const [details, setDetails] = useState("")
	const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle")

	const send = async () => {
		if (!reason) return
		setState("sending")
		try {
			const r = await fetch("/api/live/report", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ channel, reason, details: details.trim() || undefined, replay: replayId }),
			})
			setState(r.ok ? "sent" : "error")
		} catch {
			setState("error")
		}
	}

	if (state === "sent") return <p className="text-sm text-gray-700">Thank you. Your report has been sent to our moderators.</p>
	if (!open)
		return (
			<button type="button" className="text-sm text-red-600 underline" onClick={() => setOpen(true)}>
				Report this {what}
			</button>
		)
	return (
		<div className="rounded border border-gray-300 p-3">
			<fieldset>
				<legend className="mb-2 text-sm font-bold">What is wrong with this {what}?</legend>
				{REASONS.map((r) => (
					<label key={r.value} className="mb-1 flex items-start gap-2 text-sm">
						<input type="radio" name="report-reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} className="mt-1" />
						<span>{r.label}</span>
					</label>
				))}
			</fieldset>
			<label className="mt-2 block text-sm">
				More details (optional)
				<textarea className="mt-1 w-full rounded border border-gray-300 p-2 text-sm" rows={3} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
			</label>
			{state === "error" && <p className="text-sm text-red-600">The report could not be sent. Please try again.</p>}
			<div className="mt-2 flex gap-2">
				<button type="button" disabled={!reason || state === "sending"} onClick={send} className="rounded-full bg-red-600 px-4 py-1.5 text-sm font-bold text-white disabled:opacity-50">
					{state === "sending" ? "Sending..." : "Send report"}
				</button>
				<button type="button" onClick={() => setOpen(false)} className="rounded-full border border-gray-300 px-4 py-1.5 text-sm">
					Cancel
				</button>
			</div>
		</div>
	)
}
