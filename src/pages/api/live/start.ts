/**
 * Host token for a new live stream (host only).
 *
 *   POST /api/live/start   Authorization: Bearer <People Power sign-in token> (or the sign-in cookie)
 *        { title: string (1-100), petition?: slug or peoplespower.live/campaigns/<slug> link, acceptedRules: true }
 *     -> { channel, ticket, appId, uid, token, expiresIn, hostProof?, hostKey? }
 *
 * hostKey (only when replays are configured, see utils/live/recording.ts) lets the studio start the replay
 * recording with POST /api/live/record once it is live (see utils/live/recTicket.ts).
 *
 * hostProof (only when LIVE_CHAT_SECRET is set) lets the backend's live comments socket recognise the host,
 * so the host can delete any comment on the stream (see utils/live/hostProof.ts).
 *
 * Who may go live is decided here, not in the browser: the token is checked with the backend (GET /auth/me)
 * and the account must have a verified email address and not be deactivated. Nothing is stored here:
 * the response is a new channel name (carrying a short title and the host's first name), a signed share-link
 * ticket with the full details, and an Agora RTC token with publish rights for that channel only.
 *
 * Errors: 400 invalid_title | title_too_long | rules_not_accepted | invalid_petition, 401 login_required,
 *         403 email_not_verified | account_inactive, 405, 429 rate_limited, 502 auth_unavailable, 503 live_unavailable.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { buildRtcToken } from "utils/live/agoraToken"
import { allowMethods, configOr503, petitionSlugFrom, tooMany } from "utils/live/api"
import { backendToken, ipKey, limitHit, verifyBackendUser } from "utils/live/auth"
import { makeChannelName } from "utils/live/channel"
import { HOST_UID, TOKEN_TTL_SEC } from "utils/live/config"
import { liveChatSecret, signHostProof } from "utils/live/hostProof"
import { recConfig } from "utils/live/recording"
import { signHostKey } from "utils/live/recTicket"
import { signTicket } from "utils/live/ticket"

export const config = { api: { bodyParser: { sizeLimit: "8kb" } }, maxDuration: 30 }

const HOUR = 60 * 60 * 1000

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const c = configOr503(res)
	if (!c) return
	if (!allowMethods(req, res, ["POST"])) return

	const ipWait = limitHit(ipKey(req, "live-start"), 10, HOUR)
	if (ipWait) return tooMany(res, ipWait)

	const body = req.body && typeof req.body === "object" ? req.body : {}
	const title = typeof body.title === "string" ? body.title.replace(/\s+/g, " ").trim() : ""
	if (!title) return res.status(400).json({ error: "invalid_title" })
	if (Array.from(title).length > 100) return res.status(400).json({ error: "title_too_long" })
	if (body.acceptedRules !== true) return res.status(400).json({ error: "rules_not_accepted" })
	const petitionSlug = petitionSlugFrom(body.petition)
	if (petitionSlug === undefined) return res.status(400).json({ error: "invalid_petition" })

	const auth = await verifyBackendUser(c, backendToken(req))
	if (auth.ok === false) return res.status(auth.status).json({ error: auth.error })
	const user = auth.user
	// Any logged-in member may go live (owner decision); email verification is not required.
	if (!user.isActive) return res.status(403).json({ error: "account_inactive" })

	const userWait = limitHit(`live-start:user:${user.id}`, 5, HOUR)
	if (userWait) return tooMany(res, userWait)

	const channel = makeChannelName(title, user.name)
	const ticket = signTicket(c.appCertificate, { c: channel, t: title, h: user.name, p: petitionSlug, s: Math.floor(Date.now() / 1000) })
	const token = buildRtcToken(c.appId, c.appCertificate, channel, HOST_UID, "publisher", TOKEN_TTL_SEC)
	const chatSecret = liveChatSecret()
	const hostProof = chatSecret ? signHostProof(chatSecret, channel, user.id, Math.floor(Date.now() / 1000) + TOKEN_TTL_SEC + 3600) : undefined
	const hostKey = recConfig() ? signHostKey(c.appCertificate, channel, user.id) : undefined
	return res.status(200).json({ channel, ticket, appId: c.appId, uid: HOST_UID, token, expiresIn: TOKEN_TTL_SEC, hostProof, hostKey })
}
