/**
 * "Live chat replay" on /live/replay/[id] (members only): the live comments appear as the video reaches the
 * moment they were written (newest at the bottom, auto-scroll, replies under their parent), with the final
 * reaction counts. useReplayFloats floats the reactions over the video at the moments they happened.
 * The transcript comes from GET /api/live/replay-chat (see utils/live/replayChat.ts).
 */
import React, { useEffect, useMemo, useRef, useState } from "react"
import { REACTION_EMOJI, REACTIONS, shortCount } from "utils/live/chatShared"
import { ChatComment, reactionsBetween, Transcript, visibleThreads } from "utils/live/replayChat"

type Float = { id: number; emoji: string; left: number; delay: number }

/** Floating reactions for the current playback time (only while playing forward; seeking does not replay them). */
export function useReplayFloats(chat: Transcript | null, time: number): Float[] {
	const [floats, setFloats] = useState<Float[]>([])
	const last = useRef(time)
	const seq = useRef(0)
	useEffect(() => {
		const from = last.current
		last.current = time
		// A jump (seek) of more than 3 s: no burst of everything in between.
		if (!chat || time <= from || time - from > 3) return
		const burst = reactionsBetween(chat, from, time)
		const items: Float[] = []
		for (const [k, n] of Object.entries(burst)) {
			const emoji = REACTION_EMOJI[k]
			if (!emoji) continue
			for (let i = 0; i < Math.min(n || 0, 8); i++) items.push({ id: ++seq.current, emoji, left: 10 + Math.random() * 80, delay: Math.random() * 0.6 })
		}
		if (!items.length) return
		setFloats((f) => [...f, ...items].slice(-24))
		const ids = new Set(items.map((x) => x.id))
		const t = setTimeout(() => setFloats((f) => f.filter((x) => !ids.has(x.id))), 3500)
		return () => clearTimeout(t)
	}, [chat, time])
	return floats
}

function Avatar({ name, src }: { name: string; src: string }) {
	if (src) return <img src={src} alt="" className="h-7 w-7 flex-none rounded-full object-cover" />
	return <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-gray-200 text-xs font-bold text-gray-700">{(name || "?").slice(0, 1).toUpperCase()}</span>
}

const stamp = (t: number) => {
	const s = Math.floor(t)
	const h = Math.floor(s / 3600)
	const m = Math.floor((s % 3600) / 60)
	const r = String(s % 60).padStart(2, "0")
	return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`
}

function Row({ c, reply }: { c: ChatComment; reply?: boolean }) {
	return (
		<div className={`flex gap-2 ${reply ? "ml-9 mt-2" : ""}`} data-testid="replay-chat-comment">
			<Avatar name={c.author.name} src={c.author.avatar} />
			<div className="min-w-0 flex-1">
				<p className="m-0 break-words text-sm text-gray-900">
					<span className="mr-1 font-bold">{c.author.name}</span>
					{c.host && <span className="mr-1 rounded bg-red-600 px-1 text-[10px] font-bold uppercase text-white">Host</span>}
					<span className="whitespace-pre-wrap">{c.text}</span>
				</p>
				<p className="m-0 mt-0.5 text-[11px] text-gray-500">{stamp(c.t)}</p>
			</div>
		</div>
	)
}

/** totalsAt: "bottom" on phones (one reactions row, under the comments, as on the live page); "top" on desktop. */
export default function ReplayChat({ chat, time, onSeek, totalsAt = "top" }: { chat: Transcript; time: number; onSeek?: (t: number) => void; totalsAt?: "top" | "bottom" }): JSX.Element {
	// Half-second steps, so the list is not rebuilt on every timeupdate.
	const step = Math.floor(time * 2) / 2
	const shown = useMemo(() => visibleThreads(chat, step), [chat, step])
	const count = shown.reduce((n, t) => n + 1 + t.replies.length, 0)
	const listRef = useRef<HTMLDivElement>(null)
	const stick = useRef(true)
	useEffect(() => {
		const el = listRef.current
		if (el && stick.current) el.scrollTop = el.scrollHeight
	}, [count])
	const totals = REACTIONS.filter((r) => chat.reactions[r.key]?.people)
	const later = chat.comments.length - count
	const totalsRow =
		totals.length > 0 ? (
				<div className="mb-2 flex flex-wrap gap-1" aria-label="Reactions during the live stream">
					{totals.map((r) => (
						<span key={r.key} className="flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-1 text-sm text-gray-800" title={`${r.label}: ${chat.reactions[r.key]?.people} people`}>
							<span className="text-base leading-none">{r.emoji}</span>
							<span className="text-xs">{shortCount(chat.reactions[r.key]?.people || 0)}</span>
						</span>
					))}
				</div>
			) : null
	return (
		<div className="rounded-lg border border-gray-200 bg-white p-3" data-testid="replay-chat">
			<div className="mb-2 flex items-baseline justify-between gap-2">
				<h2 className="m-0 text-base font-bold text-gray-900">💬 Live chat replay</h2>
				<span className="text-xs text-gray-500">{chat.comments.length} comments</span>
			</div>
			{totalsAt === "top" && totalsRow}
			<div
				ref={listRef}
				className="max-h-[40vh] space-y-3 overflow-y-auto pb-2 pr-1 md:max-h-[26rem]"
				onScroll={(e) => {
					const el = e.currentTarget
					stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
				}}
				aria-live="polite"
			>
				{chat.comments.length === 0 && <p className="m-0 text-sm text-gray-500">No comments were written during this stream.</p>}
				{chat.comments.length > 0 && count === 0 && <p className="m-0 text-sm text-gray-500">Comments appear here as the video plays.</p>}
				{shown.map(({ comment, replies }) => (
					<div key={comment.id}>
						<Row c={comment} />
						{replies.map((r) => (
							<Row key={r.id} c={r} reply />
						))}
					</div>
				))}
			</div>
			{totalsAt === "bottom" && totalsRow && <div className="mt-2">{totalsRow}</div>}
			{later > 0 && onSeek && <p className="m-0 mt-1 text-[11px] text-gray-500">{later} more later in the video.</p>}
			<p className="m-0 mt-1 text-[11px] text-gray-500">Comments and reactions from the live stream, shown at the moment they were sent.</p>
		</div>
	)
}
