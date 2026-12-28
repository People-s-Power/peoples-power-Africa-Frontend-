import Link from "next/link"
import React from "react"
import { formatCount, imageOf, timeAgo } from "./dashboardUtils"

/**
 * "Petitions I signed": every petition the member (or the organisation) has signed, newest first,
 * with its current signature count and a link back to it.
 */
const SignedPetitions = ({
	items,
	loading,
	isOrg,
	unavailable,
}: {
	items: any[]
	loading?: boolean
	isOrg?: boolean
	/** The list could not be loaded (e.g. the server is being updated). */
	unavailable?: boolean
}): JSX.Element => (
	<section className="rounded-2xl border border-gray-200 bg-white" aria-label={isOrg ? "Petitions signed" : "Petitions I signed"}>
		<div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 md:px-5">
			<div>
				<h2 className="mb-0 text-lg font-bold text-[#00401C]">{isOrg ? "Petitions signed" : "Petitions I signed"}</h2>
				<p className="mb-0 text-xs text-gray-500">
					{isOrg ? "Petitions this organisation has added its name to." : "Petitions you have added your name to."}
				</p>
			</div>
			<span className="flex-shrink-0 rounded-full bg-[#ebffeb] px-3 py-1 text-sm font-bold text-[#0B6E4F]" data-testid="signed-count">
				{loading ? "…" : formatCount(items.length)}
			</span>
		</div>
		{loading ? (
			<ul className="m-0 list-none p-0">
				{[0, 1].map((i) => (
					<li key={i} className="flex gap-3 border-b border-gray-100 px-4 py-3 last:border-0 md:px-5">
						<div className="h-12 w-12 animate-pulse rounded-lg bg-gray-200" />
						<div className="flex-1 space-y-2">
							<div className="h-4 w-3/4 animate-pulse rounded bg-gray-200" />
							<div className="h-3 w-1/3 animate-pulse rounded bg-gray-100" />
						</div>
					</li>
				))}
			</ul>
		) : unavailable ? (
			<p className="mb-0 px-4 py-6 text-center text-sm text-gray-500 md:px-5">Signed petitions can't be shown right now. Please try again later.</p>
		) : items.length === 0 ? (
			<div className="px-4 py-6 text-center md:px-5">
				<p className="mb-1 font-semibold text-[#00401C]">No signed petitions yet</p>
				<p className="mb-4 text-sm text-gray-500">When you sign a petition, it shows here.</p>
				<Link href="/campaigns">
					<a className="inline-block rounded-full bg-[#18C73E] px-5 py-2 text-sm font-semibold text-[#00401C] no-underline hover:bg-[#14ad35]">Find petitions to sign</a>
				</Link>
			</div>
		) : (
			<ul className="m-0 max-h-[28rem] list-none overflow-y-auto p-0">
				{items.map((s) => {
					const p = s.petition || {}
					const img = imageOf(p)
					const n = Number(p.endorsementCount || 0)
					return (
						<li key={s.id || p._id} className="border-b border-gray-100 px-4 py-3 last:border-0 md:px-5">
							<Link href={`/campaigns/${p.slug}`}>
								<a className="flex gap-3 no-underline">
									{img ? (
										<img src={img} alt="" className="h-12 w-12 flex-shrink-0 rounded-lg bg-gray-100 object-cover" />
									) : (
										<span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg bg-[#0B6E4F]/10 text-[#0B6E4F]">
											<i className="fas fa-signature" aria-hidden="true"></i>
										</span>
									)}
									<span className="min-w-0 flex-1">
										<span className="line-clamp-2 block font-semibold leading-snug text-[#00401C] hover:underline">{p.title || "Untitled petition"}</span>
										<span className="mt-0.5 block text-xs text-gray-500">
											Signed {timeAgo(s.signedAt)}
											{p.author?.name ? <> · by {p.author.name}</> : null}
										</span>
										<span className="mt-0.5 block text-xs font-semibold text-[#0B6E4F]">
											{formatCount(n)} {n === 1 ? "signature" : "signatures"}
											{p.status && p.status !== "Active" ? <span className="ml-2 font-normal text-gray-500">({p.status})</span> : null}
										</span>
									</span>
								</a>
							</Link>
						</li>
					)
				})}
			</ul>
		)}
	</section>
)

export default SignedPetitions
