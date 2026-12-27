import axios from "axios"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useState } from "react"
import cookie from "js-cookie"
import { HTTP_URI, TOKEN_NAME } from "utils/constants"
import { GOOGLE_SIGN_IN_ENABLED } from "utils/siteConfig"
import { friendlyError, isValidEmail, MIN_PASSWORD, NEXT_KEY, PENDING_EMAIL_KEY, safeNext, writeSession } from "utils/authFlow"
import GoogleAuthComp from "../GoogleAuth"
import { rememberAmbassadorIntent } from "utils/ambassador"
import AuthShell from "../AuthShell"
import { ConsentLinks, Divider, FormAlert, PasswordField, PrimaryButton, TextField } from "../fields"

/** /login?mode=signup — step 1 of onboarding (Account). */
const RegisterComp = (): JSX.Element => {
	const { query } = useRouter()
	// "Apply now" on /ambassador: keep the flag (like experthubllc.com's VA=true) and say what happens next.
	const ambassador = query?.ambassador === "true"
	useEffect(() => rememberAmbassadorIntent(query), [query?.ambassador])
	const nextParam = (query?.next ? `&next=${encodeURIComponent(safeNext(query.next))}` : "") + (ambassador ? "&ambassador=true" : "")
	return (
		<AuthShell
			step={0}
			title={ambassador ? "Create your account to apply" : "Create your free account"}
			subtitle={
				ambassador
					? "First create your free People Power account. Then you'll fill in the Ambassador application."
					: "Start, sign and share petitions, and follow NGOs and law organisations in your country."
			}
			below={
				<>
					Already have an account?{" "}
					<Link href={`/login?mode=login${nextParam}`}>
						<a className="font-semibold text-[#0d7a2a] underline underline-offset-2">Log in</a>
					</Link>
				</>
			}
		>
			<SignupCom text="Create account" onSucess={() => undefined} />
		</AuthShell>
	)
}

export default RegisterComp

/**
 * Sign-up form (also used inside LoginModal). Same contract as before:
 * POST {HTTP_URI}/auth/register {name, email, password}, then the user_id and token cookies.
 * Then it continues to the email-code step instead of skipping verification.
 */
