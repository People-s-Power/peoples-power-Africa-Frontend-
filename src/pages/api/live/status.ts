/**
 *   GET /api/live/status -> { enabled: boolean, replays: boolean, setup?: { missing: string[], invalid: string[] } }
 *
 * replays is true only when live streaming is on AND every LIVE_REC_* variable is set and usable
 * (utils/live/recording.ts recConfig); the Replays UI and the "recorded" wording show only then.
 *
 * enabled is true only when every live-streaming env var is set (see docs/GO_LIVE.md);
 * the Go Live buttons and /live pages hide themselves otherwise.
 * When disabled, `setup` lists the NAMES of variables that are missing or have the wrong format,
 * to help the owner fix Vercel settings. Values are never returned.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { liveConfig } from "utils/live/config"
import { recConfig } from "utils/live/recording"

const REQUIRED = ["AGORA_APP_ID", "AGORA_APP_CERTIFICATE", "AGORA_CUSTOMER_ID", "AGORA_CUSTOMER_SECRET", "LIVE_ADMIN_SECRET"]
const HEX32 = ["AGORA_APP_ID", "AGORA_APP_CERTIFICATE"]

export default function handler(req: NextApiRequest, res: NextApiResponse) {
	res.setHeader("Cache-Control", "no-store")
	if (req.method !== "GET") {
		res.setHeader("Allow", "GET")
		return res.status(405).json({ error: "method_not_allowed" })
	}
	if (liveConfig()) {
		const chatSecret = (process.env.LIVE_CHAT_SECRET || "").trim()
		// hostModeration: whether LIVE_CHAT_SECRET is set here (lets hosts delete any comment). Never the value.
		return res.status(200).json({ enabled: true, hostModeration: chatSecret.length >= 16, replays: !!recConfig() })
	}
	const val = (k: string) => (process.env[k] || "").trim()
	const missing = REQUIRED.filter((k) => !val(k))
	const invalid = HEX32.filter((k) => val(k) && !/^[0-9a-fA-F]{32}$/.test(val(k)))
	return res.status(200).json({ enabled: false, replays: false, setup: { missing, invalid } })
}
