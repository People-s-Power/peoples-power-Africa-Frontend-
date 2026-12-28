/**
 * /services/requests/[id]: one request. Status + hint, pay (awaiting_payment, with Cancel), the deliverable
 * (review: checklist, notes, suggested edits before/after with Accept edits / Ask for a revision (once);
 * letter: draft with Approve and send / Ask for changes), messages with our team (reply box), timeline,
 * what you sent (intake), documents, and the disclaimer.
 */
import CompactAssist from "components/petition-assistant/CompactAssist"
import { InboxAiButton, InboxSuggestions, useInboxAi } from "components/inbox/InboxAi"
import { toChatItems } from "components/inbox/inboxUtils"
import { UserAtom } from "atoms/UserAtom"
import { useRecoilValue } from "recoil"
import PayPanel from "components/services/PayPanel"
import { Disclaimer, ErrorBox, Shell, Skeleton, StatusChip } from "components/services/ServicesUi"
import { kb } from "components/services/FilePicker"
import { Check, Paperclip, X } from "lucide-react"
import FrontLayout from "layout/FrontLayout"
import Head from "next/head"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useMemo, useState } from "react"
import {
	apiError,
	fmtDate,
	getPetitionById,
	getRequest,
	loginHref,
	PetitionLite,
	respond,
	RespondAction,
	sendMessage,
	ServiceRequest,
	statusInfo,
	TIER_LABEL,
	TYPE_LABEL,
} from "utils/ppServices"
import { requireSignIn } from "utils/ppServicesSsr"

export const getServerSideProps = requireSignIn

const FINAL = ["closed", "refunded", "cancelled"]
const EDIT_FIELDS: { k: "title" | "aim" | "body"; label: string }[] = [
	{ k: "title", label: "Title" },
	{ k: "aim", label: "Aim" },
	{ k: "body", label: "Petition text" },
]

