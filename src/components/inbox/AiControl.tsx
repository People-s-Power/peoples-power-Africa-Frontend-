/* eslint-disable react/react-in-jsx-scope */
/**
 * One "AI" control for the Messages inbox (owner's design: every AI switch in the same button, same place).
 * The button sits in the conversation header, where ExpertHub has its Messaging AI switch, and opens a small
 * panel with:
 *   1. AI auto-reply   — organisation inboxes, owner/operators only (same setting as ExpertHub's switch);
 *   2. Taking requests   — organisation inboxes, owner/operators only (off = left out of Find NGO/Lawyer);
 *   3. Suggested replies — everyone, per account, saved in this browser.
 * The button shows a green dot while any AI feature is on.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import axios from "axios"
import styles from "./Inbox.module.scss"
import {
	AiChannel,
	AutoReplyState,
	HIDDEN,
	REQUESTS_HIDDEN,
	RequestsState,
	SWITCH_CHANNELS,
	infoStateFromNativeAnswer,
	SUGGEST_PREF_EVENT,
	accountKey,
	aiFootLine,
	autoReplyLine,
	autoReplyOn,
	channelAutoReplyOn,
	channelLabel,
	channelStateFromServer,
	hideOnStatus,
	readSuggestPref,
	requestsFromServer,
	requestsLine,
	stateFromConfig,
	stateFromServer,
	writeSuggestPref,
} from "./aiSettings"

// useLayoutEffect without the server-render warning (the panel is positioned in the browser only).
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect

const cache = new Map<string, AutoReplyState>()
const requestsCache = new Map<string, RequestsState>()

/** The organisation's "Taking requests" switch, optimistic with rollback. Hidden for non-team and old servers. */
export function useTakingRequests(orgId: string | null) {
	const [state, setState] = useState<RequestsState>(() => (orgId && requestsCache.get(orgId)) || (orgId ? { ...REQUESTS_HIDDEN, status: "loading" } : REQUESTS_HIDDEN))
	const current = useRef(orgId)
	current.current = orgId

	const put = useCallback((id: string, next: RequestsState) => {
		if (next.status === "ready" && !next.saving) requestsCache.set(id, { ...next, error: "" })
		if (current.current === id) setState(next)
	}, [])

	useEffect(() => {
		if (!orgId) return setState(REQUESTS_HIDDEN)
		const cached = requestsCache.get(orgId)
		setState(cached || { ...REQUESTS_HIDDEN, status: "loading" })
		let live = true
		axios
			.get(`/organization/requests-setting`, { params: { orgId } })
			.then((r) => live && put(orgId, requestsFromServer(r?.data)))
			.catch((e) => {
				if (!live) return
				if (hideOnStatus(e?.response?.status) || !cached) put(orgId, REQUESTS_HIDDEN)
			})
		return () => {
			live = false
		}
	}, [orgId, put])

	const toggle = useCallback(
		async (next: boolean) => {
			const id = current.current
			if (!id || state.status !== "ready" || state.saving) return
			const before = state
			put(id, { ...state, on: next, saving: true, error: "" })
			try {
				const r = await axios.put(`/organization/requests-setting`, { orgId: id, acceptingRequests: next })
				const on = typeof r?.data?.acceptingRequests === "boolean" ? r.data.acceptingRequests : next
				put(id, { ...before, on, saving: false, error: "" })
			} catch (e: any) {
				put(id, { ...before, saving: false, error: hideOnStatus(e?.response?.status) ? "Only the organisation's owner and team can change this." : "Couldn't change it. Check your connection and try again." })
			}
		},
		[state, put],
	)

	return { state, toggle }
}

/**
 * State of the organisation's AI auto-reply switch for one inbox channel, with an optimistic toggle that rolls back
 * on error. `native` (People Power Messages) reads GET /organization/ai-config/auto-reply as before. Other channels
 * ask the same route with `channel`: a server that knows per-channel switches answers for that channel; an older
 * one answers for native chat only, which still proves this account is the owner/team, and the channel's own flag
 * is then read from the organisation's AI config (only for the channels that server can save).
 */