export const SignupCom = ({ onSucess, text }: { onSucess(data?: any): void; text: string }): JSX.Element => {
	const { query } = useRouter()
	const [loading, setLoading] = useState(false)
	const [info, setInfo] = useState({ name: "", email: "", password: "" })
	const [agreed, setAgreed] = useState(false)
	// Optional marketing consent, unticked by default (launch pack Part B).
	// TODO: send `marketingOptIn` to the backend once /auth/register is confirmed
	// to accept it; it is deliberately NOT added to the register payload yet so
	// signup cannot break on an unknown field.
	const [marketingOptIn, setMarketingOptIn] = useState(false)
	const [touched, setTouched] = useState<Record<string, boolean>>({})
	const [submitted, setSubmitted] = useState(false)
	const [formError, setFormError] = useState<React.ReactNode>("")

	const name = info.name.trim()
	const errors: Record<string, string> = {
		name: !name ? "Enter your full name." : name.length < 2 ? "Your name looks too short." : "",
		email: !info.email.trim() ? "Enter your email address." : !isValidEmail(info.email) ? "Enter a valid email, like name@example.com." : "",
		password: !info.password ? "Create a password." : info.password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : "",
		terms: !agreed ? "Please agree to the Terms of Use and Petition Rules to continue." : "",
	}
	const show = (k: string) => (touched[k] || submitted ? errors[k] : "")
	const touch = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }))

	const goToVerify = (email: string) => {
		writeSession(PENDING_EMAIL_KEY, email)
		if (query?.next) writeSession(NEXT_KEY, safeNext(query.next))
		// Full page load so every request after this carries the new sign-in token.
		window.location.href = `/login?mode=verify%20token&onboarding=1&email=${encodeURIComponent(email)}`
	}

	const handleSignup = async (e: React.FormEvent) => {
		e.preventDefault()
		setSubmitted(true)
		setFormError("")
		const first = ["name", "email", "password", "terms"].find((k) => errors[k])
		if (first) {
			document.getElementById(first === "terms" ? "signup-terms" : `signup-${first}`)?.focus()
			return
		}
		setLoading(true)
		const email = info.email.trim().toLowerCase()
		try {
			const { data } = await axios.post(HTTP_URI + "/auth/register", { name, email, password: info.password })
			// The register response carries the id as user._id (not id).
			cookie.set("user_id", data?.id || data?.user?._id || data?.user?.id)
			cookie.set(TOKEN_NAME, data?.token)
			onSucess(data)
			goToVerify(email)
		} catch (error) {
			const message = friendlyError(error)
			setFormError(
				/already exists/.test(message) ? (
					<>
						{message}{" "}
						<Link href={`/login?mode=login&email=${encodeURIComponent(email)}`}>
							<a className="font-semibold text-[#8c1d18] underline">Log in</a>
						</Link>
					</>
				) : (
					message
				),
			)
			setLoading(false)
		}
	}

	return (
		<div>
			{GOOGLE_SIGN_IN_ENABLED && (
				<>
					<GoogleAuthComp label="Sign up with Google" onSuccess={() => (window.location.href = "/buildprofile")} onError={(m) => setFormError(m)} />
					<Divider label="or sign up with email" />
				</>
			)}
			<FormAlert message={formError} />
			<form onSubmit={handleSignup} noValidate>
				<TextField
					id="signup-name"
					name="name"
					label="Full name"
					autoComplete="name"
					autoCapitalize="words"
					placeholder="e.g. Amina Bello"
					value={info.name}
					onChange={(v) => setInfo({ ...info, name: v })}
					onBlur={touch("name")}
					error={show("name")}
				/>
				<TextField
					id="signup-email"
					name="email"
					label="Email address"
					type="email"
					inputMode="email"
					autoComplete="email"
					autoCapitalize="none"
					spellCheck={false}
					placeholder="name@example.com"
					hint="We'll send a 5-digit code to confirm it."
					value={info.email}
					onChange={(v) => setInfo({ ...info, email: v })}
					onBlur={touch("email")}
					error={show("email")}
				/>
				<PasswordField
					id="signup-password"
					name="password"
					label="Password"
					autoComplete="new-password"
					showStrength
					value={info.password}
					onChange={(v) => setInfo({ ...info, password: v })}
					onBlur={touch("password")}
					error={show("password")}
				/>

				<div className="mb-[12px]">
					<label htmlFor="signup-terms" className="flex cursor-pointer items-start rounded-xl py-1 text-[14px] leading-snug text-[#1f2d24]" style={{ gap: 12 }}>
						<input
							id="signup-terms"
							type="checkbox"
							className="pp-auth-check"
							checked={agreed}
							onChange={(e) => setAgreed(e.target.checked)}
							aria-invalid={show("terms") ? true : undefined}
							aria-describedby={show("terms") ? "signup-terms-error" : undefined}
							required
						/>
						<span className="text-[#1f2d24]">
							<ConsentLinks />
						</span>
					</label>
					{show("terms") && (
						<p id="signup-terms-error" className="mb-0 ml-[34px] mt-1 text-[13px] font-medium text-[#b3261e]">
							{show("terms")}
						</p>
					)}
				</div>
				<label htmlFor="signup-marketing" className="mb-[20px] flex cursor-pointer items-start py-1 text-[14px] leading-snug text-[#1f2d24]" style={{ gap: 12 }}>
					<input id="signup-marketing" type="checkbox" className="pp-auth-check" checked={marketingOptIn} onChange={(e) => setMarketingOptIn(e.target.checked)} />
					<span className="text-[#1f2d24]">Send me updates about petitions and campaigns by email/SMS (optional)</span>
				</label>
				<PrimaryButton loading={loading}>{loading ? "Creating your account…" : text}</PrimaryButton>
			</form>
		</div>
	)
}
