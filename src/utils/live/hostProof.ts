/**
 * "Host proof" for live comments (server-side only). POST /api/live/start returns it with the new channel;
 * the host studio sends it when it joins the backend's /live socket, so the backend knows who the host is
 * and lets them delete any comment on their stream.
 *
 * Format: "<expiry unix seconds>.<base64url HMAC-SHA256(LIVE_CHAT_SECRET, 'pp-live-host|<channel>|<userId>|<expiry>')>".
 * The backend (people-powApi-v5 src/live/live-chat.service.ts verifyHostProof) checks it with the same
 * LIVE_CHAT_SECRET and only for the signed-in member named in it. Without LIVE_CHAT_SECRET no proof is
 * issued: comments still work, but the host can only delete their own comments.
 */
import crypto from "crypto"

export function liveChatSecret(): string {
	const s = (process.env.LIVE_CHAT_SECRET || "").trim()
	return s.length >= 16 ? s : ""
}

export function signHostProof(secret: string, channel: string, userId: string, exp: number): string {
	const sig = crypto.createHmac("sha256", secret).update(`pp-live-host|${channel}|${userId}|${exp}`).digest("base64url")
	return `${exp}.${sig}`
}
