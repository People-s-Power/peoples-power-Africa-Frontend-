import Link from "next/link"
import React from "react"

/**
 * Top of the Dashboard: who the dashboard belongs to (member or organisation) and quick actions.
 */
const DashboardHeader = ({
	account,
	isOrg,
	onPost,
	onEvent,
	extra,
}: {
	account: any
	isOrg: boolean
	onPost(): void
	onEvent(): void
	/** Extra quick action links: [label, href, icon]. */
	extra?: [string, string, string][]
}): JSX.Element => {
	const name: string = account?.name || [account?.firstName, account?.lastName].filter(Boolean).join(" ") || ""
	const first = isOrg ? name : account?.firstName || name.split(" ")[0] || ""
	const image = account?.image || "/images/default-avatar.svg"

	const action =
		"inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold no-underline transition-colors"

	return (
		<section className="rounded-2xl bg-gradient-to-br from-[#0B6E4F] to-[#095a41] p-4 text-white shadow-sm md:p-6">
			<div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
				<div className="flex min-w-0 items-center gap-3 md:gap-4">
					<img
						src={image}
						alt=""
						className="h-14 w-14 flex-shrink-0 rounded-full border-2 border-white/70 bg-white object-cover md:h-16 md:w-16"
					/>
					<div className="min-w-0">
						<p className="mb-0 text-xs font-medium uppercase tracking-wide text-white/75">
							{isOrg ? "Organisation dashboard" : "My dashboard"}
						</p>
						<h1 className="mb-0 mt-0.5 truncate text-xl font-bold leading-tight text-white md:text-2xl">
							{isOrg ? name || "Organisation" : first ? `Welcome back, ${first}` : "Welcome back"}
						</h1>
						<p className="mb-0 mt-1 text-sm text-white/80">
							{isOrg
								? "This organisation's petitions, signatures, content, adverts and team in one place."
								: "Track your petitions and signatures, and keep your campaigns moving."}
						</p>
					</div>
				</div>

				<div
					className={`grid grid-cols-2 gap-2 md:flex md:flex-wrap lg:justify-end ${
						extra && extra.length ? "lg:max-w-[60%]" : "lg:flex-shrink-0 lg:flex-nowrap"
					}`}
				>
					<Link href="/startcamp">
						<a className={`${action} col-span-2 bg-[#18C73E] text-white hover:bg-[#14ad35] hover:text-white`}>
							<i className="fas fa-bullhorn" aria-hidden="true"></i> Start a petition
						</a>
					</Link>
					<button type="button" onClick={onPost} className={`${action} bg-white/15 text-white hover:bg-white/25`}>
						<i className="fas fa-pen" aria-hidden="true"></i> Make a post
					</button>
					<button type="button" onClick={onEvent} className={`${action} bg-white/15 text-white hover:bg-white/25`}>
						<i className="fas fa-calendar-plus" aria-hidden="true"></i> Create event
					</button>
					<Link href="/live/studio">
						<a className={`${action} bg-white/15 text-white hover:bg-white/25 hover:text-white`}>
							<i className="fas fa-video" aria-hidden="true"></i> Go live
						</a>
					</Link>
					{(extra || []).map(([label, href, icon]) => (
						<Link key={href} href={href}>
							<a className={`${action} bg-white/15 text-white hover:bg-white/25 hover:text-white`}>
								<i className={icon} aria-hidden="true"></i> {label}
							</a>
						</Link>
					))}
				</div>
			</div>
		</section>
	)
}

export default DashboardHeader
