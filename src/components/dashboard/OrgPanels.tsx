import Link from "next/link"
import React from "react"
import { formatCount, imageOf, timeAgo, titleOf } from "./dashboardUtils"

/** Organisation activity log (ACTIVITIES). */
export const ActivityLog = ({ activities }: { activities: any[] }): JSX.Element => (
	<section className="rounded-2xl border border-gray-200 bg-white">
		<div className="border-b border-gray-100 px-4 py-3 md:px-5">
			<h2 className="mb-0 text-base font-bold text-[#00401C]">Activity log</h2>
		</div>
		{activities.length === 0 ? (
			<p className="mb-0 px-4 py-6 text-center text-sm text-gray-500 md:px-5">No activity yet.</p>
		) : (
			<ul className="m-0 list-none p-0">
				{activities.slice(0, 8).map((a, i) => (
					<li key={i} className="flex items-start gap-3 border-b border-gray-100 px-4 py-3 last:border-0 md:px-5">
						<img src={a?.authorId?.image || "/images/default-avatar.svg"} alt="" className="h-8 w-8 flex-shrink-0 rounded-full bg-gray-100 object-cover" />
						<p className="mb-0 text-sm text-gray-700">{a?.text}</p>
					</li>
				))}
			</ul>
		)}
	</section>
)

/** Organisation team: operators (admins) with their role, and the link to add / manage them. */
export const TeamPanel = ({ operators, roles, orgId }: { operators: any[]; roles: any[]; orgId: string }): JSX.Element => (
	<section className="rounded-2xl border border-gray-200 bg-white">
		<div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 md:px-5">
			<h2 className="mb-0 text-base font-bold text-[#00401C]">Team</h2>
			<Link href={`/addadmin?page=${orgId}`}>
				<a className="text-xs font-semibold text-[#0B6E4F] no-underline hover:underline">Add / manage admins</a>
			</Link>
		</div>
		{operators.length === 0 ? (
			<p className="mb-0 px-4 py-5 text-center text-sm text-gray-500 md:px-5">
				{roles.length ? `${roles.length} admin${roles.length === 1 ? "" : "s"}` : "No admins added yet."}
			</p>
		) : (
			<ul className="m-0 list-none p-0">
				{operators.slice(0, 6).map((u: any) => (
					<li key={u.id} className="flex items-center gap-3 border-b border-gray-100 px-4 py-2.5 last:border-0 md:px-5">
						<img src={u.image || "/images/default-avatar.svg"} alt="" className="h-8 w-8 rounded-full bg-gray-100 object-cover" />
						<span className="min-w-0 flex-1 truncate text-sm text-gray-800">{u.name}</span>
						<span className="rounded-full bg-[#0B6E4F]/10 px-2 py-0.5 text-xs font-semibold text-[#0B6E4F]">{u.role}</span>
					</li>
				))}
			</ul>
		)}
	</section>
)

/** Organisation adverts with their views, and a link to promote them. */
export const AdvertsPanel = ({ adverts, onSeeAll }: { adverts: any[]; onSeeAll(): void }): JSX.Element => (
	<section className="rounded-2xl border border-gray-200 bg-white">
		<div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 md:px-5">
			<h2 className="mb-0 text-base font-bold text-[#00401C]">Adverts</h2>
			{adverts.length ? (
				<button type="button" onClick={onSeeAll} className="bg-transparent text-xs font-semibold text-[#0B6E4F] hover:underline">
					Manage
				</button>
			) : null}
		</div>
		{adverts.length === 0 ? (
			<p className="mb-0 px-4 py-5 text-center text-sm text-gray-500 md:px-5">No adverts yet.</p>
		) : (
			<ul className="m-0 list-none p-0">
				{adverts.slice(0, 4).map((a: any) => {
					const img = imageOf(a)
					return (
						<li key={a._id} className="flex items-center gap-3 border-b border-gray-100 px-4 py-2.5 last:border-0 md:px-5">
							{img ? <img src={img} alt="" className="h-9 w-9 rounded-md bg-gray-100 object-cover" /> : null}
							<span className="min-w-0 flex-1">
								<span className="block truncate text-sm text-gray-800">{titleOf(a)}</span>
								<span className="block text-xs text-gray-500">
									{formatCount(Array.isArray(a.views) ? a.views.length : Number(a.views) || 0)} views · {timeAgo(a.createdAt)}
								</span>
							</span>
							<Link href={`/promote?slug=${a._id}&views`}>
								<a className="text-xs font-semibold text-[#0B6E4F] no-underline hover:underline">Promote</a>
							</Link>
						</li>
					)
				})}
			</ul>
		)}
	</section>
)
