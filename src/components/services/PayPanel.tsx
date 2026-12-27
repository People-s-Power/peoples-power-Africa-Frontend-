/**
 * Pay step for a request in awaiting_payment. The request's currency (set by the server from the member's country)
 * picks the options:
 *  - NGN (members in Nigeria): Paystack (server-side initialise, redirect to Paystack's page, back to
 *    /services/pay/callback?reference=) or the member's People Power wallet (atomic debit on the server).
 *  - USD (every other country): "Pay by card" = Stripe Checkout (POST pay {method:'stripe'} -> checkout_url;
 *    Stripe returns to /services/pay/callback?session_id=). If the server can't take card payments yet, the
 *    member sees a polite "coming soon" note instead of an error.
 * The price always comes from the request (set by the server), never from the page.
 */
import { UserAtom } from "atoms/UserAtom"
import { CreditCard, Wallet } from "lucide-react"
import React, { useEffect, useState } from "react"
import { useRecoilValue } from "recoil"
import { apiError, getWalletKobo, money, payRequest, PayMethod, requestPrice, ServiceRequest, TIER_LABEL, TYPE_LABEL } from "utils/ppServices"

export const CARD_SOON = "Card payment is coming soon in your country. We'll let you know as soon as you can pay here, and your request will wait for you."

const PayPanel = ({ request, onPaid }: { request: ServiceRequest; onPaid: (r: ServiceRequest) => void }): JSX.Element => {
	const user = useRecoilValue(UserAtom)
	const price = requestPrice(request)
	const currency = String(price?.currency || request.currency || "NGN").toUpperCase()
	const isNgn = currency === "NGN"
	const [method, setMethod] = useState<PayMethod>(isNgn ? "paystack" : "stripe")
	const [balance, setBalance] = useState<number | null>(null)
	const [balErr, setBalErr] = useState(false)
	const [busy, setBusy] = useState(false)
	const [err, setErr] = useState("")
	const [soon, setSoon] = useState(false)
	const amount = price ? money(price.minor, price.currency) : ""
	const enough = isNgn && balance !== null && price !== null && balance >= price.minor

	useEffect(() => setMethod(isNgn ? "paystack" : "stripe"), [isNgn])
	useEffect(() => {
		if (!isNgn) return
		const id = String(user?.id || (user as any)?._id || "")
		if (!id) return
		setBalErr(false)
		getWalletKobo(id)
			.then(setBalance)
			.catch(() => setBalErr(true))
	}, [user?.id, isNgn])

	const pay = async () => {
		setErr("")
		setSoon(false)
		setBusy(true)
		try {
			const res = await payRequest(request._id, method)
			if (method === "paystack" || method === "stripe") {
				const url = method === "stripe" ? res?.checkout_url : res?.authorization_url
				if (url) {
					window.location.href = url
					return
				}
				throw new Error(method === "stripe" ? "no_checkout" : "no_url")
			}
			if (res?.request) onPaid(res.request)
			else throw new Error("no_request")
		} catch (e: any) {
			const status = e?.response?.status
			const code = e?.response?.data?.code
			if (method === "stripe" && e?.message !== "Network Error" && status !== 401 && code !== "PP_SERVICES_DISABLED") setSoon(true)
			else
				setErr(
					["no_url", "no_request", "no_checkout"].includes(e?.message) ? "Payment could not be started. Please try again." : apiError(e, "Payment could not be started. Please try again."),
				)
		}
		setBusy(false)
	}

	return (
		<div className="pcard" id="pay">
			<h2 className="ct">Pay for your request</h2>
			<p className="mut">
				{TYPE_LABEL[request.type]} · {TIER_LABEL[request.tier] || request.tier} · <span style={{ whiteSpace: "nowrap" }}>Ref {request.ref}</span>
			</p>
			<p style={{ margin: "4px 0 14px", fontSize: 26, fontWeight: 800, color: "#00401c" }}>{amount || "Price shown at checkout"}</p>
			<div role="radiogroup" aria-label="How do you want to pay?" style={{ display: "grid", gap: 10 }}>
				{isNgn ? (
					<>
						<label className={`tier ${method === "paystack" ? "on" : ""}`}>
							<input type="radio" name="pm" checked={method === "paystack"} onChange={() => setMethod("paystack")} />
							<span style={{ display: "flex", gap: 10, alignItems: "center" }}>
								<CreditCard size={22} aria-hidden="true" style={{ color: "#0B6E4F", flex: "none" }} />
								<span style={{ minWidth: 0 }}>
									<b>Pay with Paystack</b>
									<small>Card or bank, on Paystack&apos;s secure page.</small>
								</span>
							</span>
						</label>
						<label className={`tier ${method === "wallet" ? "on" : ""}`} style={!enough ? { opacity: 0.65, cursor: "not-allowed" } : undefined}>
							<input type="radio" name="pm" checked={method === "wallet"} disabled={!enough} onChange={() => setMethod("wallet")} />
							<span style={{ display: "flex", gap: 10, alignItems: "center" }}>
								<Wallet size={22} aria-hidden="true" style={{ color: "#0B6E4F", flex: "none" }} />
								<span style={{ minWidth: 0 }}>
									<b>Pay from my wallet</b>
									<small>
										{balErr
											? "We couldn't load your wallet balance."
											: balance === null
											? "Checking your balance…"
											: `Balance ${money(balance, "NGN")}${enough ? "" : " (not enough for this request)"}`}
									</small>
								</span>
							</span>
						</label>
					</>
				) : (
					<label className="tier on">
						<input type="radio" name="pm" checked readOnly />
						<span style={{ display: "flex", gap: 10, alignItems: "center" }}>
							<CreditCard size={22} aria-hidden="true" style={{ color: "#0B6E4F", flex: "none" }} />
							<span style={{ minWidth: 0 }}>
								<b>Pay by card</b>
								<small>Visa, Mastercard and other cards, on a secure checkout page (Stripe).</small>
							</span>
						</span>
					</label>
				)}
			</div>
			{soon && (
				<div className="palert info" role="status" style={{ marginTop: 12 }}>
					{CARD_SOON}
				</div>
			)}
			{err && (
				<div className="palert bad" role="alert" style={{ marginTop: 12 }}>
					{err}
				</div>
			)}
			<button type="button" className="pbtn block" style={{ marginTop: 14 }} disabled={busy || (method === "wallet" && !enough)} onClick={pay}>
				{busy
					? "Please wait…"
					: method === "wallet"
					? `Pay ${amount} from wallet`
					: method === "stripe"
					? `Pay ${amount ? amount + " " : ""}by card`
					: "Continue to Paystack"}
			</button>
			<p className="help" style={{ marginTop: 8 }}>
				Your request goes to our team as soon as payment is confirmed.
			</p>
		</div>
	)
}

export default PayPanel
