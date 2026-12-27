/**
 * Server-side sign-in check for the member pages of /services (request, My requests, request detail, pay
 * callback). No network call: if the __ed_KEY cookie is missing, send the visitor to log in and come back
 * (/login?mode=login&next=<this page>, the same format the rest of the site uses). An expired token is handled
 * in the page (401 -> the same log-in link).
 */
import cookie from "cookie"
import { GetServerSideProps } from "next"
import { TOKEN_NAME } from "utils/constants"

export const requireSignIn: GetServerSideProps = async (ctx) => {
	const cookies = cookie.parse(String(ctx.req?.headers?.cookie || ""))
	if (!cookies[TOKEN_NAME]) {
		return { redirect: { permanent: false, destination: `/login?mode=login&next=${encodeURIComponent(ctx.resolvedUrl || "/services")}` } }
	}
	return { props: {} }
}
