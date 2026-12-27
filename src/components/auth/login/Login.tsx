import axios from "axios"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect } from "react"
import { hasCountry, NEXT_KEY, safeNext, writeSession } from "utils/authFlow"
import AuthShell from "../AuthShell"
import { ambassadorFallback, rememberAmbassadorIntent } from "utils/ambassador"
import { FormAlert } from "../fields"
import LoginComp from "./LoginComp"

/** /login?mode=login — log in, then land on the timeline (or the safe ?next= page). */
const LoginPage = (): JSX.Element => {
	const { query } = useRouter()
	const next = safeNext(query?.next)
	const ambassador = query?.ambassador === "true"
	useEffect(() => rememberAmbassadorIntent(query), [query?.ambassador])
	const nextParam = (query?.next ? `&next=${encodeURIComponent(next)}` : "") + (ambassador ? "&ambassador=true" : "")
	const notice =
		query?.reset === "1"
			? "Your password has been changed. Log in with your new password."
			: query?.verified === "1"
			? "Your email is verified. Log in to continue."
			: ""

	const onSuccess = async (data?: { id: string; token: string }) => {
		// Country decides what the timeline shows, so finish the profile first if it's missing.
		// No explicit ?next= but they came from "Apply now" on /ambassador: back to the application form.
		let target = query?.next ? next : ambassadorFallback(next)
		try {
			const token = data?.token
			if (token) {
				const { data: me } = await axios.get("/auth/me", { headers: { authorization: "Bearer " + token } })
				if (!hasCountry(me?.country)) {
					writeSession(NEXT_KEY, next)
					target = "/buildprofile?step=location"
				}
			}
		} catch (_e) {
			// If this check fails, go straight on; the timeline still works.
		}
		window.location.href = target
	}

	return (
		<AuthShell
			title="Welcome back"
			subtitle={ambassador ? "Log in, then fill in the Ambassador application." : "Log in to see your timeline, sign petitions and follow NGOs and law organisations."}
			below={
				<>
					New to People Power?{" "}
					<Link href={`/login?mode=signup${nextParam}`}>
						<a className="font-semibold text-[#0d7a2a] underline underline-offset-2">Create a free account</a>
					</Link>
				</>
			}
		>
			<FormAlert tone="success" message={notice} />
			<LoginComp
				onSuccess={onSuccess}
				initialEmail={typeof query?.email === "string" ? query.email : ""}
				forgotHref={`/login?mode=forgot%20password${nextParam}`}
			/>
		</AuthShell>
	)
}

export default LoginPage
