import SEO from "components/SEO"
import SiteFooter from "components/site/SiteFooter"
import SiteNav from "components/site/SiteNav"
import { AlertTriangle } from "lucide-react"
import Link from "next/link"
import React, { ReactNode } from "react"
import { LAST_UPDATED, LEGAL_DRAFT } from "utils/siteConfig"

interface LegalLayoutProps {
	title: string
	description: string
	path: string
	/** Internal drafting note from the launch pack; only shown while LEGAL_DRAFT is true. */
	draftNote?: string
	children: ReactNode
}

export const LegalLayout = ({ title, description, path, draftNote, children }: LegalLayoutProps): JSX.Element => (
	<>
		<SEO title={title} description={description} path={path} />
		<div className="min-h-screen bg-white text-gray-900">
			<SiteNav />
			<main id="main" className="mx-auto max-w-3xl px-4 py-12">
				{LEGAL_DRAFT ? (
					<div role="note" className="mb-8 flex items-start gap-3 rounded-lg border border-[#18C73E] bg-[#EBFFEB] p-4 text-base text-gray-900">
						<AlertTriangle className="mt-0.5 shrink-0 text-[#0B6E4F]" size={20} aria-hidden="true" />
						<div>
							<p className="m-0 font-bold">Draft – under legal review</p>
							{draftNote ? <p className="mb-0 mt-1 text-sm text-gray-700">{draftNote}</p> : null}
						</div>
					</div>
				) : null}
				<h1 className="m-0 text-3xl font-extrabold text-gray-900 md:text-4xl">{title}</h1>
				<p className="mb-0 mt-3 text-base text-gray-600">
					<strong>Last updated:</strong> {LAST_UPDATED}
				</p>
				<div className="legal-body mt-8">{children}</div>
				<nav aria-label="Legal documents" className="mt-12 border-t border-gray-200 pt-6 text-base">
					<span className="text-gray-600">See also: </span>
					<Link href="/privacy">
						<a className="font-semibold text-[#0B6E4F]">Privacy Policy</a>
					</Link>
					<span className="text-gray-400"> · </span>
					<Link href="/terms">
						<a className="font-semibold text-[#0B6E4F]">Terms of Use</a>
					</Link>
					<span className="text-gray-400"> · </span>
					<Link href="/petition-rules">
						<a className="font-semibold text-[#0B6E4F]">Petition Rules</a>
					</Link>
				</nav>
			</main>
			<SiteFooter />
		</div>
	</>
)

export const LegalSection = ({ id, heading, children }: { id?: string; heading: string; children: ReactNode }): JSX.Element => (
	<section id={id} className="mb-8 scroll-mt-20">
		<h2 className="mt-0 mb-3 text-2xl font-bold text-gray-900">{heading}</h2>
		<div className="space-y-3 text-base leading-relaxed text-gray-800">{children}</div>
	</section>
)

export const P = ({ children }: { children: ReactNode }): JSX.Element => <p className="m-0 text-base leading-relaxed text-gray-800">{children}</p>

export const UL = ({ items }: { items: ReactNode[] }): JSX.Element => (
	<ul className="m-0 list-disc space-y-2 pl-6">
		{items.map((item, i) => (
			<li key={i} className="text-base leading-relaxed text-gray-800">
				{item}
			</li>
		))}
	</ul>
)

export const OL = ({ items }: { items: ReactNode[] }): JSX.Element => (
	<ol className="m-0 list-decimal space-y-2 pl-6">
		{items.map((item, i) => (
			<li key={i} className="text-base leading-relaxed text-gray-800">
				{item}
			</li>
		))}
	</ol>
)
