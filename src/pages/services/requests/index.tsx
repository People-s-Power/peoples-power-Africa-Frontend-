/**
 * /services/requests: My requests (newest first) with friendly status chips, ref, type, date and due date.
 */
import { ErrorBox, Shell, Skeleton, StatusChip } from "components/services/ServicesUi"
import { ChevronRight, FileCheck2, Mail } from "lucide-react"
import FrontLayout from "layout/FrontLayout"
import Head from "next/head"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useState } from "react"
import { apiError, fmtDate, listRequests, loginHref, naira, ServiceRequest, TYPE_SHORT } from "utils/ppServices"
import { requireSignIn } from "utils/ppServicesSsr"

export const getServerSideProps = requireSignIn

const MyRequests = (): JSX.Element => {
	const router = useRouter()
	const [items, setItems] = useState<ServiceRequest[] | null>(null)
	const [err, setErr] = useState("")
	const load = () => {
		setErr("")
		setItems(null)
		listRequests()
			.then((l) => setItems(Array.isArray(l) ? l : []))
			.catch((e) => {
				if (e?.response?.status === 401) {
					window.location.href = loginHref(router.asPath)
					return
				}
				setErr(apiError(e, "We couldn't load your requests."))
				setItems([])
			})
	}
	useEffect(load, [])

	return (
		<FrontLayout showFooter={false}>
			<>
				<Head>
					<title>My requests | People Power</title>
				</Head>
				<Shell>
					<div className="wrap">
						<div className="crumbs">
							<Link href="/services">
								<a>Services</a>
							</Link>
							<span>›</span>
							<span>My requests</span>
						</div>
						<div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
							<div style={{ minWidth: 0 }}>
								<h1 className="pt">My requests</h1>
								<p className="sub">Petition reviews and letters you asked for.</p>
							</div>
							<Link href="/services/request">
								<a className="pbtn sm">New request</a>
							</Link>
						</div>
						{err && <ErrorBox msg={err} onRetry={load} />}
						{items === null ? (
							<div className="pcard">
								<Skeleton lines={4} />
							</div>
						) : items.length === 0 && !err ? (
							<div className="pcard empty">
								<p className="big">No requests yet</p>
								<p className="mut">Get your petition reviewed, or have a letter sent on your behalf.</p>
								<div className="btn-row" style={{ justifyContent: "center" }}>
									<Link href="/services/request?type=review">
										<a className="pbtn">Get a petition reviewed</a>
									</Link>
									<Link href="/services/request?type=letter">
										<a className="pbtn ghost">Send a letter</a>
									</Link>
								</div>
							</div>
						) : (
							<ul className="rlist">
								{items.map((r) => (
									<li key={r._id}>
										<Link href={`/services/requests/${r._id}`}>
											<a className="ritem">
												<span className="rico" aria-hidden="true">
													{r.type === "letter" ? <Mail size={20} /> : <FileCheck2 size={20} />}
												</span>
												<span className="rmain">
													<span className="rtop">
														<b className="rtype">
															{TYPE_SHORT[r.type] || "Request"}
															{r.tier === "urgent" ? " · Urgent" : ""}
														</b>
														<StatusChip status={r.status} type={r.type} />
													</span>
													<span className="rsub">
														{r.type === "letter" && r.intake?.recipientName ? `To ${r.intake.recipientName}` : r.ref}
													</span>
													<span className="rmeta">
														{r.type === "letter" && r.intake?.recipientName ? `${r.ref} · ` : ""}
														{fmtDate(r.createdAt)}
														{r.dueAt && !["sent", "delivered", "closed", "refunded", "cancelled"].includes(r.status) ? ` · Due ${fmtDate(r.dueAt)}` : ""}
														{r.status === "awaiting_payment" && typeof r.priceKobo === "number" ? ` · ${naira(r.priceKobo)} to pay` : ""}
													</span>
												</span>
												<ChevronRight size={18} aria-hidden="true" style={{ color: "#9CA3AF", flex: "none" }} />
											</a>
										</Link>
									</li>
								))}
							</ul>
						)}
					</div>
					<style>{`
						.rlist{list-style:none;margin:0;padding:0;display:grid;gap:10px}
						.ritem{display:flex;align-items:center;gap:12px;padding:14px;border:1px solid #e5e7eb;border-radius:14px;background:#fff;text-decoration:none;min-width:0}
						.ritem:hover{border-color:#8fe3a2;background:#f7fff7;text-decoration:none}
						.rico{flex:none;display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:12px;background:#ebffeb;color:#0b6e4f}
						.rico svg{color:#0b6e4f}
						.rmain{flex:1;min-width:0;display:grid;gap:2px}
						.rtop{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}
						.rtype{font-size:15px;color:#111827}
						.rsub{font-size:14px;color:#1f2937;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
						.rmeta{font-size:12.5px;color:#6b7280}
					`}</style>
				</Shell>
			</>
		</FrontLayout>
	)
}

export default MyRequests
