/**
 * /services/pay/callback?reference=<ref>  (Paystack returns here; also linked from email receipts)
 * /services/pay/callback?session_id=<id>  (Stripe Checkout returns here for card payments in USD)
 * Calls GET /pp-services/payments/verify (re-checks with Paystack or Stripe, idempotent) and shows paid / pending /
 * failed with a link to the request. "Pending" re-checks a few times before asking the member to come back.
 */
import { Shell, StatusChip } from "components/services/ServicesUi"
import { CheckCircle2, Clock, XCircle } from "lucide-react"
import FrontLayout from "layout/FrontLayout"
import Head from "next/head"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useRef, useState } from "react"
import { apiError, loginHref, requestMoney, ServiceRequest, TYPE_LABEL, verifyPayment } from "utils/ppServices"
import { requireSignIn } from "utils/ppServicesSsr"

export const getServerSideProps = requireSignIn

const MAX_TRIES = 4

const PayCallback = (): JSX.Element => {
	const router = useRouter()
	const reference = String(router.query.reference || router.query.trxref || "")
	const sessionId = String(router.query.session_id || "")
	const gateway = sessionId ? "The card payment provider" : "Paystack"
	const [state, setState] = useState<"checking" | "paid" | "pending" | "failed" | "error">("checking")
	const [request, setRequest] = useState<ServiceRequest | null>(null)
	const [msg, setMsg] = useState("")
	const tries = useRef(0)

	const check = async () => {
		if (!reference && !sessionId) {
			setState("error")
			setMsg("This link is missing the payment reference.")
			return
		}
		setState("checking")
		try {
			const res = await verifyPayment(sessionId ? { session_id: sessionId } : { reference })
			if (res?.request) setRequest(res.request)
			if (res?.status === "paid") setState("paid")
			else if (res?.status === "failed") setState("failed")
			else {
				tries.current += 1
				if (tries.current < MAX_TRIES) setTimeout(check, 3000)
				setState("pending")
			}
		} catch (e: any) {
			if (e?.response?.status === 401) {
				window.location.href = loginHref(router.asPath)
				return
			}
			setState("error")
			setMsg(apiError(e, "We couldn't check your payment just now."))
		}
	}
	useEffect(() => {
		if (router.isReady) check()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [router.isReady, reference, sessionId])

	const view = {
		checking: { icon: <Clock size={44} style={{ color: "#0B6E4F" }} aria-hidden="true" />, title: "Checking your payment…", text: "This takes a few seconds." },
		paid: {
			icon: <CheckCircle2 size={44} style={{ color: "#18C73E" }} aria-hidden="true" />,
			title: "Payment received",
			text: "Thank you. Your request is with our team. We'll update you by email and in My requests.",
		},
		pending: {
			icon: <Clock size={44} style={{ color: "#0B6E4F" }} aria-hidden="true" />,
			title: "Payment not confirmed yet",
			text:
				tries.current < MAX_TRIES
					? `${gateway} hasn't confirmed it yet. We're checking again…`
					: `${gateway} hasn't confirmed it yet. If money left your account, it will show here once confirmed. You can check again in a few minutes.`,
		},
		failed: {
			icon: <XCircle size={44} style={{ color: "#B42318" }} aria-hidden="true" />,
			title: "Payment didn't go through",
			text: `${gateway} says this payment wasn't completed. You can try again from your request.`,
		},
		error: { icon: <XCircle size={44} style={{ color: "#B42318" }} aria-hidden="true" />, title: "We couldn't check the payment", text: msg },
	}[state]

	return (
		<FrontLayout showFooter={false}>
			<>
				<Head>
					<title>Payment | People Power</title>
				</Head>
				<Shell>
					<div className="wrap">
						<div className="pcard" style={{ textAlign: "center", padding: "28px 18px" }} aria-live="polite">
							<div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}>{view.icon}</div>
							<h1 className="pt" style={{ fontSize: 22 }}>
								{view.title}
							</h1>
							<p className="sub" style={{ margin: "6px auto 14px", maxWidth: 460 }}>
								{view.text}
							</p>
							{request && (
								<div className="pcard tint" style={{ textAlign: "left", margin: "0 auto 14px", maxWidth: 460 }}>
									<div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
										<b style={{ color: "#00401c", fontSize: 15 }}>{TYPE_LABEL[request.type] || "Request"}</b>
										<StatusChip status={request.status} type={request.type} />
									</div>
									<p className="mut" style={{ margin: "6px 0 0" }}>
										Ref {request.ref}
										{requestMoney(request) ? ` · ${requestMoney(request)}` : ""}
									</p>
								</div>
							)}
							<div className="btn-row" style={{ justifyContent: "center" }}>
								{request?._id ? (
									<Link href={`/services/requests/${request._id}`}>
										<a className="pbtn">{state === "failed" ? "Try paying again" : "View my request"}</a>
									</Link>
								) : (
									<Link href="/services/requests">
										<a className="pbtn">My requests</a>
									</Link>
								)}
								{(state === "pending" || state === "error") && (
									<button
										type="button"
										className="pbtn ghost"
										onClick={() => {
											tries.current = 0
											check()
										}}
									>
										Check again
									</button>
								)}
							</div>
						</div>
					</div>
				</Shell>
			</>
		</FrontLayout>
	)
}

export default PayCallback
