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
	try {
		if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function")
			window.dispatchEvent(new CustomEvent(SUGGEST_PREF_EVENT, { detail: { key, on } }))
	} catch (e) {
		/* no window (tests, SSR) */
	}
}

/** Fired on window when this browser changes the Suggested replies switch, so every AI button and chip row agrees. */
export const SUGGEST_PREF_EVENT = "pp-inbox-ai-suggest"

/**
 * A message the organisation's AI sent automatically. Native chat marks it `metadata.fromAI`; the other channels'
 * messages (WhatsApp, SMS, email, social DMs, the unified timeline) carry the same flag on `metadata` or
 * `content.metadata` once the server sets it there.
 */
export const isAiReply = (msg: any): boolean =>
	!!msg && (msg?.metadata?.fromAI === true || msg?.fromAI === true || msg?.content?.metadata?.fromAI === true)

/** Inbox channels the one AI button can sit on. `native` = People Power Messages (ExpertHub Chat). */
export type AiChannel = "native" | "whatsapp" | "sms" | "email" | "telegram" | "messenger" | "instagram" | "twitter"

export const AI_CHANNELS: AiChannel[] = ["native", "whatsapp", "sms", "email", "telegram", "messenger", "instagram", "twitter"]

/**
 * How the server controls each channel's AI auto-reply (same as the CRM's `autoReplyControl` and ExpertHub's panel):
 *   switch           → People Power chat, SMS, email: `aiAssistant.channels.<channel> === true` (unset = off),
 *                      written with PUT /organization/ai-config {orgId, channels:{<channel>: bool}};
 *   per_conversation → WhatsApp: each chat's own AI mode (AI On/Off in the WhatsApp list); `channels.whatsapp`
 *                      is not obeyed, so there is no switch and never a PUT;
 *   none             → Telegram, Messenger, Instagram, X: no automatic replies switch (org-wide AI flag only).
 */
export type AutoReplyControl = "switch" | "per_conversation" | "none"

export const SWITCH_CHANNELS: AiChannel[] = ["native", "sms", "email"]

export const autoReplyControl = (ch: AiChannel): AutoReplyControl =>
	SWITCH_CHANNELS.includes(ch) ? "switch" : ch === "whatsapp" ? "per_conversation" : "none"

const toControl = (v: unknown, ch: AiChannel): AutoReplyControl =>
	v === "switch" || v === "per_conversation" || v === "none" ? v : autoReplyControl(ch)

/** Channel names in the panel's "Set per chat" / "No automatic replies" lines (ExpertHub's wording). */
const PANEL_LABELS: Record<AiChannel, string> = {
	native: "People Power Chat",
	whatsapp: "WhatsApp",
	sms: "SMS",
	email: "Email",
	telegram: "Telegram",
	messenger: "Messenger",
	instagram: "Instagram",
	twitter: "X (Twitter)",
}

const LABELS: Record<AiChannel, string> = {
	native: "Messages",
	whatsapp: "WhatsApp",
	sms: "SMS",
	email: "email",
	telegram: "Telegram",
	messenger: "Messenger",
	instagram: "Instagram",
	twitter: "X",
}

export const toAiChannel = (v: unknown): AiChannel => (AI_CHANNELS.includes(v as AiChannel) ? (v as AiChannel) : "native")

/** "WhatsApp", "SMS", "email"… (for sentences such as "new WhatsApp messages"). */
export const channelLabel = (ch: AiChannel): string => LABELS[toAiChannel(ch)]

/** The auto-reply rule for one channel, as the switch shows it: on only when switched on, and AI not off overall. */
export const channelAutoReplyOn = (aiAssistant: any, ch: AiChannel): boolean => {
	const cfg = aiAssistant || {}
	return cfg.enabled !== false && !!cfg.channels && cfg.channels[toAiChannel(ch)] === true
}

/**
 * Answer of GET /organization/ai-config/auto-reply?orgId&channel=<ch> for a non-native channel. A server that knows
 * per-channel switches echoes `channel`; then its `on`/`enabled` are used as they are. Anything else → null (the
 * caller falls back to reading the organisation's AI config, or hides the switch).
 */
