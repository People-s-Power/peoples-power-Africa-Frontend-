import React from "react"
import { formatCount } from "./dashboardUtils"

export type Stat = { label: string; value: number | null; icon: string; highlight?: boolean; hint?: string }

/** Summary numbers. Two per row on phones, up to six on wide screens. Stats without data are left out. */
const StatCards = ({ stats, loading }: { stats: Stat[]; loading?: boolean }): JSX.Element => {
	const shown = stats.filter((s) => s.value !== null)
	return (
		<section
			aria-label="Summary"
			className={`grid grid-cols-2 gap-3 ${shown.length > 6 ? "md:grid-cols-4" : "md:grid-cols-3 lg:grid-cols-6"}`}
		>
			{shown.map((s) => (
				<div
					key={s.label}
					className={`rounded-xl border p-3 md:p-4 ${
						s.highlight ? "border-[#18C73E] bg-[#ebffeb]" : "border-gray-200 bg-white"
					}`}
				>
					<div className="flex items-center justify-between gap-2">
						<p className="mb-0 text-xs font-medium text-gray-600 md:text-sm">{s.label}</p>
						<span
							className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs ${
								s.highlight ? "bg-[#18C73E] text-white" : "bg-[#0B6E4F]/10 text-[#0B6E4F]"
							}`}
						>
							<i className={s.icon} aria-hidden="true"></i>
						</span>
					</div>
					<p className="mb-0 mt-2 text-2xl font-bold text-[#00401C] md:text-3xl">
						{loading ? <span className="inline-block h-7 w-10 animate-pulse rounded bg-gray-200 align-middle" /> : formatCount(s.value || 0)}
					</p>
					{s.hint ? <p className="mb-0 mt-0.5 text-xs text-gray-500">{s.hint}</p> : null}
				</div>
			))}
		</section>
	)
}

export default StatCards
