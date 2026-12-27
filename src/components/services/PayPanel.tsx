/**
 * Pay step for a request in awaiting_payment: Paystack (server-side initialise, then redirect to Paystack's
 * page; it returns to /services/pay/callback) or the member's People Power wallet (atomic debit on the server).
 * The price always comes from the request (set by the server), never from the page.
 */
import { UserAtom } from "atoms/UserAtom"
import { CreditCard, Wallet } from "lucide-react"
import React, { useEffect, useState } from "react"
import { useRecoilValue } from "recoil"
import { apiError, getWalletKobo, naira, payRequest, ServiceRequest, TIER_LABEL, TYPE_LABEL } from "utils/ppServices"

const PayPanel = ({ request, onPaid }: { request: ServiceRequest; onPaid: (r: ServiceRequest) => void }): JSX.Element => {
	const user = useRecoilValue(UserAtom)
	const [method, setMethod] = useState<"paystack" | "wallet">("paystack")
	const [balance, setBalance] = useState<number | null>(null)
	const [balErr, setBalErr] = useState(false)
	const [busy, setBusy] = useState(false)
	const [err, setErr] = useState("")
	const price = typeof request.priceKobo === "number" ? request.priceKobo : null
	const enough = balance !== null && price !== null && balance >= price

	useEffect(() => {
		const id = String(user?.id || (user as any)?._id || "")
		if (!id) return
		setBalErr(false)
		getWalletKobo(id)
			.then(setBalance)
			.catch(() => setBalErr(true))
	}, [user?.id])

	const pay = async () => {
		setErr("")
		setBusy(true)
		try {
			const res = await payRequest(request._id, method)
			if (method === "paystack") {
				if (res?.authorization_url) {
					window.location.href = res.authorization_url
					return
				}
				throw new Error("no_url")
			}
			if (res?.request) onPaid(res.request)
			else throw new Error("no_request")
		} catch (e: any) {
			setErr(e?.message === "no_url" || e?.message === "no_request" ? "Payment could not be started. Please try again." : apiError(e, "Payment could not be started. Please try again."))
		}
		setBusy(false)
	}

	return (
		<div className="pcard" id="pay">
			<h2 className="ct">Pay for your request</h2>
			<p className="mut">
				{TYPE_LABEL[request.type]} · {TIER_LABEL[request.tier] || request.tier} · <span style={{ whiteSpace: "nowrap" }}>Ref {request.ref}</span>
			</p>
			<p style={{ margin: "4px 0 14px", fontSize: 26, fontWeight: 800, color: "#00401c" }}>{price !== null ? naira(price) : "Price shown at checkout"}</p>
			<div role="radiogroup" aria-label="How do you want to pay?" style={{ display: "grid", gap: 10 }}>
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
									: `Balance ${naira(balance)}${enough ? "" : " (not enough for this request)"}`}
							</small>
						</span>
					</span>
				</label>
			</div>
			{err && (
				<div className="palert bad" role="alert" style={{ marginTop: 12 }}>
					{err}
				</div>
			)}
			<button type="button" className="pbtn block" style={{ marginTop: 14 }} disabled={busy || (method === "wallet" && !enough)} onClick={pay}>
				{busy ? "Please wait…" : method === "wallet" ? `Pay ${price !== null ? naira(price) : ""} from wallet` : "Continue to Paystack"}
			</button>
			<p className="help" style={{ marginTop: 8 }}>
				Your request goes to our team as soon as payment is confirmed.
			</p>
		</div>
	)
}

export default PayPanel
