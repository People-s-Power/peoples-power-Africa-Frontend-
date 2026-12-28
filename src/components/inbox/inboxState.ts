/**
 * Pure state helpers for the Messages inbox (no React, no socket), so ordering, live merging,
 * optimistic sending, typing and presence behave the same everywhere and are unit-tested
 * (tests/messages/inboxState.test.js).
 *
 * Conversation ("dm") shape from the CRM socket: { id|_id, participants: string[], users: [...],
 * messages: [{ _id, from, to, text, file, type, createdAt, delivered, received, metadata }],
 * updatedAt, unread?, lastMessageAt? }. Newer servers add `lastMessageAt` and a per-viewer `unread`.
 */

export const dmIdOf = (dm: any): string => String(dm?.id || dm?._id || "")
export const msgIdOf = (m: any): string => String(m?._id || m?.id || "")
export const tempIdOf = (m: any): string => String(m?.tempId || m?.metadata?.tempId || "")
const sid = (v: any): string => (v === null || v === undefined ? "" : String(v))

/** Placeholder conversation id for a first message that the server has not confirmed yet. */
export const PENDING_PREFIX = "pending:"
export const isPlaceholder = (dm: any): boolean => dmIdOf(dm).startsWith(PENDING_PREFIX)

export function toMs(v: any): number {
	if (v === null || v === undefined || v === "") return NaN
	const t = typeof v === "number" ? v : new Date(v).getTime()
	return isFinite(t) ? t : NaN
}

/** When the latest message came in: the newest of lastMessageAt and the messages' createdAt; else updatedAt, createdAt. */
export function lastActivity(dm: any): number {
	let best = -Infinity
	const a = toMs(dm?.lastMessageAt)
	if (!isNaN(a)) best = a
	for (const m of Array.isArray(dm?.messages) ? dm.messages : []) {
		const t = toMs(m?.createdAt ?? m?.date)
		if (!isNaN(t) && t > best) best = t
	}
	if (best !== -Infinity) return best
	const u = toMs(dm?.updatedAt)
	if (!isNaN(u)) return u
	const c = toMs(dm?.createdAt)
	return isNaN(c) ? 0 : c
}

/** Messages oldest -> newest (stable; a message without a time stays right after the one before it). */
export function sortMessages(msgs: any[]): any[] {
	const list = Array.isArray(msgs) ? msgs.filter(Boolean) : []
	let prev = -Infinity
	let sorted = true
	const keyed = list.map((m, i) => {
		const t = toMs(m.createdAt ?? m.date)
		const k = isNaN(t) ? prev : t
		if (k < prev) sorted = false
		prev = Math.max(prev, k)
		return { m, i, k }
	})
	if (sorted) return list
	return keyed.sort((x, y) => x.k - y.k || x.i - y.i).map((x) => x.m)
}

/** Newest conversation first, always (by the time its latest message came in). */
export function sortConversations(list: any[]): any[] {
	return (Array.isArray(list) ? list.filter(Boolean) : [])
		.map((dm, i) => ({ dm, i, t: lastActivity(dm) }))
		.sort((a, b) => b.t - a.t || a.i - b.i)
		.map((x) => x.dm)
}

/** The other side of a conversation for the account whose inbox this is. */
export function otherIdOf(dm: any, activeId: string): string {
	const ids = (Array.isArray(dm?.participants) ? dm.participants : []).map(sid).filter(Boolean)
	const other = ids.find((p: string) => p !== activeId)
	if (other) return other
	const u = (Array.isArray(dm?.users) ? dm.users : []).find((x: any) => x && sid(x._id || x.id) !== activeId)
	return sid(u?._id || u?.id)
}
export function otherUserOf(dm: any, activeId: string): any {
	const list = Array.isArray(dm?.users) ? dm.users.filter(Boolean) : []
	const oid = otherIdOf(dm, activeId)
	return list.find((u: any) => oid && sid(u._id || u.id) === oid) || list.find((u: any) => sid(u._id || u.id) !== activeId) || list[1] || list[0] || {}
}
export const isOrgUser = (u: any): boolean => /^org/i.test(String(u?.accoutType || u?.accountType || u?.type || ""))

const inbound = (m: any, activeId: string) => !!m && !m.pending && !m.failed && sid(m.to) === activeId && sid(m.from) !== activeId

