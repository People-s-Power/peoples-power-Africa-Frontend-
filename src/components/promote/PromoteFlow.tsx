/**
 * The promotion steps on /promote?slug=<petition>&view=true (views) or &endorse=true (signatures):
 *   1. Audience: everyone, or location (countries / states members registered with) and interests
 *      (the admin-managed People Power categories), all loaded from the server, with a live
 *      estimated reach computed on the server.
 *   2. Package: views or signatures, server prices in the payer's currency, picked automatically
 *      (₦ in Nigeria, $ elsewhere). Packages larger than the audience are disabled: each member
 *      counts once.
 *   3. Pay: wallet (balance checked and debited on the server) or card (Paystack in Nigeria,
 *      Stripe elsewhere, on the gateway's secure page; confirmed on /promote/callback).
 *   4. Done: the promotion is live.
 */
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useMemo, useRef, useState } from "react"
import Select from "react-select"
import { useActiveAccount } from "hooks/useActiveAccount"
import {
	apiMessage,
	AudienceOptions,
	count,
	createPromotion,
	EMPTY_TARGETING,
	Estimate,
	estimateReach,
	getAudienceOptions,
	getQuote,
	getStates,
	isEveryone,
	kindLabel,
	money,
	newClientKey,
	PayMethod,
	PromotionKind,
	PromotionView,
	Quote,
	Targeting,
} from "utils/promotions"

type Step = 1 | 2 | 3 | 4

const flagOf = (cc: string) =>
	/^[a-z]{2}$/i.test(cc || "") ? String.fromCodePoint(...cc.toUpperCase().split("").map((c) => 127397 + c.charCodeAt(0))) : "🌍"

export interface FlowPetition {
	_id?: string
	slug?: string
	title?: string
	image?: string
}

