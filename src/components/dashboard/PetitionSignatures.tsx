import Link from "next/link"
import React from "react"
import { formatCount, imageOf, nextMilestone, signaturesOf, timeAgo } from "./dashboardUtils"

/**
 * "My petitions": every petition with its signatures (= endorsements) and progress to the next milestone.
 */
const PetitionSignatures = ({
	petitions,
	loading,
	isOrg,
}: {
	petitions: any[]
	loading?: boolean
	isOrg?: boolean
}): JSX.Element => {
	return (
		<section className="rounded-2xl border border-gray-200 bg-white">
			<div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 md:px-5">
				<div>
					<h2 className="mb-0 text-lg font-bold text-[#00401C]">{isOrg ? "Petitions" : "My petitions"}</h2>
					<p className="mb-0 text-xs text-gray-500">Every signature is an endorsement of your campaign.</p>
				</div>
				<Link href="/startcamp">
					<a className="flex-shrink-0 whitespace-nowrap rounded-full border border-[#0B6E4F] px-3 py-1.5 text-xs font-semibold text-[#0B6E4F] no-underline hover:bg-[#0B6E4F] hover:text-white">
						+ New petition
					</a>
				</Link>
			</div>

			{loading ? (
				<ul className="m-0 list-none p-0">
					{[0, 1].map((i) => (
						<li key={i} className="flex gap-3 border-b border-gray-100 px-4 py-4 last:border-0 md:px-5">
							<div className="h-14 w-14 animate-pulse rounded-lg bg-gray-200" />
							<div className="flex-1 space-y-2">
								<div className="h-4 w-3/4 animate-pulse rounded bg-gray-200" />
								<div className="h-2 w-full animate-pulse rounded bg-gray-100" />
							</div>
						</li>
					))}
				</ul>
			) : petitions.length === 0 ? (
				<div className="px-4 py-8 text-center md:px-5">
					<p className="mb-1 font-semibold text-[#00401C]">No petitions yet</p>
					<p className="mb-4 text-sm text-gray-500">Start a petition and collect signatures from people who agree.</p>
					<Link href="/startcamp">
						<a className="inline-block rounded-full bg-[#18C73E] px-5 py-2 text-sm font-semibold text-white no-underline hover:bg-[#14ad35] hover:text-white">
							Start a petition
						</a>
					</Link>
				</div>
			) : (
				<ul className="m-0 list-none p-0">
					{petitions.map((p) => {
						const n = signaturesOf(p)
						const goal = nextMilestone(n)
						const pct = Math.max(2, Math.min(100, Math.round((n / goal) * 100)))
						const img = imageOf(p)
						return (
							<li key={p._id} className="border-b border-gray-100 px-4 py-4 last:border-0 md:px-5">
								<div className="flex gap-3">
									<Link href={`/campaigns/${p.slug}`}>
										<a className="flex-shrink-0">
											{img ? (
												<img src={img} alt="" className="h-14 w-14 rounded-lg bg-gray-100 object-cover md:h-16 md:w-16" />
											) : (
												<span className="flex h-14 w-14 items-center justify-center rounded-lg bg-[#0B6E4F]/10 text-[#0B6E4F] md:h-16 md:w-16">
													<i className="fas fa-bullhorn" aria-hidden="true"></i>
												</span>
											)}
										</a>
									</Link>
									<div className="min-w-0 flex-1">
										<div className="flex items-start justify-between gap-3">
											<Link href={`/campaigns/${p.slug}`}>
												<a className="line-clamp-2 font-semibold leading-snug text-[#00401C] no-underline hover:underline">
													{p.title || "Untitled petition"}
												</a>
											</Link>
											<div className="flex-shrink-0 text-right">
												<p className="mb-0 text-lg font-bold leading-none text-[#0B6E4F]">{formatCount(n)}</p>
												<p className="mb-0 mt-1 text-[11px] uppercase tracking-wide text-gray-500">
													{n === 1 ? "Signature" : "Signatures"}
												</p>
											</div>
										</div>
										<p className="mb-0 mt-1 text-xs text-gray-500">
											{p.target ? <>To {p.target} · </> : null}
											{timeAgo(p.createdAt)}
										</p>
									</div>
								</div>
								<div className="mt-3">
									<div
										className="h-2 w-full overflow-hidden rounded-full bg-gray-100"
										role="progressbar"
										aria-valuemin={0}
										aria-valuemax={goal}
										aria-valuenow={n}
										aria-label={`${n} of ${goal} signatures`}
									>
										<div className="h-full rounded-full bg-[#18C73E]" style={{ width: `${pct}%` }} />
									</div>
									<div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
										<span className="text-xs text-gray-500">
											{n === 0 ? "No signatures yet. Share it to get the first one." : `${formatCount(goal - n)} more to reach ${formatCount(goal)}`}
										</span>
										<span className="flex gap-3">
											<Link href={`/campaigns/${p.slug}`}>
												<a className="text-xs font-semibold text-[#0B6E4F] no-underline hover:underline">View</a>
											</Link>
											<Link href={`/promote?slug=${p._id}&views`}>
												<a className="text-xs font-semibold text-[#0B6E4F] no-underline hover:underline">{p.promoted ? "Upgrade" : "Promote"}</a>
											</Link>
										</span>
									</div>
								</div>
							</li>
						)
					})}
				</ul>
			)}
		</section>
	)
}

export default PetitionSignatures
