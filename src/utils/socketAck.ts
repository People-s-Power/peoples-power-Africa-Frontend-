/**
 * Emit a socket event and wait for the server's answer, but never forever.
 * The CRM socket answers errors (refused acting-as, server exceptions, a dropped connection)
 * with no acknowledgement at all, which used to leave buttons spinning. After `timeoutMs`
 * `onTimeout` runs once and a late answer is ignored.
 */
export function emitWithAck<T = any>(
	socket: { emit: (event: string, ...args: any[]) => any },
	event: string,
	payload: any,
	opts: { timeoutMs?: number; onAck: (response: T) => void; onTimeout: () => void }
): () => void {
	let settled = false
	const timer = setTimeout(() => {
		if (settled) return
		settled = true
		opts.onTimeout()
	}, opts.timeoutMs ?? 20000)
	socket.emit(event, payload, (response: T) => {
		if (settled) return
		settled = true
		clearTimeout(timer)
		opts.onAck(response)
	})
	/** Cancel the wait (e.g. the component closed); no callback runs afterwards. */
	return () => {
		settled = true
		clearTimeout(timer)
	}
}

/** Same id the pages use everywhere: users carry `id`, organisations `_id`. */
export const idOf = (x: any): string => String(x?.id || x?._id || "")

/** The conversation open on the Messages page right now ("" = none), so the header doesn't count it as unread. */
let openConversationId = ""
export const setOpenConversation = (id?: string | null) => {
	openConversationId = id ? String(id) : ""
}
export const getOpenConversation = () => openConversationId

/** Tells the header to re-read the unread messages count (after reading or a new message). */
export const MESSAGES_CHANGED_EVENT = "pp:messages-changed"
export const announceMessagesChanged = () => {
	if (typeof window !== "undefined") window.dispatchEvent(new Event(MESSAGES_CHANGED_EVENT))
}
