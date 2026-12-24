/**
 * Stream channel names. Each stream gets a new Agora channel whose name carries a short version of the
 * title and the host's name, so the "Live now" list can be built from Agora's channel list without a database.
 *
 *   pp1<6 random chars><base64url( title UTF-8, 0x1F, host name UTF-8 )>   ("pp2..." when the title was shortened)
 *
 * Agora allows 64 bytes in a channel name; that leaves 41 bytes for the title and the host name.
 * The channel name can be trusted: the project runs in secured mode, so only tokens issued by our server
 * can create a channel, and the server only issues host tokens for names made here.
 */
import crypto from "crypto"

const MAX_PAYLOAD_BYTES = 41
const MAX_HOST_BYTES = 16
const NAME_RE = /^pp([12])([a-z0-9]{6})([A-Za-z0-9_-]{0,55})$/

/** Cut a string to at most `max` UTF-8 bytes without splitting a character. */
export function cutBytes(s: string, max: number): string {
	let out = ""
	let n = 0
	for (const ch of Array.from(s)) {
		const b = Buffer.byteLength(ch)
		if (n + b > max) break
		out += ch
		n += b
	}
	return out
}

const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim()

export function makeChannelName(title: string, hostName: string): string {
	const host = cutBytes(clean(hostName).split(" ")[0] || "Host", MAX_HOST_BYTES)
	const t = clean(title)
	const room = MAX_PAYLOAD_BYTES - 1 - Buffer.byteLength(host)
	const shortTitle = cutBytes(t, room)
	const version = shortTitle.length < t.length ? "2" : "1"
	const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
	const rnd = Array.from(crypto.randomBytes(6), (b) => alphabet[b % 36]).join("")
	const payload = Buffer.concat([Buffer.from(shortTitle), Buffer.from([0x1f]), Buffer.from(host)]).toString("base64url")
	return `pp${version}${rnd}${payload}`
}

export type ChannelInfo = { channel: string; title: string; hostName: string; shortened: boolean }

/** Parse a channel name made by makeChannelName. Returns null for anything else. */
export function parseChannelName(name: unknown): ChannelInfo | null {
	if (typeof name !== "string") return null
	const m = NAME_RE.exec(name)
	if (!m) return null
	const bytes = Buffer.from(m[3], "base64url")
	const sep = bytes.indexOf(0x1f)
	if (sep < 0) return null
	const title = clean(bytes.subarray(0, sep).toString("utf8"))
	const hostName = clean(bytes.subarray(sep + 1).toString("utf8"))
	if (!title || title.includes("\ufffd") || hostName.includes("\ufffd")) return null
	return { channel: name, title: m[1] === "2" ? `${title}...` : title, hostName: hostName || "Host", shortened: m[1] === "2" }
}