/** Unread messages for this inbox: the server's per-viewer number when it sends one, else counted from the messages. */
export function unreadOf(dm: any, activeId: string): number {
	if (!dm) return 0
	if (typeof dm.unread === "number" && isFinite(dm.unread)) return Math.max(0, Math.floor(dm.unread))
	const msgs = Array.isArray(dm.messages) ? dm.messages : []
	const n = msgs.filter((m: any) => inbound(m, activeId) && m.received === false).length
	if (n) return n
	if (dm.unread === true) {
		const last = msgs[msgs.length - 1]
		if (last && sid(last.from) !== activeId) return 1
	}
	return 0
}
export const totalUnread = (list: any[], activeId: string): number => (list || []).reduce((s, dm) => s + (unreadOf(dm, activeId) > 0 ? 1 : 0), 0)

/** This inbox read the conversation: shown as read at once (the server is told separately). */
export function markReadLocal(dm: any, activeId: string): any {
	if (!dm || unreadOf(dm, activeId) === 0) return dm
	return {
		...dm,
		unread: typeof dm.unread === "number" ? 0 : false,
		messages: (dm.messages || []).map((m: any) => (inbound(m, activeId) && m.received === false ? { ...m, received: true } : m)),
	}
}

/** "Mark as unread" shown at once: the latest message to this inbox goes back to unread (as the server does). */
export function markUnreadLocal(dm: any, activeId: string): any {
	if (!dm) return dm
	const msgs = [...(dm.messages || [])]
	for (let i = msgs.length - 1; i >= 0; i--) {
		if (inbound(msgs[i], activeId)) {
			msgs[i] = { ...msgs[i], received: false }
			return { ...dm, messages: msgs, unread: typeof dm.unread === "number" ? Math.max(1, dm.unread) : true }
		}
	}
	return { ...dm, unread: typeof dm.unread === "number" ? Math.max(1, dm.unread) : true }
}

const sameContent = (a: any, b: any) =>
	sid(a.from) === sid(b.from) && String(a.text || "").trim() === String(b.text || "").trim() && !!a.file === !!b.file && String(a.type || "text") === String(b.type || "text")

/**
 * Server copy of a conversation's messages merged with what this tab still has pending/failed.
 * The server is the truth for confirmed messages (deletes disappear); a pending message is dropped
 * once the server has it: same tempId, or (servers that don't echo tempId) a NEW server message from
 * the same sender with the same content, sent no earlier than 2 minutes before it.
 */
export function mergeMessages(local: any[] | undefined, server: any[] | undefined): any[] {
	const out = sortMessages(Array.isArray(server) ? server : [])
	const known = new Set((local || []).filter((m) => m && !m.pending && !m.failed).map(msgIdOf).filter(Boolean))
	const temps = new Set(out.map(tempIdOf).filter(Boolean))
	const used = new Set<string>()
	const keep: any[] = []
	for (const m of local || []) {
		if (!m || !(m.pending || m.failed)) continue
		const tid = tempIdOf(m)
		if (tid && temps.has(tid)) continue
		const at = toMs(m.createdAt)
		const match = out.find((s) => {
			const id = msgIdOf(s)
			if (!id || known.has(id) || used.has(id) || !sameContent(s, m)) return false
			const st = toMs(s.createdAt)
			return isNaN(st) || isNaN(at) || st >= at - 120000
		})
		if (match) {
			used.add(msgIdOf(match))
			continue
		}
		keep.push(m)
	}
	return keep.length ? [...out, ...keep] : out
}

/** A `dm` socket event may carry the conversation itself, or `{ dm, message }`. */
export function extractDm(payload: any): { dm: any; message?: any } | null {
	if (!payload || typeof payload !== "object") return null
	if (payload.dm && typeof payload.dm === "object") return { dm: payload.dm, message: payload.message }
	if (dmIdOf(payload)) return { dm: payload }
	return null
}

const samePair = (dm: any, a: string, b: string) => {
	const ids = (dm?.participants || []).map(sid)
	return ids.length > 0 && ids.includes(a) && ids.includes(b)
}

/** Does this conversation belong to the inbox being shown (member or organisation)? */
export const belongsTo = (dm: any, activeId: string): boolean => {
	const ids = Array.isArray(dm?.participants) ? dm.participants.map(sid) : null
	return !ids || ids.length === 0 || ids.includes(activeId)
}