const PromoteFlow = ({ petition, initialKind }: { petition: FlowPetition; initialKind: PromotionKind }): JSX.Element => {
	const router = useRouter()
	const { isOrg, orgId, account } = useActiveAccount()
	const [step, setStep] = useState<Step>(1)
	const [kind, setKind] = useState<PromotionKind>(initialKind)
	const [mode, setMode] = useState<"everyone" | "custom">("everyone")
	const [targeting, setTargeting] = useState<Targeting>(EMPTY_TARGETING)
	const [options, setOptions] = useState<AudienceOptions | null>(null)
	const [optErr, setOptErr] = useState("")
	const [states, setStates] = useState<{ value: string; label: string; members: number }[]>([])
	const [estimate, setEstimate] = useState<Estimate | null>(null)
	const [estimating, setEstimating] = useState(false)
	const [quote, setQuote] = useState<Quote | null>(null)
	const [quoteErr, setQuoteErr] = useState("")
	const [quantity, setQuantity] = useState<number>(0)
	const [custom, setCustom] = useState("")
	const [method, setMethod] = useState<PayMethod>("wallet")
	const [busy, setBusy] = useState(false)
	const [err, setErr] = useState("")
	const [short, setShort] = useState<{ balanceMinor: number; amountMinor: number; currency: string } | null>(null)
	const [cardSoon, setCardSoon] = useState(false)
	const [done, setDone] = useState<PromotionView | null>(null)
	const clientKey = useRef(newClientKey())

	const effective: Targeting = mode === "everyone" ? EMPTY_TARGETING : targeting
	const petitionRef = String(petition?.slug || petition?._id || "")

	useEffect(() => setKind(initialKind), [initialKind])
	useEffect(() => {
		getAudienceOptions()
			.then(setOptions)
			.catch((e) => setOptErr(apiMessage(e, "We couldn't load the audience choices.")))
	}, [])

	// One country picked: load its states / regions from the server.
	const oneCountry = targeting.countries.length === 1 ? targeting.countries[0] : ""
	useEffect(() => {
		setStates([])
		if (!oneCountry) {
			if (targeting.states.length) setTargeting((t) => ({ ...t, states: [] }))
			return
		}
		getStates(oneCountry)
			.then(setStates)
			.catch(() => setStates([]))
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [oneCountry])

	// Live estimated reach (debounced).
	const tKey = JSON.stringify(effective)
	useEffect(() => {
		setEstimating(true)
		const t = setTimeout(() => {
			estimateReach(effective)
				.then(setEstimate)
				.catch(() => setEstimate(null))
				.finally(() => setEstimating(false))
		}, 350)
		return () => clearTimeout(t)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [tKey])

	// Price list in the payer's currency (decided by the server).
	useEffect(() => {
		setQuote(null)
		setQuoteErr("")
		getQuote(kind, isOrg ? orgId : undefined)
			.then((q) => {
				setQuote(q)
				setQuantity(0)
				setCustom("")
			})
			.catch((e) => setQuoteErr(apiMessage(e, "We couldn't load the prices.")))
	}, [kind, isOrg, orgId])

	const reach = estimate?.total ?? null
	const cap = reach === null ? Infinity : reach
	const fits = (q: number) => q <= cap
	const recommended = useMemo(() => {
		if (!quote) return 0
		const ok = quote.packages.filter((p) => fits(p.quantity))
		return ok.length ? ok[Math.min(1, ok.length - 1)].quantity : 0
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [quote, cap])
	useEffect(() => {
		if (step === 2 && !quantity && recommended) setQuantity(recommended)
	}, [step, recommended, quantity])

	const pkgPrice = (q: number) => quote?.packages.find((p) => p.quantity === q)?.amountMinor ?? (quote ? q * quote.unitMinor : 0)
	const price = quantity ? pkgPrice(quantity) : 0
	const walletOk = !!quote && quote.wallet.balanceMinor >= price && price > 0

	useEffect(() => {
		if (step === 3 && quote) setMethod(walletOk ? "wallet" : "card")
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [step, quote])

	const toggle = (key: keyof Targeting, value: string) =>
		setTargeting((t) => ({ ...t, [key]: t[key].includes(value) ? t[key].filter((v) => v !== value) : [...t[key], value] }))

	const audienceText = () => {
		if (isEveryone(effective)) return "Everyone on People Power"
		const parts: string[] = []
		if (effective.countries.length) {
			const names = effective.countries.map((c) => options?.countries.find((x) => x.code === c)?.name || c.toUpperCase())
			parts.push(names.join(", "))
		}
		if (effective.states.length) parts.push(effective.states.map((s) => states.find((x) => x.value === s)?.label || s).join(", "))
		const subs = effective.subcategories.map((s) => {
			for (const c of options?.categories || []) {
				const hit = c.subcategories.find((x) => x.value === s)
				if (hit) return hit.label
			}
			return s
		})
		const cats = effective.categories.map((c) => options?.categories.find((x) => x.value === c)?.label || c)
		if (cats.length || subs.length) parts.push([...cats, ...subs].join(", "))
		return parts.join(" · ")
	}

	const pay = async () => {
		setErr("")
		setShort(null)
		setCardSoon(false)
		setBusy(true)
		try {
			const res = await createPromotion({
				petition: petitionRef,
				kind,
				quantity,
				targeting: effective,
				method,
				clientKey: clientKey.current,
				orgId: isOrg ? orgId : undefined,
			})
			const url = res.checkout_url || res.authorization_url
			if (method === "card" && url) {
				window.location.href = url
				return
			}
			if (res.promotion && res.status !== "awaiting_payment") {
				setDone(res.promotion)
				setStep(4)
				window.scrollTo?.({ top: 0, behavior: "smooth" })
			} else throw new Error("no_result")
		} catch (e: any) {
			const data = e?.response?.data
			if (data?.code === "INSUFFICIENT_FUNDS") setShort({ balanceMinor: data.balanceMinor, amountMinor: data.amountMinor, currency: data.currency })
			else if (data?.code === "STRIPE_NOT_CONFIGURED") setCardSoon(true)
			else setErr(e?.message === "no_result" ? "Payment could not be started. Please try again." : apiMessage(e, "Payment could not be started. Please try again."))
			// A new attempt after an error gets a fresh key, so a fixed problem can be retried.
			clientKey.current = newClientKey()
		}
		setBusy(false)
	}

	const steps = [
		{ n: 1, label: "Audience" },
		{ n: 2, label: "Package" },
		{ n: 3, label: "Payment" },
	]
	const cur = quote?.currency || "NGN"
	const gatewayName = quote?.cardGateway === "stripe" ? "Stripe" : "Paystack"

	if (step === 4 && done) {
		return (
			<div className="card finish" data-testid="promote-success">
				<div className="ok" aria-hidden="true">
					✓
				</div>
				<h1 className="pt" style={{ fontSize: 24 }}>
					Your promotion is live
				</h1>
				<p className="sub" style={{ maxWidth: 460, margin: "0 auto 16px" }}>
					{petition.title ? `“${petition.title}”` : "Your petition"} is now being shown to {isEveryone(effective) ? "members across People Power" : `members matching: ${audienceText()}`}.
				</p>
				<div className="card pad" style={{ textAlign: "left", maxWidth: 460, margin: "0 auto 16px", boxShadow: "none" }}>
					<div className="rows">
						<div>
							<span>Promotion</span>
							<b>
								{count(done.quantity)} {kindLabel(done.kind)}
							</b>
						</div>
						<div>
							<span>Paid</span>
							<b>
								{money(done.amountMinor, done.currency)} · {done.method === "wallet" ? "Wallet" : done.method === "stripe" ? "Card (Stripe)" : "Card (Paystack)"}
							</b>
						</div>
						<div>
							<span>Reference</span>
							<b style={{ fontSize: 12, wordBreak: "break-all" }}>{done.reference}</b>
						</div>
					</div>
				</div>
				<p className="help">A receipt is in your notifications and under Wallet / Billing. Your name and picture now appear in the promoters carousel.</p>
				<div className="actions" style={{ maxWidth: 460, margin: "0 auto" }}>
					<Link href={`/campaigns/${encodeURIComponent(petitionRef)}`}>
						<a className="btn primary block">View petition</a>
					</Link>
					<Link href={`/promote?slug=${encodeURIComponent(petitionRef)}`}>
						<a className="btn ghost block">Back to promotion page</a>
					</Link>
				</div>
			</div>
		)
	}

	return (
		<div>
			<button type="button" className="back" onClick={() => (step > 1 ? setStep((s) => (s - 1) as Step) : router.push(`/promote?slug=${encodeURIComponent(petitionRef)}`))}>
				← {step > 1 ? "Back" : "Promotion page"}
			</button>
			<div className="card">
				<div className="summary">
					{/* eslint-disable-next-line @next/next/no-img-element */}
					{petition.image ? <img src={petition.image} alt="" /> : <img src="/images/logo.svg" alt="" style={{ padding: 8 }} />}
					<div style={{ minWidth: 0 }}>
						<p className="s">Promoting{isOrg && account?.name ? ` as ${account.name}` : ""}</p>
						<p className="t">{petition.title || "Your petition"}</p>
					</div>
				</div>
			</div>

			<div className="seg" role="radiogroup" aria-label="What to promote">
				<button type="button" role="radio" aria-checked={kind === "views"} className={kind === "views" ? "on" : ""} onClick={() => setKind("views")}>
					👁 Promote views
				</button>
				<button type="button" role="radio" aria-checked={kind === "endorsements"} className={kind === "endorsements" ? "on" : ""} onClick={() => setKind("endorsements")}>
					✍️ Promote signatures
				</button>
			</div>

			<ol className="steps" aria-label="Steps">
				{steps.map((s) => (
					<li key={s.n} className={step === s.n ? "on" : step > s.n ? "past" : ""} aria-current={step === s.n ? "step" : undefined}>
						<span className="d">{step > s.n ? "✓" : s.n}</span>
						<span className="lbl">{s.label}</span>
						<span className="bar" />
					</li>
				))}
			</ol>

			<div className="card pad">
				{step === 1 && (
					<div data-testid="step-audience">
						<h2 className="st">Who should see this petition?</h2>
						<p className="help">Choose from the countries, regions and interests People Power members actually have on their profiles.</p>
						<label className={`opt ${mode === "everyone" ? "on" : ""}`}>
							<input type="radio" name="aud" checked={mode === "everyone"} onChange={() => setMode("everyone")} />
							<span>
								<b>Everyone on People Power</b>
								<small>Members and NGO / law organisations in every country.</small>
							</span>
						</label>
						<label className={`opt ${mode === "custom" ? "on" : ""}`}>
							<input type="radio" name="aud" checked={mode === "custom"} onChange={() => setMode("custom")} />
							<span>
								<b>Choose my audience</b>
								<small>By location, by interest, or both.</small>
							</span>
						</label>

						{mode === "custom" && (
							<div>
								{optErr && <div className="alert bad">{optErr}</div>}
								<div className="field">
									<label htmlFor="pp-countries">Location: countries</label>
									<Select
										inputId="pp-countries"
										classNamePrefix="react-select"
										isMulti
										isLoading={!options && !optErr}
										placeholder="Any country"
										options={(options?.countries || []).map((c) => ({ value: c.code, label: `${flagOf(c.code)} ${c.name} · ${count(c.members)} members` }))}
										value={targeting.countries.map((c) => {
											const o = options?.countries.find((x) => x.code === c)
											return { value: c, label: `${flagOf(c)} ${o?.name || c.toUpperCase()}` }
										})}
										onChange={(v: any) => setTargeting((t) => ({ ...t, countries: (v || []).map((x: any) => x.value) }))}
									/>
								</div>
								{oneCountry && (
									<div className="field">
										<label htmlFor="pp-states">States / regions (optional)</label>
										<Select
											inputId="pp-states"
											classNamePrefix="react-select"
											isMulti
											placeholder={states.length ? "Whole country" : "No regions saved by members yet"}
											isDisabled={!states.length}
											options={states.map((s) => ({ value: s.value, label: `${s.label} · ${count(s.members)}` }))}
											value={targeting.states.map((s) => ({ value: s, label: states.find((x) => x.value === s)?.label || s }))}
											onChange={(v: any) => setTargeting((t) => ({ ...t, states: (v || []).map((x: any) => x.value) }))}
										/>
									</div>
								)}
								<div className="field">
									<span className="label">Interests</span>
									{(options?.categories || []).length === 0 && !optErr && <p className="help">Loading interests…</p>}
									{options && options.categories.length > 0 && (
										<>
											<div className="group-title">Who they are</div>
											<div className="chips">
												{options.categories.map((c) => (
													<button key={c.value} type="button" aria-pressed={targeting.categories.includes(c.value)} className={`chip ${targeting.categories.includes(c.value) ? "on" : ""}`} onClick={() => toggle("categories", c.value)}>
														{c.label}
													</button>
												))}
											</div>
											<div className="group-title">Causes they follow</div>
											<div className="chips">
												{Array.from(new Map(options.categories.flatMap((c) => c.subcategories).map((s) => [s.value, s])).values()).map((s) => (
													<button key={s.value} type="button" aria-pressed={targeting.subcategories.includes(s.value)} className={`chip ${targeting.subcategories.includes(s.value) ? "on" : ""}`} onClick={() => toggle("subcategories", s.value)}>
														{s.label}
													</button>
												))}
											</div>
										</>
									)}
								</div>
							</div>
						)}

						<div className={`reach ${reach === 0 ? "zero" : ""}`} aria-live="polite" data-testid="reach">
							<span style={{ fontSize: 26 }} aria-hidden="true">
								👥
							</span>
							<span>
								<span className="big">{estimating && !estimate ? "…" : count(reach ?? 0)}</span>
								<small>
									{estimating ? "Updating estimate…" : reach === 0 ? "No members match yet. Widen the audience." : `estimated reach · ${count(estimate?.members)} member${estimate?.members === 1 ? "" : "s"}, ${count(estimate?.organisations)} organisation${estimate?.organisations === 1 ? "" : "s"}`}
								</small>
							</span>
						</div>
						<div className="foot">
							<button type="button" className="btn primary block" disabled={!reach || estimating} onClick={() => setStep(2)}>
								Continue
							</button>
						</div>
					</div>
				)}

				{step === 2 && (
					<div data-testid="step-package">
						<h2 className="st">How many {kindLabel(kind)}?</h2>
						<p className="help">
							{kind === "views"
								? "Each member in your audience sees the petition once in their feed, marked Promoted."
								: "Your petition is shown to your audience with a request to sign. You pay for the signatures it collects from them."}
						</p>
						{quoteErr && <div className="alert bad">{quoteErr}</div>}
						{quote && (
							<>
								<div className="cur" data-testid="currency">
									<span className="flag" aria-hidden="true">
										{quote.currency === "NGN" ? "🇳🇬" : "🌍"}
									</span>
									<span>
										Prices in <b>{quote.currency === "NGN" ? "Naira (₦)" : "US dollars ($)"}</b>{" "}
										{quote.currencySource === "profile"
											? quote.currency === "NGN"
												? "because your profile is in Nigeria."
												: "because your profile is outside Nigeria."
											: quote.currencySource === "ip"
											? `based on your location (${quote.country.toUpperCase()}).`
											: "(international price)."}
									</span>
								</div>
								<div className="pkgs" role="radiogroup" aria-label="Packages">
									{quote.packages.map((p) => {
										const ok = fits(p.quantity)
										return (
											<button key={p.quantity} type="button" role="radio" aria-checked={quantity === p.quantity} disabled={!ok} className={`pkg ${quantity === p.quantity ? "on" : ""}`} onClick={() => { setQuantity(p.quantity); setCustom("") }}>
												{p.quantity === recommended && <span className="tag">Popular</span>}
												<span className="q">{count(p.quantity)}</span>
												<span className="k">{kindLabel(kind)}</span>
												<span className="p">{money(p.amountMinor, p.currency)}</span>
												{!ok && <span className="k" style={{ display: "block" }}>More than your audience</span>}
											</button>
										)
									})}
								</div>
								<div className="custom">
									<label htmlFor="pp-custom" className="label" style={{ margin: 0 }}>
										Or enter a number
									</label>
									<input
										id="pp-custom"
										inputMode="numeric"
										placeholder={`${quote.min}–${count(Math.min(quote.max, cap === Infinity ? quote.max : cap))}`}
										value={custom}
										onChange={(e) => {
											const v = e.target.value.replace(/[^0-9]/g, "").slice(0, 6)
											setCustom(v)
											setQuantity(Number(v) || 0)
										}}
									/>
									{custom && <span className="help" style={{ margin: 0 }}>{money(Number(custom) * quote.unitMinor, cur)}</span>}
								</div>
								{quantity > 0 && quantity < quote.min && <div className="alert warn">The minimum is {quote.min} {kindLabel(kind)}.</div>}
								{quantity > cap && <div className="alert warn">Your audience has about {count(reach ?? 0)} members and each counts once. Choose {count(reach ?? 0)} or fewer, or widen the audience.</div>}
								<div className="total">
									<span>Total</span>
									<b>{price ? money(price, cur) : "—"}</b>
								</div>
							</>
						)}
						<div className="foot">
							<button type="button" className="btn ghost" onClick={() => setStep(1)}>
								Back
							</button>
							<button type="button" className="btn primary" disabled={!quote || quantity < (quote?.min || 1) || quantity > Math.min(cap, quote?.max || Infinity)} onClick={() => setStep(3)}>
								Continue
							</button>
						</div>
					</div>
				)}

				{step === 3 && quote && (
					<div data-testid="step-pay">
						<h2 className="st">Review and pay</h2>
						<div className="rows" style={{ margin: "10px 0 14px" }}>
							<div>
								<span>Audience</span>
								<b>{audienceText()}</b>
							</div>
							<div>
								<span>Estimated reach</span>
								<b>{count(reach ?? 0)}</b>
							</div>
							<div>
								<span>Package</span>
								<b>
									{count(quantity)} {kindLabel(kind)}
								</b>
							</div>
						</div>
						<span className="label">Pay with</span>
						<div role="radiogroup" aria-label="Payment method">
							<label className={`opt ${method === "wallet" ? "on" : ""} ${!walletOk ? "off" : ""}`} data-testid="pay-wallet">
								<input type="radio" name="pm" checked={method === "wallet"} onChange={() => setMethod("wallet")} />
								<span>
									<b>People Power wallet{isOrg ? " (organisation)" : ""}</b>
									<small>
										Balance {money(quote.wallet.balanceMinor, quote.currency)}
										{walletOk ? " · paid instantly" : " · not enough for this package"}
									</small>
								</span>
								<span className="right">💼</span>
							</label>
							<label className={`opt ${method === "card" ? "on" : ""}`} data-testid="pay-card">
								<input type="radio" name="pm" checked={method === "card"} onChange={() => setMethod("card")} />
								<span>
									<b>Debit / credit card</b>
									<small>
										{quote.cardGateway === "paystack"
											? "Card, bank transfer or USSD on Paystack's secure page (Nigeria)."
											: "Visa, Mastercard and other cards on Stripe's secure page (international)."}
									</small>
								</span>
								<span className="right">💳</span>
							</label>
						</div>
						{method === "wallet" && !walletOk && !short && (
							<div className="alert warn">
								Your wallet has {money(quote.wallet.balanceMinor, quote.currency)}.{" "}
								<Link href="/wallet">
									<a>Fund your wallet</a>
								</Link>{" "}
								or pay by card.
							</div>
						)}
						{short && (
							<div className="alert bad" role="alert" data-testid="insufficient">
								Your wallet balance ({money(short.balanceMinor, short.currency)}) is not enough for this promotion ({money(short.amountMinor, short.currency)}).{" "}
								<Link href="/wallet">
									<a>Fund your wallet</a>
								</Link>{" "}
								or choose card.
							</div>
						)}
						{cardSoon && <div className="alert info">Card payment is coming soon in your country. You can pay from your wallet.</div>}
						{err && (
							<div className="alert bad" role="alert">
								{err}
							</div>
						)}
						<div className="total">
							<span>Total</span>
							<b>{money(price, cur)}</b>
						</div>
						<div className="foot">
							<button type="button" className="btn ghost" onClick={() => setStep(2)} disabled={busy}>
								Back
							</button>
							<button type="button" className="btn primary" disabled={busy || !price || (method === "wallet" && !walletOk)} onClick={pay}>
								{busy ? "Please wait…" : method === "wallet" ? (walletOk ? `Pay ${money(price, cur)} from wallet` : "Not enough in wallet") : `Pay ${money(price, cur)} with ${gatewayName}`}
							</button>
						</div>
						<p className="secure">🔒 {method === "card" ? `You'll finish on ${gatewayName}'s secure page.` : "The price is set and checked by People Power's server."}</p>
					</div>
				)}
			</div>
		</div>
	)
}

export default PromoteFlow
