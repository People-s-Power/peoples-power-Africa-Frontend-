import { UserAtom } from "atoms/UserAtom"
import SEO from "components/SEO"
import SiteFooter from "components/site/SiteFooter"
import SiteNav from "components/site/SiteNav"
import {
	ArrowRight,
	Building2,
	CheckCircle2,
	ClipboardList,
	FileText,
	HandCoins,
	HeartHandshake,
	Home,
	Landmark,
	Leaf,
	LockKeyhole,
	MessageSquareText,
	ShieldAlert,
	ShieldCheck,
	Star,
	Users,
} from "lucide-react"
import { GetServerSideProps } from "next"
import Indexsvg from "components/icon/Indexsvg"
import { Zoom } from "react-reveal"
import styled from "styled-components"
import Link from "next/link"
import React from "react"
import { useRecoilValue } from "recoil"
import { CREATE_PETITION_ROUTE, DEFAULT_DESCRIPTION, DEFAULT_TITLE, ORGANISATIONS_CONTACT_URL, SIGNUP_ROUTE } from "utils/siteConfig"

/*
 * Public marketing landing page (launch pack, Part B "Homepage").
 * The previous auth page that lived here is now src/pages/login.tsx.
 *
 * Impact counter: intentionally not rendered. The backend exposes no endpoint
 * with real totals for "Petitions filed / Sent to authorities / Responses
 * received / Resolved", and the launch pack says to show real numbers only.
 */

const steps = [
	{
		icon: MessageSquareText,
		title: "Tell us what happened.",
		text: "Set out what happened, where and when, from your phone or computer.",
	},
	{
		icon: FileText,
		title: "Write your petition.",
		text: "Our petition form helps you present your story clearly and say exactly what you want done, and by whom.",
	},
	{
		icon: ClipboardList,
		title: "Share and gather support.",
		text: "Publish your petition, share it on WhatsApp and social media, and gather signatures. Coming soon: reference numbers and step-by-step tracking.",
	},
]

const fileTypes = [
	{ icon: ShieldAlert, text: "Police harassment, extortion or unlawful detention" },
	{ icon: HeartHandshake, text: "Widows\u2019 and inheritance rights" },
	{ icon: Home, text: "Land grabbing and forced eviction" },
	{ icon: ShieldCheck, text: "Domestic and gender-based violence" },
	{ icon: HandCoins, text: "Unpaid salaries, pensions and wrongful dismissal" },
	{ icon: Leaf, text: "Environmental pollution and community harm" },
	{ icon: Landmark, text: "Failures of public services: schools, hospitals, electricity, roads" },
]

