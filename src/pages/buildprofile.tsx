import React, { useEffect, useMemo, useRef, useState } from "react"
import axios from "axios"
import cookie from "js-cookie"
import { useRouter } from "next/router"
import { useRecoilState } from "recoil"
import Select from "react-select"
import CreatableSelect from "react-select/creatable"
import { print } from "graphql"
import { gql } from "@apollo/client"
import { UserAtom } from "atoms/UserAtom"
import { CONNECTIONS, FOLLOW, UNFOLLOW } from "apollo/queries/generalQuery"
import { runInteraction } from "utils/interactions"
import { SERVER_URL, TOKEN_NAME, states as NIGERIAN_STATES } from "utils/constants"
import { friendlyError, hasCountry, NEXT_KEY, readSession, safeNext, squareImageDataUrl, writeSession } from "utils/authFlow"
import { ambassadorFallback } from "utils/ambassador"
import AuthShell from "components/auth/AuthShell"
import { FormAlert, PrimaryButton, SecondaryButton, TextButton, TextField } from "components/auth/fields"
import SEO from "components/SEO"
import CategoryPicker, { CategorySelection } from "components/CategoryPicker"
import { readUserSelection, categoryLabel, subcategoryLabel } from "utils/ppCategories"

/**
 * /buildprofile — onboarding steps 3 to 6 after sign-up (Profile, Location, Interests,
 * Follow), then "You're all set" and the timeline. Same endpoints as before:
 * POST /user/upload {image}, PUT /user/update {name, phone, country, state, city,
 * description, interests, ppCategory, ppSubcategories}, GraphQL connections / follow / unfollow, plus the public
 * getOrganzations list for NGO and law organisation suggestions.
 * ?step=location opens the country step directly (used after log-in when the country is missing).
 */

// Public list of organisations on People Power (the backend returns only NGO and law organisations).
const SITE_ORGS = gql`
	query onboardingOrganisations {
		getOrganzations {
			_id
			name
			image
			description
			country
			category
			followers
		}
	}
`

/** Subcategories that are also People Power causes are copied to `interests` (timeline + matching). */
const CAUSE_INTERESTS = ["human right awareness", "criminal justice", "human right action", "social policy", "environment", "health", "disability", "equality", "discrimination", "development", "politics", "others"]
const BIO_MAX = 280

type Step = "profile" | "location" | "interests" | "follow" | "done"
const STEP_INDEX: Record<Step, number> = { profile: 2, location: 3, interests: 4, follow: 5, done: 5 }

type Suggestion = { _id: string; name: string; image?: string; description?: string; followers?: string[]; country?: string; category?: string[]; kind: "org" | "person" }

const isPlaceholderImage = (src?: string) => !src || /vecteezy\.com|Upload Image|undefined|null$/i.test(src)
const readable = (text?: string) => {
	const t = (text || "").trim()
	return t.length >= 4 && /\s/.test(t) && !/[;<>{}[\]@#$%^*=_~`|\\]/.test(t) ? t : ""
}
const initials = (name?: string) =>
	(name || "")
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]?.toUpperCase())
		.join("") || "PP"
const gqlPost = (query: any, variables: Record<string, any> = {}) => axios.post(SERVER_URL + "/graphql", { query: print(query), variables })

