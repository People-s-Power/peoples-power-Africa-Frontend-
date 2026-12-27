import React from "react"

export type TabDef = { key: string; label: string; external?: boolean }

/** Section tabs; scroll sideways on narrow phones. */
const DashboardTabs = ({ tabs, active, onChange }: { tabs: TabDef[]; active: string; onChange(key: string): void }): JSX.Element => (
	<nav
		className="-mx-3 mt-4 overflow-x-auto px-3 md:mx-0 md:px-0"
		style={{ scrollbarWidth: "none" }}
		aria-label="Dashboard sections"
	>
		<div className="flex min-w-max gap-1 border-b border-gray-200">
			{tabs.map((t) => (
				<button
					key={t.key}
					type="button"
					onClick={() => onChange(t.key)}
					aria-current={active === t.key ? "page" : undefined}
					className={`-mb-px whitespace-nowrap border-b-2 bg-transparent px-3 py-2.5 text-sm font-semibold transition-colors md:px-4 ${
						active === t.key ? "border-[#18C73E] text-[#0B6E4F]" : "border-transparent text-gray-500 hover:text-[#0B6E4F]"
					}`}
				>
					{t.label}
					{t.external ? <i className="fas fa-external-link-alt ml-1.5 text-[10px]" aria-hidden="true"></i> : null}
				</button>
			))}
		</div>
	</nav>
)

export default DashboardTabs
