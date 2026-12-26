/** "Log in to watch" card for replays (replays are for signed-in People Power members only). */
import Link from "next/link"
import React from "react"

export default function ReplayLogin({ href, title, text, button }: { href: string; title: string; text: string; button: string }): JSX.Element {
	return (
		<div className="rounded-lg border border-[#8FE3A2] bg-[#EBFFEB] p-4 sm:p-5">
			<p className="m-0 text-base font-bold text-[#0B6E4F]">{title}</p>
			<p className="m-0 mt-1 text-sm text-gray-800">{text}</p>
			<Link href={href}>
				<a className="mt-3 inline-block rounded-full bg-[#18C73E] px-5 py-2 text-sm font-bold text-gray-900 no-underline hover:bg-[#12A833]">{button}</a>
			</Link>
		</div>
	)
}
