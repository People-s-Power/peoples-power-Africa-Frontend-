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

/**
 * A message of any inbox in the shape the helpers above expect. The workspace channel inboxes (WhatsApp, SMS,
 * Telegram, Messenger, Instagram, X, the unified timeline, email) each store messages differently.
 */
export type ChatItem = { _id: string; text: string; mine: boolean; type?: string }

export function toChatItems(
	items: any[] | undefined,
	pick: { text: (m: any) => unknown; mine: (m: any) => boolean; id?: (m: any) => unknown; type?: (m: any) => string | undefined },
): ChatItem[] {
	if (!Array.isArray(items)) return []
	return items
		.filter(Boolean)
		.map((m, i) => {
			const t = pick.text(m)
			const id = pick.id ? pick.id(m) : m?._id ?? m?.id
			return { _id: String(id ?? `i${i}`), text: typeof t === "string" ? t : "", mine: !!pick.mine(m), type: pick.type ? pick.type(m) : undefined }
		})
}

export const isMineItem = (m: ChatItem): boolean => !!m && m.mine === true

/**
 * When to ask for suggested replies, and what to send: a cache key (conversation + last message) only when the
 * latest message is an enquiry from the other side, plus the last text lines.
 */
export function suggestPlan(items: ChatItem[], conversationKey: string | null | undefined): { key: string | null; lines: { role: ChatRole; text: string }[] } {
	const last = items.length ? items[items.length - 1] : null
	const key = conversationKey && last && needsReply(last, isMineItem) ? `${conversationKey}:${last._id || items.length}` : null
	return { key, lines: key ? suggestLines(items, isMineItem) : [] }
}

/** Email HTML → plain text for the AI: no tags, styles or scripts, entities decoded, quoted history cut off. */
export function emailPlainText(html: unknown, max = 800): string {
	let s = typeof html === "string" ? html : ""
	s = s
		.replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
		.replace(/<blockquote[\s\S]*?<\/blockquote>/gi, " ")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">")
		.replace(/&quot;/gi, '"')
		.replace(/&#39;|&apos;/gi, "'")
		.replace(/&amp;/gi, "&")
	// Drop the quoted earlier message ("On Mon, 1 Jan … wrote:" / "-----Original Message-----" and "> " lines).
	const cut = s.search(/\n\s*(On .{4,200}wrote:|-{2,}\s*Original Message\s*-{2,}|From: .+\nSent: )/i)
	if (cut > 0) s = s.slice(0, cut)
	s = s
		.split("\n")
		.filter((l) => !/^\s*>/.test(l))
		.join("\n")
		.replace(/[ 	]+/g, " ")
		.replace(/\s*\n\s*/g, "\n")
		.replace(/\n{2,}/g, "\n")
		.trim()
	return s.slice(0, max).trim()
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
