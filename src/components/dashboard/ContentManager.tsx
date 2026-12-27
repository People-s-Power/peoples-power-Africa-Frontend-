import React, { useState } from "react"
import CampaignTable from "components/campaign-comp/CampaignTable"

export type ContentOption = { key: string; label: string; items: any[] }

/** "Manage content": search + type filter over the existing CampaignTable (promote / edit / delete / share). */
const ContentManager = ({ options, loading }: { options: ContentOption[]; loading?: boolean }): JSX.Element => {
	const [type, setType] = useState(options[0]?.key || "all")
	const [search, setSearch] = useState("")
	const list = (options.find((o) => o.key === type) || options[0])?.items || []
	const needle = search.trim().toLowerCase()
	const shown = needle
		? list.filter((c: any) =>
				[c?.title, c?.name, c?.caption, c?.body, c?.description].some((t) => String(t || "").toLowerCase().includes(needle))
		  )
		: list

	return (
		<section className="rounded-2xl border border-gray-200 bg-white">
			<div className="flex flex-col gap-2 border-b border-gray-100 p-4 md:flex-row md:items-center md:justify-between md:px-5">
				<h2 className="mb-0 text-lg font-bold text-[#00401C]">Manage content</h2>
				<div className="flex gap-2">
					<input
						type="search"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm md:w-64"
						placeholder="Search content"
						aria-label="Search content"
					/>
					<select
						value={type}
						onChange={(e) => setType(e.target.value)}
						className="w-32 rounded-lg border border-gray-300 px-2 py-2 text-sm md:w-40"
						aria-label="Content type"
					>
						{options.map((o) => (
							<option key={o.key} value={o.key}>
								{o.label}
							</option>
						))}
					</select>
				</div>
			</div>
			{loading ? (
				<p className="mb-0 p-6 text-center text-sm text-gray-500">Loading…</p>
			) : shown.length === 0 ? (
				<p className="mb-0 p-6 text-center text-sm text-gray-500">{needle ? "Nothing matches your search." : "No content here yet."}</p>
			) : (
				<div className="overflow-x-auto py-2">
					<CampaignTable campaigns={shown} />
				</div>
			)}
		</section>
	)
}

export default ContentManager