function Buildprofile(): React.ReactElement {
	const router = useRouter()
	const [user, setUser] = useRecoilState(UserAtom)
	const [ready, setReady] = useState(false)
	const [step, setStep] = useState<Step>("profile")
	const [error, setError] = useState("")
	const [saving, setSaving] = useState(false)

	// Profile
	const uploadRef = useRef<HTMLInputElement>(null)
	const [photo, setPhoto] = useState("")
	const [photoSaved, setPhotoSaved] = useState(false)
	const [name, setName] = useState("")
	const [bio, setBio] = useState("")
	// Location
	const [countries, setCountries] = useState<{ label: string; value: string }[]>([])
	// /api/getState returns the towns and cities saved for a country (not states).
	const [cities, setCities] = useState<{ label: string; value: string }[]>([])
	const [country, setCountry] = useState("")
	const [state, setState] = useState("")
	const [city, setCity] = useState("")
	const [citiesLoading, setCitiesLoading] = useState(false)
	const [locationTried, setLocationTried] = useState(false)
	// "Why are you creating an account?": a category + as many subcategories as you like.
	const [selection, setSelection] = useState<CategorySelection>({ category: "", subcategories: [] })
	const [interestsTried, setInterestsTried] = useState(false)
	const interests = useMemo(() => selection.subcategories.filter((v) => CAUSE_INTERESTS.includes(v)), [selection.subcategories])
	// Follow
	const [orgs, setOrgs] = useState<Suggestion[]>([])
	const [people, setPeople] = useState<Suggestion[]>([])
	const [suggestionsLoading, setSuggestionsLoading] = useState(false)
	const [following, setFollowing] = useState<Record<string, boolean>>({})
	const [pending, setPending] = useState<Record<string, boolean>>({})

	// Signed out: log in first, then come back here.
	useEffect(() => {
		if (!cookie.get(TOKEN_NAME)) {
			window.location.href = `/login?mode=login&next=${encodeURIComponent("/buildprofile")}`
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	// This page is static, so ?step= is only known once the router is ready.
	useEffect(() => {
		if (router.isReady && router.query?.step === "location") setStep("location")
		if (router.isReady && router.query?.step === "interests") setStep("interests")
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [router.isReady])

	// _app loads the signed-in user; load it here too if this page was opened first.
	useEffect(() => {
		let cancelled = false
		const load = async () => {
			try {
				const { data } = await axios.get("/auth/me")
				if (!cancelled) setUser(data)
			} catch (e: any) {
				if (e?.response?.status === 401) window.location.href = `/login?mode=login&next=${encodeURIComponent("/buildprofile")}`
			}
		}
		if (!user && cookie.get(TOKEN_NAME)) load()
		return () => {
			cancelled = true
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	useEffect(() => {
		if (!user || ready) return
		setName(user.name || [user.firstName, user.lastName].filter(Boolean).join(" ") || "")
		setBio(readable(user.description) ? user.description || "" : "")
		setSelection(readUserSelection(user))
		setReady(true)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [user])

	useEffect(() => {
		axios
			.get(window.location.origin + "/api/getCountries")
			.then((res) => setCountries((res.data || []).map((c: string) => ({ label: c, value: c }))))
			.catch(() => setError("We couldn't load the list of countries. Please refresh the page."))
	}, [])

	// Default country: the one saved on the account (detected at sign-up), otherwise none (People Power is global:
	// the member picks their country; the step can't be saved without one).
	useEffect(() => {
		if (!ready || !countries.length || country) return
		const saved = hasCountry(user?.country) ? (user?.country || "").trim().toLowerCase() : ""
		const match = countries.find((c) => c.value.toLowerCase() === saved)
		setCountry(match ? match.value : "")
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ready, countries])

	const isNigeria = country === "Nigeria"
	const stateOptions = useMemo(() => NIGERIAN_STATES.map((s) => ({ label: s.label, value: s.label })), [])

	useEffect(() => {
		if (!country) return
		// Prefill what the account already has, if it belongs to this country.
		if (isNigeria && !state) {
			const saved = (user?.state || "").trim().toLowerCase()
			const match = stateOptions.find((o) => o.value.toLowerCase() === saved || o.value.toLowerCase() + " state" === saved)
			if (match) setState(match.value)
		}
		if (!city && user?.city && user.city !== "----" && (user?.country || "").trim().toLowerCase() === country.toLowerCase()) setCity(user.city)
		setCitiesLoading(true)
		axios
			.get(`${window.location.origin}/api/getState?country=${encodeURIComponent(country)}`)
			.then((res) => setCities(Array.from(new Set<string>(res.data || [])).map((c) => ({ label: c, value: c }))))
			.catch(() => setCities([]))
			.finally(() => setCitiesLoading(false))
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [country])

	const go = (next: Step) => {
		setError("")
		setStep(next)
		if (typeof window !== "undefined") window.scrollTo({ top: 0 })
	}

	const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0]
		e.target.value = ""
		if (!file) return
		if (!/^image\//.test(file.type)) return setError("Please choose a photo (JPG, PNG or WebP).")
		if (file.size > 15 * 1024 * 1024) return setError("That photo is over 15 MB. Please choose a smaller one.")
		setError("")
		try {
			setPhoto(await squareImageDataUrl(file))
			setPhotoSaved(false)
		} catch (_e) {
			setError("We couldn't read that photo. Please try another one.")
		}
	}

	const saveProfileStep = async () => {
		if (name.trim().length < 2) return setError("Please enter your name as you'd like people to see it.")
		if (photo && !photoSaved) {
			setSaving(true)
			try {
				const { data } = await axios.post("/user/upload", { image: photo })
				setPhotoSaved(true)
				if (typeof data === "string" && data) setUser({ ...(user || {}), image: data })
			} catch (e) {
				setSaving(false)
				return setError(friendlyError(e, "We couldn't upload your photo. Try again, or skip it for now."))
			}
			setSaving(false)
		}
		go("location")
	}

	const updateProfile = async (extra: Record<string, any> = {}) => {
		await axios.put("/user/update", {
			name: name.trim() || user?.name,
			phone: user?.phone,
			country,
			// Nigerian state when one is picked; cleared for other countries so an old
			// IP-detected region (e.g. "Grand Est") doesn't sit next to the new country.
			state: isNigeria ? state : "",
			city: city.trim(),
			description: bio.trim(),
			interests,
			ppCategory: selection.category,
			ppSubcategories: selection.subcategories,
			...extra,
		})
		setUser({ ...(user || {}), name: name.trim() || user?.name, country, state: isNigeria ? state : "", city: city.trim(), description: bio.trim(), interests, ppCategory: selection.category, ppSubcategories: selection.subcategories, ...extra } as any)
	}

	const saveLocationStep = async () => {
		setLocationTried(true)
		if (!country) return setError("Choose your country. Your timeline shows posts from people in your country.")
		if (isNigeria && !state) return setError("Choose your state.")
		setSaving(true)
		try {
			await updateProfile()
			setSaving(false)
			go("interests")
		} catch (e) {
			setSaving(false)
			setError(friendlyError(e, "We couldn't save your location. Please try again."))
		}
	}

	const saveInterestsStep = async () => {
		setInterestsTried(true)
		if (!selection.category) return setError("Choose why you are creating an account.")
		if (!selection.subcategories.length) return setError("Choose at least one subcategory, so messages reach you on the right topics.")
		setSaving(true)
		try {
			await updateProfile({ interests })
			setSaving(false)
			go("follow")
		} catch (e) {
			setSaving(false)
			setError(friendlyError(e, "We couldn't save your interests. Please try again."))
		}
	}

	// Suggestions: NGO and law organisations (own country first), then people.
	useEffect(() => {
		if (step !== "follow" || !user?.id) return
		let cancelled = false
		setSuggestionsLoading(true)
		Promise.allSettled([gqlPost(SITE_ORGS), gqlPost(CONNECTIONS, { authorId: user.id })]).then(([o, c]) => {
			if (cancelled) return
			const mine = (country || "").trim().toLowerCase()
			const followed = new Set<string>(((user as any)?.following || []).map(String))
			const orgList: Suggestion[] = o.status === "fulfilled" ? (o.value.data?.data?.getOrganzations || []).map((x: any) => ({ ...x, kind: "org" })) : []
			const orgIds = new Set(orgList.map((x) => x._id))
			const sortedOrgs = orgList
				.filter((x) => x?._id && x?.name && !followed.has(x._id))
				.sort((a, b) => Number((b.country || "").trim().toLowerCase() === mine) - Number((a.country || "").trim().toLowerCase() === mine) || (b.followers?.length || 0) - (a.followers?.length || 0))
			const peopleList: Suggestion[] =
				c.status === "fulfilled"
					? (c.value.data?.data?.connections || [])
							.filter((x: any) => x?._id && x?.name && x._id !== user.id && !orgIds.has(x._id))
							.sort((a: any, b: any) => (b.followers?.length || 0) - (a.followers?.length || 0))
							.map((x: any) => ({ ...x, kind: "person" }))
					: []
			setOrgs(sortedOrgs.slice(0, 8))
			setPeople(peopleList.slice(0, 8))
			setSuggestionsLoading(false)
		})
		return () => {
			cancelled = true
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [step, user?.id])

	const toggleFollow = async (s: Suggestion) => {
		if (!user?.id || pending[s._id]) return
		const now = !following[s._id]
		setPending((p) => ({ ...p, [s._id]: true }))
		setFollowing((f) => ({ ...f, [s._id]: now }))
		try {
			const me = { id: String(user.id), type: "user" as const }
			if (now) await runInteraction(FOLLOW, "follow", { followerId: me.id, followId: s._id }, me, "")
			else await runInteraction(UNFOLLOW, "unfollow", { followerId: me.id, unfollowId: s._id }, me, "")
		} catch (_e) {
			setFollowing((f) => ({ ...f, [s._id]: !now }))
			setError(`We couldn't ${now ? "follow" : "unfollow"} ${s.name}. Please try again.`)
		} finally {
			setPending((p) => ({ ...p, [s._id]: false }))
		}
	}
	const followCount = Object.values(following).filter(Boolean).length

	const finish = () => {
		const saved = safeNext(readSession(NEXT_KEY))
		// Came from "Apply now" on /ambassador without a kept ?next= (e.g. another tab): the application form.
		const target = ambassadorFallback(/^\/buildprofile/i.test(saved) ? "/feeds" : saved)
		writeSession(NEXT_KEY, null)
		// Full load so the timeline reads the saved country, interests and follows.
		window.location.href = target
	}

	const firstName = (name || user?.name || "").trim().split(/\s+/)[0]
	const avatar = photo || (!isPlaceholderImage(user?.image) ? user?.image : "")
	const countryOption = useMemo(() => countries.find((c) => c.value === country) || null, [countries, country])
	const stateOption = useMemo(() => stateOptions.find((s) => s.value === state) || null, [stateOptions, state])
	const cityOption = city ? { label: city, value: city } : null

	const selectStyles = {
		control: (base: any, s: any) => ({
			...base,
			minHeight: 48,
			borderRadius: 12,
			borderColor: s.isFocused ? "#18C73E" : "#d1d5db",
			boxShadow: s.isFocused ? "0 0 0 4px rgba(24,199,62,0.18)" : "none",
			"&:hover": { borderColor: "#18C73E" },
			fontSize: 16,
		}),
		option: (base: any, s: any) => ({ ...base, fontSize: 15, color: "#0b2b16", backgroundColor: s.isSelected ? "#d9f6e0" : s.isFocused ? "#effaf2" : "#fff" }),
		singleValue: (base: any) => ({ ...base, color: "#0b2b16" }),
		placeholder: (base: any) => ({ ...base, color: "#9ca3af" }),
		input: (base: any) => ({ ...base, color: "#0b2b16" }),
		menu: (base: any) => ({ ...base, borderRadius: 12, overflow: "hidden", zIndex: 30 }),
	}

	const actions = ({ onBack, primary, onSkip, skipLabel = "Skip for now" }: { onBack?: () => void; primary: React.ReactNode; onSkip?: () => void; skipLabel?: string }) => (
		<div className="mt-6">
			<div className="flex" style={{ gap: 12 }}>
				{onBack && (
					<SecondaryButton onClick={onBack} className="w-28 flex-none" aria-label="Back to the previous step">
						Back
					</SecondaryButton>
				)}
				<div className="flex-1">{primary}</div>
			</div>
			{onSkip && (
				<div className="mt-[12px] text-center">
					<TextButton onClick={onSkip} className="text-gray-700">
						<span className="text-[#3c4a42]">{skipLabel}</span>
					</TextButton>
				</div>
			)}
		</div>
	)

	const suggestionCard = (s: Suggestion) => {
		const on = !!following[s._id]
		const desc = readable(s.description)
		return (
			<li key={s._id} className="flex items-center rounded-2xl border-[1px] border-gray-200 bg-white p-[12px]" style={{ gap: 12 }}>
				{!isPlaceholderImage(s.image) ? (
					<img src={s.image} alt="" className="h-12 w-12 flex-none rounded-full object-cover" />
				) : (
					<span className="inline-flex h-12 w-12 flex-none items-center justify-center rounded-full bg-[#e8f9ec] text-[15px] font-bold text-[#0d7a2a]">{initials(s.name)}</span>
				)}
				<div className="min-w-0 flex-1">
					<p className="mb-0 truncate text-[15px] font-semibold text-[#0b2b16]">{s.name}</p>
					<p className="mb-0 truncate text-[13px] text-gray-600">
						{s.kind === "org"
							? [Array.isArray(s.category) && s.category.length ? s.category.join(" · ").replace(/LEGAL/g, "Law") : "Organisation", (s.country || "").trim()].filter(Boolean).join(" · ")
							: desc || `${s.followers?.length || 0} follower${(s.followers?.length || 0) === 1 ? "" : "s"}`}
					</p>
				</div>
				<button
					type="button"
					onClick={() => toggleFollow(s)}
					aria-pressed={on}
					aria-label={`${on ? "Unfollow" : "Follow"} ${s.name}`}
					disabled={!!pending[s._id]}
					className={`pp-press inline-flex h-11 min-w-[104px] flex-none items-center justify-center rounded-full border-[1px] px-[16px] text-[14px] font-semibold transition ${
						on ? "border-[#18C73E] bg-[#e8f9ec] text-[#0b5a22]" : "border-[#109a34] bg-[#109a34] text-white hover:bg-[#0d8a2d]"
					}`}
				>
					<span className={on ? "text-[#0b5a22]" : "text-white"}>{on ? "✓ Following" : "+ Follow"}</span>
				</button>
			</li>
		)
	}

	if (!ready) {
		return (
			<AuthShell step={2} title="Setting up your profile…">
				<SEO title="Build your profile" path="/buildprofile" />
				<div className="flex justify-center py-10" role="status" aria-live="polite">
					<span className="pp-auth-spinner is-dark" style={{ width: 32, height: 32 }} aria-hidden="true" />
					<span className="sr-only">Loading your account</span>
				</div>
			</AuthShell>
		)
	}

	return (
		<>
			<SEO title="Build your profile" path="/buildprofile" />
			{step === "profile" && (
				<AuthShell step={STEP_INDEX.profile} title="Add a photo and your name" subtitle="A face and a short bio help people and organisations trust your petitions.">
					<div className="pp-step-enter">
						<FormAlert message={error} />
						<div className="mb-6 flex flex-col items-center">
							<input ref={uploadRef} type="file" accept="image/*" className="hidden" onChange={onPhoto} aria-hidden="true" tabIndex={-1} />
							<button
								type="button"
								onClick={() => uploadRef.current?.click()}
								className="pp-avatar-drop relative inline-flex h-32 w-32 items-center justify-center overflow-visible rounded-full border-2 border-dashed border-gray-300 bg-white"
								aria-label={avatar ? "Change your profile photo" : "Add a profile photo"}
							>
								{avatar ? (
									<img src={avatar} alt="Your profile photo" className="h-full w-full rounded-full object-cover" />
								) : (
									<span className="text-[34px] font-bold text-[#0d7a2a]">{initials(name)}</span>
								)}
								<span className="absolute bottom-0 right-0 inline-flex h-10 w-10 items-center justify-center rounded-full border-4 border-[#f6faf7] bg-[#109a34]" aria-hidden="true">
									<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
										<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
										<circle cx="12" cy="13" r="4" />
									</svg>
								</span>
							</button>
							<div className="mt-[12px] flex items-center" style={{ gap: 8 }}>
								<TextButton onClick={() => uploadRef.current?.click()}>{avatar ? "Change photo" : "Upload a photo"}</TextButton>
								{photo && (
									<TextButton onClick={() => setPhoto("")} className="text-gray-600">
										<span className="text-gray-600">Remove</span>
									</TextButton>
								)}
							</div>
							{photo && !photoSaved && <p className="mb-0 text-[13px] text-gray-600">We&apos;ll crop it to a circle and upload it when you continue.</p>}
						</div>
						<TextField id="bp-name" label="Your name" autoComplete="name" value={name} onChange={setName} />
						<label htmlFor="bp-bio" className="mb-1.5 block text-[14px] font-semibold text-[#1f2d24]">
							Short bio <span className="font-normal text-gray-500">(optional)</span>
						</label>
						<textarea
							id="bp-bio"
							value={bio}
							maxLength={BIO_MAX}
							onChange={(e) => setBio(e.target.value)}
							rows={3}
							aria-describedby="bp-bio-count"
							placeholder="e.g. Community health worker in Port Harcourt speaking up for patients' rights."
							className="pp-auth-textarea block w-full resize-none rounded-xl border-[1px] border-gray-300 bg-white px-[16px] py-[12px] text-[16px] text-[#0b2b16] placeholder:text-gray-400 focus:border-[#18C73E] focus:outline-none"
						/>
						<p id="bp-bio-count" className="mb-0 mt-1 text-right text-[12px] text-gray-500">
							{bio.length}/{BIO_MAX}
						</p>
						{actions({ primary: (
								<PrimaryButton type="button" loading={saving} onClick={saveProfileStep}>
									{saving ? "Uploading photo…" : "Continue"}
								</PrimaryButton>
							), onSkip: (() => {
								setPhoto("")
								go("location")
							}), skipLabel: "Skip the photo for now" })}
					</div>
				</AuthShell>
			)}

			{step === "location" && (
				<AuthShell step={STEP_INDEX.location} title="Where are you based?" subtitle="Your timeline shows posts from people in your country, plus anyone you follow.">
					<div className="pp-step-enter">
						<FormAlert message={error} />
						<div className="mb-[16px]">
							<label htmlFor="bp-country" className="mb-1.5 block text-[14px] font-semibold text-[#1f2d24]">
								Country <span className="text-[#b3261e]">*</span>
							</label>
							<Select
								inputId="bp-country"
								instanceId="bp-country"
								options={countries}
								value={countryOption}
								onChange={(o: any) => {
									setCountry(o?.value || "")
									setState("")
									setCity("")
									setError("")
								}}
								placeholder="Search for your country"
								isLoading={!countries.length}
								styles={selectStyles}
								aria-invalid={locationTried && !country}
							/>
						</div>
						{isNigeria && (
							<div className="mb-[16px]">
								<label htmlFor="bp-state" className="mb-1.5 block text-[14px] font-semibold text-[#1f2d24]">
									State <span className="text-[#b3261e]">*</span>
								</label>
								<Select
									inputId="bp-state"
									instanceId="bp-state"
									options={stateOptions}
									value={stateOption}
									onChange={(o: any) => {
										setState(o?.value || "")
										setError("")
									}}
									placeholder="Choose your state"
									noOptionsMessage={() => "No match"}
									styles={selectStyles}
									aria-invalid={locationTried && !state}
								/>
							</div>
						)}
						<div className="mb-2">
							<label htmlFor="bp-city" className="mb-1.5 block text-[14px] font-semibold text-[#1f2d24]">
								City or town <span className="font-normal text-gray-500">(optional)</span>
							</label>
							<CreatableSelect
								inputId="bp-city"
								instanceId="bp-city"
								options={cities}
								value={cityOption}
								onChange={(o: any) => setCity(o?.value || "")}
								isClearable
								isDisabled={!country}
								isLoading={citiesLoading}
								placeholder={country ? "Search or type your city" : "Choose a country first"}
								formatCreateLabel={(v: string) => `Use "${v}"`}
								noOptionsMessage={() => "Type your city"}
								styles={selectStyles}
							/>
						</div>
						{country && (
							<p className="mb-0 mt-[12px] flex items-start rounded-xl bg-[#effaf2] p-[12px] text-[14px] text-[#0b5a22]" style={{ gap: 8 }}>
								<svg className="mt-[2px] flex-none" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0d7a2a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
									<path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z" />
									<circle cx="12" cy="10" r="3" />
								</svg>
								<span className="text-[#0b5a22]">You&apos;ll see petitions and posts from {country}. You can change this later in Settings.</span>
							</p>
						)}
						{actions({ onBack: (() => go("profile")), primary: (
								<PrimaryButton type="button" loading={saving} onClick={saveLocationStep}>
									{saving ? "Saving…" : "Continue"}
								</PrimaryButton>
							) })}
					</div>
				</AuthShell>
			)}

			{step === "interests" && (
				<AuthShell
					step={STEP_INDEX.interests}
					title="Why are you creating an account?"
					subtitle="Choose a category, then as many subcategories as you like. Messages, NGOs, lawyers and experts are matched to what you pick."
				>
					<div className="pp-step-enter">
						<FormAlert message={error} />
						<CategoryPicker
							id="bp-why"
							value={selection}
							onChange={(next) => {
								setSelection(next)
								setError("")
							}}
							categoryLabel="I am creating an account as"
							categoryPlaceholder="Click to choose a category"
							subcategoryLabel="Subcategories"
							subcategoryPlaceholder="Click to tick one or more"
							required
							showErrors={interestsTried}
						/>
						<p className="mb-0 mt-[14px] text-[13px] text-gray-600" aria-live="polite">
							{selection.category
								? selection.subcategories.length
									? `${categoryLabel(selection.category, true)} · ${selection.subcategories.map(subcategoryLabel).join(", ")}`
									: "Now tick the subcategories that fit you."
								: "You can change this later in Settings."}
						</p>
						{actions({ onBack: (() => go("location")), primary: (
								<PrimaryButton type="button" loading={saving} onClick={saveInterestsStep}>
									{saving ? "Saving…" : "Continue"}
								</PrimaryButton>
							) })}
					</div>
				</AuthShell>
			)}

			{step === "follow" && (
				<AuthShell
					step={STEP_INDEX.follow}
					wide
					title="Follow organisations and people"
					subtitle={`Posts from those you follow appear on your timeline, wherever they are.${country ? ` Organisations in ${country} come first.` : ""}`}
				>
					<div className="pp-step-enter">
						<FormAlert message={error} />
						{suggestionsLoading ? (
							<div className="flex justify-center py-10" role="status" aria-live="polite">
								<span className="pp-auth-spinner is-dark" style={{ width: 28, height: 28 }} aria-hidden="true" />
								<span className="sr-only">Loading suggestions</span>
							</div>
						) : (
							<>
								<h2 className="mb-[12px] text-[16px] font-bold text-[#0b2b16]">NGOs and law organisations</h2>
								{orgs.length ? (
									<ul className="mx-0 mt-0 mb-6 grid list-none grid-cols-1 gap-[12px] p-0 md:grid-cols-2 lg:grid-cols-1">
										{orgs.map((s) => (
											suggestionCard(s)
										))}
									</ul>
								) : (
									<p className="mb-6 text-[14px] text-gray-600">No organisations to suggest yet.</p>
								)}
								{people.length > 0 && (
									<>
										<h2 className="mb-[12px] text-[16px] font-bold text-[#0b2b16]">People on People Power</h2>
										<ul className="mx-0 mt-0 mb-0 grid list-none grid-cols-1 gap-[12px] p-0 md:grid-cols-2 lg:grid-cols-1">
											{people.map((s) => (
												suggestionCard(s)
											))}
										</ul>
									</>
								)}
							</>
						)}
						<div className="sticky bottom-0 -mx-[20px] mt-6 border-t border-gray-200 bg-[#f6faf7]/95 px-[20px] pb-[16px] pt-[12px] backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
							<p className="mb-2 text-center text-[13px] text-gray-600" aria-live="polite">
								{followCount ? `You're following ${followCount}` : "Follow a few to fill your timeline"}
							</p>
							<div className="flex" style={{ gap: 12 }}>
								<SecondaryButton onClick={() => go("interests")} className="w-28 flex-none">
									Back
								</SecondaryButton>
								<PrimaryButton type="button" onClick={() => go("done")}>
									{followCount ? "Continue" : "Skip for now"}
								</PrimaryButton>
							</div>
						</div>
					</div>
				</AuthShell>
			)}

			{step === "done" && (
				<AuthShell title={`You're all set${firstName ? `, ${firstName}` : ""}!`} subtitle="Your profile is ready. Here's what's on your timeline.">
					<div className="pp-step-enter">
						<div className="mb-6 flex justify-center">
							<span className="pp-done-badge relative inline-flex h-24 w-24 items-center justify-center rounded-full bg-[#e8f9ec]">
								{avatar ? <img src={avatar} alt="" className="h-20 w-20 rounded-full object-cover" /> : <img src="/images/logo.svg" alt="" className="h-16 w-16" />}
								<span className="absolute -bottom-1 -right-1 inline-flex h-9 w-9 items-center justify-center rounded-full border-4 border-[#f6faf7] bg-[#18C73E]" aria-hidden="true">
									<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
										<path d="M3 8.5l3.2 3L13 4.5" />
									</svg>
								</span>
							</span>
						</div>
						<ul className="mx-0 mt-0 mb-6 list-none divide-y divide-gray-200 rounded-2xl border-[1px] border-gray-200 bg-white p-0">
							<li className="flex items-center justify-between px-[16px] py-[12px] text-[15px]">
								<span className="text-gray-600">Location</span>
								<span className="font-semibold text-[#0b2b16]">{[city, isNigeria ? state : "", country].filter(Boolean).join(", ") || "Not set"}</span>
							</li>
							<li className="flex items-center justify-between px-[16px] py-[12px] text-[15px]">
								<span className="text-gray-600">Account</span>
								<span className="font-semibold text-[#0b2b16] text-right">{selection.category ? `${categoryLabel(selection.category, true)} · ${selection.subcategories.length} subcategor${selection.subcategories.length === 1 ? "y" : "ies"}` : "Not set"}</span>
							</li>
							<li className="flex items-center justify-between px-[16px] py-[12px] text-[15px]">
								<span className="text-gray-600">Following</span>
								<span className="font-semibold text-[#0b2b16]">{followCount || "No one yet"}</span>
							</li>
						</ul>
						<PrimaryButton type="button" onClick={finish} autoFocus>
							{/^\/feeds/.test(safeNext(readSession(NEXT_KEY))) ? "Go to my timeline" : "Continue"}
						</PrimaryButton>
						<p className="mb-0 mt-[16px] text-center text-[14px] text-gray-600">
							Ready to speak up?{" "}
							<a href="/startcamp" className="font-semibold text-[#0d7a2a] underline underline-offset-2">
								Start a petition
							</a>
						</p>
					</div>
				</AuthShell>
			)}
		</>
	)
}

export default Buildprofile
