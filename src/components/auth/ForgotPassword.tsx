import axios from "axios"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useState } from "react"
import { friendlyError, isValidEmail } from "utils/authFlow"
import AuthShell from "./AuthShell"
import { FormAlert, PrimaryButton, TextField } from "./fields"

/**
 * /login?mode=forgot password — ask for a reset code. Same endpoint as before
 * (POST /auth/forgot-password {email}); then it goes to the reset screen
 * (mode=change password), not to the sign-up verification screen as it used to.
 */
const ForgotPassword = (): JSX.Element => {
	const { query } = useRouter()
	const [email, setEmail] = useState(typeof query?.email === "string" ? query.email : "")
	const [loading, setLoading] = useState(false)
	const [submitted, setSubmitted] = useState(false)
	const [formError, setFormError] = useState("")

	const error = !email.trim() ? "Enter the email address you use to log in." : !isValidEmail(email) ? "Enter a valid email, like name@example.com." : ""

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault()
		setSubmitted(true)
		setFormError("")
		if (error) {
			document.getElementById("forgot-email")?.focus()
			return
		}
		setLoading(true)
		const clean = email.trim().toLowerCase()
		try {
			await axios.post("/auth/forgot-password", { email: clean })
			window.location.href = `/login?mode=change%20password&email=${encodeURIComponent(clean)}`
		} catch (err) {
			setFormError(friendlyError(err, "We couldn't send the code. Please try again."))
			setLoading(false)
		}
	}

	return (
		<AuthShell
			title="Reset your password"
			subtitle="Enter your email and we'll send you a 5-digit code to set a new password."
			below={
				<>
					Remembered it?{" "}
					<Link href="/login?mode=login">
						<a className="font-semibold text-[#0d7a2a] underline underline-offset-2">Back to log in</a>
					</Link>
				</>
			}
		>
			<FormAlert message={formError} />
			<form onSubmit={handleSubmit} noValidate>
				<TextField
					id="forgot-email"
					name="email"
					label="Email address"
					type="email"
					inputMode="email"
					autoComplete="email"
					autoCapitalize="none"
					spellCheck={false}
					placeholder="name@example.com"
					value={email}
					onChange={setEmail}
					error={submitted ? error : ""}
				/>
				<PrimaryButton loading={loading}>{loading ? "Sending code…" : "Send reset code"}</PrimaryButton>
			</form>
		</AuthShell>
	)
}

export default ForgotPassword
