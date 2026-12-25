import axios from "axios"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useState } from "react"
import { friendlyError, isValidEmail, maskEmail, MIN_PASSWORD, OTP_LENGTH, RESEND_SECONDS } from "utils/authFlow"
import AuthShell from "./AuthShell"
import { FormAlert, OtpInput, PasswordField, PrimaryButton, TextButton, TextField, useCountdown } from "./fields"

/**
 * /login?mode=change password — enter the emailed code and a new password.
 * Uses the existing POST /auth/reset-password {otp, newPassword} (plus the email, so the
 * code is matched to this account once the backend accepts it). The old screen posted to
 * /auth/change-password, which needs a signed-in user and the old password, so it always failed.
 */
const ChangePassword = (): JSX.Element => {
	const { query } = useRouter()
	const [email, setEmail] = useState("")
	const [code, setCode] = useState("")
	const [password, setPassword] = useState("")
	const [submitted, setSubmitted] = useState(false)
	const [loading, setLoading] = useState(false)
	const [resending, setResending] = useState(false)
	const [formError, setFormError] = useState("")
	const [notice, setNotice] = useState("")
	const { left, restart } = useCountdown(RESEND_SECONDS, true)

	useEffect(() => {
		if (typeof query?.email === "string" && !email) setEmail(query.email)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [query?.email])

	const errors = {
		email: !isValidEmail(email) ? "Enter the email address you asked for the code with." : "",
		code: code.length !== OTP_LENGTH ? `Enter all ${OTP_LENGTH} digits from the email.` : "",
		password: password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : "",
	}

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault()
		setSubmitted(true)
		setFormError("")
		if (errors.email || errors.code || errors.password) return
		setLoading(true)
		try {
			await axios.post("/auth/reset-password", { otp: code, newPassword: password, email: email.trim().toLowerCase() })
			window.location.href = `/login?mode=login&reset=1&email=${encodeURIComponent(email.trim().toLowerCase())}`
		} catch (err) {
			setFormError(friendlyError(err, "We couldn't change your password. Please try again."))
			setLoading(false)
		}
	}

	const resend = async () => {
		setFormError("")
		if (!isValidEmail(email)) {
			setSubmitted(true)
			return
		}
		setResending(true)
		try {
			await axios.post("/auth/forgot-password", { email: email.trim().toLowerCase() })
			setNotice(`We sent a new code to ${maskEmail(email)}.`)
			setCode("")
			restart()
		} catch (err) {
			setFormError(friendlyError(err, "We couldn't send a new code. Please try again."))
		} finally {
			setResending(false)
		}
	}

	const knownEmail = typeof query?.email === "string" && isValidEmail(query.email)

	return (
		<AuthShell
			title="Set a new password"
			subtitle={
				knownEmail ? (
					<>
						If an account exists for <strong className="font-semibold text-[#0b2b16]">{maskEmail(email)}</strong>, we&apos;ve emailed it a {OTP_LENGTH}-digit code.
					</>
				) : (
					`Enter your email, the ${OTP_LENGTH}-digit code we emailed you and a new password.`
				)
			}
			below={
				<Link href="/login?mode=login">
					<a className="font-semibold text-[#0d7a2a] underline underline-offset-2">Back to log in</a>
				</Link>
			}
		>
			<FormAlert tone="success" message={notice} />
			<FormAlert message={formError} />
			<form onSubmit={handleSubmit} noValidate>
				{!knownEmail && (
					<TextField
						id="reset-email"
						label="Email address"
						type="email"
						inputMode="email"
						autoComplete="email"
						autoCapitalize="none"
						value={email}
						onChange={setEmail}
						error={submitted ? errors.email : ""}
					/>
				)}
				<p className="mb-1.5 text-[14px] font-semibold text-[#1f2d24]" id="reset-code-label">
					Code from the email
				</p>
				<OtpInput value={code} onChange={setCode} idPrefix="reset-otp" autoFocus={knownEmail} error={submitted ? errors.code : ""} />
				<div className="mb-[16px] mt-1 flex justify-end">
					<TextButton onClick={resend} disabled={resending || left > 0}>
						{resending ? "Sending…" : left > 0 ? `Send a new code in ${left}s` : "Send a new code"}
					</TextButton>
				</div>
				<PasswordField
					id="reset-password"
					name="new-password"
					label="New password"
					autoComplete="new-password"
					showStrength
					value={password}
					onChange={setPassword}
					error={submitted ? errors.password : ""}
				/>
				<PrimaryButton loading={loading}>{loading ? "Saving…" : "Save new password"}</PrimaryButton>
			</form>
		</AuthShell>
	)
}

export default ChangePassword
