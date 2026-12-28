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
import { useCallback, useEffect, useRef, useState } from "react"
import axios from "axios"
import styles from "./Inbox.module.scss"
import {
	AutoReplyState,
	HIDDEN,
	REQUESTS_HIDDEN,
	RequestsState,
	accountKey,
	autoReplyOn,
	hideOnStatus,
	readSuggestPref,
	requestsFromServer,
	requestsLine,
	stateFromServer,
	writeSuggestPref,
} from "./aiSettings"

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

/** State of the organisation's AI auto-reply switch, with an optimistic toggle that rolls back on error. */
export function useAutoReply(orgId: string | null) {
	const [state, setState] = useState<AutoReplyState>(() => (orgId && cache.get(orgId)) || (orgId ? { ...HIDDEN, status: "loading" } : HIDDEN))
	const current = useRef(orgId)
	current.current = orgId

	const put = useCallback((id: string, next: AutoReplyState) => {
		if (next.status === "ready" && !next.saving) cache.set(id, { ...next, error: "" })
		if (current.current === id) setState(next)
	}, [])

	useEffect(() => {
		if (!orgId) return setState(HIDDEN)
		const cached = cache.get(orgId)
		setState(cached || { ...HIDDEN, status: "loading" })
		let live = true
		axios
			.get(`/organization/ai-config/auto-reply`, { params: { orgId } })
			.then((r) => live && put(orgId, stateFromServer(r?.data)))
			.catch((e) => {
				if (!live) return
				// Not the owner/team, or a server without the switch: no switch, no error.
				if (hideOnStatus(e?.response?.status) || !cached) put(orgId, HIDDEN)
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
			put(id, { ...state, on: next && state.enabled, saving: true, error: "" })
			try {
				// The same write ExpertHub's switch makes: only the native channel flag changes.
				const r = await axios.put(`/organization/ai-config`, { orgId: id, channels: { native: next } })
				const cfg = r?.data?.aiAssistant || r?.data
				const on = cfg && typeof cfg === "object" ? autoReplyOn(cfg) : next && before.enabled
				put(id, { ...before, on, enabled: cfg?.enabled !== false, saving: false, error: "" })
			} catch (e: any) {
				put(id, { ...before, saving: false, error: hideOnStatus(e?.response?.status) ? "Only the organisation's owner and team can change this." : "Couldn't change it. Check your connection and try again." })
			}
		},
		[state, put],
	)

	return { state, toggle }
}

/** Suggested replies on/off for this account (personal and each organisation separately). Default on. */
export function useSuggestPref(isOrg: boolean, id: string) {
	const key = accountKey(isOrg, id)
	const [on, setOn] = useState(true)
	useEffect(() => setOn(readSuggestPref(key)), [key])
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
}: {
	orgName: string
	isOrg: boolean
	auto: AutoReplyState
	onAuto: (v: boolean) => void
	suggestOn: boolean
	onSuggest: (v: boolean) => void
	requests?: RequestsState
	onRequests?: (v: boolean) => void
}): JSX.Element {
	const [open, setOpen] = useState(false)
	const showAuto = isOrg && auto.status !== "hidden"
	const showRequests = isOrg && !!onRequests && requests.status !== "hidden"
	const title = showRequests ? "Inbox settings" : "AI in Messages"
	const anyOn = suggestOn || (showAuto && auto.on)
	return (
		<div className={styles.menuWrap}>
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
			{open && (
				<>
					<div className={styles.backdrop} onClick={() => setOpen(false)} />
					<div className={styles.aiPanel} role="dialog" aria-label={title}>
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
										{auto.status === "loading"
											? "Checking…"
											: !auto.enabled
												? `AI is switched off for ${orgName} in its AI settings, so nothing is sent automatically.`
												: auto.on
													? `On: AI answers new messages to ${orgName} straight away, as ${orgName}.`
													: "Off: only your team replies."}
									</span>
								</div>
								<Switch on={auto.on} onChange={onAuto} label="AI auto-reply" disabled={auto.status !== "ready" || auto.saving} />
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
						<div className={styles.aiFoot}>
							{showAuto
								? `Auto-reply covers every conversation of ${orgName} except Find NGO/Lawyer requests (the same switch as on ExpertHub). Suggested replies are saved for this account on this device.`
								: "Saved for this account on this device."}
						</div>
					</div>
				</>
			)}
		</div>
	)
}
