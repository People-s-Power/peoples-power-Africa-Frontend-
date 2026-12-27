/**
 * Petition page side box (campaigns/[slug]): the author gets "Get this petition reviewed" and
 * "Send a letter to <target>" (both prefilled with this petition); other signed-in viewers get a small
 * "Get SMS updates" link to the Settings SMS panel. Signed-out visitors see nothing.
 */
import { FileCheck2, Mail, Smartphone } from "lucide-react"
import Link from "next/link"
import React from "react"
import { SMS_SETTINGS_HREF } from "utils/ppServices"

const btn: React.CSSProperties = {
	display: "flex",
	alignItems: "center",
	gap: 8,
	width: "100%",
	minHeight: 42,
	padding: "8px 14px",
	borderRadius: 999,
	fontSize: 14,
	fontWeight: 700,
	textDecoration: "none",
	lineHeight: 1.25,
}

const PetitionServicesBox = ({ camp, user }: { camp: any; user: any }): JSX.Element | null => {
	if (!user || !camp?._id) return null
	const isAuthor = !!camp?.author?._id && camp.author._id === user?.id
	if (!isAuthor)
		return (
			<p style={{ margin: "12px 0 0", width: "100%", fontSize: 13, color: "#4b5563" }}>
				<Link href={SMS_SETTINGS_HREF}>
					<a style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#0B6E4F", fontWeight: 600, fontSize: 13, textDecoration: "underline" }}>
						<Smartphone size={15} aria-hidden="true" style={{ color: "#0B6E4F" }} /> Get SMS updates
					</a>
				</Link>
			</p>
		)
	const target = String(camp?.target || "").trim()
	const short = target.length > 38 ? target.slice(0, 36).trimEnd() + "…" : target
	const q = `petition=${encodeURIComponent(camp._id)}`
	return (
		<div style={{ width: "100%", margin: "14px 0 6px", padding: 14, borderRadius: 14, background: "#EBFFEB", border: "1px solid #8FE3A2" }}>
			<p style={{ margin: "0 0 2px", fontSize: 15, fontWeight: 800, color: "#00401c" }}>Get help with this petition</p>
			<p style={{ margin: "0 0 10px", fontSize: 13, color: "#374151" }}>From the People Power team. You see the price before you pay.</p>
			<div style={{ display: "grid", gap: 8 }}>
				<Link href={`/services/request?type=review&${q}`}>
					<a style={{ ...btn, background: "#18C73E", color: "#111827" }}>
						<FileCheck2 size={18} aria-hidden="true" style={{ color: "#111827", flex: "none" }} />
						<span style={{ color: "#111827", fontSize: 14 }}>Get this petition reviewed</span>
					</a>
				</Link>
				<Link href={`/services/request?type=letter&${q}`}>
					<a style={{ ...btn, background: "#fff", color: "#0B6E4F", border: "1.5px solid #0B6E4F" }} title={target ? `Send a letter to ${target}` : undefined}>
						<Mail size={18} aria-hidden="true" style={{ color: "#0B6E4F", flex: "none" }} />
						<span style={{ color: "#0B6E4F", fontSize: 14, minWidth: 0, overflowWrap: "anywhere" }}>{short ? `Send a letter to ${short}` : "Send a letter"}</span>
					</a>
				</Link>
			</div>
			<p style={{ margin: "10px 0 0", fontSize: 12, color: "#4b5563" }}>
				Not legal advice.{" "}
				<Link href="/services">
					<a style={{ color: "#0B6E4F", fontSize: 12, fontWeight: 600, textDecoration: "underline" }}>How it works</a>
				</Link>
			</p>
		</div>
	)
}

export default PetitionServicesBox
