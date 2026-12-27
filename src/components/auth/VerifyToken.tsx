import axios from "axios"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useState } from "react"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import cookie from "js-cookie"
import { TOKEN_NAME } from "utils/constants"
import { friendlyError, isValidEmail, maskEmail, NEXT_KEY, OTP_LENGTH, PENDING_EMAIL_KEY, readSession, RESEND_SECONDS, safeNext, writeSession } from "utils/authFlow"
import { ambassadorFallback } from "utils/ambassador"
import AuthShell from "./AuthShell"
import { FormAlert, OtpInput, PrimaryButton, TextButton, TextField, useCountdown } from "./fields"

/**
 * /login?mode=verify token — enter the 5-digit email code.
 * With &onboarding=1 it is step 2 of sign-up and continues to /buildprofile; otherwise
 * (Go Live prompt, old links) it returns to the timeline or the log-in page.
 * Endpoints unchanged: POST /auth/verify-token {token}, POST /auth/resend-token {email}.
 * (The old screen posted to "//verify-token", a broken address, so no code ever verified.)
 */
const VerifyToken = (): JSX.Element => {
	const { query } = useRouter()
	const user = useRecoilValue(UserAtom)
	const onboarding = query?.onboarding === "1"
	const [signedIn, setSignedIn] = useState(false)
	useEffect(() => setSignedIn(!!cookie.get(TOKEN_NAME)), [])

	const [email, setEmail] = useState("")
	const [code, setCode] = useState("")
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState("")
	const [notice, setNotice] = useState("")
	const [done, setDone] = useState(false)
	const [resending, setResending] = useState(false)
	const [editingEmail, setEditingEmail] = useState(false)
	// Right after sign-up a code is already on its way, so start the timer.
	const { left, restart } = useCountdown(RESEND_SECONDS, onboarding)

	useEffect(() => {
		const fromQuery = typeof query?.email === "string" ? query.email : ""
		const known = fromQuery || readSession(PENDING_EMAIL_KEY) || user?.email || ""
		if (known && !email) setEmail(known)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [query?.email, user?.email])

	const continueOn = () => {
		if (onboarding) {
			window.location.href = "/buildprofile"
			return
		}
		if (signedIn) {
			window.location.href = ambassadorFallback(safeNext(query?.next || readSession(NEXT_KEY)))
			return
		}
		window.location.href = `/login?mode=login&verified=1${email ? `&email=${encodeURIComponent(email)}` : ""}`
	}

	const verify = async (value = code) => {
		setError("")
		setNotice("")
		if (value.length !== OTP_LENGTH) {
			setError(`Enter all ${OTP_LENGTH} digits from the email.`)
			return
		}
		setLoading(true)
		try {
			await axios.post("/auth/verify-token", { token: value })
			setDone(true)
			writeSession(PENDING_EMAIL_KEY, null)
			setTimeout(continueOn, 900)
		} catch (e) {
			setError(friendlyError(e))
			setCode("")
			setLoading(false)
			setTimeout(() => document.getElementById("otp-0")?.focus(), 30)
		}
	}

	const resend = async () => {
		setError("")
		setNotice("")
		if (!isValidEmail(email)) {
			setEditingEmail(true)
			setError("Enter the email address you signed up with, then send a new code.")
			return
		}
		setResending(true)
		try {
			await axios.post("/auth/resend-token", { email: email.trim().toLowerCase() })
			setNotice(`We sent a new code to ${maskEmail(email)}. It can take a minute to arrive; check spam too.`)
			setEditingEmail(false)
			setCode("")
			restart()
		} catch (e) {
			setError(friendlyError(e, "We couldn't send a new code. Please try again."))
		} finally {
			setResending(false)
		}
	}

	const needEmailField = editingEmail || (!email && !onboarding)

	return (
		<AuthShell
			step={onboarding ? 1 : undefined}
			title={done ? "Email verified" : "Check your email"}
			subtitle={
				done ? (
					"Thanks! Taking you to the next step…"
				) : email && !needEmailField ? (
					<>
						Enter the {OTP_LENGTH}-digit code we sent to <strong className="font-semibold text-[#0b2b16]">{maskEmail(email)}</strong>.
					</>
				) : (
					`Enter the ${OTP_LENGTH}-digit code from your verification email.`
				)
			}
			below={
				onboarding && !done ? (
					<>
						Wrong email?{" "}
						<Link href="/login?mode=signup">
							<a className="font-semibold text-[#0d7a2a] underline underline-offset-2">Start again</a>
						</Link>
					</>
				) : !signedIn && !done ? (
					<Link href="/login?mode=login">
						<a className="font-semibold text-[#0d7a2a] underline underline-offset-2">Back to log in</a>
					</Link>
				) : null
			}
		>
			{done ? (
				<div className="flex flex-col items-center py-4" role="status" aria-live="polite">
					<span className="pp-done-badge inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#18C73E]" aria-hidden="true">
						<svg width="32" height="32" viewBox="0 0 16 16" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
							<path d="M3 8.5l3.2 3L13 4.5" />
						</svg>
					</span>
				</div>
			) : (
				<>
					<FormAlert tone="success" message={notice} />
					<form
						onSubmit={(e) => {
							e.preventDefault()
							verify()
						}}
						noValidate
					>
						<OtpInput value={code} onChange={setCode} onComplete={(v) => verify(v)} error={error} disabled={loading} />
						<PrimaryButton loading={loading} className="mt-[20px]">
							{loading ? "Checking…" : "Verify email"}
						</PrimaryButton>
					</form>

					<div className="mt-[20px] rounded-xl bg-white p-[16px] text-[14px] text-gray-700 ring-1 ring-gray-200">
						{needEmailField && (
							<TextField
								id="verify-email"
								label="Your email address"
								type="email"
								inputMode="email"
								autoComplete="email"
								autoCapitalize="none"
								value={email}
								onChange={setEmail}
							/>
						)}
						<div className="flex flex-wrap items-center justify-between" style={{ gap: 8 }}>
							<span className="text-gray-700">Didn&apos;t get it? Check spam, or</span>
							<TextButton onClick={resend} disabled={resending || left > 0} aria-live="polite">
								{resending ? "Sending…" : left > 0 ? `Send a new code in ${left}s` : "Send a new code"}
							</TextButton>
						</div>
						{!needEmailField && !onboarding && (
							<TextButton className="!px-0 text-[14px]" onClick={() => setEditingEmail(true)}>
								Use a different email
							</TextButton>
						)}
					</div>

					{onboarding && (
						<p className="mb-0 mt-[20px] text-center text-[14px] text-gray-600">
							<a href="/buildprofile" className="font-semibold text-gray-700 underline underline-offset-2">
								I&apos;ll verify later
							</a>
							<span className="block text-[13px] text-gray-500">You&apos;ll need a verified email to go live.</span>
						</p>
					)}
				</>
			)}
		</AuthShell>
	)
}

export default VerifyToken
