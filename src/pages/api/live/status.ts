/**
 *   GET /api/live/status -> { enabled: boolean }
 *
 * enabled is true only when every live-streaming env var is set (see docs/GO_LIVE.md);
 * the Go Live buttons and /live pages hide themselves otherwise.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { liveConfig } from "utils/live/config"

export default function handler(req: NextApiRequest, res: NextApiResponse) {
	res.setHeader("Cache-Control", "no-store")
	if (req.method !== "GET") {
		res.setHeader("Allow", "GET")
		return res.status(405).json({ error: "method_not_allowed" })
	}
	return res.status(200).json({ enabled: !!liveConfig() })
}