const RequestDetail = (): JSX.Element => {
	const router = useRouter()
	const id = String(router.query.id || "")
	const [req, setReq] = useState<ServiceRequest | null>(null)
	const [loadErr, setLoadErr] = useState("")
	const [petition, setPetition] = useState<PetitionLite | null>(null)
	const [busy, setBusy] = useState<string>("")
	const [actErr, setActErr] = useState("")
	const [done, setDone] = useState("")
	const [noteFor, setNoteFor] = useState<RespondAction | "">("")
	const [note, setNote] = useState("")
	const [confirmSend, setConfirmSend] = useState(false)
	const [confirmCancel, setConfirmCancel] = useState(false)
	const [reply, setReply] = useState("")
	const [replyErr, setReplyErr] = useState("")

	// AI button (Suggested replies only: this is the member's own thread with the People Power team) + chips.
	const me: any = useRecoilValue(UserAtom)
	const aiItems = useMemo(() => toChatItems(req?.messages, { id: (m) => m?._id || m?.at, text: (m) => m?.text, mine: (m) => m?.from === "member" }), [req?.messages])
	const ai = useInboxAi({ orgId: null, asOrg: false, noAutoReply: true, accountId: String(me?.id || me?._id || ""), channel: "native", conversationKey: req?._id ? `service:${req._id}` : null, items: aiItems })

	const on401 = (e: any) => {
		if (e?.response?.status === 401) {
			window.location.href = loginHref(router.asPath)
			return true
		}
		return false
	}
	const load = () => {
		if (!id) return
		setLoadErr("")
		getRequest(id)
			.then((r) => {
				if (!r) throw { response: { status: 404, data: { message: "We couldn't find this request." } } }
				setReq(r)
			})
			.catch((e) => {
				if (on401(e)) return
				setLoadErr(e?.response?.status === 404 ? "We couldn't find this request. It may belong to another account." : apiError(e, "We couldn't load this request."))
			})
	}
	useEffect(load, [id])
	useEffect(() => {
		if (req?.petitionId && (!petition || petition._id !== req.petitionId))
			getPetitionById(req.petitionId)
				.then(setPetition)
				.catch(() => setPetition(null))
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [req?.petitionId])

	const act = async (action: RespondAction, withNote?: string, okMsg?: string) => {
		if (!req) return
		setActErr("")
		setDone("")
		setBusy(action)
		try {
			const r = await respond(req._id, action, withNote)
			if (r) setReq(r)
			else load()
			setNoteFor("")
			setNote("")
			setConfirmSend(false)
			setConfirmCancel(false)
			if (okMsg) setDone(okMsg)
			if (action === "accept_edits" && req.petitionId) getPetitionById(req.petitionId).then(setPetition).catch(() => null)
		} catch (e) {
			if (!on401(e)) setActErr(apiError(e))
		}
		setBusy("")
	}

	const send = async (ev: React.FormEvent) => {
		ev.preventDefault()
		if (!req || !reply.trim()) return
		setReplyErr("")
		setBusy("message")
		try {
			const r = await sendMessage(req._id, reply.trim())
			if (r) setReq(r)
			else load()
			setReply("")
		} catch (e) {
			if (!on401(e)) setReplyErr(apiError(e, "Your message wasn't sent. Please try again."))
		}
		setBusy("")
	}

	const title = req ? TYPE_LABEL[req.type] || "Request" : "Request"
	let body: JSX.Element
	if (loadErr) body = <ErrorBox msg={loadErr} onRetry={load} />
	else if (!req)
		body = (
			<div className="pcard">
				<Skeleton lines={5} />
			</div>
		)
	else {
		const info = statusInfo(req.status, req.type)
		const d = req.deliverable || {}
		const edits = d.suggestedEdits || {}
		const editKeys = EDIT_FIELDS.filter((f) => typeof edits[f.k] === "string" && edits[f.k] !== "")
		const ready = req.status === "draft_ready"
		const letter = d.letter
		const hasReview = req.type === "review" && (d.checklist?.length || d.notes || editKeys.length)
		const revisionLeft = (req.revisionsUsed || 0) < 1
		const intake = req.intake || {}
		const noteBox = (action: RespondAction, label: string, cta: string, okMsg: string) =>
			noteFor === action && (
				<div className="field" style={{ marginTop: 12 }}>
					<label htmlFor="rnote">{label}</label>
					<textarea id="rnote" className="inp" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
					<div className="btn-row" style={{ marginTop: 6 }}>
						<button type="button" className="pbtn dark" disabled={!!busy || note.trim().length < 5} onClick={() => act(action, note.trim(), okMsg)}>
							{busy === action ? "Sending…" : cta}
						</button>
						<button type="button" className="pbtn ghost" onClick={() => setNoteFor("")}>
							Back
						</button>
					</div>
				</div>
			)

		body = (
			<>
				<div className="pcard">
					<div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
						<StatusChip status={req.status} type={req.type} />
						<span className="mut" style={{ margin: 0 }}>
							Ref <b style={{ color: "#111827" }}>{req.ref}</b>
						</span>
					</div>
					{info.hint && <p className="body" style={{ margin: "10px 0 0" }}>{info.hint}</p>}
					<p className="mut" style={{ margin: "8px 0 0" }}>
						{TIER_LABEL[req.tier] || req.tier} · Asked {fmtDate(req.createdAt)}
						{req.dueAt && !FINAL.includes(req.status) && !["sent", "delivered"].includes(req.status) ? ` · Due ${fmtDate(req.dueAt, true)}` : ""}
						{req.assignee?.name ? ` · With ${req.assignee.name}` : ""}
					</p>
				</div>

				{done && <div className="palert good">{done}</div>}
				{actErr && <ErrorBox msg={actErr} />}

				{req.status === "awaiting_payment" && (
					<>
						<PayPanel
							request={req}
							onPaid={(r) => {
								setReq(r)
								setDone("Payment received. Your request is with our team.")
							}}
						/>
						<div style={{ margin: "-4px 0 14px", textAlign: "center" }}>
							{!confirmCancel ? (
								<button type="button" className="pbtn danger sm" onClick={() => setConfirmCancel(true)}>
									Cancel this request
								</button>
							) : (
								<div className="pcard" style={{ textAlign: "left" }}>
									<p className="body">Cancel this request? You haven&apos;t paid, so nothing is charged.</p>
									<div className="btn-row">
										<button type="button" className="pbtn danger" disabled={!!busy} onClick={() => act("cancel", undefined, "Request cancelled.")}>
											{busy === "cancel" ? "Cancelling…" : "Yes, cancel it"}
										</button>
										<button type="button" className="pbtn ghost" onClick={() => setConfirmCancel(false)}>
											Keep it
										</button>
									</div>
								</div>
							)}
						</div>
					</>
				)}

				{hasReview ? (
					<div className={`pcard ${ready ? "tint" : ""}`}>
						<h2 className="ct">Your review</h2>
						{d.deliveredAt && <p className="mut">Delivered {fmtDate(d.deliveredAt, true)}</p>}
						{!!d.checklist?.length && (
							<>
								<h3 className="cst">Checklist</h3>
								<ul className="cl">
									{d.checklist.map((c, i) => (
										<li key={i}>
											<span className={`clico ${c.ok ? "ok" : "no"}`} aria-label={c.ok ? "OK" : "Needs work"}>
												{c.ok ? <Check size={15} /> : <X size={15} />}
											</span>
											<span className="cltxt">
												<b>{c.item}</b>
												{c.note && <span>{c.note}</span>}
											</span>
										</li>
									))}
								</ul>
							</>
						)}
						{d.notes && (
							<>
								<h3 className="cst">Notes from your reviewer</h3>
								<p className="body">{d.notes}</p>
							</>
						)}
						{editKeys.length > 0 && (
							<>
								<h3 className="cst">Suggested edits</h3>
								{editKeys.map((f) => (
									<div key={f.k} className="ed">
										<p className="edl">{f.label}</p>
										<div className="edg">
											<div className="edb before">
												<span className="edt">Now</span>
												<p className="body">{petition ? (petition as any)[f.k] || "(empty)" : "…"}</p>
											</div>
											<div className="edb after">
												<span className="edt">Suggested</span>
												<p className="body">{edits[f.k]}</p>
											</div>
										</div>
									</div>
								))}
							</>
						)}
						{req.memberResponse && (
							<p className="mut" style={{ marginTop: 10 }}>
								{req.memberResponse.action === "accept_edits" ? "You accepted the edits" : req.memberResponse.action === "request_revision" ? "You asked for a revision" : "You responded"} on{" "}
								{fmtDate(req.memberResponse.at, true)}
								{req.memberResponse.note ? `: “${req.memberResponse.note}”` : "."}
							</p>
						)}
						{ready && (
							<>
								<div className="btn-row">
									{editKeys.length > 0 && (
										<button type="button" className="pbtn" disabled={!!busy} onClick={() => act("accept_edits", undefined, "Done. The suggested edits are now on your petition.")}>
											{busy === "accept_edits" ? "Saving…" : "Accept edits"}
										</button>
									)}
									{revisionLeft ? (
										<button type="button" className="pbtn ghost" disabled={!!busy} onClick={() => setNoteFor("request_revision")}>
											Ask for a revision
										</button>
									) : null}
								</div>
								{editKeys.length > 0 && <p className="help" style={{ marginTop: 6 }}>Accepting copies the suggested text onto your petition. You can still edit it yourself afterwards.</p>}
								{!revisionLeft && <p className="help">You have used your one revision.</p>}
								{noteBox("request_revision", "What should we change?", "Send revision request", "Thanks. Your reviewer will revise it.")}
							</>
						)}
					</div>
				) : null}

				{req.type === "letter" && letter && (letter.body || letter.subject) ? (
					<div className={`pcard ${ready && !letter.approvedAt ? "tint" : ""}`}>
						<h2 className="ct">Your letter</h2>
						{letter.sentAt ? (
							<p className="mut">
								Sent {letter.sentTo ? `to ${letter.sentTo} ` : ""}on {fmtDate(letter.sentAt, true)}. You were copied in.
							</p>
						) : letter.approvedAt ? (
							<p className="mut">You approved this letter on {fmtDate(letter.approvedAt, true)}. We&apos;ll send it shortly.</p>
						) : ready ? (
							<p className="mut">Please read it carefully. We only send it after you approve it.</p>
						) : null}
						<div className="letter">
							{(letter.recipientEmail || intake.recipientEmail) && (
								<p className="lmeta">
									<b>To:</b> {letter.recipientEmail || intake.recipientEmail}
								</p>
							)}
							{letter.subject && (
								<p className="lmeta">
									<b>Subject:</b> {letter.subject}
								</p>
							)}
							<p className="body lbody">{letter.body}</p>
						</div>
						{ready && !letter.approvedAt && (
							<>
								{!confirmSend ? (
									<div className="btn-row">
										<button type="button" className="pbtn" disabled={!!busy} onClick={() => setConfirmSend(true)}>
											Approve and send
										</button>
										<button type="button" className="pbtn ghost" disabled={!!busy} onClick={() => setNoteFor("request_letter_changes")}>
											Ask for changes
										</button>
									</div>
								) : (
									<div className="pcard" style={{ marginTop: 12, marginBottom: 0 }}>
										<p className="body">
											Send this letter{letter.recipientEmail || intake.recipientEmail ? ` to ${letter.recipientEmail || intake.recipientEmail}` : ""} in your name? You will be copied in.
										</p>
										<div className="btn-row">
											<button type="button" className="pbtn dark" disabled={!!busy} onClick={() => act("approve_letter", undefined, "Approved. We'll send your letter and let you know.")}>
												{busy === "approve_letter" ? "Approving…" : "Yes, approve and send"}
											</button>
											<button type="button" className="pbtn ghost" onClick={() => setConfirmSend(false)}>
												Not yet
											</button>
										</div>
									</div>
								)}
								{noteBox("request_letter_changes", "What should we change?", "Send my changes", "Thanks. We'll update the letter and let you know.")}
							</>
						)}
					</div>
				) : null}

				<div className={`pcard ${req.status === "needs_info" ? "tint" : ""}`}>
					<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
						<h2 className="ct">Messages</h2>
						{!FINAL.includes(req.status) && req.status !== "awaiting_payment" && <InboxAiButton ai={ai} />}
					</div>
					{!req.messages?.length ? (
						<p className="mut">No messages yet. If our team needs anything, it will show here.</p>
					) : (
						<ul className="msgs">
							{req.messages.map((m, i) => (
								<li key={i} className={m.from === "member" ? "me" : "them"}>
									<span className="who">{m.from === "member" ? "You" : "People Power team"}</span>
									<p className="mtxt">{m.text}</p>
									{!!m.attachments?.length &&
										m.attachments.map((a, j) => (
											<a key={j} className="lnk" href={a.url} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>
												{a.name}
											</a>
										))}
									<span className="when">{fmtDate(m.at, true)}</span>
								</li>
							))}
						</ul>
					)}
					{!FINAL.includes(req.status) && req.status !== "awaiting_payment" && (
						<form onSubmit={send} className="field" style={{ marginTop: 12, marginBottom: 0 }}>
							<label htmlFor="reply">{req.status === "needs_info" ? "Answer our question" : "Write to our team"}</label>
							<InboxSuggestions ai={ai} onPick={(text) => setReply(text)} />
							<textarea id="reply" className="inp" style={{ minHeight: 80 }} maxLength={4000} value={reply} onChange={(e) => setReply(e.target.value)} />
							<div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
								<button type="submit" className="pbtn dark sm" disabled={!!busy || !reply.trim()}>
									{busy === "message" ? "Sending…" : "Send"}
								</button>
								<CompactAssist mode="message" value={reply} onChange={setReply} label="message" context={{ messages: (req.messages || []).slice(-6).map((m) => ({ me: m.from === "member", text: m.text })) }} />
							</div>
							{replyErr && <p className="err-msg">{replyErr}</p>}
						</form>
					)}
				</div>

				<div className="pcard">
					<h2 className="ct">What you sent</h2>
					<dl className="kv">
						{req.petitionId && (
							<div>
								<dt>Petition</dt>
								<dd>
									{petition?.slug ? (
										<Link href={`/campaigns/${petition.slug}`}>
											<a className="lnk">{petition.title || "View petition"}</a>
										</Link>
									) : (
										petition?.title || "Linked petition"
									)}
								</dd>
							</div>
						)}
						{req.type === "review" && (
							<div>
								<dt>Your note</dt>
								<dd>{intake.note || "None"}</dd>
							</div>
						)}
						{req.type === "letter" && (
							<>
								<div>
									<dt>To</dt>
									<dd>
										{intake.recipientName}
										{intake.recipientEmail ? `\n${intake.recipientEmail}` : ""}
										{intake.recipientAddress ? `\n${intake.recipientAddress}` : ""}
									</dd>
								</div>
								<div>
									<dt>What you want</dt>
									<dd>{intake.demand}</dd>
								</div>
								<div>
									<dt>What happened</dt>
									<dd>{intake.facts}</dd>
								</div>
								{intake.deadline && (
									<div>
										<dt>Reply needed by</dt>
										<dd>{fmtDate(intake.deadline)}</dd>
									</div>
								)}
							</>
						)}
					</dl>
					<h3 className="cst">Documents</h3>
					{req.attachments?.length ? (
						<ul className="files">
							{req.attachments.map((a, i) => (
								<li className="file" key={i}>
									<Paperclip size={16} aria-hidden="true" style={{ color: "#0B6E4F", flex: "none" }} />
									{a.url ? (
										<a className="fn" href={a.url} target="_blank" rel="noreferrer">
											{a.name}
										</a>
									) : (
										<span className="fn">{a.name}</span>
									)}
									{a.bytes ? <span className="fs">{kb(a.bytes)}</span> : null}
								</li>
							))}
						</ul>
					) : (
						<p className="mut">No documents.</p>
					)}
				</div>

				{!!req.timeline?.length && (
					<div className="pcard">
						<h2 className="ct">Timeline</h2>
						<ol className="tl">
							{[...req.timeline].reverse().map((t, i) => (
								<li key={i}>
									<span className="dot" aria-hidden="true" />
									<span className="tlt">
										<b>{statusInfo(String(t.status), req.type).label}</b>
										<span>
											{fmtDate(t.at, true)}
											{t.by === "member" ? " · You" : t.by === "staff" ? " · People Power team" : ""}
										</span>
										{t.note && <span className="tln">{t.note}</span>}
									</span>
								</li>
							))}
						</ol>
					</div>
				)}
				<Disclaimer />
			</>
		)
	}

	return (
		<FrontLayout showFooter={false}>
			<>
				<Head>
					<title>{`${req?.ref ? req.ref + " · " : ""}${title} | People Power`}</title>
				</Head>
				<Shell>
					<div className="wrap">
						<div className="crumbs">
							<Link href="/services">
								<a>Services</a>
							</Link>
							<span>›</span>
							<Link href="/services/requests">
								<a>My requests</a>
							</Link>
							<span>›</span>
							<span>{req?.ref || "Request"}</span>
						</div>
						<h1 className="pt">{title}</h1>
						{router.query.paid === "1" && req && req.status !== "awaiting_payment" && !done && <div className="palert good">Payment received. Your request is with our team.</div>}
						{body}
					</div>
					<style>{`
						.cl{list-style:none;margin:0 0 6px;padding:0;display:grid;gap:8px}
						.cl li{display:flex;gap:10px;align-items:flex-start}
						.clico{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;margin-top:1px}
						.clico.ok{background:#18c73e;color:#111827}.clico.ok svg{color:#111827}
						.clico.no{background:#fee2e2;color:#b42318}.clico.no svg{color:#b42318}
						.cltxt{min-width:0;display:grid}
						.cltxt b{font-size:14.5px;color:#111827}
						.cltxt span{font-size:13.5px;color:#4b5563}
						.ed{margin:0 0 12px}
						.edl{margin:0 0 6px;font-size:13px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:.02em}
						.edg{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
						.edb{border-radius:12px;padding:10px 12px;border:1px solid #e5e7eb;min-width:0}
						.edb.before{background:#f9fafb}
						.edb.after{background:#fff;border-color:#18c73e;box-shadow:inset 3px 0 0 #18c73e}
						.edb .body{margin:4px 0 0;font-size:14.5px;max-height:280px;overflow:auto}
						.edt{display:inline-block;font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#6b7280}
						.edb.after .edt{color:#0b6e4f}
						@media (min-width:700px){.edg{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
						.letter{margin-top:10px;padding:16px;border:1px solid #e5e7eb;border-radius:12px;background:#fff}
						.lmeta{margin:0 0 4px;font-size:14px;color:#374151;overflow-wrap:anywhere}
						.lmeta b{color:#111827}
						.lbody{margin-top:10px;font-family:Georgia,"Times New Roman",serif;font-size:15.5px;line-height:1.6}
						.msgs{list-style:none;margin:0;padding:0;display:grid;gap:10px}
						.msgs li{max-width:88%;padding:10px 12px;border-radius:14px;display:grid;gap:2px}
						.msgs li.them{background:#f3f4f6;justify-self:start;border-bottom-left-radius:4px}
						.msgs li.me{background:#ebffeb;border:1px solid #8fe3a2;justify-self:end;border-bottom-right-radius:4px}
						.who{font-size:12px;font-weight:700;color:#0b6e4f}
						.mtxt{margin:0;font-size:14.5px;color:#111827;white-space:pre-wrap;overflow-wrap:anywhere}
						.when{font-size:11.5px;color:#6b7280}
						.tl{list-style:none;margin:0;padding:0 0 0 4px;display:grid;gap:12px;border-left:2px solid #e5e7eb}
						.tl li{position:relative;padding-left:16px}
						.tl .dot{position:absolute;left:-7px;top:5px;width:12px;height:12px;border-radius:50%;background:#18c73e;border:2px solid #fff;box-shadow:0 0 0 1px #8fe3a2}
						.tlt{display:grid}
						.tlt b{font-size:14px;color:#111827}
						.tlt span{font-size:12.5px;color:#6b7280}
						.tlt .tln{font-size:13.5px;color:#374151}
					`}</style>
				</Shell>
			</>
		</FrontLayout>
	)
}

export default RequestDetail
