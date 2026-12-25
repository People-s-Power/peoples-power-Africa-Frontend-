import axios from "axios"
import cookie from "js-cookie"
import Link from "next/link"
import React, { useState } from "react"
import { TOKEN_NAME } from "utils/constants"
import { GOOGLE_SIGN_IN_ENABLED } from "utils/siteConfig"
import { friendlyError, isValidEmail } from "utils/authFlow"
import GoogleAuthComp from "../GoogleAuth"
import { Divider, FormAlert, PasswordField, PrimaryButton, TextField } from "../fields"

/**
 * Email + password log-in form (also used inside LoginModal). Same contract as before:
 * POST /auth/login {email, password}, then the user_id and token cookies, then onSuccess(data).
 */
const LoginComp = ({
	onSuccess,
	forgotHref = "/login?mode=forgot%20password",
	initialEmail = "",
}: {
	onSuccess(e?: { id: string; token: string }): void
	forgotHref?: string
	initialEmail?: string
}): JSX.Element => {
	const [loading, setLoading] = useState(false)
	const [info, setInfo] = useState({ email: initialEmail, password: "" })
	const [touched, setTouched] = useState({ email: false, password: false })
	const [submitted, setSubmitted] = useState(false)
	const [formError, setFormError] = useState<React.ReactNode>("")

	const errors = {
		email: !info.email.trim() ? "Enter your email address." : !isValidEmail(info.email) ? "Enter a valid email, like name@example.com." : "",
		password: !info.password ? "Enter your password." : "",
	}
	const show = (k: "email" | "password") => (touched[k] || submitted ? errors[k] : "")

	const handleLogin = async (e: React.FormEvent) => {
		e.preventDefault()
		setSubmitted(true)
		setFormError("")
		if (errors.email || errors.password) {
			document.getElementById(errors.email ? "login-email" : "login-password")?.focus()
			return
		}
		setLoading(true)
		try {
			const { data } = await axios.post("/auth/login", { email: info.email.trim(), password: info.password })
			cookie.set("user_id", data?.id)
			cookie.set(TOKEN_NAME, data?.token)
			axios.defaults.headers.common["Authorization"] = "Bearer " + data?.token
			onSuccess(data)
		} catch (error) {
			const message = friendlyError(error)
			setFormError(
				/couldn't find an account/.test(message) ? (
					<>
						{message}{" "}
						<Link href="/login?mode=signup">
							<a className="font-semibold text-[#8c1d18] underline">Create an account</a>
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
					<GoogleAuthComp onSuccess={() => onSuccess()} onError={(m) => setFormError(m)} />
					<Divider label="or log in with email" />
				</>
			)}
			<FormAlert message={formError} />
			<form onSubmit={handleLogin} noValidate>
				<TextField
					id="login-email"
					name="email"
					label="Email address"
					type="email"
					inputMode="email"
					autoComplete="email"
					autoCapitalize="none"
					spellCheck={false}
					placeholder="name@example.com"
					value={info.email}
					onChange={(v) => setInfo({ ...info, email: v })}
					onBlur={() => setTouched((t) => ({ ...t, email: true }))}
					error={show("email")}
				/>
				<div className="relative">
					<PasswordField
						id="login-password"
						name="password"
						label="Password"
						autoComplete="current-password"
						value={info.password}
						onChange={(v) => setInfo({ ...info, password: v })}
						onBlur={() => setTouched((t) => ({ ...t, password: true }))}
						error={show("password")}
					/>
					<Link href={forgotHref}>
						<a className="absolute right-0 top-0 text-[14px] font-semibold text-[#0d7a2a] underline-offset-2 hover:underline">Forgot password?</a>
					</Link>
				</div>
				<PrimaryButton loading={loading} className="mt-2">
					{loading ? "Logging in…" : "Log in"}
				</PrimaryButton>
			</form>
		</div>
	)
}

export default LoginComp
