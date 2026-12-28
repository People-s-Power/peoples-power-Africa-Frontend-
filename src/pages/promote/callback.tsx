/**
 * /promote/callback?reference=<ref>   (Paystack returns here, Nigeria)
 * /promote/callback?session_id=<id>   (Stripe Checkout returns here, international)
 * Calls GET /api/v5/promotions/verify, which re-checks the payment with the gateway (idempotent) and
 * applies the promotion once; shows live / pending / failed. Pending re-checks a few times.
 */
import { PromoteShell } from "components/promote/PromoteStyles"
import FrontLayout from "layout/FrontLayout"
import Head from "next/head"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useRef, useState } from "react"
import { loginHref } from "utils/ppServices"
import { requireSignIn } from "utils/ppServicesSsr"
import { apiMessage, count, kindLabel, money, PromotionView, verifyPromotion } from "utils/promotions"

export const getServerSideProps = requireSignIn

const MAX_TRIES = 5

const PromoteCallback = (): JSX.Element => {
	const router = useRouter()
	const reference = String(router.query.reference || router.query.trxref || "")
	const sessionId = String(router.query.session_id || "")
	const gateway = sessionId ? "Stripe" : "Paystack"
	const [state, setState] = useState<"checking" | "paid" | "pending" | "failed" | "error">("checking")
	const [promo, setPromo] = useState<PromotionView | null>(null)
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
			const res = await verifyPromotion(sessionId ? { session_id: sessionId } : { reference })
			if (res?.promotion) setPromo(res.promotion)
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
			setMsg(apiMessage(e, "We couldn't check your payment just now."))
		}
	}
	useEffect(() => {
		if (router.isReady) check()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [router.isReady, reference, sessionId])

	const view = {
		checking: { icon: "…", cls: "wait", title: "Checking your payment…", text: "This takes a few seconds." },
		paid: { icon: "✓", cls: "", title: "Your promotion is live", text: "Thank you. Payment confirmed: your petition is now being shown to the audience you chose." },
		pending: {
			icon: "…",
			cls: "wait",
			title: "Payment not confirmed yet",
			text:
				tries.current < MAX_TRIES
					? `${gateway} hasn't confirmed it yet. We're checking again…`
					: `${gateway} hasn't confirmed it yet. If money left your account, the promotion starts as soon as it is confirmed. Check again in a few minutes.`,
		},
		failed: { icon: "✕", cls: "bad", title: "Payment didn't go through", text: `${gateway} says this payment wasn't completed. Nothing was charged for the promotion; you can try again.` },
		error: { icon: "✕", cls: "bad", title: "We couldn't check the payment", text: msg },
	}[state]

	const slug = promo?.petitionSlug || ""
	return (
		<FrontLayout showFooter={false}>
			<>
				<Head>
					<title>Promotion payment | People Power</title>
				</Head>
				<PromoteShell className="pp-promote">
					<div className="narrow">
						<div className="card finish" aria-live="polite" data-testid="promote-callback">
							<div className={`ok ${view.cls}`} aria-hidden="true">
								{view.icon}
							</div>
							<h1 className="pt" style={{ fontSize: 24 }}>
								{view.title}
							</h1>
							<p className="sub" style={{ maxWidth: 460, margin: "0 auto 16px" }}>
								{view.text}
							</p>
							{promo && (
								<div className="card pad" style={{ textAlign: "left", maxWidth: 460, margin: "0 auto 16px", boxShadow: "none" }}>
									<div className="rows">
										<div>
											<span>Petition</span>
											<b>{promo.petitionTitle}</b>
										</div>
										<div>
											<span>Promotion</span>
											<b>
												{count(promo.quantity)} {kindLabel(promo.kind)}
											</b>
										</div>
										<div>
											<span>Amount</span>
											<b>{money(promo.amountMinor, promo.currency)}</b>
										</div>
									</div>
								</div>
							)}
							<div className="actions" style={{ maxWidth: 460, margin: "0 auto" }}>
								{slug && (
									<Link href={state === "failed" ? `/promote?slug=${encodeURIComponent(slug)}&${promo?.kind === "endorsements" ? "endorse" : "view"}=true` : `/campaigns/${encodeURIComponent(slug)}`}>
										<a className="btn primary block">{state === "failed" ? "Try again" : "View petition"}</a>
									</Link>
								)}
								{(state === "pending" || state === "error") && (
									<button
										type="button"
										className="btn ghost block"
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
				</PromoteShell>
			</>
		</FrontLayout>
	)
}

export default PromoteCallback
