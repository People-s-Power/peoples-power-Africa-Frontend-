import cookie from "js-cookie"
import { TOKEN_NAME } from "utils/constants"

/** How long the installed app remembers a member (renewed every time the app is opened). */
export const APP_SESSION_DAYS = 365

/** True inside the installed People Power app (Android or iPhone home screen), false in a normal browser tab. */
export function isInstalledApp(): boolean {
	if (typeof window === "undefined") return false
	return !!window.matchMedia?.("(display-mode: standalone)")?.matches || (window.navigator as any).standalone === true
}

/**
 * Saves the log-in. In the installed app it is kept until the member logs out; in a browser tab it
 * still ends when the browser closes, as before, so shared computers are not left signed in.
 */
export function saveSession(userId?: string, token?: string): void {
	const options = isInstalledApp() ? { expires: APP_SESSION_DAYS } : undefined
	if (userId) cookie.set("user_id", userId, options)
	if (token) cookie.set(TOKEN_NAME, token, options)
}
