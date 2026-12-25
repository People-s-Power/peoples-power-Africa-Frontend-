import { UserAtom } from "atoms/UserAtom"
import { Menu, X } from "lucide-react"
import Link from "next/link"
import React, { useState } from "react"
import { useRecoilValue } from "recoil"
import { CREATE_PETITION_ROUTE, LOGIN_ROUTE, SIGNUP_ROUTE } from "utils/siteConfig"

const links = [
	{ href: "/campaigns", label: "Petitions" },
	{ href: "/about", label: "About" },
]

/** Public, responsive site navigation used by the landing and legal pages. */
const SiteNav = (): JSX.Element => {
	const [open, setOpen] = useState(false)
	const user = useRecoilValue(UserAtom)
	const fileHref = user ? CREATE_PETITION_ROUTE : SIGNUP_ROUTE

	return (
		<header className="sticky top-0 z-40 w-full border-b border-gray-200 bg-white/95 backdrop-blur">
			<nav className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3" aria-label="Main">
				<Link href="/">
					<a className="flex items-center gap-3 text-xl font-extrabold text-[#0B6E4F] no-underline hover:text-[#095a41]">
						<img src="/images/logo.svg" alt="" aria-hidden="true" width={40} height={40} className="h-10 w-10" />
						People Power
					</a>
				</Link>

				<div className="hidden items-center gap-6 md:flex">
					{links.map((l) => (
						<Link href={l.href} key={l.href}>
							<a className="text-base font-medium text-gray-800 no-underline hover:text-[#0B6E4F]">{l.label}</a>
						</Link>
					))}
					{user ? (
						<Link href="/feeds">
							<a className="text-base font-medium text-gray-800 no-underline hover:text-[#0B6E4F]">My account</a>
						</Link>
					) : (
						<Link href={LOGIN_ROUTE}>
							<a className="text-base font-medium text-gray-800 no-underline hover:text-[#0B6E4F]">Log in</a>
						</Link>
					)}
					<Link href={fileHref}>
						<a className="rounded-full bg-[#18C73E] px-5 py-2 text-base font-bold text-gray-900 no-underline shadow-sm hover:bg-[#12A833] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#18C73E]/40">
							File a Complaint
						</a>
					</Link>
				</div>

				<button
					type="button"
					className="inline-flex items-center justify-center rounded-md border border-gray-300 bg-white p-2 text-gray-800 md:hidden"
					aria-controls="mobile-menu"
					aria-expanded={open}
					aria-label={open ? "Close menu" : "Open menu"}
					onClick={() => setOpen(!open)}
				>
					{open ? <X size={24} /> : <Menu size={24} />}
				</button>
			</nav>

			{open ? (
				<div id="mobile-menu" className="border-t border-gray-200 bg-white px-4 pb-4 md:hidden">
					<ul className="m-0 flex list-none flex-col gap-1 p-0 pt-2">
						{links.map((l) => (
							<li key={l.href}>
								<Link href={l.href}>
									<a className="block rounded-md px-2 py-3 text-lg font-medium text-gray-800 no-underline hover:bg-gray-50">{l.label}</a>
								</Link>
							</li>
						))}
						<li>
							<Link href={user ? "/feeds" : LOGIN_ROUTE}>
								<a className="block rounded-md px-2 py-3 text-lg font-medium text-gray-800 no-underline hover:bg-gray-50">
									{user ? "My account" : "Log in"}
								</a>
							</Link>
						</li>
						<li className="pt-2">
							<Link href={fileHref}>
								<a className="block rounded-full bg-[#18C73E] px-5 py-3 text-center text-lg font-bold text-gray-900 no-underline">
									File a Complaint
								</a>
							</Link>
						</li>
					</ul>
				</div>
			) : null}
		</header>
	)
}

export default SiteNav
