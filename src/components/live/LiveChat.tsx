/**
 * Live comments, replies and reactions for a stream (watch page and host studio). Browser-only.
 *
 * Connects to the backend's socket.io namespace /live (people-powApi-v5 src/live/live-chat.gateway.ts) with its
 * own connection. Watching does not need an account: signed-out viewers can read comments and see reaction counts.
 * Signing in (the __ed_KEY token is sent at connect time) allows commenting, replying and reacting.
 * Comments are kept by the backend in memory only while the stream is live; they are not saved after it ends.
 */
import Link from "next/link"
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { io, Socket } from "socket.io-client"
import { SERVER_URL } from "utils/constants"
import {
	chatErrorMessage,
	COMMENT_MAX,
	EMOJI_GRID,
	emptyCounts,
	LiveComment,
	REACTION_EMOJI,
	ReactionCounts,
	ReactionKey,
	REACTIONS,
	shortCount,
	threads,
} from "utils/live/chatShared"
import { signInToken } from "./useLiveStatus"

type Me = { id: string; name: string }
type Float = { id: number; emoji: string; left: number; delay: number }
type ConnState = "connecting" | "ready" | "unavailable"

const MAX_FLOATS = 24

export type LiveChat = {
	state: ConnState
	me: Me | null
	isHost: boolean
	hostUserId: string | null
	comments: LiveComment[]
	counts: ReactionCounts
	floats: Float[]
	send: (text: string, parentId?: string | null) => Promise<string | null>
	react: (key: ReactionKey) => void
	remove: (id: string) => Promise<string | null>
}

export function useLiveChat(channel: string, hostProof?: string): LiveChat {
	const sockRef = useRef<Socket | null>(null)
	const floatId = useRef(0)
	const [state, setState] = useState<ConnState>("connecting")
	const [me, setMe] = useState<Me | null>(null)
	const [isHost, setIsHost] = useState(false)
	const [hostUserId, setHostUserId] = useState<string | null>(null)
	const [comments, setComments] = useState<LiveComment[]>([])
	const [counts, setCounts] = useState<ReactionCounts>(emptyCounts)
	const [floats, setFloats] = useState<Float[]>([])

	const addFloats = useCallback((burst: Record<string, number>) => {
		const items: Float[] = []
		for (const [key, n] of Object.entries(burst || {})) {
			const emoji = REACTION_EMOJI[key]
			if (!emoji) continue
			for (let i = 0; i < Math.min(Number(n) || 0, 8); i++) {
				items.push({ id: ++floatId.current, emoji, left: 10 + Math.random() * 80, delay: Math.random() * 0.4 })
			}
		}
		if (!items.length) return
		setFloats((f) => [...f, ...items].slice(-MAX_FLOATS))
		const ids = new Set(items.map((x) => x.id))
		setTimeout(() => setFloats((f) => f.filter((x) => !ids.has(x.id))), 3000)
	}, [])

	useEffect(() => {
		if (!channel) return
		const s = io(`${SERVER_URL}/live`, {
			forceNew: true,
			reconnectionDelayMax: 10000,
			auth: (cb: (data: object) => void) => cb({ token: signInToken() }),
		})
		sockRef.current = s
		let failures = 0
		s.on("connect", () => {
			failures = 0
			s.emit("live:join", { channel, hostProof }, (res: any) => {
				if (!res?.ok) return setState("unavailable")
				setComments(Array.isArray(res.comments) ? res.comments : [])
				setCounts({ ...emptyCounts(), ...(res.counts || {}) })
				setMe(res.me || null)
				setIsHost(res.isHost === true)
				setHostUserId(res.hostUserId || null)
				setState("ready")
			})
		})
		s.on("connect_error", () => {
			failures += 1
			if (failures >= 2) setState("unavailable")
		})
		s.on("live:comment", (c: LiveComment & { channel: string }) => {
			if (c?.channel !== channel) return
			setComments((list) => (list.some((x) => x.id === c.id) ? list : [...list, c].slice(-300)))
		})
		s.on("live:deleted", (d: { channel: string; ids: string[] }) => {
			if (d?.channel !== channel || !Array.isArray(d.ids)) return
			const gone = new Set(d.ids)
			setComments((list) => list.filter((x) => !gone.has(x.id)))
		})
		s.on("live:reactions", (d: { channel: string; counts: ReactionCounts; burst: Record<string, number> }) => {
			if (d?.channel !== channel) return
			setCounts({ ...emptyCounts(), ...(d.counts || {}) })
			addFloats(d.burst)
		})
		s.on("live:host", (d: { channel: string; hostUserId: string }) => {
			if (d?.channel === channel) setHostUserId(d.hostUserId)
		})
		return () => {
			s.emit("live:leave", { channel })
			s.close()
			sockRef.current = null
		}
	}, [channel, hostProof, addFloats])

	const call = useCallback(
		(event: string, body: object): Promise<any> =>
			new Promise((resolve) => {
				const s = sockRef.current
				if (!s?.connected) return resolve({ ok: false, error: "offline" })
				s.timeout(8000).emit(event, { channel, ...body }, (err: any, res: any) => resolve(err ? { ok: false, error: "offline" } : res))
			}),
		[channel],
	)

	const send = useCallback(
		async (text: string, parentId?: string | null) => {
			const res = await call("live:comment", { text, parentId: parentId || undefined })
			return res?.ok ? null : chatErrorMessage(res?.error)
		},
		[call],
	)
	const react = useCallback((key: ReactionKey) => void call("live:react", { type: key }), [call])
	const remove = useCallback(
		async (id: string) => {
			const res = await call("live:delete", { id })
			return res?.ok ? null : chatErrorMessage(res?.error)
		},
		[call],
	)

	return { state, me, isHost, hostUserId, comments, counts, floats, send, react, remove }
}

