/**
 * End screen of the studio: "Choose your cover picture". The camera frames kept during the stream (in memory
 * only) in a row (scrolls sideways on phones); the current cover is marked; tapping another uploads it as the
 * replay's poster.
 */
import React from "react"
import type { CoverCandidate } from "utils/live/poster"

export default function CoverPicker({
	covers,
	selectedKey,
	busyKey,
	onPick,
}: {
	covers: CoverCandidate[]
	selectedKey: number | null
	busyKey: number | null
	onPick: (c: CoverCandidate) => void
}): JSX.Element {
	return (
		<div className="mt-4" data-testid="cover-picker">
			<p className="m-0 text-sm font-bold text-gray-900">Choose your cover picture</p>
			<p className="m-0 mt-0.5 text-xs text-gray-700">People see it on your replay. Tap a picture to use it.</p>
			<div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-2" role="radiogroup" aria-label="Cover picture">
				{covers.map((c, i) => {
					const selected = c.key === selectedKey
					const busy = c.key === busyKey
					return (
						<button
							key={c.key}
							type="button"
							role="radio"
							aria-checked={selected}
							aria-label={`Picture ${i + 1}${selected ? " (current cover)" : ""}`}
							disabled={busyKey !== null}
							onClick={() => !selected && onPick(c)}
							className={`relative shrink-0 overflow-hidden rounded-md border-2 bg-gray-200 p-0 ${selected ? "border-[#18C73E]" : "border-transparent"} disabled:cursor-wait`}
							style={{ width: 112, height: 63 }}
						>
							<img src={c.image} alt="" className="block h-full w-full object-cover" />
							{selected && (
								<span className="absolute bottom-1 left-1 rounded bg-[#18C73E] px-1.5 py-0.5 text-[10px] font-bold leading-none text-gray-900">Cover</span>
							)}
							{busy && (
								<span className="absolute inset-0 flex items-center justify-center bg-white/70 text-[11px] font-semibold text-gray-900">Saving…</span>
							)}
						</button>
					)
				})}
			</div>
		</div>
	)
}
