/**
 * Signed share-link data ("ticket") for a stream: full title, host name, optional petition slug and start time.
 * The host's share link is /live/<channel>?t=<ticket>; the watch page shows the full details when the
 * ticket is valid for that channel. Signed with HMAC-SHA256 using a key derived from AGORA_APP_CERTIFICATE,
 * so nothing has to be stored and nobody can forge a title or petition link for a stream.
 */
import crypto from "crypto"

export type Ticket = { c: string; t: string; h: string; p: string | null; s: number }

const keyFor = (cert: string) => crypto.createHmac("sha256", cert).update("pp-live-ticket-v1").digest()
const mac = (cert: string, payload: string) => crypto.createHmac("sha256", keyFor(cert)).update(payload).digest("base64url").slice(0, 32)

export function signTicket(cert: string, t: Ticket): string {
	const payload = Buffer.from(JSON.stringify(t)).toString("base64url")
	return `${payload}.${mac(cert, payload)}`
}

export function verifyTicket(cert: string, ticket: unknown, channel: string): Ticket | null {
	if (typeof ticket !== "string" || ticket.length > 2000) return null
	const [payload, sig] = ticket.split(".")
	if (!payload || !sig) return null
	const want = Buffer.from(mac(cert, payload))
	const got = Buffer.from(sig)
	if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null
	try {
		const t = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
		if (!t || t.c !== channel || typeof t.t !== "string" || typeof t.h !== "string") return null
		return { c: t.c, t: t.t, h: t.h, p: typeof t.p === "string" ? t.p : null, s: Number(t.s) || 0 }
	} catch {
		return null
	}
}
