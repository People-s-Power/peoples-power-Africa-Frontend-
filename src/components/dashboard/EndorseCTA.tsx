import Link from "next/link"
import React from "react"

/** Invite members to sign (endorse) other people's petitions. */
const EndorseCTA = (): JSX.Element => (
	<section className="rounded-2xl border border-[#18C73E]/40 bg-[#ebffeb] p-4 md:p-5">
		<div className="flex items-start gap-3">
			<span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-[#18C73E] text-white">
				<i className="fas fa-signature" aria-hidden="true"></i>
			</span>
			<div>
				<h2 className="mb-1 text-base font-bold text-[#00401C]">Endorse a campaign</h2>
				<p className="mb-3 text-sm text-gray-700">
					Your signature is your endorsement. Add your name to petitions you believe in and help them reach their target.
				</p>
				<Link href="/campaigns">
					<a className="inline-flex items-center gap-2 rounded-full bg-[#0B6E4F] px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-[#095a41] hover:text-white">
						Sign petitions <i className="fas fa-arrow-right text-xs" aria-hidden="true"></i>
					</a>
				</Link>
			</div>
		</div>
	</section>
)

export default EndorseCTA
