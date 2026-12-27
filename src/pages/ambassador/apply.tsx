/**
 * /ambassador/apply (signed in): the People Power Ambassador application -> POST /pp-ambassadors/apply.
 * Signed-out visitors are sent to sign up and come back here (/login?mode=signup&ambassador=true&next=...).
 * Already pending/approved: shows the status card instead of the form. After submitting: "Application received".
 */
import AmbassadorStatusCard from "components/ambassador/AmbassadorStatusCard"
import FieldAssist from "components/petition-assistant/FieldAssist"
import { ErrorBox, Shell } from "components/services/ServicesUi"
import PhoneInput from "components/services/PhoneInput"
import { UserAtom } from "atoms/UserAtom"
import cookie from "cookie"
import FrontLayout from "layout/FrontLayout"
import { GetServerSideProps } from "next"
import Head from "next/head"
import Link from "next/link"
import React, { useEffect, useState } from "react"
import { useRecoilValue } from "recoil"
import {
	AMBASSADOR_SIGNUP_HREF,
	AMBASSADOR_TERMS_VERSION,
	AmbassadorApplication,
	applyAmbassador,
	CAUSES,
	clearAmbassadorIntent,
	FOLLOWERS,
	getMyApplication,
	HOURS,
	LANGUAGES,
	SOCIAL_FIELDS,
} from "utils/ambassador"
import { TOKEN_NAME } from "utils/constants"
import { COUNTRIES, findCountry } from "utils/countries"
import { countryOfNumber, phoneProblem, toE164 } from "utils/phone"
import { apiError, loginHref } from "utils/ppServices"

export const getServerSideProps: GetServerSideProps = async (ctx) => {
	const c = cookie.parse(String(ctx.req?.headers?.cookie || ""))
	if (!c[TOKEN_NAME]) return { redirect: { permanent: false, destination: AMBASSADOR_SIGNUP_HREF } }
	return { props: {} }
}

const TERMS = [
	"Ambassadors are volunteers. Being an ambassador is not a job with People Power unless we agree that in writing.",
	"Act lawfully, peacefully and respectfully, online and offline.",
	"Never ask anyone for money, and never promise results, on behalf of People Power.",
	"Don't give legal advice or say you speak for People Power to the media or officials without our written OK.",
	"Keep people's private details private, and only share a petition with the author's permission.",
	"People Power can end the ambassador role at any time, and you can stop at any time.",
]

const clean = (s: string) => s.trim()
const hasText = (s?: string | null) => !!s && !!s.trim() && s.trim() !== "----"