const LandingPage = (): JSX.Element => {
	const user = useRecoilValue(UserAtom)
	const fileHref = user ? CREATE_PETITION_ROUTE : SIGNUP_ROUTE

	return (
		<>
			<SEO title={DEFAULT_TITLE} description={DEFAULT_DESCRIPTION} path="/" />
			<div className="min-h-screen bg-white text-gray-900">
				<a
					href="#main"
					className="absolute left-2 top-2 z-50 -translate-y-20 rounded bg-white px-3 py-2 text-base font-semibold text-[#0B6E4F] focus:translate-y-0"
				>
					Skip to content
				</a>
				<SiteNav />

				<main id="main">
					{/* Hero (from the former /home page) */}
					<HeroWrapper>
					<section className="index">
					<div className="container m-c _index d-flex py-3 flex-column-reverse flex-md-row align-items-md-center">
						<div className="_index-txt">
							<h1 className="  mb-3">
								The <span className=" fw-700 fs-48">World’s Technology</span>{" "}
								For <span className="fw-700 fs-48">Social</span> Change.{" "}
								{/* <span className="fw-700 fs-48">Criminal</span> &{" "}
								<span className="fw-700 fs-48">Social Injustice</span> */}
							</h1>
							<p className="mb-5 fs-16">
								There are so much to talk about: Social policy, Government
								decisions, Politics, Environment, Empowerment, Development, Crime, Human Rights etc.
							</p>
							<div
								className="btn-holder d-flex flex-wrap"
								style={{ gap: "1rem" }}
							>
								<Link href={fileHref}>
									<a className="btn btn-warning btn-lg rounded-pill px-4 py-2 text-light font-weight-bolder fs-20 ">
										Start a Petition
									</a>
								</Link>
								<Link href="/about">
									<button className="btn btn-lg border-warning font-weight-bold text-warning py-2 px-4 rounded-pill fs-20">
										Learn More
									</button>
								</Link>
							</div>
						</div>
						<div className="lg:block hidden">
							<Zoom>
								<div className="_index-img">
									<Indexsvg />
								</div>
							</Zoom>
						</div>
					</div>
					<div className="second-row  d-flex align-items justify-content-evenly">
						{secondRowContent?.map((e, i) => (
							<SecondRowComp {...e} key={i} />
						))}
					</div>
				</section>
					</HeroWrapper>

					{/* How it works */}
					<section id="how-it-works" className="scroll-mt-20 bg-white py-16">
						<div className="mx-auto max-w-6xl px-4">
							<h2 className="m-0 text-3xl font-extrabold text-gray-900 md:text-4xl">How it works</h2>
							<ol className="mb-0 mt-8 grid list-none gap-6 p-0 md:grid-cols-3">
								{steps.map((s, i) => (
									<li key={s.title} className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
										<div className="flex items-center gap-3">
											<span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0B6E4F] text-lg font-bold text-white">
												{i + 1}
											</span>
											<s.icon className="text-[#0B6E4F]" size={28} aria-hidden="true" />
										</div>
										<h3 className="mb-0 mt-4 text-xl font-bold text-gray-900">{s.title}</h3>
										<p className="mb-0 mt-2 text-base leading-relaxed text-gray-700">{s.text}</p>
									</li>
								))}
							</ol>
						</div>
					</section>

					{/* What you can file */}
					<section className="bg-[#F3F8F5] py-16">
						<div className="mx-auto max-w-6xl px-4">
							<h2 className="m-0 text-3xl font-extrabold text-gray-900 md:text-4xl">What you can file</h2>
							<ul className="mb-0 mt-8 grid list-none gap-4 p-0 md:grid-cols-2 lg:grid-cols-3">
								{fileTypes.map((f) => (
									<li key={f.text} className="flex items-start gap-3 rounded-xl bg-white p-5 shadow-sm">
										<f.icon className="mt-0.5 shrink-0 text-[#0B6E4F]" size={24} aria-hidden="true" />
										<span className="text-base font-medium text-gray-800">{f.text}</span>
									</li>
								))}
							</ul>
						</div>
					</section>

					{/* Safety + Stronger together */}
					<section className="bg-white py-16">
						<div className="mx-auto grid max-w-6xl gap-8 px-4 md:grid-cols-2">
							<div className="rounded-2xl border-l-4 border-[#0B6E4F] bg-[#F3F8F5] p-8">
								<LockKeyhole className="text-[#0B6E4F]" size={32} aria-hidden="true" />
								<h2 className="mb-0 mt-4 text-2xl font-extrabold text-gray-900 md:text-3xl">Your safety comes first</h2>
								<p className="mb-0 mt-3 text-base leading-relaxed text-gray-700 md:text-lg">
									Your personal information is handled in line with the Nigeria Data Protection Act 2023, and we never sell your data. Coming soon:
									confidential filing, so your name is never shown publicly.
								</p>
							</div>
							<div className="rounded-2xl border-l-4 border-[#18C73E] bg-[#EBFFEB] p-8">
								<Users className="text-[#0B6E4F]" size={32} aria-hidden="true" />
								<h2 className="mb-0 mt-4 text-2xl font-extrabold text-gray-900 md:text-3xl">Stronger together</h2>
								<p className="mb-0 mt-3 text-base leading-relaxed text-gray-700 md:text-lg">
									One voice can be ignored. A thousand signatures are hard to ignore. Start a community petition, gather signatures, and put
									collective pressure on decision-makers.
								</p>
								<Link href="/campaigns">
									<a className="mt-5 inline-flex items-center gap-2 text-base font-bold text-[#0B6E4F] no-underline hover:underline">
										Browse petitions <ArrowRight size={18} aria-hidden="true" />
									</a>
								</Link>
							</div>
						</div>
					</section>

					{/* Premium */}
					<section id="premium" className="scroll-mt-20 bg-[#0B6E4F] py-16 text-white">
						<div className="mx-auto max-w-6xl px-4 md:flex md:items-center md:justify-between md:gap-10">
							<div className="max-w-3xl">
								<Star className="text-[#18C73E]" size={32} aria-hidden="true" />
								<h2 className="mb-0 mt-4 text-3xl font-extrabold text-white md:text-4xl">Need more help? Go Premium.</h2>
								<p className="mb-0 mt-3 text-base leading-relaxed text-white/90 md:text-lg">
									Connect with professionals who can help with your issue. Now available: Professional Petition Review, Legal Letters Sent on Your Behalf, and SMS Updates.
								</p>
							</div>
							<Link href="/services">
								<a className="mt-6 inline-flex shrink-0 items-center gap-2 rounded-full bg-[#18C73E] px-7 py-4 text-lg font-bold text-gray-900 no-underline hover:bg-[#12A833] md:mt-0">
									See plans <ArrowRight size={20} aria-hidden="true" />
								</a>
							</Link>
						</div>
					</section>

					{/* Organisations */}
					<section id="organisations" className="scroll-mt-20 bg-white py-16">
						<div className="mx-auto max-w-6xl px-4 md:flex md:items-center md:justify-between md:gap-10">
							<div className="max-w-3xl">
								<Building2 className="text-[#0B6E4F]" size={32} aria-hidden="true" />
								<h2 className="mb-0 mt-4 text-3xl font-extrabold text-gray-900 md:text-4xl">For organisations</h2>
								<p className="mb-0 mt-3 text-base leading-relaxed text-gray-700 md:text-lg">
									NGOs, law clinics, faith groups, unions and community associations: create your organisation&apos;s page and show how you help
									people with their issues. Coming soon: a team dashboard, bulk filing and impact reports.
								</p>
							</div>
							<Link href={ORGANISATIONS_CONTACT_URL}>
								<a className="mt-6 inline-flex shrink-0 items-center gap-2 rounded-full border-2 border-[#0B6E4F] px-7 py-4 text-lg font-bold text-[#0B6E4F] no-underline hover:bg-[#0B6E4F] hover:text-white md:mt-0">
									Talk to us <ArrowRight size={20} aria-hidden="true" />
								</a>
							</Link>
						</div>
					</section>

					{/* Closing banner */}
					<section className="bg-[#18C73E] py-14">
						<div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 md:flex-row md:items-center md:justify-between">
							<p className="m-0 text-2xl font-extrabold text-gray-900 md:text-3xl">
								Don&apos;t suffer in silence. Justice starts with a record.
							</p>
							<Link href={fileHref}>
								<a className="inline-flex items-center gap-2 rounded-full bg-[#0B6E4F] px-7 py-4 text-lg font-bold text-white no-underline hover:bg-[#095a41]">
									<CheckCircle2 size={20} aria-hidden="true" /> File a Complaint
								</a>
							</Link>
						</div>
					</section>
				</main>

				<SiteFooter />
			</div>
		</>
	)
}

