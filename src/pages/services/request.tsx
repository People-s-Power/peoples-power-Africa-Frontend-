/**
 * /services/request?type=review|letter&petition=<id>
 * Step 1: the request form (review: one of MY petitions, tier, note, files; letter: optional petition, recipient,
 * demand, facts, deadline, files, tier) with the consent checkbox(es).
 * Step 2: after POST /pp-services/requests (+ file uploads), the pay screen (NGN: Paystack or wallet; USD: card via Stripe).
 * Sign-in required (server-side redirect to /login?mode=login&next=...).
 */
import { UserAtom } from "atoms/UserAtom"
import FieldAssist from "components/petition-assistant/FieldAssist"
import FilePicker from "components/services/FilePicker"
import PayPanel from "components/services/PayPanel"
import { Disclaimer, ErrorBox, Shell, Skeleton } from "components/services/ServicesUi"
import useCatalog from "components/services/useCatalog"
import { FileCheck2, Mail } from "lucide-react"
import FrontLayout from "layout/FrontLayout"
import Head from "next/head"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useMemo, useState } from "react"
import { useRecoilValue } from "recoil"
import { isValidEmail } from "utils/authFlow"
import {
	apiError,
	CONSENT_VERSION,
	createRequest,
	getMyPetitions,
	getPetitionById,
	LETTER_AUTH_TEXT,
	loginHref,
	money,
	PetitionLite,
	readDataUrl,
	ServiceRequest,
	ServiceType,
	Tier,
	TYPE_LABEL,
	turnaround,
	uploadAttachments,
} from "utils/ppServices"
import { requireSignIn } from "utils/ppServicesSsr"

export const getServerSideProps = requireSignIn

const today = () => new Date().toISOString().slice(0, 10)