/** Emoji that float up over the video whenever anyone reacts. Place inside a `relative` container. */
export function ReactionFloats({ floats }: { floats: Float[] }): JSX.Element {
	return (
		<div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
			<style>{`@keyframes ppLiveFloat{0%{transform:translateY(0) scale(.6);opacity:0}15%{opacity:1}100%{transform:translateY(-260px) scale(1.3);opacity:0}}`}</style>
			{floats.map((f) => (
				<span
					key={f.id}
					className="absolute bottom-2 text-3xl"
					style={{ left: `${f.left}%`, animation: `ppLiveFloat 2.6s ease-out ${f.delay}s forwards`, opacity: 0 }}
				>
					{f.emoji}
				</span>
			))}
		</div>
	)
}

/** onLogin: watch page only. Signed-out viewers can tap a reaction to open the log-in pop-up. */
export function ReactionBar({ chat, compact, onLogin }: { chat: LiveChat; compact?: boolean; onLogin?: () => void }): JSX.Element {
	const canReact = !!chat.me && chat.state === "ready"
	const loginOnTap = !canReact && chat.state === "ready" && !!onLogin
	return (
		<div className={`flex flex-wrap gap-1 ${compact ? "" : "mb-2"}`}>
			{REACTIONS.map((r) => {
				const c = chat.counts[r.key]
				return (
					<button
						key={r.key}
						type="button"
						disabled={!canReact && !loginOnTap}
						onClick={() => (canReact ? chat.react(r.key) : onLogin?.())}
						title={`${r.label}: ${c.people} ${c.people === 1 ? "person" : "people"}`}
						aria-label={`${r.label}, ${c.people} ${c.people === 1 ? "person" : "people"}`}
						className="flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-1 text-sm text-gray-800 enabled:hover:bg-gray-50 enabled:active:scale-95 disabled:cursor-default"
					>
						<span className="text-base leading-none">{r.emoji}</span>
						<span className="text-xs">{shortCount(c.people)}</span>
					</button>
				)
			})}
		</div>
	)
}

function Avatar({ name, src }: { name: string; src: string }) {
	if (src) {
		return <img src={src} alt="" className="h-7 w-7 flex-none rounded-full object-cover" />
	}
	return <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-gray-200 text-xs font-bold text-gray-700">{(name || "?").slice(0, 1).toUpperCase()}</span>
}

