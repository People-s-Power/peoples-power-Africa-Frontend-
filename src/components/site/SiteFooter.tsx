import Link from "next/link"
import React from "react"

const footerLinks = [
	{ href: "/about", label: "About" },
	{ href: "/#how-it-works", label: "How it works" },
	{ href: "/#premium", label: "Plans" },
	{ href: "/#organisations", label: "For Organisations" },
	{ href: "/petition-rules", label: "Petition Rules" },
	{ href: "/privacy", label: "Privacy Policy" },
	{ href: "/terms", label: "Terms of Use" },
	{ href: "/contact", label: "Contact" },
]

/** Public site footer with the launch-pack (Part B) links. */
const SiteFooter = (): JSX.Element => {
	return (
		<footer className="bg-[#073b2b] text-white">
			<div className="mx-auto max-w-6xl px-4 py-10">
				<p className="mt-0 mb-6 flex items-center gap-4 text-xl font-extrabold text-white">
					<img src="/images/logo.svg" alt="" aria-hidden="true" width={44} height={44} className="h-11 w-11" />
					People Power
				</p>
				<nav aria-label="Footer">
					<ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-3 p-0">
						{footerLinks.map((l) => (
							<li key={l.href}>
								<Link href={l.href}>
									<a className="text-base text-white/90 no-underline hover:text-[#F4A300] hover:underline">{l.label}</a>
								</Link>
							</li>
						))}
					</ul>
				</nav>
				<p className="mb-0 mt-8 border-t border-white/20 pt-6 text-sm text-white/80">© 2026 People Power Africa</p>
			</div>
		</footer>
	)
}

export default SiteFooter
