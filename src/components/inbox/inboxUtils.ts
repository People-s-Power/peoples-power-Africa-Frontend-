/** Pure helpers for the Messages inbox (no React): previews, day groups, times, suggestion triggers. */

export type ChatRole = "mine" | "theirs"

/** Messages the server or app writes itself (calls, adverts): never answered with suggestions. */
const SYSTEM_TEXT = /^(missed (video|voice|audio)? ?call|video call (ended|started)|voice call (ended|started)|call ended|call started|.{0,40} (joined|left) the (call|chat))\.?$/i
export const isSystemMessage = (m: any): boolean =>
	!!m && (m.type === "system" || m.type === "call" || m.type === "advert" || m.type === "sponsored" || SYSTEM_TEXT.test(String(m.text || "").trim()))

/** Short acknowledgements that do not need a reply ("ok", "thanks", 👍). */
const ACK_ONLY =
	/^(ok(ay)?|k|kk|alright|all right|noted|cool|great|nice|fine|sure|thanks?( a lot| so much)?|thank you( so much| very much)?|thx|ty|merci( beaucoup)?|asante( sana)?|gracias|obrigad[oa]|danke|ese|nagode|daalu|oshe|seen|received|got it|👍|🙏|❤️|😊|✅)[\s.!]*$/i

/** The latest message is from the other person, is real text and asks for something (question or enquiry). */
export function needsReply(m: any, mine: (m: any) => boolean): boolean {
	if (!m || mine(m) || isSystemMessage(m)) return false
	const t = String(m.text || "").trim()
	if (!t || !/[A-Za-z\u00C0-\uFFFF]/.test(t) || ACK_ONLY.test(t)) return false
	return true
}

/** Last <= n text messages for the AI, marked mine/theirs; no names, ids, files or system lines. */
export function suggestLines(messages: any[] | undefined, mine: (m: any) => boolean, n = 10): { role: ChatRole; text: string }[] {
	if (!Array.isArray(messages)) return []
	return messages
		.filter((m) => m && typeof m.text === "string" && m.text.trim() && !isSystemMessage(m))
		.slice(-n)
		.map((m) => ({ role: mine(m) ? ("mine" as const) : ("theirs" as const), text: m.text.trim().slice(0, 800) }))
}

export const msgTime = (m: any): Date | null => {
	const v = m?.createdAt || m?.date || m?.updatedAt
	const d = v ? new Date(v) : null
	return d && !isNaN(d.getTime()) ? d : null
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

export function dayLabel(d: Date, now = new Date()): string {
	if (sameDay(d, now)) return "Today"
	const y = new Date(now)
	y.setDate(now.getDate() - 1)
	if (sameDay(d, y)) return "Yesterday"
	const opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }
	if (d.getFullYear() !== now.getFullYear()) opts.year = "numeric"
	return d.toLocaleDateString(undefined, opts)
}

export const clockTime = (d: Date | null) => (d ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "")

/** List time: 14:05 today, "Yesterday", weekday this week, else a short date. */
export function listTime(v: any, now = new Date()): string {
	const d = v ? new Date(v) : null
	if (!d || isNaN(d.getTime())) return ""
	if (sameDay(d, now)) return clockTime(d)
	const diff = (now.getTime() - d.getTime()) / 86400000
	if (diff < 2 && dayLabel(d, now) === "Yesterday") return "Yesterday"
	if (diff < 7) return d.toLocaleDateString(undefined, { weekday: "short" })
	return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "2-digit" } : {}) })
}

/** Messages split into day groups, each with a label, for date separators. */
export function groupByDay(messages: any[] | undefined, now = new Date()): { key: string; label: string; items: any[] }[] {
	const out: { key: string; label: string; items: any[] }[] = []
	;(messages || []).forEach((m) => {
		const d = msgTime(m)
		const key = d ? `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` : "unknown"
		const last = out[out.length - 1]
		if (last && last.key === key) last.items.push(m)
		else out.push({ key, label: d ? dayLabel(d, now) : "", items: [m] })
	})
	return out
}

export function previewText(m: any): string {
	if (!m) return ""
	if (m.type === "sponsored") return `Expert needed: ${m.text || ""}`.trim()
	if (m.type === "advert") return `Promoted: ${m.text || ""}`.trim()
	const t = String(m.text || "").replace(/\s+/g, " ").trim()
	if (t) return t
	if (m.file) return /\.(mp4|webm|mov)(\?|$)/i.test(String(m.file)) ? "Video" : /^data:image|\.(png|jpe?g|gif|webp)(\?|$)/i.test(String(m.file)) ? "Photo" : "File"
	return ""
}

export const initials = (name: string) =>
	String(name || "?")
		.trim()
		.split(/\s+/)
		.slice(0, 2)
		.map((w) => w[0] || "")
		.join("")
		.toUpperCase() || "?"

/** Split text into plain parts and links (http(s) and www.) so links render as anchors. */
export function linkParts(text: string): { t: string; href?: string }[] {
	const out: { t: string; href?: string }[] = []
	const re = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi
	let last = 0
	let m: RegExpExecArray | null
	while ((m = re.exec(text))) {
		if (m.index > last) out.push({ t: text.slice(last, m.index) })
		const url = m[0].replace(/[.,;:!?)]+$/, "")
		out.push({ t: url, href: url.startsWith("http") ? url : `https://${url}` })
		last = m.index + url.length
	}
	if (last < text.length) out.push({ t: text.slice(last) })
	return out
}