export const channelStateFromServer = (data: any, ch: AiChannel): AutoReplyState | null => {
	if (!data || typeof data !== "object" || data.channel !== ch || typeof data.on !== "boolean") return null
	if (data.canManage === false) return HIDDEN
	return { status: "ready", on: data.on, enabled: data.enabled !== false, control: toControl(data.control, ch), saving: false, error: "" }
}

/**
 * Server before `?channel=` (answers native only): WhatsApp and the social channels are still per chat / org-wide
 * there, so show that as information once the answer proves owner/team (`canManage`). Switch channels → null
 * (the caller reads the organisation's AI config instead).
 */
export const infoStateFromNativeAnswer = (data: any, ch: AiChannel): AutoReplyState | null => {
	if (autoReplyControl(ch) === "switch") return null
	const base = stateFromServer(data)
	if (base.status !== "ready" || data?.canManage === false) return HIDDEN
	return { ...base, on: base.enabled, control: autoReplyControl(ch) }
}

/** State from the organisation's AI config (GET /organization/ai-config) for one channel. */
export const stateFromConfig = (cfg: any, ch: AiChannel): AutoReplyState => {
	const c = cfg?.aiConfig || cfg?.data?.aiConfig || cfg || {}
	if (!c || typeof c !== "object") return HIDDEN
	return { status: "ready", on: channelAutoReplyOn(c, ch), enabled: c.enabled !== false, control: autoReplyControl(ch), saving: false, error: "" }
}

/** The line under the "AI auto-reply" switch. */
export const autoReplyLine = (orgName: string, ch: AiChannel, st: Pick<AutoReplyState, "status" | "on" | "enabled"> & { control?: AutoReplyControl }): string => {
	const name = String(orgName || "").trim() || "this organisation"
	if (st.status === "loading") return "Checking…"
	if (!st.enabled) return `AI is switched off for ${name} in its AI settings, so nothing is sent automatically.`
	const control = st.control || autoReplyControl(ch)
	if (control === "per_conversation") return `Set per chat: each ${PANEL_LABELS[ch]} chat's AI mode decides whether the assistant answers.`
	if (control === "none") return `${PANEL_LABELS[ch]} has no automatic replies. Use the suggestions below the chat.`
	if (!st.on) return "Off: only your team replies."
	return ch === "native" ? `On: AI answers new messages to ${name} straight away, as ${name}.` : `On: AI answers new ${channelLabel(ch)} messages to ${name} straight away, as ${name}.`
}

/** The small print at the bottom of the AI panel. */
export const aiFootLine = (orgName: string, ch: AiChannel, showAuto: boolean): string => {
	const name = String(orgName || "").trim() || "this organisation"
	if (!showAuto) return "Saved for this account on this device."
	if (autoReplyControl(ch) !== "switch") return "Suggested replies are saved for this account on this device."
	if (ch === "native")
		return `Auto-reply covers every conversation of ${name} except Find NGO/Lawyer requests (the same switch as on ExpertHub). Suggested replies are saved for this account on this device.`
	return `Auto-reply covers the ${channelLabel(ch)} conversations of ${name} (the same switch as on ExpertHub). Suggested replies are saved for this account on this device.`
}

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
	/** How this channel's auto-reply works (only `switch` shows a switch). */
	control: AutoReplyControl
	saving: boolean
	error: string
}

export const HIDDEN: AutoReplyState = { status: "hidden", on: false, enabled: true, control: "switch", saving: false, error: "" }

/** Answer of GET /organization/ai-config/auto-reply → state (anything unexpected hides the switch). */
export const stateFromServer = (data: any): AutoReplyState => {
	if (!data || typeof data !== "object" || typeof data.on !== "boolean") return HIDDEN
	return { status: "ready", on: data.on, enabled: data.enabled !== false, control: "switch", saving: false, error: "" }
}

/** Status codes that mean "this person can't manage it / old server": hide quietly, never an error. */
export const hideOnStatus = (status?: number): boolean => status === 400 || status === 401 || status === 403 || status === 404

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