export default LandingPage

const SecondRowComp = ({
	img,
	text1,
	text2,
	link,
	className,
}: {
	img: string;
	text1: string;
	text2: string;
	link?: string;
	className?: string;
}): JSX.Element => {
	return (
		<div className={`arrow second-row-cards ${className || ""}`}>
			<div className="container _second-row-cards d-flex flex-column flex-md-row align-items-center">
				<div>
					<img src={`/images/${img}`} alt="" />
				</div>
				<Link href={link || "/"}>
					<div className="c-pointer d-flex flex-column align-items-md-start align-items-center">
						<span className="text-white">{text1}</span>
						<b className="fs-5 text-white">{text2}</b>
					</div>
				</Link>
			</div>
		</div>
	);
};

const secondRowContent = [
	// {
	// 	img: "hands.svg",
	// 	text1: "Download",
	// 	text2: "Our Mobile App",
	// 	link: "https://play.google.com/store/apps/details?id=com.gappsy.dashboard.www.android606daa4127835&hl=en",
	// },
	{
		// Owner's sentence: "Have Professional Petition Review, Legal Letters Sent on Your Behalf, and receive SMS Updates."
		img: "donor.svg",
		text1: "Have",
		text2: "Professional Petition Review, Legal Letters Sent on Your Behalf, and receive SMS Updates.",
		link: "/services",
		className: "pp-services-item",
	},
	{
		img: "Bulls eye.svg",
		text1: "Become",
		text2: "An Ambassador",
		link: "/ambassador",
	},
];

const HeroWrapper = styled.div`
	.c-pointer {
		cursor: pointer;
	}
	/* Black band: the services sentence is long, so it gets the wide slot and wraps in balanced lines. */
	.second-row {
		flex-wrap: wrap;
		gap: 0.75rem 1.5rem;
	}
	.second-row-cards {
		min-width: 0;
	}
	.pp-services-item {
		flex: 1 1 100%;
		max-width: 640px;
		._second-row-cards {
			gap: 0.25rem 0.75rem;
		}
		b {
			display: block;
			max-width: 34em;
			font-size: 1.05rem !important;
			line-height: 1.35;
			text-align: center;
			text-wrap: balance;
		}
	}
	@media (min-width: 768px) {
		.second-row {
			flex-wrap: nowrap;
		}
		.pp-services-item {
			flex: 0 1 640px;
			b {
				font-size: 1.15rem !important;
				text-align: left;
			}
		}
	}
`

/**
 * Backward compatibility: "/" used to be the auth page. Old emailed links such
 * as /?mode=verify%20token&token=... or /?mode=signup must keep working, so
 * redirect any request carrying ?mode= or ?token= to /login with the same query.
 */
export const getServerSideProps: GetServerSideProps = async (ctx) => {
	const query = ctx?.query || {}
	if (query.mode !== undefined || query.token !== undefined) {
		const resolved = ctx.resolvedUrl || ""
		const idx = resolved.indexOf("?")
		const search = idx >= 0 ? resolved.slice(idx) : ""
		return {
			redirect: {
				permanent: false,
				destination: `/login${search}`,
			},
		}
	}
	return { props: {} }
}
