/**
 * Ambassador application status card (shown on /ambassador for applicants and after submitting /ambassador/apply).
 */
import { CheckCircle2, Clock, XCircle } from "lucide-react"
import Link from "next/link"
import React, { useState } from "react"
import { AmbassadorApplication, CAUSES, STATUS_TEXT, withdrawApplication } from "utils/ambassador"
import { apiError, fmtDate } from "utils/ppServices"

const CHIP: Record<string, { bg: string; fg: string; label: string }> = {
	pending: { bg: "#EBFFEB", fg: "#0B6E4F", label: "Pending review" },
	approved: { bg: "#18C73E", fg: "#111827", label: "Approved" },
	rejected: { bg: "#F3F4F6", fg: "#4B5563", label: "Not approved" },
	withdrawn: { bg: "#F3F4F6", fg: "#4B5563", label: "Withdrawn" },
}

const AmbassadorStatusCard = ({ app, onChange }: { app: AmbassadorApplication; onChange?: (a: AmbassadorApplication | null) => void }): JSX.Element => {
	const [confirm, setConfirm] = useState(false)
	const [busy, setBusy] = useState(false)
	const [err, setErr] = useState("")
	const st = STATUS_TEXT[app.status] || STATUS_TEXT.pending
	const chip = CHIP[app.status] || CHIP.pending
	const icon =
		app.status === "approved" ? (
			<CheckCircle2 size={30} style={{ color: "#18C73E" }} aria-hidden="true" />
		) : app.status === "pending" ? (
			<Clock size={30} style={{ color: "#0B6E4F" }} aria-hidden="true" />
		) : (
			<XCircle size={30} style={{ color: "#6B7280" }} aria-hidden="true" />
		)
	const causes = (app.causes || []).map((c) => CAUSES.find((x) => x.value === c)?.label || c)
	const withdraw = async () => {
		setBusy(true)
		setErr("")
		try {
			const a = await withdrawApplication()
			onChange && onChange(a || { ...app, status: "withdrawn" })
		} catch (e) {
			setErr(apiError(e, "We couldn't withdraw your application. Please try again."))
		}
		setBusy(false)
	}
	return (
		<div style={{ background: "#fff", border: "1px solid #8FE3A2", borderRadius: 16, padding: 18, margin: "0 0 16px", boxShadow: "0 1px 2px rgba(0,0,0,.04)" }} aria-live="polite">
			<div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
				<span style={{ flex: "none", marginTop: 2 }}>{icon}</span>
				<div style={{ minWidth: 0, flex: 1 }}>
					<span style={{ display: "inline-block", padding: "2px 10px", borderRadius: 999, background: chip.bg, color: chip.fg, fontSize: 12, fontWeight: 700, marginBottom: 6 }}>{chip.label}</span>
					<p style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#00401c", lineHeight: 1.3 }}>{st.title}</p>
					<p style={{ margin: "4px 0 0", fontSize: 14, color: "#374151" }}>{st.text}</p>
					{app.status === "rejected" && app.reviewNote && (
						<p style={{ margin: "8px 0 0", padding: "8px 10px", borderRadius: 10, background: "#F9FAFB", fontSize: 13.5, color: "#374151" }}>
							Note from our team: {app.reviewNote}
						</p>
					)}
					<p style={{ margin: "8px 0 0", fontSize: 12.5, color: "#6B7280" }}>
						{app.createdAt ? `Applied ${fmtDate(app.createdAt)}` : ""}
						{app.reviewedAt ? ` · Reviewed ${fmtDate(app.reviewedAt)}` : ""}
						{causes.length ? ` · ${causes.slice(0, 3).join(", ")}${causes.length > 3 ? "…" : ""}` : ""}
					</p>
				</div>
			</div>
			{err && <p style={{ margin: "10px 0 0", fontSize: 13, color: "#B42318" }}>{err}</p>}
			<div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
				{(app.status === "rejected" || app.status === "withdrawn") && (
					<Link href="/ambassador/apply">
						<a style={{ display: "inline-flex", alignItems: "center", minHeight: 40, padding: "0 18px", borderRadius: 999, background: "#18C73E", color: "#111827", fontSize: 14, fontWeight: 700, textDecoration: "none" }}>Apply again</a>
					</Link>
				)}
				{app.status === "pending" &&
					(!confirm ? (
						<button type="button" onClick={() => setConfirm(true)} style={{ border: 0, background: "transparent", padding: 0, color: "#4B5563", fontSize: 13, textDecoration: "underline" }}>
							Withdraw my application
						</button>
					) : (
						<>
							<button type="button" disabled={busy} onClick={withdraw} style={{ minHeight: 36, padding: "0 14px", borderRadius: 999, border: "1.5px solid #F5C2BD", background: "#fff", color: "#B42318", fontSize: 13, fontWeight: 700 }}>
								{busy ? "Withdrawing…" : "Yes, withdraw it"}
							</button>
							<button type="button" onClick={() => setConfirm(false)} style={{ minHeight: 36, padding: "0 14px", borderRadius: 999, border: "1.5px solid #0B6E4F", background: "#fff", color: "#0B6E4F", fontSize: 13, fontWeight: 700 }}>
								Keep it
							</button>
						</>
					))}
			</div>
		</div>
	)
}

export default AmbassadorStatusCard
