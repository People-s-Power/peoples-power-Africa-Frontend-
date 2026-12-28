/**
 * Who is really online, shared by every avatar on the page (one socket listener, batched queries).
 *
 * Source: the CRM socket's `presence` events {id, type, online, lastSeen?} and the acknowledged
 * `presence_query` {ids:[...]} -> {[id]: {online, lastSeen?}}. A server without them simply never
 * answers: then nobody gets an online dot (unknown is never shown as online). The old
 * `get_online_status` is not used: it reads a stored flag that stays "online" after a server
 * restart, and the page used to send it a bare id, which made it answer with the caller's own status.
 */
import { useEffect, useSyncExternalStore } from "react"
import { applyPresenceEvent, applyPresenceQuery, isPresenceAnswer, PresenceMap } from "./inboxState"
import { emitWithAck } from "../../utils/socketAck"

type Sock = { on: (e: string, fn: (...a: any[]) => void) => any; off: (e: string, fn: (...a: any[]) => void) => any; emit: (...a: any[]) => any; connected?: boolean }

let map: PresenceMap = {}
const subs = new Set<() => void>()
const watched = new Map<string, number>() // id -> number of watchers
let sock: Sock | null = null
let queue = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null
/** null = not known yet; true once the server answered presence_query (also tells callers the new socket contract is live). */
let supported: boolean | null = null

const set = (next: PresenceMap) => {
	if (next === map) return
	map = next
	subs.forEach((fn) => fn())
}

const onPresence = (ev: any) => {
	set(applyPresenceEvent(map, ev, Date.now()))
}
const onConnect = () => {
	// Reconnected: what we knew may be stale; ask again for everyone on screen.
	watched.forEach((_n, id) => queue.add(id))
	schedule()
}
const onDisconnect = () => {
	// Without a connection we cannot know who is online: show nobody as online.
	set({})
}

/** Hook the shared socket once (safe to call many times). */
export function initPresence(s: Sock) {
	if (sock === s) return
	if (sock) {
		sock.off("presence", onPresence)
		sock.off("connect", onConnect)
		sock.off("disconnect", onDisconnect)
	}
	sock = s
	s.on("presence", onPresence)
	s.on("connect", onConnect)
	s.on("disconnect", onDisconnect)
}

const flush = () => {
	timer = null
	if (!sock || !queue.size) return
	const ids = Array.from(queue)
	queue = new Set()
	for (let i = 0; i < ids.length; i += 100) {
		const chunk = ids.slice(i, i + 100)
		emitWithAck(sock, "presence_query", { ids: chunk }, {
			timeoutMs: 8000,
			onAck: (r: any) => {
				if (isPresenceAnswer(r)) {
					supported = true
					set(applyPresenceQuery(map, r, Date.now()))
				} else if (supported === null) supported = false
			},
			onTimeout: () => {
				if (supported === null) supported = false
			},
		})
	}
}
const schedule = () => {
	if (timer) return
	timer = setTimeout(flush, 60)
}

/** Ask for these ids (batched) and keep them fresh on reconnect while watched. */
export function watchPresence(ids: string[]): () => void {
	const list = Array.from(new Set(ids.map(String).filter(Boolean)))
	list.forEach((id) => {
		watched.set(id, (watched.get(id) || 0) + 1)
		if (!(id in map)) queue.add(id)
	})
	if (queue.size) schedule()
	return () => {
		list.forEach((id) => {
			const n = (watched.get(id) || 1) - 1
			if (n <= 0) watched.delete(id)
			else watched.set(id, n)
		})
	}
}

export const presenceSupported = () => supported === true
export const getPresenceMap = () => map
const subscribe = (fn: () => void) => {
	subs.add(fn)
	return () => {
		subs.delete(fn)
	}
}
const EMPTY: PresenceMap = {}

/** Presence of one id: `online` is true only when the server said so. */
export function usePresence(id?: string, s?: Sock): { online: boolean; lastSeen?: string | number } {
	const m = useSyncExternalStore(subscribe, getPresenceMap, () => EMPTY)
	useEffect(() => {
		if (s) initPresence(s)
		if (!id) return
		return watchPresence([id])
	}, [id, s])
	const p = id ? m[id] : undefined
	return { online: p?.online === true, lastSeen: p?.lastSeen }
}

/** Test hook: forget everything. */
export function __resetPresence() {
	map = {}
	watched.clear()
	queue = new Set()
	supported = null
	if (timer) clearTimeout(timer)
	timer = null
}
