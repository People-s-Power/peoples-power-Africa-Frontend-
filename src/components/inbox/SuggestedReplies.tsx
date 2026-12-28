/* eslint-disable react/react-in-jsx-scope */
/**
 * "Suggested replies" chips shown directly above the inbox composer when the latest message in the open
 * conversation is an enquiry from the other person. Tapping a chip puts its text INTO the composer for editing;
 * nothing is ever sent automatically. Suggestions come from /api/petition-assistant (mode "inbox-suggest"),
 * cached per conversation + last message id, debounced, and hidden quietly on any failure.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { useAssistantStatus } from "components/petition-assistant/useAssistantStatus"
import styles from "./Inbox.module.scss"

type Line = { role: "mine" | "theirs"; text: string }
export type SuggestAccount = { type: "member" | "organisation"; name?: string; category?: string }

const cache = new Map<string, string[]>()
const failed = new Set<string>()
// One request per conversation + last message, even when an inbox renders the same thread twice (phone + desktop).
const inflight = new Map<string, Promise<string[] | null>>()

export function useSuggestedReplies(opts: {
	cacheKey: string | null
	lines: Line[]
	account: SuggestAccount
	profile?: { country?: string; city?: string }
	/** Inbox channel (whatsapp, sms, email…); the server words the replies for it. Default: People Power Messages. */
	channel?: string
	debounceMs?: number
}) {
	const status = useAssistantStatus()
	const { cacheKey, debounceMs = 500 } = opts
	const [items, setItems] = useState<string[]>(() => (cacheKey && cache.get(cacheKey)) || [])
	const [loading, setLoading] = useState(false)
	const [dismissed, setDismissed] = useState<string | null>(null)
	const latest = useRef(opts)
	latest.current = opts
	const abort = useRef<AbortController | null>(null)

	const load = useCallback(
		async (key: string, force = false) => {
			if (!force && cache.has(key)) {
				setItems(cache.get(key) || [])
				return
			}
			if (!force && failed.has(key)) return setItems([])
			const pending = !force && inflight.get(key)
			if (pending) {
				setLoading(true)
				setItems([])
				const list = await pending.catch(() => null)
				if (latest.current.cacheKey !== key) return
				setLoading(false)
				setItems(list || cache.get(key) || [])
				return
			}
			abort.current?.abort()
			const ctrl = new AbortController()
			abort.current = ctrl
			setLoading(true)
			setItems([])
			const { lines, account, profile, channel } = latest.current
			const place = (v?: string) => (typeof v === "string" && /[A-Za-z\u00C0-\u024F]/.test(v) ? v.trim().slice(0, 60) : "")
			const req = (async (): Promise<string[] | null> => {
				const r = await fetch("/api/petition-assistant", {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						mode: "inbox-suggest",
						messages: lines.slice(-10),
						account,
						profile: { country: place(profile?.country), city: place(profile?.city) },
						...(channel && channel !== "native" ? { channel } : {}),
					}),
					signal: ctrl.signal,
				})
				const data = await r.json().catch(() => null)
				const list = Array.isArray(data?.suggestions) ? data.suggestions.filter((s: any) => typeof s === "string" && s.trim()).slice(0, 3) : []
				if (!r.ok || !list.length) {
					failed.add(key)
					return null
				}
				cache.set(key, list)
				failed.delete(key)
				return list
			})()
			inflight.set(key, req)
			req.catch(() => null).then(() => {
				if (inflight.get(key) === req) inflight.delete(key)
			})
			try {
				const list = await req
				if (abort.current !== ctrl) return
				setItems(list || [])
			} catch (e: any) {
				if (e?.name !== "AbortError") failed.add(key)
			} finally {
				if (abort.current === ctrl) {
					abort.current = null
					setLoading(false)
				}
			}
		},
		[],
	)

	useEffect(() => {
		abort.current?.abort()
		setLoading(false)
		if (!cacheKey || !status.enabled) return setItems([])
		if (cache.has(cacheKey)) return setItems(cache.get(cacheKey) || [])
		setItems([])
		const t = setTimeout(() => load(cacheKey), debounceMs)
		return () => clearTimeout(t)
	}, [cacheKey, status.enabled, debounceMs, load])

	useEffect(() => () => abort.current?.abort(), [])

	const visible = !!cacheKey && status.enabled && dismissed !== cacheKey && (loading || items.length > 0)
	return {
		visible,
		loading,
		items,
		refresh: () => cacheKey && load(cacheKey, true),
		dismiss: () => setDismissed(cacheKey),
	}
}

const Spark = () => (
	<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
		<path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9L12 2z" />
		<path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
	</svg>
)

export default function SuggestedReplies({
	state,
	onPick,
}: {
	state: ReturnType<typeof useSuggestedReplies>
	onPick: (text: string) => void
}): JSX.Element | null {
	if (!state.visible) return null
	return (
		<div className={styles.suggest} role="region" aria-label="Suggested replies">
			<div className={styles.suggestHead}>
				<span className={styles.suggestLabel}>
					<Spark /> Suggested replies
				</span>
				<span className={styles.suggestTools}>
					<button type="button" className={styles.iconBtnSm} onClick={state.refresh} disabled={state.loading} aria-label="New suggestions" title="New suggestions">
						<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={state.loading ? "animate-spin" : ""}>
							<path d="M21 12a9 9 0 1 1-2.64-6.36" />
							<path d="M21 3v6h-6" />
						</svg>
					</button>
					<button type="button" className={styles.iconBtnSm} onClick={state.dismiss} aria-label="Hide suggestions" title="Hide suggestions">
						<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
							<path d="M6 6l12 12M18 6L6 18" />
						</svg>
					</button>
				</span>
			</div>
			<div className={styles.chips}>
				{state.loading && !state.items.length
					? [0, 1, 2].map((i) => <span key={i} className={`${styles.chip} ${styles.chipSkeleton}`} aria-hidden="true" />)
					: state.items.map((s, i) => (
							<button key={i} type="button" className={styles.chip} onClick={() => onPick(s)} title="Put this reply in the box to edit">
								<span className={styles.chipText}>{s}</span>
							</button>
						))}
			</div>
			<div className={styles.suggestNote}>AI suggestions can be wrong. Tap one to edit it before sending.</div>
		</div>
	)
}