const RequestPage = (): JSX.Element => {
	const router = useRouter()
	const user = useRecoilValue(UserAtom)
	const qType = String(router.query.type || "")
	const type: ServiceType | "" = qType === "review" || qType === "letter" ? qType : ""
	const qPetition = String(router.query.petition || "")
	const cat = useCatalog()

	const [petitions, setPetitions] = useState<PetitionLite[] | null>(null)
	const [petErr, setPetErr] = useState("")
	const [petitionId, setPetitionId] = useState("")
	const [tier, setTier] = useState<Tier>("standard")
	const [note, setNote] = useState("")
	const [recipientName, setRecipientName] = useState("")
	const [recipientEmail, setRecipientEmail] = useState("")
	const [recipientAddress, setRecipientAddress] = useState("")
	const [demand, setDemand] = useState("")
	const [facts, setFacts] = useState("")
	const [deadline, setDeadline] = useState("")
	const [files, setFiles] = useState<File[]>([])
	const [consent, setConsent] = useState(false)
	const [letterAuth, setLetterAuth] = useState(false)
	const [errors, setErrors] = useState<Record<string, string>>({})
	const [busy, setBusy] = useState("")
	const [submitErr, setSubmitErr] = useState("")
	const [created, setCreated] = useState<ServiceRequest | null>(null)
	const [uploadWarn, setUploadWarn] = useState("")
	const [failedFiles, setFailedFiles] = useState<File[]>([])

	// My petitions (myPetition is login-guarded on the API). A ?petition= that isn't in the list (e.g. an
	// organisation's petition) is looked up so its title shows; the server checks ownership on submit.
	const loadPetitions = async () => {
		const me = String(user?.id || (user as any)?._id || "")
		if (!me) return
		setPetErr("")
		try {
			const mine = await getMyPetitions(me)
			let list = mine
			if (qPetition && !mine.some((p) => p._id === qPetition)) {
				const extra = await getPetitionById(qPetition).catch(() => null)
				if (extra && extra._id) list = [extra, ...mine]
			}
			setPetitions(list)
		} catch (e) {
			setPetitions([])
			setPetErr("We couldn't load your petitions.")
		}
	}
	useEffect(() => {
		loadPetitions()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [user?.id, qPetition])
	useEffect(() => {
		if (qPetition) setPetitionId(qPetition)
	}, [qPetition])

	const petition = useMemo(() => (petitions || []).find((p) => p._id === petitionId), [petitions, petitionId])
	// Letter: suggest the petition's target as the recipient (only while the box is empty).
	useEffect(() => {
		if (type === "letter" && petition?.target && !recipientName) setRecipientName(petition.target)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [type, petition?._id])

	const ctx = { title: petition?.title || "", target: petition?.target || recipientName, body: petition?.body || "" }

	const validate = () => {
		const e: Record<string, string> = {}
		if (type === "review" && !petitionId) e.petition = "Choose the petition you want reviewed."
		if (type === "letter") {
			if (!recipientName.trim()) e.recipientName = "Who should the letter go to?"
			if (recipientEmail.trim() && !isValidEmail(recipientEmail)) e.recipientEmail = "This email address doesn't look right."
			if (demand.trim().length < 10) e.demand = "Tell us what you want them to do (a sentence or two)."
			if (facts.trim().length < 20) e.facts = "Tell us what happened (a few sentences)."
			if (deadline && deadline < today()) e.deadline = "Pick a date in the future."
			if (!letterAuth) e.letterAuth = "Please tick this so we can send the letter after you approve it."
		}
		if (!consent) e.consent = "Please tick this to continue."
		setErrors(e)
		return Object.keys(e).length === 0
	}

	const uploadAll = async (reqId: string, list: File[]) => {
		const failed: File[] = []
		let latest: ServiceRequest | null = null
		for (let i = 0; i < list.length; i++) {
			setBusy(`Uploading document ${i + 1} of ${list.length}…`)
			try {
				const dataUrl = await readDataUrl(list[i])
				latest = (await uploadAttachments(reqId, [{ name: list[i].name, dataUrl }])) || latest
			} catch (e) {
				failed.push(list[i])
			}
		}
		setFailedFiles(failed)
		setUploadWarn(failed.length ? `${failed.map((f) => f.name).join(", ")} didn't upload.` : "")
		return latest
	}

	const submit = async (ev: React.FormEvent) => {
		ev.preventDefault()
		setSubmitErr("")
		if (!type || !validate()) return
		setBusy("Sending your request…")
		try {
			const intake =
				type === "review"
					? { ...(note.trim() ? { note: note.trim() } : {}) }
					: {
							recipientName: recipientName.trim(),
							...(recipientEmail.trim() ? { recipientEmail: recipientEmail.trim() } : {}),
							...(recipientAddress.trim() ? { recipientAddress: recipientAddress.trim() } : {}),
							demand: demand.trim(),
							facts: facts.trim(),
							...(deadline ? { deadline } : {}),
					  }
			const req = await createRequest({
				type,
				tier,
				...(petitionId ? { petitionId } : {}),
				intake,
				consent: { accepted: true, textVersion: CONSENT_VERSION, ...(type === "letter" ? { letterAuthorisation: true } : {}) },
			})
			if (!req?._id) throw new Error("no_request")
			let latest = req
			if (files.length) latest = (await uploadAll(req._id, files)) || req
			setCreated(latest)
			window.scrollTo({ top: 0 })
		} catch (e: any) {
			if (e?.response?.status === 401) {
				window.location.href = loginHref(router.asPath)
				return
			}
			setSubmitErr(e?.message === "no_request" ? "Your request could not be saved. Please try again." : apiError(e, "Your request could not be saved. Please try again."))
		}
		setBusy("")
	}

	const retryUploads = async () => {
		if (!created) return
		const latest = await uploadAll(created._id, failedFiles)
		if (latest) setCreated(latest)
		setBusy("")
	}

	const err = (k: string) => (errors[k] ? <p className="err-msg">{errors[k]}</p> : null)

	const tierPicker = () => (
		<div className="field">
			<span className="lbl">How fast do you need it?</span>
			<div className="tiers" role="radiogroup" aria-label="Speed">
				{(["standard", "urgent"] as Tier[]).map((t) => {
					const it = type ? cat.find(type, t) : undefined
					const p = cat.priceOf(it)
					return (
						<label key={t} className={`tier ${tier === t ? "on" : ""}`}>
							<input type="radio" name="tier" checked={tier === t} onChange={() => setTier(t)} />
							<b>{t === "urgent" ? "Urgent" : "Standard"}</b>
							{cat.loading ? (
								<span className="skel" style={{ display: "block", width: "60%" }} />
							) : it && p ? (
								<>
									<span className="price">{money(p.minor, p.currency)}</span>
									<small>{turnaround(it.turnaroundHours)}</small>
								</>
							) : (
								<small>Price shown at checkout</small>
							)}
						</label>
					)
				})}
			</div>
		</div>
	)

	const petitionSelect = (optional: boolean) => (
		<div className="field">
			<label htmlFor="pet">
				{optional ? (
					<>
						Petition <span className="opt">(optional)</span>
					</>
				) : (
					"Which petition?"
				)}
			</label>
			{petitions === null ? (
				<Skeleton lines={1} />
			) : petitions.length === 0 && !optional ? (
				<div className="palert info">
					{petErr || "You haven't started a petition yet."}{" "}
					<Link href="/startcamp">
						<a className="lnk">Start a petition</a>
					</Link>
					{petErr && (
						<>
							{" "}
							<button type="button" className="pbtn sm ghost" onClick={loadPetitions}>
								Try again
							</button>
						</>
					)}
				</div>
			) : (
				<select id="pet" className="inp" value={petitionId} onChange={(e) => setPetitionId(e.target.value)}>
					<option value="">{optional ? "Not linked to a petition" : "Choose a petition"}</option>
					{petitions.map((p) => (
						<option key={p._id} value={p._id}>
							{p.title || "Untitled petition"}
						</option>
					))}
				</select>
			)}
			{petErr && petitions && petitions.length > 0 && <p className="err-msg">{petErr}</p>}
			{err("petition")}
		</div>
	)

	let content: JSX.Element
	if (created) {
		content = (
			<>
				<div className="crumbs">
					<Link href="/services">
						<a>Services</a>
					</Link>
					<span>›</span>
					<span>Payment</span>
				</div>
				<h1 className="pt">Almost done</h1>
				<p className="sub">
					Your request <b>{created.ref}</b> is saved. Pay now to send it to our team.
				</p>
				{uploadWarn && (
					<div className="palert bad" role="alert">
						{uploadWarn}{" "}
						<button type="button" className="pbtn sm ghost" disabled={!!busy} onClick={retryUploads}>
							{busy || "Try again"}
						</button>
					</div>
				)}
				<PayPanel request={created} onPaid={(r) => router.push(`/services/requests/${r?._id || created._id}?paid=1`)} />
				<p className="mut" style={{ textAlign: "center" }}>
					Not ready to pay?{" "}
					<Link href={`/services/requests/${created._id}`}>
						<a className="lnk">It&apos;s saved in My requests</a>
					</Link>
				</p>
			</>
		)
	} else if (!type) {
		content = (
			<>
				<h1 className="pt">What do you need?</h1>
				<p className="sub">Pick a service. You can see the price before you pay.</p>
				<Link href={`/services/request?type=review${qPetition ? `&petition=${qPetition}` : ""}`}>
					<a className="pcard pick">
						<FileCheck2 size={26} aria-hidden="true" style={{ color: "#0B6E4F" }} />
						<span>
							<b>Professional Petition Review</b>
							<small>Checklist, notes and suggested edits for one of your petitions.</small>
						</span>
					</a>
				</Link>
				<Link href={`/services/request?type=letter${qPetition ? `&petition=${qPetition}` : ""}`}>
					<a className="pcard pick">
						<Mail size={26} aria-hidden="true" style={{ color: "#0B6E4F" }} />
						<span>
							<b>Legal Letter Sent on Your Behalf</b>
							<small>A formal letter you approve, sent in your name.</small>
						</span>
					</a>
				</Link>
				<Disclaimer />
			</>
		)
	} else {
		content = (
			<form onSubmit={submit} noValidate>
				<div className="crumbs">
					<Link href="/services">
						<a>Services</a>
					</Link>
					<span>›</span>
					<span>{type === "review" ? "Petition review" : "Letter"}</span>
				</div>
				<h1 className="pt">{type === "review" ? "Get your petition reviewed" : "Send a letter on your behalf"}</h1>
				<p className="sub">
					{type === "review"
						? "A People Power reviewer checks your petition and suggests edits you can accept in one tap."
						: "Tell us who to write to and what you want. We draft the letter, you approve it, then we send it in your name."}
				</p>

				{type === "review" ? (
					<div className="pcard">
						{petitionSelect(false)}
						<div className="field">
							<label htmlFor="note">
								Anything you want us to look at? <span className="opt">(optional)</span>
							</label>
							<textarea id="note" className="inp" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: is the target right? Is my demand clear?" />
							<FieldAssist field="message" value={note} onChange={setNote} context={ctx} />
						</div>
						<FilePicker files={files} onChange={setFiles} disabled={!!busy} />
					</div>
				) : (
					<>
						<div className="pcard">
							<h2 className="ct">Who is it for?</h2>
							<div className="field">
								<label htmlFor="rn">Recipient&apos;s name or office</label>
								<input id="rn" className="inp" maxLength={200} value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="e.g. The Commissioner of Police, Rivers State" />
								{err("recipientName")}
							</div>
							<div className="field">
								<label htmlFor="re">
									Recipient&apos;s email <span className="opt">(optional)</span>
								</label>
								<input id="re" type="email" inputMode="email" className="inp" maxLength={200} value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} placeholder="name@example.gov.ng" />
								<p className="help">Letters are sent by email. If you leave this blank, our team will confirm the address with you before sending.</p>
								{err("recipientEmail")}
							</div>
							<div className="field">
								<label htmlFor="ra">
									Postal address <span className="opt">(optional)</span>
								</label>
								<textarea id="ra" className="inp" style={{ minHeight: 70 }} maxLength={500} value={recipientAddress} onChange={(e) => setRecipientAddress(e.target.value)} />
							</div>
							{petitionSelect(true)}
						</div>
						<div className="pcard">
							<h2 className="ct">What should the letter say?</h2>
							<div className="field">
								<label htmlFor="dm">What do you want them to do?</label>
								<textarea id="dm" className="inp" style={{ minHeight: 90 }} maxLength={2000} value={demand} onChange={(e) => setDemand(e.target.value)} placeholder="e.g. Release my brother's car, which was impounded without a charge, within 7 days." />
								<FieldAssist field="message" value={demand} onChange={setDemand} context={ctx} />
								{err("demand")}
							</div>
							<div className="field">
								<label htmlFor="fc">What happened?</label>
								<textarea id="fc" className="inp" style={{ minHeight: 150 }} maxLength={6000} value={facts} onChange={(e) => setFacts(e.target.value)} placeholder="Dates, places, who was involved, and what you have already tried." />
								<FieldAssist field="message" value={facts} onChange={setFacts} context={ctx} />
								{err("facts")}
							</div>
							<div className="field" style={{ maxWidth: 260 }}>
								<label htmlFor="dl">
									Reply needed by <span className="opt">(optional)</span>
								</label>
								<input id="dl" type="date" className="inp" min={today()} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
								{err("deadline")}
							</div>
							<FilePicker files={files} onChange={setFiles} disabled={!!busy} />
						</div>
					</>
				)}

				<div className="pcard">
					{tierPicker()}
				</div>

				<div className="pcard">
					<label className="chk">
						<input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
						<span>
							I agree to the People Power{" "}
							<Link href="/terms">
								<a target="_blank">Terms of Use</a>
							</Link>{" "}
							and{" "}
							<Link href="/privacy">
								<a target="_blank">Privacy Policy</a>
							</Link>
							. I understand that People Power is not a law firm and that reviews and letters are not legal advice.
						</span>
					</label>
					{err("consent")}
					{type === "letter" && (
						<>
							<label className="chk">
								<input type="checkbox" checked={letterAuth} onChange={(e) => setLetterAuth(e.target.checked)} />
								<span>{LETTER_AUTH_TEXT}</span>
							</label>
							{err("letterAuth")}
						</>
					)}
					{submitErr && <ErrorBox msg={submitErr} />}
					{Object.keys(errors).length > 0 && <p className="err-msg">Please check the boxes marked above.</p>}
					<button type="submit" className="pbtn block" disabled={!!busy} style={{ marginTop: 6 }}>
						{busy || "Continue to payment"}
					</button>
				</div>
				<Disclaimer />
			</form>
		)
	}

	return (
		<FrontLayout showFooter={false}>
			<>
				<Head>
					<title>{type ? `${TYPE_LABEL[type]} | People Power` : "Request a service | People Power"}</title>
				</Head>
				<Shell>
					<div className="wrap">{content}</div>
					<style>{`.pcard.pick{display:flex;gap:14px;align-items:flex-start;text-decoration:none}.pcard.pick b{display:block;font-size:16px;color:#00401c}.pcard.pick small{display:block;font-size:13.5px;color:#4b5563}.pcard.pick:hover{border-color:#8fe3a2;background:#f7fff7}`}</style>
				</Shell>
			</>
		</FrontLayout>
	)
}

export default RequestPage