const ApplyPage = (): JSX.Element => {
	const user = useRecoilValue(UserAtom) as any
	const [existing, setExisting] = useState<AmbassadorApplication | null | undefined>(undefined)
	const [phone, setPhone] = useState("")
	const [phoneCountry, setPhoneCountry] = useState("")
	const [country, setCountry] = useState("")
	const [state, setState] = useState("")
	const [city, setCity] = useState("")
	const [occupation, setOccupation] = useState("")
	const [organisation, setOrganisation] = useState("")
	const [causes, setCauses] = useState<string[]>([])
	const [languages, setLanguages] = useState<string[]>(["English"])
	const [otherLang, setOtherLang] = useState("")
	const [hours, setHours] = useState("")
	const [followers, setFollowers] = useState("")
	const [social, setSocial] = useState<Record<string, string>>({})
	const [motivation, setMotivation] = useState("")
	const [experience, setExperience] = useState("")
	const [agreed, setAgreed] = useState(false)
	const [showTerms, setShowTerms] = useState(false)
	const [errors, setErrors] = useState<Record<string, string>>({})
	const [busy, setBusy] = useState(false)
	const [submitErr, setSubmitErr] = useState("")

	useEffect(() => {
		getMyApplication()
			.then(setExisting)
			.catch(() => setExisting(null))
	}, [])
	// Prefill from the profile once it loads (only empty boxes).
	useEffect(() => {
		if (!user) return
		const profileCountry = findCountry(user.country)
		if (profileCountry) {
			setCountry((v) => v || profileCountry.name)
			setPhoneCountry((v) => v || profileCountry.code)
		}
		if (hasText(user.state)) setState((v) => v || user.state)
		if (hasText(user.city)) setCity((v) => v || user.city)
		if (hasText(user.phone)) {
			setPhone((v) => v || user.phone)
			const fromNumber = String(user.phone).trim().startsWith("+") ? countryOfNumber(String(user.phone).replace(/[^\d+]/g, ""))?.code : ""
			if (!profileCountry && fromNumber) setPhoneCountry((v) => v || fromNumber)
		}
		if (Array.isArray(user.interests)) setCauses((v) => (v.length ? v : user.interests.filter((i: string) => CAUSES.some((c) => c.value === i)).slice(0, 5)))
	}, [user?.id])

	const toggle = (v: string, set: React.Dispatch<React.SetStateAction<string[]>>, max = 99) =>
		set((list) => (list.includes(v) ? list.filter((x) => x !== v) : list.length >= max ? list : [...list, v]))

	const validate = () => {
		const e: Record<string, string> = {}
		const p = toE164(phone, phoneCountry)
		const problem = phoneProblem(p, phoneCountry)
		if (problem) e.phone = problem
		if (!clean(country)) e.country = "Which country do you live in?"
		if (!clean(state)) e.state = "Which state, province or region?"
		if (!clean(city)) e.city = "Which city or town?"
		if (!causes.length) e.causes = "Pick at least one cause."
		if (!languages.length && !clean(otherLang)) e.languages = "Which languages do you speak?"
		if (!hours) e.hours = "How much time can you give?"
		if (clean(motivation).length < 30) e.motivation = "Tell us a little more (at least a couple of sentences)."
		if (!agreed) e.agreed = "Please agree to the ambassador terms."
		setErrors(e)
		return Object.keys(e).length === 0
	}

	const submit = async (ev: React.FormEvent) => {
		ev.preventDefault()
		setSubmitErr("")
		if (!validate()) {
			setTimeout(() => document.querySelector(".err-msg")?.scrollIntoView({ block: "center" }), 0)
			return
		}
		setBusy(true)
		try {
			const socialLinks: Record<string, string> = {}
			SOCIAL_FIELDS.forEach((f) => clean(social[f.key] || "") && (socialLinks[f.key] = clean(social[f.key])))
			const langs = [...languages, ...otherLang.split(",").map(clean).filter(Boolean)]
			const app = await applyAmbassador({
				phone: toE164(phone, phoneCountry),
				country: clean(country),
				state: clean(state),
				city: clean(city),
				...(clean(occupation) ? { occupation: clean(occupation) } : {}),
				...(clean(organisation) ? { organisation: clean(organisation) } : {}),
				socialLinks,
				...(followers ? { followersApprox: Number(followers) } : {}),
				causes,
				motivation: clean(motivation),
				...(clean(experience) ? { experience: clean(experience) } : {}),
				hoursPerWeek: Number(hours),
				languages: Array.from(new Set(langs)),
				termsVersion: AMBASSADOR_TERMS_VERSION,
				agreed: true,
			})
			clearAmbassadorIntent()
			setExisting(app || ({ status: "pending", createdAt: new Date().toISOString(), causes } as AmbassadorApplication))
			window.scrollTo({ top: 0 })
		} catch (e: any) {
			if (e?.response?.status === 401) {
				window.location.href = loginHref("/ambassador/apply")
				return
			}
			setSubmitErr(apiError(e, "Your application wasn't sent. Please try again."))
		}
		setBusy(false)
	}

	const err = (k: string) => (errors[k] ? <p className="err-msg">{errors[k]}</p> : null)
	const chips = (items: { value: string; label: string }[], sel: string[], set: React.Dispatch<React.SetStateAction<string[]>>, max?: number) => (
		<div className="chips">
			{items.map((c) => {
				const on = sel.includes(c.value)
				return (
					<button type="button" key={c.value} aria-pressed={on} className={`chip ${on ? "on" : ""}`} onClick={() => toggle(c.value, set, max)}>
						{on ? "✓ " : ""}
						{c.label}
					</button>
				)
			})}
		</div>
	)

	const showForm = existing === null || (existing && (existing.status === "rejected" || existing.status === "withdrawn"))
	return (
		<FrontLayout showFooter={false}>
			<>
				<Head>
					<title>Ambassador application | People Power</title>
				</Head>
				<Shell>
					<div className="wrap">
						<div className="crumbs">
							<Link href="/ambassador">
								<a>Ambassadors</a>
							</Link>
							<span>›</span>
							<span>Apply</span>
						</div>
						{existing === undefined ? (
							<div className="pcard">
								<div className="skel" />
								<div className="skel" style={{ width: "60%" }} />
							</div>
						) : !showForm && existing ? (
							<>
								<h1 className="pt">{existing.status === "approved" ? "Welcome, Ambassador" : "Thank you for applying"}</h1>
								<p className="sub">Here is where your application stands.</p>
								<AmbassadorStatusCard app={existing} onChange={setExisting} />
								<div className="btn-row">
									<Link href="/feeds">
										<a className="pbtn">Go to my timeline</a>
									</Link>
									<Link href="/ambassador">
										<a className="pbtn ghost">About ambassadors</a>
									</Link>
								</div>
							</>
						) : (
							<form onSubmit={submit} noValidate>
								<h1 className="pt">Become an Ambassador</h1>
								<p className="sub">Tell us about yourself. It takes about 5 minutes. Our team reviews every application.</p>
								{existing && <AmbassadorStatusCard app={existing} onChange={setExisting} />}

								<div className="pcard">
									<h2 className="ct">Where are you?</h2>
									<div className="field">
										<label htmlFor="ph">Mobile number</label>
										<PhoneInput
											id="ph"
											country={phoneCountry}
											onCountry={(c) => {
												setPhoneCountry(c)
												const picked = COUNTRIES.find((x) => x.code === c)
												if (picked && !clean(country)) setCountry(picked.name)
											}}
											value={phone}
											onChange={setPhone}
										/>
										<p className="help">Only our team sees it. Pick your country, then type your number the way you normally dial it.</p>
										{err("phone")}
									</div>
									<div className="g3">
										<div className="field">
											<label htmlFor="co">Country</label>
											<select
												id="co"
												className="inp"
												autoComplete="country-name"
												value={country}
												onChange={(e) => {
													setCountry(e.target.value)
													const picked = COUNTRIES.find((x) => x.name === e.target.value)
													if (picked && !phone.trim()) setPhoneCountry(picked.code)
												}}
											>
												<option value="">Choose your country</option>
												{country && !COUNTRIES.some((x) => x.name === country) && <option value={country}>{country}</option>}
												{COUNTRIES.map((x) => (
													<option key={x.code} value={x.name}>
														{x.name}
													</option>
												))}
											</select>
											{err("country")}
										</div>
										<div className="field">
											<label htmlFor="stt">State, province or region</label>
											<input id="stt" className="inp" value={state} onChange={(e) => setState(e.target.value)} />
											{err("state")}
										</div>
										<div className="field">
											<label htmlFor="ci">City or town</label>
											<input id="ci" className="inp" value={city} onChange={(e) => setCity(e.target.value)} />
											{err("city")}
										</div>
									</div>
									<div className="g2">
										<div className="field">
											<label htmlFor="oc">
												Occupation <span className="opt">(optional)</span>
											</label>
											<input id="oc" className="inp" maxLength={120} value={occupation} onChange={(e) => setOccupation(e.target.value)} placeholder="e.g. Teacher, student, trader" />
										</div>
										<div className="field">
											<label htmlFor="og">
												Group or organisation <span className="opt">(optional)</span>
											</label>
											<input id="og" className="inp" maxLength={160} value={organisation} onChange={(e) => setOrganisation(e.target.value)} placeholder="e.g. a union, NGO or youth group" />
										</div>
									</div>
								</div>

								<div className="pcard">
									<h2 className="ct">What do you care about?</h2>
									<div className="field">
										<span className="lbl">
											Causes <span className="opt">(pick up to 5)</span>
										</span>
										{chips(CAUSES, causes, setCauses, 5)}
										{err("causes")}
									</div>
									<div className="field">
										<label htmlFor="mo">Why do you want to be a People Power Ambassador?</label>
										<textarea id="mo" className="inp" maxLength={1000} value={motivation} onChange={(e) => setMotivation(e.target.value)} placeholder="What change do you want to see in your community?" />
										<div className="cnt">{motivation.length}/1000</div>
										<FieldAssist field="message" value={motivation} onChange={(v) => setMotivation(v.slice(0, 1000))} />
										{err("motivation")}
									</div>
									<div className="field">
										<label htmlFor="ex">
											Have you done anything like this before? <span className="opt">(optional)</span>
										</label>
										<textarea id="ex" className="inp" style={{ minHeight: 90 }} maxLength={1000} value={experience} onChange={(e) => setExperience(e.target.value)} placeholder="Campaigns, volunteering, community work, online groups you run…" />
										<FieldAssist field="message" value={experience} onChange={(v) => setExperience(v.slice(0, 1000))} />
									</div>
								</div>

								<div className="pcard">
									<h2 className="ct">Your time and reach</h2>
									<div className="field">
										<label htmlFor="hr">Time you can give</label>
										<select id="hr" className="inp" value={hours} onChange={(e) => setHours(e.target.value)}>
											<option value="">Choose…</option>
											{HOURS.map((h) => (
												<option key={h.value} value={h.value}>
													{h.label}
												</option>
											))}
										</select>
										{err("hours")}
									</div>
									<div className="field">
										<span className="lbl">Languages you speak</span>
										{chips(
											LANGUAGES.map((l) => ({ value: l, label: l })),
											languages,
											setLanguages,
										)}
										<input className="inp" style={{ marginTop: 6 }} aria-label="Other languages" value={otherLang} onChange={(e) => setOtherLang(e.target.value)} placeholder="Other languages (comma separated)" />
										{err("languages")}
									</div>
									<span className="lbl">
										Social media <span className="opt">(optional)</span>
									</span>
									<div className="g2" style={{ marginTop: 6 }}>
										{SOCIAL_FIELDS.map((f) => (
											<div className="field" key={f.key}>
												<label htmlFor={`so-${f.key}`} style={{ fontWeight: 500, fontSize: 13.5 }}>
													{f.label}
												</label>
												<input id={`so-${f.key}`} className="inp" maxLength={200} value={social[f.key] || ""} onChange={(e) => setSocial({ ...social, [f.key]: e.target.value })} placeholder={f.placeholder} />
											</div>
										))}
									</div>
									<div className="field">
										<label htmlFor="fo">
											About how many followers do you have in total? <span className="opt">(optional)</span>
										</label>
										<select id="fo" className="inp" value={followers} onChange={(e) => setFollowers(e.target.value)}>
											<option value="">Choose…</option>
											{FOLLOWERS.map((f) => (
												<option key={f.value} value={f.value}>
													{f.label}
												</option>
											))}
										</select>
									</div>
								</div>

								<div className="pcard">
									<label className="chk" style={{ marginBottom: 4 }}>
										<input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
										<span>
											I agree to the{" "}
											<button type="button" className="tlink" aria-expanded={showTerms} onClick={() => setShowTerms((v) => !v)}>
												People Power Ambassador terms
											</button>
											, the{" "}
											<Link href="/terms">
												<a target="_blank">Terms of Use</a>
											</Link>{" "}
											and the{" "}
											<Link href="/privacy">
												<a target="_blank">Privacy Policy</a>
											</Link>
											.
										</span>
									</label>
									{showTerms && (
										<ul className="amb-terms">
											{TERMS.map((t) => (
												<li key={t}>{t}</li>
											))}
										</ul>
									)}
									{err("agreed")}
									{submitErr && <ErrorBox msg={submitErr} />}
									<button type="submit" className="pbtn block" disabled={busy} style={{ marginTop: 10 }}>
										{busy ? "Sending…" : "Send my application"}
									</button>
								</div>
							</form>
						)}
					</div>
					<style>{`
						.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}
						.chip{border:1.5px solid #d1d5db;background:#fff;color:#374151;border-radius:999px;padding:7px 13px;font-size:13.5px;font-weight:600;line-height:1.2}
						.chip.on{border-color:#18c73e;background:#ebffeb;color:#00401c}
						.g2,.g3{display:grid;grid-template-columns:minmax(0,1fr);gap:0 12px}
						@media (min-width:700px){.g2{grid-template-columns:repeat(2,minmax(0,1fr))}.g3{grid-template-columns:repeat(3,minmax(0,1fr))}}
						.cnt{font-size:12px;color:#6b7280;text-align:right}
						.tlink{border:0;background:transparent;padding:0;color:#0b6e4f;font-weight:600;text-decoration:underline;font-size:14px;display:inline}
						.amb-terms{margin:4px 0 10px 30px;padding:10px 12px 10px 28px;border-radius:10px;background:#f3f8f5;display:grid;gap:6px;list-style:disc}
						.amb-terms li{font-size:13.5px;line-height:1.45;color:#1f2937;text-align:left;height:auto;min-height:0;margin:0;padding:0}
					`}</style>
				</Shell>
			</>
		</FrontLayout>
	)
}

export default ApplyPage
