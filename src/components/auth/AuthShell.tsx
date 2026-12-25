import Link from "next/link"
import React from "react"
import { ONBOARDING_STEPS } from "utils/authFlow"

/**
 * Shared frame for every sign-up, log-in, password and onboarding screen:
 * brand panel on the left (desktop), a single focused card on the right, and an
 * optional onboarding progress bar. Mobile-first: on phones it is one column
 * with the logo on top. Styles: Tailwind + styles/_signup.scss (.pp-auth-*).
 */

const BRAND_POINTS = [
	{ title: "Start and sign petitions", text: "Put a human rights problem on record and gather support." },
	{ title: "Follow NGOs and law organisations", text: "See what's happening in your country and from people you follow." },
	{ title: "Get help from experts", text: "Find lawyers and advocates, join events and go live." },
]

export function BrandLogo({ size = 40, withName = true, light = false }: { size?: number; withName?: boolean; light?: boolean }): JSX.Element {
	return (
		<Link href="/">
			<a className="inline-flex items-center no-underline" style={{ gap: 10 }} aria-label="People Power home">
				<img src="/images/logo.svg" width={size} height={size} alt="" style={{ width: size, height: size }} />
				{withName && <span className={`text-[18px] font-bold tracking-tight ${light ? "text-white" : "text-[#00401c]"}`}>People Power</span>}
			</a>
		</Link>
	)
}

export function OnboardingProgress({ current }: { current: number }): JSX.Element {
	const total = ONBOARDING_STEPS.length
	const index = Math.max(0, Math.min(total - 1, current))
	return (
		<nav aria-label="Sign-up progress" className="pp-auth-progress mb-6">
			<p className="mb-2 flex items-center justify-between text-[13px] text-gray-600">
				<span className="font-semibold text-[#00401c]">
					Step {index + 1} of {total}
				</span>
				<span className="text-gray-600">{ONBOARDING_STEPS[index]}</span>
			</p>
			<ol className="flex list-none gap-1.5 p-0 mb-0" role="list">
				{ONBOARDING_STEPS.map((label, i) => (
					<li key={label} className="flex-1" aria-current={i === index ? "step" : undefined}>
						<span className={`pp-auth-seg block h-1.5 rounded-full ${i < index ? "bg-[#18C73E]" : i === index ? "bg-[#18C73E] is-current" : "bg-gray-200"}`} />
						<span className="sr-only">
							{label}
							{i < index ? " (done)" : i === index ? " (current step)" : ""}
						</span>
						<span className={`mt-1.5 hidden text-[11px] lg:block ${i === index ? "font-semibold text-[#00401c]" : i < index ? "text-gray-700" : "text-gray-400"}`} aria-hidden="true">
							{label}
						</span>
					</li>
				))}
			</ol>
		</nav>
	)
}

type ShellProps = {
	title: React.ReactNode
	subtitle?: React.ReactNode
	children: React.ReactNode
	/** Index in ONBOARDING_STEPS; omit for log-in and password screens. */
	step?: number
	/** Wider card for the follow-suggestions step. */
	wide?: boolean
	/** Content under the card (e.g. "Already have an account? Log in"). */
	below?: React.ReactNode
}

export default function AuthShell({ title, subtitle, children, step, wide = false, below }: ShellProps): JSX.Element {
	return (
		<div className="pp-auth min-h-screen bg-[#f6faf7] lg:grid lg:grid-cols-[minmax(360px,42%)_1fr]">
			<aside className="pp-auth-brand relative hidden overflow-hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:justify-between lg:p-12">
				<BrandLogo size={44} light />
				<div className="relative z-[1] max-w-[420px]">
					<p className="mb-[12px] text-[13px] font-semibold uppercase tracking-[0.12em] text-[#b9f5c8]">People Power Africa</p>
					<h2 className="mb-[16px] text-[40px] font-bold leading-[1.1] text-white">Speak. File. Be&nbsp;Heard.</h2>
					<p className="mb-8 text-[16px] leading-relaxed text-[#dff7e5]">Join people across Africa standing up for human rights, with the support of NGOs and law organisations.</p>
					<ul className="m-0 list-none space-y-4 p-0">
						{BRAND_POINTS.map((p) => (
							<li key={p.title} className="flex items-start" style={{ gap: 12 }}>
								<span className="mt-0.5 inline-flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[#18C73E]" aria-hidden="true">
									<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
										<path d="M3 8.5l3.2 3L13 4.5" />
									</svg>
								</span>
								<span>
									<span className="block text-[15px] font-semibold text-white">{p.title}</span>
									<span className="block text-[14px] text-[#cfeed8]">{p.text}</span>
								</span>
							</li>
						))}
					</ul>
				</div>
				<p className="relative z-[1] mb-0 text-[13px] text-[#a8dcb6]">Free for everyone filing a petition.</p>
				<img src="/images/logo.svg" alt="" aria-hidden="true" className="pp-auth-watermark pointer-events-none absolute -bottom-24 -right-24 w-[420px] opacity-[0.08]" />
			</aside>

			<main className="flex min-h-screen flex-col">
				<div className="flex items-center justify-between px-[20px] pt-[20px] lg:hidden">
					<BrandLogo size={36} />
				</div>
				<div className="flex flex-1 items-start justify-center px-[20px] pb-10 pt-6 md:items-center md:px-8 md:py-12">
					<div className={`pp-auth-card w-full ${wide ? "max-w-[720px]" : "max-w-[440px]"}`}>
						{typeof step === "number" && <OnboardingProgress current={step} />}
						<h1 className="mb-2 text-[26px] font-bold leading-tight text-[#0b2b16] md:text-[30px]">{title}</h1>
						{subtitle && <div className="mb-6 text-[15px] leading-relaxed text-gray-600">{subtitle}</div>}
						{children}
						{below && <div className="mt-6 text-center text-[15px] text-gray-700">{below}</div>}
					</div>
				</div>
				<div className="flex flex-wrap items-center justify-center px-[20px] pb-6 text-[13px] text-gray-500" style={{ gap: 16 }}>
					<span className="text-gray-500">© {new Date().getFullYear()} People Power</span>
					<a href="/terms" className="text-gray-500 underline-offset-2 hover:underline">
						Terms
					</a>
					<a href="/privacy" className="text-gray-500 underline-offset-2 hover:underline">
						Privacy
					</a>
					<a href="/contact" className="text-gray-500 underline-offset-2 hover:underline">
						Help
					</a>
				</div>
			</main>
		</div>
	)
}