function CommentRow({
	c,
	chat,
	onReply,
	reply,
}: {
	c: LiveComment
	chat: LiveChat
	onReply?: () => void
	reply?: boolean
}) {
	const [err, setErr] = useState("")
	const canDelete = !!chat.me && (chat.me.id === c.author.id || chat.isHost)
	const fromHost = !!chat.hostUserId && c.author.id === chat.hostUserId
	return (
		<div className={`flex gap-2 ${reply ? "ml-9 mt-2" : ""}`}>
			<Avatar name={c.author.name} src={c.author.avatar} />
			<div className="min-w-0 flex-1">
				<p className="break-words text-sm text-gray-900">
					<span className="mr-1 font-bold">{c.author.name}</span>
					{fromHost && <span className="mr-1 rounded bg-red-600 px-1 text-[10px] font-bold uppercase text-white">Host</span>}
					<span className="whitespace-pre-wrap">{c.text}</span>
				</p>
				<div className="flex gap-3 text-xs text-gray-500">
					<span>{new Date(c.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
					{onReply && chat.me && (
						<button type="button" className="font-semibold text-gray-600 hover:underline" onClick={onReply}>
							Reply
						</button>
					)}
					{canDelete && (
						<button
							type="button"
							className="text-gray-600 hover:underline"
							onClick={async () => {
								if (!window.confirm("Delete this comment?")) return
								setErr((await chat.remove(c.id)) || "")
							}}
						>
							Delete
						</button>
					)}
				</div>
				{err && <p className="text-xs text-red-600">{err}</p>}
			</div>
		</div>
	)
}

function CommentBox({ chat, replyTo, onDone }: { chat: LiveChat; replyTo: LiveComment | null; onDone: () => void }) {
	const [text, setText] = useState("")
	const [picker, setPicker] = useState(false)
	const [err, setErr] = useState("")
	const [busy, setBusy] = useState(false)
	const inputRef = useRef<HTMLInputElement>(null)

	useEffect(() => {
		if (replyTo) inputRef.current?.focus()
	}, [replyTo])

	const insert = (emoji: string) => {
		const el = inputRef.current
		const start = el?.selectionStart ?? text.length
		const end = el?.selectionEnd ?? text.length
		const next = (text.slice(0, start) + emoji + text.slice(end)).slice(0, COMMENT_MAX * 2)
		setText(next)
		requestAnimationFrame(() => {
			el?.focus()
			el?.setSelectionRange(start + emoji.length, start + emoji.length)
		})
	}

	const submit = async () => {
		const t = text.trim()
		if (!t || busy) return
		if (Array.from(t).length > COMMENT_MAX) return setErr(chatErrorMessage("invalid_text"))
		setBusy(true)
		const e = await chat.send(t, replyTo?.id)
		setBusy(false)
		if (e) return setErr(e)
		setErr("")
		setText("")
		setPicker(false)
		onDone()
	}

	const length = Array.from(text).length
	return (
		<form
			className="relative border-t border-gray-200 pt-2"
			onSubmit={(e) => {
				e.preventDefault()
				submit()
			}}
		>
			{replyTo && (
				<p className="mb-1 flex items-center justify-between text-xs text-gray-600">
					<span className="truncate">Replying to {replyTo.author.name}</span>
					<button type="button" className="ml-2 font-semibold" onClick={onDone} aria-label="Cancel reply">
						Cancel
					</button>
				</p>
			)}
			{picker && (
				<div className="absolute bottom-full left-0 z-10 mb-1 grid grid-cols-8 gap-1 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
					{EMOJI_GRID.map((e) => (
						<button key={e} type="button" className="rounded p-1 text-xl hover:bg-gray-100" onClick={() => insert(e)} aria-label={`Add ${e}`}>
							{e}
						</button>
					))}
				</div>
			)}
			<div className="flex items-center gap-1">
				<button
					type="button"
					className="rounded-full px-2 py-1 text-xl hover:bg-gray-100"
					onClick={() => setPicker((p) => !p)}
					aria-label="Add an emoji"
					aria-expanded={picker}
				>
					😊
				</button>
				<input
					ref={inputRef}
					className="min-w-0 flex-1 rounded-full border border-gray-300 px-3 py-2 text-sm"
					value={text}
					onChange={(e) => {
						setText(e.target.value)
						if (err) setErr("")
					}}
					placeholder={replyTo ? "Write a reply..." : "Write a comment..."}
					aria-label={replyTo ? "Write a reply" : "Write a comment"}
					maxLength={COMMENT_MAX * 2}
				/>
				<button
					type="submit"
					disabled={!text.trim() || busy || length > COMMENT_MAX}
					className="rounded-full bg-gray-900 px-3 py-2 text-sm font-bold text-white disabled:opacity-40"
				>
					Send
				</button>
			</div>
			{length > COMMENT_MAX - 50 && (
				<p className={`mt-1 text-xs ${length > COMMENT_MAX ? "text-red-600" : "text-gray-500"}`}>
					{length}/{COMMENT_MAX}
				</p>
			)}
			{err && <p className="mt-1 text-xs text-red-600">{err}</p>}
		</form>
	)
}

/** The comments list, reply threads, comment box and reactions. */
export function LiveChatBody({ chat, loginHref, onLogin }: { chat: LiveChat; loginHref: string; onLogin?: () => void }): JSX.Element {
	const listRef = useRef<HTMLDivElement>(null)
	const [replyTo, setReplyTo] = useState<LiveComment | null>(null)
	const grouped = useMemo(() => threads(chat.comments), [chat.comments])
	const stick = useRef(true)

	useEffect(() => {
		const el = listRef.current
		if (el && stick.current) el.scrollTop = el.scrollHeight
	}, [chat.comments])

	useEffect(() => {
		if (replyTo && !chat.comments.some((c) => c.id === replyTo.id)) setReplyTo(null)
	}, [chat.comments, replyTo])

	return (
		<div className="flex flex-col">
			<ReactionBar chat={chat} onLogin={onLogin} />
			<div
				ref={listRef}
				// Starts small and grows as comments arrive, up to a cap; then it scrolls.
				className="max-h-[40vh] space-y-3 overflow-y-auto pb-2 pr-1 md:max-h-[20rem]"
				onScroll={(e) => {
					const el = e.currentTarget
					stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
				}}
				aria-live="polite"
			>
				{chat.state === "connecting" && <p className="text-sm text-gray-500">Loading comments...</p>}
				{chat.state === "unavailable" && <p className="text-sm text-gray-500">Comments are not available right now.</p>}
				{chat.state === "ready" && grouped.length === 0 && <p className="text-sm text-gray-500">No comments yet. Say hello!</p>}
				{grouped.map(({ comment, replies }) => (
					<div key={comment.id}>
						<CommentRow c={comment} chat={chat} onReply={() => setReplyTo(comment)} />
						{replies.map((r) => (
							<CommentRow key={r.id} c={r} chat={chat} reply onReply={() => setReplyTo(comment)} />
						))}
					</div>
				))}
			</div>
			{chat.state === "ready" && chat.me ? (
				<CommentBox chat={chat} replyTo={replyTo} onDone={() => setReplyTo(null)} />
			) : chat.state === "ready" && onLogin ? (
				// Watch page: looks like the comment box; tapping it opens the log-in pop-up over the video.
				<div className="border-t border-gray-200 pt-2">
					<button
						type="button"
						onClick={onLogin}
						className="w-full rounded-full border border-gray-300 bg-white px-4 py-2 text-left text-sm text-gray-600 hover:border-[#18C73E]"
						data-testid="chat-login"
					>
						Log in to comment and react
					</button>
				</div>
			) : chat.state === "ready" ? (
				<p className="border-t border-gray-200 pt-2 text-sm">
					<Link href={loginHref}>
						<a className="font-bold">Log in to comment and react</a>
					</Link>
				</p>
			) : null}
			<p className="mt-1 text-[11px] text-gray-500">Comments are not saved after the stream ends.</p>
		</div>
	)
}

/** Side panel for desktop (shown from the md breakpoint up). */
export function LiveChatSidePanel({ chat, loginHref, onLogin }: { chat: LiveChat; loginHref: string; onLogin?: () => void }): JSX.Element {
	return (
		<div className="hidden flex-col rounded-lg border border-gray-200 bg-white p-3 md:flex">
			<h2 className="mb-2 text-base font-bold">Live comments</h2>
			<div>
				<LiveChatBody chat={chat} loginHref={loginHref} onLogin={onLogin} />
			</div>
		</div>
	)
}

/** Phones (below md): the reactions bar and the live comments shown open under the video (can be hidden). */
export function LiveChatMobile({ chat, loginHref, onLogin }: { chat: LiveChat; loginHref: string; onLogin?: () => void }): JSX.Element {
	const [open, setOpen] = useState(true)
	const count = chat.comments.length
	return (
		<div className="mt-2 md:hidden">
			<div className="flex flex-wrap items-center gap-2">
				<ReactionBar chat={chat} compact onLogin={onLogin} />
			</div>
			<div className="mt-2 rounded-lg border border-gray-200 bg-white p-3">
				<div className="mb-2 flex items-center justify-between">
					<h2 className="text-base font-bold">💬 Live comments{count ? ` (${count})` : ""}</h2>
					<button
						type="button"
						className="rounded-full px-3 py-1 text-sm font-semibold text-gray-600"
						onClick={() => {
							// Signed-out viewer opening the comments: also show the log-in pop-up (watch page only).
							if (!open && onLogin && chat.state === "ready" && !chat.me) onLogin()
							setOpen((o) => !o)
						}}
						aria-expanded={open}
					>
						{open ? "Hide" : "Show"}
					</button>
				</div>
				{open && <LiveChatBody chat={chat} loginHref={loginHref} onLogin={onLogin} />}
			</div>
		</div>
	)
}