export function useAutoReply(orgId: string | null, channel: AiChannel = "native") {
	const key = orgId ? `${orgId}:${channel}` : ""
	const [state, setState] = useState<AutoReplyState>(() => (key && cache.get(key)) || (key ? { ...HIDDEN, status: "loading" } : HIDDEN))
	const current = useRef(key)
	current.current = key

	const put = useCallback((k: string, next: AutoReplyState) => {
		if (next.status === "ready" && !next.saving) cache.set(k, { ...next, error: "" })
		if (current.current === k) setState(next)
	}, [])

	useEffect(() => {
		if (!orgId || !key) return setState(HIDDEN)
		const cached = cache.get(key)
		setState(cached || { ...HIDDEN, status: "loading" })
		let live = true
		const fail = (e: any) => {
			if (!live) return
			// Not the owner/team, or a server without the switch: no switch, no error.
			if (hideOnStatus(e?.response?.status) || !cached) put(key, HIDDEN)
		}
		if (channel === "native") {
			axios
				.get(`/organization/ai-config/auto-reply`, { params: { orgId } })
				.then((r) => live && put(key, stateFromServer(r?.data)))
				.catch(fail)
		} else {
			axios
				.get(`/organization/ai-config/auto-reply`, { params: { orgId, channel } })
				.then((r) => {
					if (!live) return
					const direct = channelStateFromServer(r?.data, channel)
					if (direct) return put(key, direct)
					// Older server (native-only answer): WhatsApp/social are shown as information, SMS/email read the config.
					const info = infoStateFromNativeAnswer(r?.data, channel)
					if (info) return put(key, info)
					if (!SWITCH_CHANNELS.includes(channel) || stateFromServer(r?.data).status !== "ready") return put(key, HIDDEN)
					return axios.get(`/organization/ai-config`, { params: { orgId } }).then((c) => live && put(key, stateFromConfig(c?.data, channel)))
				})
				.catch(fail)
		}
		return () => {
			live = false
		}
	}, [orgId, channel, key, put])

	const toggle = useCallback(
		async (next: boolean) => {
			const k = current.current
			const id = orgId
			// Only switch channels (People Power chat, SMS, email) are written; WhatsApp is set per chat.
			if (!k || !id || state.status !== "ready" || state.saving || state.control !== "switch") return
			const before = state
			put(k, { ...state, on: next && state.enabled, saving: true, error: "" })
			try {
				// The same write ExpertHub's switch makes: only this channel's flag changes.
				const r = await axios.put(`/organization/ai-config`, { orgId: id, channels: { [channel]: next } })
				const cfg = r?.data?.aiAssistant || r?.data
				const on = cfg && typeof cfg === "object" ? (channel === "native" ? autoReplyOn(cfg) : channelAutoReplyOn(cfg, channel)) : next && before.enabled
				put(k, { ...before, on, enabled: cfg?.enabled !== false, saving: false, error: "" })
			} catch (e: any) {
				put(k, { ...before, saving: false, error: hideOnStatus(e?.response?.status) ? "Only the organisation's owner and team can change this." : "Couldn't change it. Check your connection and try again." })
			}
		},
		[state, put, orgId, channel],
	)

	return { state, toggle }
}

/** Suggested replies on/off for this account (personal and each organisation separately). Default on. */
export function useSuggestPref(isOrg: boolean, id: string) {
	const key = accountKey(isOrg, id)
	const [on, setOn] = useState(true)
	useEffect(() => {
		setOn(readSuggestPref(key))
		// Another AI button for the same account (e.g. the email viewer and its reply window) changed it.
		const sync = (e: any) => {
			if (!e?.detail || e.detail.key === key) setOn(readSuggestPref(key))
		}
		const onStorage = (e: StorageEvent) => {
			if (!e.key || e.key === "pp_inbox_ai_suggest") setOn(readSuggestPref(key))
		}
		window.addEventListener(SUGGEST_PREF_EVENT, sync)
		window.addEventListener("storage", onStorage)
		return () => {
			window.removeEventListener(SUGGEST_PREF_EVENT, sync)
			window.removeEventListener("storage", onStorage)
		}
	}, [key])
	const set = useCallback(
		(next: boolean) => {
			setOn(next)
			writeSuggestPref(key, next)
		},
		[key],
	)
	return { on, set }
}

export const Spark = ({ size = 16 }: { size?: number }) => (
	<svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
		<path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9L12 2z" />
		<path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
	</svg>
)

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
	return (
		<button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`${styles.aiSwitch} ${on ? styles.aiSwitchOn : ""}`} onClick={() => onChange(!on)}>
			<span className={styles.aiKnob} />
		</button>
	)
}