/**
 * A conversation arrived live (new message for or from this inbox): merged in place without
 * re-reading the list, moved to the top, shown read when it is the open one.
 */
export function applyIncomingDm(list: any[] | null, payload: any, ctx: { activeId: string; openId?: string | null }): any[] {
	const cur = Array.isArray(list) ? list : []
	const got = extractDm(payload)
	if (!got) return cur
	const { dm, message } = got
	const id = dmIdOf(dm)
	if (!id || !belongsTo(dm, ctx.activeId)) return cur
	const other = otherIdOf(dm, ctx.activeId)
	let idx = cur.findIndex((c) => dmIdOf(c) === id)
	if (idx < 0 && other) idx = cur.findIndex((c) => isPlaceholder(c) && samePair(c, ctx.activeId, other))
	const prev = idx >= 0 ? cur[idx] : null
	// The sender's tempId echoed on the event (contract v2) marks which server message replaced our bubble.
	const echoTemp = typeof payload?.tempId === "string" ? payload.tempId : ""
	const echoId = msgIdOf(payload?.message || message)
	const serverMsgs = Array.isArray(dm.messages) && echoTemp && echoId ? dm.messages.map((m: any) => (msgIdOf(m) === echoId && !tempIdOf(m) ? { ...m, tempId: echoTemp } : m)) : dm.messages
	let messages: any[]
	if (Array.isArray(serverMsgs)) messages = mergeMessages(prev?.messages, serverMsgs)
	else {
		const base = Array.isArray(prev?.messages) ? prev.messages : []
		messages = message && !base.some((m: any) => msgIdOf(m) && msgIdOf(m) === msgIdOf(message)) ? mergeMessages(base, [...base.filter((m: any) => !m.pending && !m.failed), message]) : base
	}
	// A live event goes to both sides, so a per-viewer `unread` number in it may be the other side's:
	// unread is counted from the messages themselves (to + received) instead.
	let next: any = { ...(prev || {}), ...dm, messages, unread: undefined, unreadCount: undefined }
	if (ctx.openId && (ctx.openId === id || (prev && dmIdOf(prev) === ctx.openId))) next = markReadLocal(next, ctx.activeId)
	const rest = cur.filter((_, i) => i !== idx)
	return sortConversations([next, ...rest])
}

/** A fresh `get_dms` answer, keeping messages this tab is still sending and first-message placeholders. */
export function mergeConversationList(local: any[] | null, server: any[], activeId: string, openId?: string | null): any[] {
	const prev = Array.isArray(local) ? local : []
	const byId = new Map(prev.map((c) => [dmIdOf(c), c]))
	const fresh = (Array.isArray(server) ? server : []).filter((d) => d && dmIdOf(d)).map((d) => {
		const old = byId.get(dmIdOf(d))
		let next: any = { ...d, messages: mergeMessages(old?.messages, d.messages) }
		if (openId && openId === dmIdOf(d)) next = markReadLocal(next, activeId)
		return next
	})
	const placeholders = prev.filter((c) => isPlaceholder(c) && !fresh.some((d) => samePair(d, activeId, otherIdOf(c, activeId))))
	return sortConversations([...placeholders, ...fresh])
}

