import React from "react"
import { EMERGENCY_NUMBER } from "utils/siteConfig"

/** The notice every host must accept before going live. Keep it short and plain. */
export const LIVE_RULES: string[] = [
	"Do not show people's faces or private details (such as phone numbers, addresses or documents) without their consent.",
	"Do not accuse a named person of being guilty of a crime. Describe what happened.",
	"Do not film children.",
	"Your stream is not recorded or saved. Moderators may end it at any time.",
	`In an emergency, call ${EMERGENCY_NUMBER} first.`,
]

/** Used instead of the "not recorded" rule when replays are on (GET /api/live/status replays: true). */
export const RECORDED_RULE =
	"Your stream is recorded, and the replay (with its comments and reactions) is shown on People Power and posted on your timeline after it ends. You can remove your replay. Moderators may end a stream or remove a replay at any time."

export function liveRules(recorded: boolean): string[] {
	return recorded ? LIVE_RULES.map((r, i) => (i === 3 ? RECORDED_RULE : r)) : LIVE_RULES
}

export function LiveRulesList({ recorded = false }: { recorded?: boolean }): JSX.Element {
	return (
		<ul className="m-0 list-disc space-y-1 pl-5 text-sm text-gray-800">
			{liveRules(recorded).map((r) => (
				<li key={r}>{r}</li>
			))}
		</ul>
	)
}

/**
 * Studio setup: one short line "I agree to the Go Live rules" (checkbox), where "Go Live rules" drops the full
 * list down under the line and folds it up again. Collapsed by default; ticking does not need opening it.
 */
export function LiveRulesAgree({ recorded = false, accepted, onAccept }: { recorded?: boolean; accepted: boolean; onAccept: (v: boolean) => void }): JSX.Element {
	const [open, setOpen] = React.useState(false)
	return (
		<div className="rounded border border-[#8FE3A2] bg-[#EBFFEB] px-3 py-2 text-gray-800" data-testid="rules-agree">
			<div className="flex items-center gap-2 text-sm">
				<input id="pp-rules-ok" type="checkbox" checked={accepted} onChange={(e) => onAccept(e.target.checked)} className="h-4 w-4 flex-none rounded border-gray-400 text-[#18C73E]" />
				<label htmlFor="pp-rules-ok" className="m-0 cursor-pointer text-gray-800">
					I agree to the
				</label>
				<button
					type="button"
					onClick={() => setOpen((o) => !o)}
					aria-expanded={open}
					aria-controls="pp-live-rules"
					className="-ml-1 inline-flex items-center gap-1 bg-transparent p-0 text-sm font-semibold text-[#0B6E4F] underline underline-offset-2"
					data-testid="rules-toggle"
				>
					Go Live rules
					<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform .2s" }}>
						<path d="M6 9l6 6 6-6" />
					</svg>
				</button>
			</div>
			<div id="pp-live-rules" hidden={!open} className="mt-2 border-t border-[#8FE3A2] pt-2">
				<LiveRulesList recorded={recorded} />
			</div>
		</div>
	)
}

export function LiveBadge(): JSX.Element {
	return (
		<span className="inline-flex items-center gap-1 rounded bg-red-600 px-2 py-0.5 text-xs font-bold uppercase text-white">
			<span className="inline-block h-2 w-2 rounded-full bg-white" aria-hidden="true" />
			Live
		</span>
	)
}