export default function AiControl({
	orgName,
	isOrg,
	auto,
	onAuto,
	suggestOn,
	onSuggest,
	requests = REQUESTS_HIDDEN,
	onRequests,
	channel = "native",
	floating = false,
}: {
	orgName: string
	isOrg: boolean
	auto: AutoReplyState
	onAuto: (v: boolean) => void
	suggestOn: boolean
	onSuggest: (v: boolean) => void
	requests?: RequestsState
	onRequests?: (v: boolean) => void
	/** The inbox this button sits in; auto-reply is that channel's switch. Default: People Power Messages. */
	channel?: AiChannel
	/**
	 * Open the panel on top of the page (fixed, under the button, kept on screen) instead of inside the header.
	 * For inboxes whose header sits in a clipped or stacked container (the organisation workspace).
	 * Stacked above the workspace's floating phone button (z-index 9999).
	 */
	floating?: boolean
}): JSX.Element {
	const [open, setOpen] = useState(false)
	const wrapRef = useRef<HTMLDivElement>(null)
	const panelRef = useRef<HTMLDivElement>(null)
	const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null)
	useIsoLayoutEffect(() => {
		if (!open || !floating) return
		const place = () => {
			const r = wrapRef.current?.getBoundingClientRect()
			if (!r) return
			// Right edge under the button's right edge, but always fully on screen (12px margin).
			const width = Math.min(320, window.innerWidth - 24)
			const left = Math.min(Math.max(12, Math.round(r.right - width)), Math.max(12, window.innerWidth - width - 12))
			setPos({ top: Math.round(r.bottom + 6), left, width })
		}
		place()
		window.addEventListener("resize", place)
		window.addEventListener("scroll", place, true)
		return () => {
			window.removeEventListener("resize", place)
			window.removeEventListener("scroll", place, true)
		}
	}, [open, floating])
	// Close on a tap outside, also where a parent (backdrop-filter, transform) would trap the fixed backdrop.
	useEffect(() => {
		if (!open) return
		const onDown = (e: MouseEvent | TouchEvent) => {
			const t = e.target as Node
			if (wrapRef.current?.contains(t) || panelRef.current?.contains(t)) return
			setOpen(false)
		}
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
		document.addEventListener("mousedown", onDown)
		document.addEventListener("touchstart", onDown)
		document.addEventListener("keydown", onKey)
		return () => {
			document.removeEventListener("mousedown", onDown)
			document.removeEventListener("touchstart", onDown)
			document.removeEventListener("keydown", onKey)
		}
	}, [open])
	const showAuto = isOrg && auto.status !== "hidden"
	const showRequests = isOrg && !!onRequests && requests.status !== "hidden"
	const title = showRequests ? "Inbox settings" : channel === "native" ? "AI in Messages" : `AI in ${channel === "email" ? "Email" : channelLabel(channel)}`
	const autoSwitch = auto.control === "switch"
	const anyOn = suggestOn || (showAuto && auto.enabled && (autoSwitch ? auto.on : auto.control === "per_conversation"))
	const wrapPanel = (node: JSX.Element) => (floating ? createPortal(node, document.body) : node)
	return (
		<div className={styles.menuWrap} ref={wrapRef}>
			<button
				type="button"
				className={`${styles.aiBtn} ${anyOn ? styles.aiBtnOn : ""}`}
				onClick={() => setOpen(!open)}
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-label={`AI settings${anyOn ? " (on)" : " (off)"}`}
				title="AI settings"
			>
				<Spark size={16} />
				<span className={styles.aiBtnText}>AI</span>
				{anyOn && <i className={styles.aiDot} aria-hidden="true" />}
			</button>
			{open && (floating ? !!pos && typeof document !== "undefined" : true) &&
				wrapPanel(
					<>
					<div className={styles.backdrop} style={floating ? { zIndex: 10000 } : undefined} onClick={() => setOpen(false)} />
					<div
						ref={panelRef}
						className={styles.aiPanel}
						role="dialog"
						aria-label={title}
						style={floating && pos ? { position: "fixed", top: pos.top, left: pos.left, right: "auto", width: pos.width, zIndex: 10001, maxHeight: `calc(100vh - ${pos.top + 12}px)`, overflowY: "auto" } : undefined}
					>
						<div className={styles.aiPanelHead}>
							<span className={styles.aiPanelTitle}>
								<Spark size={15} /> {title}
							</span>
							<button type="button" className={styles.iconBtnSm} onClick={() => setOpen(false)} aria-label="Close">
								<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
									<path d="M6 6l12 12M18 6L6 18" />
								</svg>
							</button>
						</div>
						{showAuto && (
							<div className={styles.aiRow}>
								<div className={styles.aiRowText}>
									<span className={styles.aiRowTitle}>AI auto-reply</span>
									<span className={styles.aiRowSub}>
										{autoReplyLine(orgName, channel, auto)}
										{auto.status === "ready" && auto.enabled && auto.control === "per_conversation" && channel === "whatsapp"
											? " Turn it on or off with AI On/Off in the WhatsApp chat list."
											: ""}
									</span>
								</div>
								{autoSwitch && <Switch on={auto.on} onChange={onAuto} label="AI auto-reply" disabled={auto.status !== "ready" || auto.saving} />}
							</div>
						)}
						{showAuto && auto.error && <div className={styles.aiError}>{auto.error}</div>}
						{showRequests && (
							<div className={styles.aiRow}>
								<div className={styles.aiRowText}>
									<span className={styles.aiRowTitle}>Taking requests</span>
									<span className={styles.aiRowSub}>{requests.status === "loading" ? "Checking…" : requestsLine(orgName, requests.on)}</span>
								</div>
								<Switch on={requests.on} onChange={(v) => onRequests && onRequests(v)} label="Taking requests" disabled={requests.status !== "ready" || requests.saving} />
							</div>
						)}
						{showRequests && requests.error && <div className={styles.aiError}>{requests.error}</div>}
						<div className={styles.aiRow}>
							<div className={styles.aiRowText}>
								<span className={styles.aiRowTitle}>Suggested replies</span>
								<span className={styles.aiRowSub}>Reply ideas above the message box. Nothing is sent until you tap Send.</span>
							</div>
							<Switch on={suggestOn} onChange={onSuggest} label="Suggested replies" />
						</div>
						<div className={styles.aiFoot}>{aiFootLine(orgName, channel, showAuto)}</div>
					</div>
					</>,
				)}
		</div>
	)
}
