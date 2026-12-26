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
export const RECORDED_RULE = "Your stream is recorded, and the replay is shown on People Power after it ends. You can remove your replay. Moderators may end a stream or remove a replay at any time."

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

export function LiveBadge(): JSX.Element {
	return (
		<span className="inline-flex items-center gap-1 rounded bg-red-600 px-2 py-0.5 text-xs font-bold uppercase text-white">
			<span className="inline-block h-2 w-2 rounded-full bg-white" aria-hidden="true" />
			Live
		</span>
	)
}
