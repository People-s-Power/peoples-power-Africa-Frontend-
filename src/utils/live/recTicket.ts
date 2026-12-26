/**
 * Signed blobs for replays (server-side only), in the same style as ticket.ts: base64url(JSON) + "." + HMAC,
 * with a key derived from AGORA_APP_CERTIFICATE (no new secret, nothing stored).
 *
 * - Host key ("hk"): returned by POST /api/live/start (only when replays are on) to the host alone. It lets the
 *   studio ask POST /api/live/record { action: "start" } to record THIS channel for THIS member.
 *   { c: channel, u: member id, e: expiry }
 * - Recording ticket ("rec"): returned to the host when recording has started. Carries what stop and remove
 *   need, so no database is required. { i: replay id, c: channel, r: Agora resourceId, s: Agora sid, u: member id, e: expiry }
 */
import crypto from "crypto"

export type HostKey = { c: string; u: string; e: number }
export type RecTicket = { i: string; c: string; r: string; s: string; u: string; e: number }

/** The host key only has to last from "Go live" until the studio has published (normally seconds). */
export const HOST_KEY_TTL_SEC = 30 * 60
/** The host can stop or remove their replay for 7 days with the ticket kept by their browser. */
export const REC_TICKET_TTL_SEC = 7 * 24 * 60 * 60

const keyFor = (cert: string, label: string) => crypto.createHmac("sha256", cert).update(label).digest()
const mac = (cert: string, label: string, payload: string) => crypto.createHmac("sha256", keyFor(cert, label)).update(payload).digest("base64url").slice(0, 43)

function sign(cert: string, label: string, v: object): string {
	const payload = Buffer.from(JSON.stringify(v)).toString("base64url")
	return `${payload}.${mac(cert, label, payload)}`
}

function verify(cert: string, label: string, s: unknown, maxLen: number, nowSec: number): any | null {
	if (typeof s !== "string" || s.length > maxLen) return null
	const [payload, sig, extra] = s.split(".")
	if (!payload || !sig || extra !== undefined) return null
	const want = Buffer.from(mac(cert, label, payload))
	const got = Buffer.from(sig)
	if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null
	try {
		const v = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
		if (!v || typeof v !== "object" || !(Number(v.e) > nowSec)) return null
		return v
	} catch {
		return null
	}
}

const now = () => Math.floor(Date.now() / 1000)

export function signHostKey(cert: string, channel: string, userId: string, nowSec = now()): string {
	return sign(cert, "pp-live-hostkey-v1", { c: channel, u: userId, e: nowSec + HOST_KEY_TTL_SEC } as HostKey)
}

export function verifyHostKey(cert: string, s: unknown, channel: string, nowSec = now()): HostKey | null {
	const v = verify(cert, "pp-live-hostkey-v1", s, 1000, nowSec)
	if (!v || v.c !== channel || typeof v.u !== "string" || !v.u) return null
	return { c: v.c, u: v.u, e: Number(v.e) }
}

export function signRecTicket(cert: string, t: Omit<RecTicket, "e">, nowSec = now()): string {
	return sign(cert, "pp-live-rec-v1", { ...t, e: nowSec + REC_TICKET_TTL_SEC })
}

export function verifyRecTicket(cert: string, s: unknown, nowSec = now()): RecTicket | null {
	const v = verify(cert, "pp-live-rec-v1", s, 4000, nowSec)
	if (!v) return null
	for (const k of ["i", "c", "r", "s", "u"]) if (typeof v[k] !== "string" || !v[k]) return null
	return { i: v.i, c: v.c, r: v.r, s: v.s, u: v.u, e: Number(v.e) }
}