let tempSeq = 0
export const makeTempId = (now = Date.now()): string => `t${now.toString(36)}${(++tempSeq).toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Show a message the moment Send is tapped (clock icon), at the bottom of its conversation, conversation on top. */
export function addOptimistic(
	list: any[] | null,
	o: { convId?: string | null; activeId: string; to: string; tempId: string; text?: string; file?: string; type?: string; metadata?: any; me?: any; peer?: any; dmType?: string; now?: number },
): { list: any[]; convId: string } {
	const cur = Array.isArray(list) ? list : []
	const now = o.now ?? Date.now()
	const msg: any = {
		tempId: o.tempId,
		from: o.activeId,
		to: o.to,
		type: o.type || "text",
		text: o.text || "",
		file: o.file,
		createdAt: new Date(now).toISOString(),
		delivered: false,
		received: false,
		pending: true,
		metadata: { ...(o.metadata || {}), tempId: o.tempId },
	}
	let idx = o.convId ? cur.findIndex((c) => dmIdOf(c) === o.convId) : -1
	if (idx < 0) idx = cur.findIndex((c) => samePair(c, o.activeId, o.to))
	let conv: any
	if (idx >= 0) conv = { ...cur[idx], messages: [...(cur[idx].messages || []), msg] }
	else
		conv = {
			id: PENDING_PREFIX + o.to,
			participants: [o.to, o.activeId],
			users: [o.peer ? { ...o.peer, _id: o.peer._id || o.peer.id || o.to } : { _id: o.to }, o.me ? { ...o.me, _id: o.me._id || o.me.id || o.activeId } : { _id: o.activeId }],
			type: o.dmType || "consumer-to-consumer",
			messages: [msg],
			createdAt: msg.createdAt,
			updatedAt: msg.createdAt,
		}
	const rest = cur.filter((_, i) => i !== idx)
	return { list: sortConversations([conv, ...rest]), convId: dmIdOf(conv) }
}

/** What a `send_dm` answer means: new servers `{ok, dm, message, tempId}`, old ones the conversation, or refusal text. */
export function parseSendAck(r: any): { ok: boolean; dm?: any; message?: any; tempId?: string; error?: string } {
	if (r === null || r === undefined) return { ok: false, error: "No answer from the server" }
	if (typeof r === "string") return { ok: false, error: r }
	if (typeof r !== "object") return { ok: false, error: "Unexpected answer" }
	if ("ok" in r) {
		if (r.ok === false) return { ok: false, error: String(r.error || (typeof r.message === "string" ? r.message : "") || "Not sent") }
		return { ok: true, dm: r.dm && typeof r.dm === "object" ? r.dm : undefined, message: r.message && typeof r.message === "object" ? r.message : undefined, tempId: r.tempId }
	}
	if (Array.isArray(r.messages) || Array.isArray(r.participants)) return { ok: true, dm: r }
	return { ok: false, error: "Unexpected answer" }
}

const mapMessage = (list: any[], tempId: string, fn: (m: any) => any | null): any[] => {
	let changed = false
	const out = list.map((c) => {
		const msgs = c.messages || []
		const i = msgs.findIndex((m: any) => tempIdOf(m) === tempId && (m.pending || m.failed))
		if (i < 0) return c
		changed = true
		const r = fn(msgs[i])
		const nm = r ? msgs.map((m: any, j: number) => (j === i ? r : m)) : msgs.filter((_: any, j: number) => j !== i)
		return { ...c, messages: nm }
	})
	return changed ? out : list
}

/** Where a pending message lives (conversation id), if anywhere. */
export const convOfTemp = (list: any[] | null, tempId: string): string => {
	const c = (list || []).find((x) => (x.messages || []).some((m: any) => tempIdOf(m) === tempId))
	return c ? dmIdOf(c) : ""
}

/** The server answered a send: swap the pending bubble for the real message (or mark it failed). */
export function confirmSend(list: any[] | null, tempId: string, ack: any, ctx: { activeId: string; openId?: string | null }): { list: any[]; convId: string; ok: boolean; error?: string } {
	const cur = Array.isArray(list) ? list : []
	const res = parseSendAck(ack)
	const fromConv = convOfTemp(cur, tempId)
	if (!res.ok) return { list: failSend(cur, tempId, res.error), convId: fromConv, ok: false, error: res.error }
	if (res.dm) {
		const without = mapMessage(cur, tempId, () => null)
		const next = applyIncomingDm(without, res.dm, { activeId: ctx.activeId, openId: ctx.openId === fromConv ? dmIdOf(res.dm) : ctx.openId })
		return { list: next, convId: dmIdOf(res.dm) || fromConv, ok: true }
	}
	if (res.message) {
		const next = mapMessage(cur, tempId, (m) => ({ ...m, ...res.message, pending: false, failed: false }))
		return { list: sortConversations(next), convId: fromConv, ok: true }
	}
	// "ok" with nothing to show: keep the bubble, just stop the clock.
	return { list: mapMessage(cur, tempId, (m) => ({ ...m, pending: false, delivered: true })), convId: fromConv, ok: true }
}

/** No answer in time, or a refusal: the bubble stays with "Not sent. Tap to retry". */
export const failSend = (list: any[] | null, tempId: string, error?: string): any[] =>
	mapMessage(Array.isArray(list) ? list : [], tempId, (m) => ({ ...m, pending: false, failed: true, error: error || "Not sent" }))

/** Remove a failed bubble before sending it again (and the placeholder conversation if that empties it). */
export function removeTemp(list: any[] | null, tempId: string): any[] {
	const next = mapMessage(Array.isArray(list) ? list : [], tempId, () => null)
	return next.filter((c) => !(isPlaceholder(c) && !(c.messages || []).length))
}

/** Remove a deleted message right away (the server confirms separately). */
export function removeMessage(list: any[] | null, convId: string, messageId: string): any[] {
	return (Array.isArray(list) ? list : []).map((c) => (dmIdOf(c) === convId ? { ...c, messages: (c.messages || []).filter((m: any) => msgIdOf(m) !== messageId) } : c))
}

/** Older messages loaded with `get_dm_messages` go in front (deduped); `hasMore` says if there are still more. */
export function prependMessages(list: any[] | null, convId: string, older: any[], hasMore: boolean): any[] {
	return (Array.isArray(list) ? list : []).map((c) => {
		if (dmIdOf(c) !== convId) return c
		const have = new Set((c.messages || []).map(msgIdOf).filter(Boolean))
		const add = sortMessages(older || []).filter((m) => !have.has(msgIdOf(m)))
		return { ...c, messages: [...add, ...(c.messages || [])], hasMore: !!hasMore }
	})
}

// ------------------------------------------------------------------------------------------- typing

export const TYPING_TTL_MS = 5000
export type TypingState = Record<string, { name: string; until: number }>
export type TypingAction =
	| { type: "set"; key: string; name?: string; typing: boolean; now: number }
	| { type: "clear"; key: string }
	| { type: "expire"; now: number }
	| { type: "reset" }

export function typingReducer(state: TypingState, a: TypingAction): TypingState {
	switch (a.type) {
		case "set": {
			if (!a.key) return state
			if (!a.typing) return a.key in state ? clearKey(state, a.key) : state
			return { ...state, [a.key]: { name: a.name || state[a.key]?.name || "", until: a.now + TYPING_TTL_MS } }
		}
		case "clear":
			return a.key in state ? clearKey(state, a.key) : state
		case "expire": {
			const keys = Object.keys(state).filter((k) => state[k].until <= a.now)
			if (!keys.length) return state
			const next = { ...state }
			keys.forEach((k) => delete next[k])
			return next
		}
		case "reset":
			return Object.keys(state).length ? {} : state
		default:
			return state
	}
}
const clearKey = (s: TypingState, k: string) => {
	const n = { ...s }
	delete n[k]
	return n
}

/** Typing payloads: new `{dmId, from, fromType, typing}`; old servers send the text "<Name> is typing...". */
export function parseTyping(p: any): { dmId?: string; from?: string; fromType?: string; typing: boolean; name?: string; legacy?: boolean } | null {
	if (typeof p === "string") {
		const m = /^\s*(.*?)\s+is typing/i.exec(p)
		const name = m ? m[1].trim() : ""
		return { typing: true, name: name && !/^(undefined|null)$/i.test(name) ? name : undefined, legacy: true }
	}
	if (!p || typeof p !== "object") return null
	return {
		dmId: p.dmId ? String(p.dmId) : undefined,
		from: p.from ? String(p.from) : undefined,
		fromType: p.fromType ? String(p.fromType) : undefined,
		typing: p.typing !== false,
		name: p.name || p.fromName || p.userName || undefined,
	}
}

/** Which conversation in this inbox the typing belongs to ("" = none / ourselves). */
export function typingTarget(list: any[] | null, t: ReturnType<typeof parseTyping>, activeId: string, openId?: string | null): string {
	if (!t) return ""
	const cur = Array.isArray(list) ? list : []
	if (t.from && t.from === activeId) return ""
	if (t.dmId) {
		// Named conversation: only that one (it may belong to another of the member's inboxes).
		const c = cur.find((x) => dmIdOf(x) === t.dmId)
		return c && (!t.from || otherIdOf(c, activeId) === t.from) ? dmIdOf(c) : ""
	}
	if (t.from) {
		const c = cur.find((x) => otherIdOf(x, activeId) === t.from)
		return c ? dmIdOf(c) : ""
	}
	if (t.name) {
		const n = t.name.toLowerCase()
		const hits = cur.filter((x) => String(otherUserOf(x, activeId)?.name || "").trim().toLowerCase() === n)
		if (!hits.length) return ""
		const open = hits.find((x) => dmIdOf(x) === openId)
		return dmIdOf(open || hits[0])
	}
	return ""
}

/**
 * Sends typing:true at most once every `throttleMs` while the person types, and typing:false after
 * `idleMs` without input or when `stop()` is called (send, blur, switching conversation).
 */
export function createTypingEmitter(
	send: (typing: boolean) => void,
	o: { throttleMs?: number; idleMs?: number; now?: () => number; setTimer?: (fn: () => void, ms: number) => any; clearTimer?: (t: any) => void; sendStop?: () => boolean } = {},
) {
	const throttle = o.throttleMs ?? 2000
	const idle = o.idleMs ?? 3000
	const now = o.now || (() => Date.now())
	const setT = o.setTimer || ((fn: () => void, ms: number) => setTimeout(fn, ms))
	const clearT = o.clearTimer || ((t: any) => clearTimeout(t))
	let active = false
	let last = -Infinity
	let timer: any = null
	const stop = () => {
		if (timer !== null) clearT(timer)
		timer = null
		if (!active) return
		active = false
		last = -Infinity
		if (!o.sendStop || o.sendStop()) send(false)
	}
	return {
		input() {
			const t = now()
			if (!active || t - last >= throttle) {
				active = true
				last = t
				send(true)
			}
			if (timer !== null) clearT(timer)
			timer = setT(stop, idle)
		},
		stop,
		get active() {
			return active
		},
	}
}

// ------------------------------------------------------------------------------------------ presence

export type Presence = { online: boolean; lastSeen?: string | number; at: number }
export type PresenceMap = Record<string, Presence>

/** A `presence` event {id, type, online, lastSeen?}. */
export function applyPresenceEvent(map: PresenceMap, ev: any, now: number): PresenceMap {
	if (!ev || typeof ev !== "object" || !ev.id) return map
	const id = String(ev.id)
	const online = ev.online === true
	const lastSeen = ev.lastSeen ?? (online ? undefined : map[id]?.lastSeen)
	const prev = map[id]
	if (prev && prev.online === online && prev.lastSeen === lastSeen) return map
	return { ...map, [id]: { online, lastSeen, at: now } }
}

/** A `presence_query` answer {[id]: {online, lastSeen?}} (also accepts {presence: {...}}). Anything else changes nothing. */
export function applyPresenceQuery(map: PresenceMap, resp: any, now: number): PresenceMap {
	const body = resp && typeof resp === "object" && !Array.isArray(resp) ? (resp.presence && typeof resp.presence === "object" ? resp.presence : resp) : null
	if (!body) return map
	let next = map
	for (const id of Object.keys(body)) {
		const v = body[id]
		if (!v || typeof v !== "object" || typeof v.online !== "boolean") continue
		next = applyPresenceEvent(next, { id, online: v.online, lastSeen: v.lastSeen }, now)
	}
	return next
}
export const isPresenceAnswer = (resp: any): boolean => {
	const body = resp && typeof resp === "object" && !Array.isArray(resp) ? (resp.presence && typeof resp.presence === "object" ? resp.presence : resp) : null
	return !!body && Object.keys(body).every((k) => body[k] && typeof body[k] === "object" && typeof body[k].online === "boolean")
}

/** Online only when the server said so; unknown is never online. */
export const isOnline = (map: PresenceMap, id?: string): boolean => !!id && map[id]?.online === true

/** "Last seen 5 min ago" / "Last seen today at 14:05" / "Last seen yesterday at 9:10" / "Last seen 3 Dec". */
export function lastSeenLabel(v: any, now = Date.now()): string {
	const t = toMs(v)
	if (isNaN(t)) return ""
	const diff = Math.max(0, now - t)
	if (diff < 60000) return "Last seen just now"
	if (diff < 3600000) return `Last seen ${Math.floor(diff / 60000)} min ago`
	const d = new Date(t)
	const n = new Date(now)
	const clock = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
	const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
	if (sameDay(d, n)) return `Last seen today at ${clock}`
	const y = new Date(n)
	y.setDate(n.getDate() - 1)
	if (sameDay(d, y)) return `Last seen yesterday at ${clock}`
	return `Last seen ${d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() !== n.getFullYear() ? { year: "numeric" } : {}) })}`
}
