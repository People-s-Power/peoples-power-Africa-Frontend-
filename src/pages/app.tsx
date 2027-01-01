import { serialize } from "cookie"
import { GetServerSideProps } from "next"
import { TOKEN_NAME } from "utils/constants"
import { APP_SESSION_DAYS } from "utils/session"

/**
 * Where the installed People Power app opens (next.config.js sends /feeds?source=app here).
 * Signed in: the timeline. Not signed in: log in. It never shows a page of its own.
 */
const AppStart = (): null => null

export default AppStart

export const getServerSideProps: GetServerSideProps = async ({ req, res }) => {
	const token = req.cookies?.[TOKEN_NAME]
	res.setHeader("Cache-Control", "private, no-store")
	if (!token || token === "undefined") {
		return { redirect: { permanent: false, destination: "/login?mode=login" } }
	}
	// Renew the saved log-in from the server: iPhones cut cookies written by scripts to 7 days.
	// Not httpOnly, because the site's own scripts read this cookie.
	const options = { path: "/", maxAge: APP_SESSION_DAYS * 86400, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production" }
	const cookies = [serialize(TOKEN_NAME, token, options)]
	if (req.cookies.user_id) cookies.push(serialize("user_id", req.cookies.user_id, options))
	res.setHeader("Set-Cookie", cookies)
	return { redirect: { permanent: false, destination: "/feeds" } }
}
