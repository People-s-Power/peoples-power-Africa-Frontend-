import Link from "next/link"
import React from "react"
import { imageOf, timeAgo, titleOf, TYPE_LABEL } from "./dashboardUtils"

const hrefOf = (item: any): string | null => {
	if (item?.__typename === "Petition" && item?.slug) return `/campaigns/${item.slug}`
	return null
}

/** Personal recent activity: the member's latest content, newest first. */
const RecentActivity = ({ items, onSeeAll }: { items: any[]; onSeeAll(): void }): JSX.Element => {
	return (
		<section className="rounded-2xl border border-gray-200 bg-white">
			<div className="flex items-center justify-between border-b border-gray-100 px-4 py-3 md:px-5">
				<h2 className="mb-0 text-base font-bold text-[#00401C]">Recent activity</h2>
				{items.length > 0 ? (
					<button type="button" onClick={onSeeAll} className="bg-transparent text-xs font-semibold text-[#0B6E4F] hover:underline">
						Manage content
					</button>
				) : null}
			</div>
			{items.length === 0 ? (
				<p className="mb-0 px-4 py-6 text-center text-sm text-gray-500 md:px-5">
					Nothing yet. Start a petition or make a post and it will show up here.
				</p>
			) : (
				<ul className="m-0 list-none p-0">
					{items.slice(0, 6).map((item) => {
						const href = hrefOf(item)
						const img = imageOf(item)
						const body = (
							<>
								{img ? (
									<img src={img} alt="" className="h-9 w-9 flex-shrink-0 rounded-md bg-gray-100 object-cover" />
								) : (
									<span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md bg-[#0B6E4F]/10 text-xs text-[#0B6E4F]">
										<i className="fas fa-stream" aria-hidden="true"></i>
									</span>
								)}
								<span className="min-w-0 flex-1">
									<span className="line-clamp-2 block text-sm text-gray-800">{titleOf(item)}</span>
									<span className="mt-0.5 block text-xs text-gray-500">
										<span className="text-xs font-semibold text-[#0B6E4F]">{TYPE_LABEL[item?.__typename] || "Content"}</span>
										{" · "}
										{timeAgo(item?.createdAt || item?.updatedAt)}
									</span>
								</span>
							</>
						)
						return (
							<li key={`${item?.__typename}-${item?._id}`} className="border-b border-gray-100 last:border-0">
								{href ? (
									<Link href={href}>
										<a className="flex items-start gap-3 px-4 py-3 no-underline hover:bg-gray-50 md:px-5">{body}</a>
									</Link>
								) : (
									<div className="flex items-start gap-3 px-4 py-3 md:px-5">{body}</div>
								)}
							</li>
						)
					})}
				</ul>
			)}
		</section>
	)
}

export default RecentActivity
