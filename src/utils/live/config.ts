/**
 * Live streaming configuration (server-side only). Every value comes from environment variables;
 * see docs/GO_LIVE.md. Never import this file from client code.
 *
 * There is no database: everything a page needs is carried in the Agora channel name and in a signed share
 * link (see utils/live/channel.ts and utils/live/ticket.ts). Streams are recorded only when replays are
 * configured (LIVE_REC_*, see utils/live/recording.ts); replay metadata then lives in S3.
 */

export type LiveConfig = {
	appId: string
	appCertificate: string
	customerId: string
	customerSecret: string
	adminSecret: string
	/** Agora REST base (default https://api.agora.io). Override only for testing. */
	agoraApiBase: string
	/** Base URL of the People Power backend REST API. Override only for testing. */
	backendUrl: string
}

const env = (k: string): string => (process.env[k] || "").trim()

/** Same value as HTTP_URI in utils/constants (kept here so this file has no client imports). */
const DEFAULT_BACKEND = "https://people-powapi-v5-5ifxz.ondigitalocean.app/api/v5"

/** The full config, or null when any required value is missing (the feature then hides itself). */
export function liveConfig(): LiveConfig | null {
	const c: LiveConfig = {
		appId: env("AGORA_APP_ID"),
		appCertificate: env("AGORA_APP_CERTIFICATE"),
		customerId: env("AGORA_CUSTOMER_ID"),
		customerSecret: env("AGORA_CUSTOMER_SECRET"),
		adminSecret: env("LIVE_ADMIN_SECRET"),
		agoraApiBase: (env("AGORA_API_BASE") || "https://api.agora.io").replace(/\/+$/, ""),
		backendUrl: (env("LIVE_BACKEND_URL") || DEFAULT_BACKEND).replace(/\/+$/, ""),
	}
	if (!c.appId || !c.appCertificate || !c.customerId || !c.customerSecret || !c.adminSecret) return null
	if (!/^[0-9a-fA-F]{32}$/.test(c.appId) || !/^[0-9a-fA-F]{32}$/.test(c.appCertificate)) return null
	return c
}

/** Fixed RTC user id of the host inside every stream channel. Viewers get random ids of 100000 and above. */
export const HOST_UID = 1001

/** Host and viewer tokens last 4 hours, so a stream can run for up to 4 hours. */
export const TOKEN_TTL_SEC = 4 * 60 * 60

/** Minutes a moderator's "end stream" blocks the channel (Agora kicking rule). */
export const MODERATOR_BAN_MINUTES = 60
