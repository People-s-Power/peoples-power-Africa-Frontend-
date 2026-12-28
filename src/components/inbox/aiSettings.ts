/**
 * AI settings for the People Power Messages inbox (pure helpers, unit-tested in tests/messages/aiSettings.test.js).
 *
 *  - "AI auto-reply" (organisation inboxes, owner/operators): the SAME setting as ExpertHub's Messaging ✨ switch,
 *    `aiAssistant.channels.native` on the organisation. Read with GET /organization/ai-config/auto-reply (owner or
 *    accepted operator only), written with PUT /organization/ai-config {orgId, channels:{native}} like ExpertHub.
 *    Unset = off (that is how ExpertHub's switch shows it, and what the server obeys).
 *  - "Taking requests" (organisation inboxes, owner/operators): `acceptingRequests` on the organisation (unset = on).
 *    Off = the organisation is left out of Find NGO/Lawyer; existing chats and direct messages still arrive.
 *    GET/PUT /organization/requests-setting (owner or accepted operator only; hidden on servers without it).
 *  - "Suggested replies" (everyone): the reply-idea boxes above the composer. Saved per account in this browser
 *    (personal and each organisation separately), default on. When off, the inbox never calls the AI for them.
 */

export const SUGGEST_PREF_KEY = "pp_inbox_ai_suggest"

type Store = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void }

const storage = (): Store | null => {
	try {
		return typeof window !== "undefined" && window.localStorage ? window.localStorage : null
	} catch (e) {
		return null
	}
}

/** "user:<id>" for the personal inbox, "org:<id>" for an organisation's. */
export const accountKey = (isOrg: boolean, id: string): string => (id ? `${isOrg ? "org" : "user"}:${id}` : "")

const readMap = (store: Store | null): Record<string, boolean> => {
	if (!store) return {}
	try {
		const v = JSON.parse(store.getItem(SUGGEST_PREF_KEY) || "{}")
		return v && typeof v === "object" && !Array.isArray(v) ? v : {}
	} catch (e) {
		return {}
	}
}

/** Suggested replies are ON unless this account switched them off in this browser. */
export const readSuggestPref = (key: string, store: Store | null = storage()): boolean => {
	if (!key) return true
	return readMap(store)[key] !== false
}

export const writeSuggestPref = (key: string, on: boolean, store: Store | null = storage()): void => {
	if (!key || !store) return
	const map = readMap(store)
	if (on) delete map[key]
	else map[key] = false
	try {
		store.setItem(SUGGEST_PREF_KEY, JSON.stringify(map))
	} catch (e) {
		/* storage full / disabled: the switch still works for this visit */
	}
}

/** A message the organisation's AI sent automatically (the server marks it `metadata.fromAI`). */
export const isAiReply = (msg: any): boolean => !!msg && (msg?.metadata?.fromAI === true || msg?.fromAI === true)

/** The server's rule for native chat: on only when switched on, and AI not switched off for the whole organisation. */
export const autoReplyOn = (aiAssistant: any): boolean => {
	const cfg = aiAssistant || {}
	return cfg.enabled !== false && !!cfg.channels && cfg.channels.native === true
}

export type AutoReplyState = {
	/** hidden = not an organisation inbox, not the owner/team, or a server without the switch. */
	status: "hidden" | "loading" | "ready"
	on: boolean
	/** false when the organisation turned its AI off in its ExpertHub AI settings (auto-reply can't run). */
	enabled: boolean
	saving: boolean
	error: string
}

export const HIDDEN: AutoReplyState = { status: "hidden", on: false, enabled: true, saving: false, error: "" }

/** Answer of GET /organization/ai-config/auto-reply → state (anything unexpected hides the switch). */
export const stateFromServer = (data: any): AutoReplyState => {
	if (!data || typeof data !== "object" || typeof data.on !== "boolean") return HIDDEN
	return { status: "ready", on: data.on, enabled: data.enabled !== false, saving: false, error: "" }
}

/** Status codes that mean "this person can't manage it / old server": hide quietly, never an error. */
export const hideOnStatus = (status?: number): boolean => status === 401 || status === 403 || status === 404

/** "Taking requests" switch state (organisation inboxes, owner/team only). */
export type RequestsState = {
	/** hidden = not an organisation inbox, not the owner/team, or a server without the switch. */
	status: "hidden" | "loading" | "ready"
	on: boolean
	saving: boolean
	error: string
}

export const REQUESTS_HIDDEN: RequestsState = { status: "hidden", on: true, saving: false, error: "" }

/** Answer of GET/PUT /organization/requests-setting → state (anything unexpected hides the switch). */
export const requestsFromServer = (data: any): RequestsState => {
	if (!data || typeof data !== "object" || typeof data.acceptingRequests !== "boolean" || data.canManage === false) return REQUESTS_HIDDEN
	return { status: "ready", on: data.acceptingRequests, saving: false, error: "" }
}

/** Public organisation profile: only an explicit false means "not taking requests" (unset / old server = taking them). */
export const notTakingRequests = (org: any): boolean => !!org && org.acceptingRequests === false

/** The line under the "Taking requests" switch. */
export const requestsLine = (orgName: string, on: boolean): string => {
	const name = String(orgName || "").trim() || "This organisation"
	return on
		? `People can find ${name} through Find NGO/Lawyer and send new requests.`
		: `${name} won't get new Find NGO/Lawyer requests. Existing chats continue.`
}
