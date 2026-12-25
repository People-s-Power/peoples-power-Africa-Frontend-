import React, { useEffect } from "react"
import axios from "axios"
import ChangePassword from "components/auth/ChangePassword"
import ForgotPassword from "components/auth/ForgotPassword"
import Login from "components/auth/login/Login"
import Signup from "components/auth/signup/Signup"
import VerifyToken from "components/auth/VerifyToken"
import { GetServerSideProps } from "next"
import { useRouter } from "next/router"
import SEO from "components/SEO"

enum QueryOptions {
	VERIFY_TOKEN = "verify token",
	FORGOT_PASSWORD = "forgot password",
	CHANGE_PASSWORD = "change password",
	LOGIN = "login",
	SIGNUP = "signup",
}

const TITLES: Record<string, string> = {
	[QueryOptions.SIGNUP]: "Create your free account",
	[QueryOptions.LOGIN]: "Log in",
	[QueryOptions.FORGOT_PASSWORD]: "Reset your password",
	[QueryOptions.CHANGE_PASSWORD]: "Set a new password",
	[QueryOptions.VERIFY_TOKEN]: "Verify your email",
}

const AuthPage = (): JSX.Element => {
	const { query } = useRouter()
	const raw = typeof query?.mode === "string" ? query.mode : QueryOptions.LOGIN
	// Unknown modes used to show an empty page; fall back to log in.
	const mode = (Object.values(QueryOptions) as string[]).includes(raw) ? raw : QueryOptions.LOGIN

	useEffect(() => {
		// Start every visit to the auth pages with a clean slate (as before), once, after load.
		try {
			localStorage.clear()
		} catch (_e) {
			// storage blocked: nothing to clear
		}
	}, [])

	return (
		<>
			<SEO title={TITLES[mode] || "Log in"} description="Create your free People Power account or log in to start, sign and share petitions." path="/login" />
			{mode === QueryOptions.LOGIN && <Login />}
			{mode === QueryOptions.SIGNUP && <Signup />}
			{mode === QueryOptions.FORGOT_PASSWORD && <ForgotPassword />}
			{mode === QueryOptions.VERIFY_TOKEN && <VerifyToken />}
			{mode === QueryOptions.CHANGE_PASSWORD && <ChangePassword />}
		</>
	)
}

export default AuthPage

export const getServerSideProps: GetServerSideProps = async (ctx) => {
	try {
		const mode = ctx?.query?.mode
		const token = ctx?.query?.token

		// Emailed links of the form /login?mode=verify token&token=12345 verify straight away.
		if (mode === QueryOptions.VERIFY_TOKEN && typeof token === "string" && token) {
			// The body must be {token}; the raw string used to be sent, so these links never worked.
			const { data } = await axios.post("/auth/verify-token", { token })
			if (data) {
				return {
					redirect: {
						permanent: false,
						destination: "/login?mode=login&verified=1",
					},
				}
			}
		}
		return { props: { auth: null } }
	} catch (error) {
		console.log((error as any)?.message)
		return { props: { auth: null } }
	}
}
