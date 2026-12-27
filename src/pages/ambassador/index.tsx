/**
 * /ambassador (public): what a People Power Ambassador does, who we're looking for, how it works, Apply now.
 * Signed out: Apply now -> /login?mode=signup&ambassador=true&next=/ambassador/apply. Signed in: the form, or the
 * applicant's status card (pending / approved / not approved / withdrawn) from GET /pp-ambassadors/me.
 * Copy is People Power's own (the old /about#career text was about ExpertHub-style virtual assistants).
 */
import AmbassadorStatusCard from "components/ambassador/AmbassadorStatusCard"
import SEO from "components/SEO"
import SiteFooter from "components/site/SiteFooter"
import SiteNav from "components/site/SiteNav"
import { Megaphone, MessageCircle, PenLine, Users } from "lucide-react"
import Link from "next/link"
import React, { useEffect, useState } from "react"
import styled from "styled-components"
import { AMBASSADOR_APPLY_PATH, AMBASSADOR_LOGIN_HREF, AMBASSADOR_SIGNUP_HREF, AmbassadorApplication, getMyApplication } from "utils/ambassador"
import { signedIn } from "utils/ppServices"

const DOES = [
	{ icon: PenLine, title: "Help people be heard", text: "Show people in your community how to write a clear petition and put their issue on record." },
	{ icon: Megaphone, title: "Share what matters", text: "Share petitions and updates on WhatsApp, in groups and on social media so they reach the people who can act." },
	{ icon: Users, title: "Gather support", text: "Bring people together around a cause: signature drives, community meetings and events." },
	{ icon: MessageCircle, title: "Report back", text: "Tell us what is happening on the ground, and what changed when a petition worked." },
]
const LOOKING = [
	"You care about human rights, justice or how your community is run.",
	"You are active in your community, school, church or mosque, market, union or online.",
	"You can give a few hours a month.",
	"You treat people with respect and keep their private details private.",
]
const STEPS = [
	["Apply", "Tell us about yourself, the causes you care about and where you are. It takes about 5 minutes."],
	["We review", "Our team reads every application and may contact you with questions."],
	["You hear from us", "We email you with the decision. Approved ambassadors are welcomed by the People Power team."],
]

const AmbassadorPage = (): JSX.Element => {
	const [isIn, setIsIn] = useState(false)
	const [app, setApp] = useState<AmbassadorApplication | null | undefined>(undefined)
	useEffect(() => {
		const s = signedIn()
		setIsIn(s)
		if (!s) return setApp(null)
		getMyApplication()
			.then(setApp)
			.catch(() => setApp(null)) // status unavailable: show the normal page, never an error
	}, [])
	const applyHref = isIn ? AMBASSADOR_APPLY_PATH : AMBASSADOR_SIGNUP_HREF
	const canApply = !app || app.status === "rejected" || app.status === "withdrawn"

	const ApplyBtn = ({ dark }: { dark?: boolean }) =>
		canApply ? (
			<Link href={applyHref}>
				<a className={`abtn ${dark ? "dark" : ""}`}>{app ? "Apply again" : "Apply now"}</a>
			</Link>
		) : null

	return (
		<>
			<SEO title="Become an Ambassador" description="Become a People Power Ambassador: help people in your community be heard, share petitions and gather support." path="/ambassador" />
			<div className="min-h-screen bg-white">
				<SiteNav />
				<Page>
					<section className="hero">
						<div className="inner">
							<p className="eyebrow">People Power Ambassadors</p>
							<h1 className="h1">Become an Ambassador</h1>
							<p className="lead">Help people in your community speak up, put their issues on record and be heard by those in power.</p>
							{app && <AmbassadorStatusCard app={app} onChange={setApp} />}
							<div className="btns">
								<ApplyBtn />
								{!isIn && (
									<Link href={AMBASSADOR_LOGIN_HREF}>
										<a className="alink">Already a member? Log in to apply</a>
									</Link>
								)}
							</div>
						</div>
					</section>

					<section className="sec">
						<div className="inner">
							<h2 className="h2">What ambassadors do</h2>
							<ul className="does">
								{DOES.map((d) => (
									<li key={d.title}>
										<span className="ico">
											<d.icon size={22} aria-hidden="true" />
										</span>
										<span className="dtxt">
											<b>{d.title}</b>
											<span>{d.text}</span>
										</span>
									</li>
								))}
							</ul>
						</div>
					</section>

					<section className="sec alt">
						<div className="inner two">
							<div>
								<h2 className="h2">Who we&apos;re looking for</h2>
								<ul className="ticks">
									{LOOKING.map((t) => (
										<li key={t}>{t}</li>
									))}
								</ul>
							</div>
							<div>
								<h2 className="h2">How it works</h2>
								<ol className="steps">
									{STEPS.map(([t, d], i) => (
										<li key={t}>
											<span className="num">{i + 1}</span>
											<span className="dtxt">
												<b>{t}</b>
												<span>{d}</span>
											</span>
										</li>
									))}
								</ol>
							</div>
						</div>
					</section>

					<section className="sec cta">
						<div className="inner">
							<p className="ctat">Ready to help people be heard?</p>
							<div className="btns">
								<ApplyBtn dark />
							</div>
							<p className="small">
								Ambassadors are volunteers. People Power is not a law firm and ambassadors don&apos;t give legal advice. Read our{" "}
								<Link href="/terms">
									<a>Terms of Use</a>
								</Link>{" "}
								and{" "}
								<Link href="/privacy">
									<a>Privacy Policy</a>
								</Link>
								.
							</p>
						</div>
					</section>
				</Page>
				<SiteFooter />
			</div>
		</>
	)
}

export default AmbassadorPage

const Page = styled.main`
	color: #111827;
	p *, h1 *, h2 * {
		color: inherit;
		font-size: inherit;
	}
	.inner {
		max-width: 1040px;
		margin: 0 auto;
		padding: 0 16px;
	}
	.hero {
		background: #ebffeb;
		border-bottom: 1px solid #8fe3a2;
		padding: 28px 0 26px;
	}
	.eyebrow {
		margin: 0 0 6px;
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: #0b6e4f;
	}
	.h1 {
		margin: 0 0 8px;
		font-size: 30px;
		line-height: 1.2;
		font-weight: 800;
		color: #00401c;
	}
	.lead {
		margin: 0 0 18px;
		max-width: 640px;
		font-size: 17px;
		line-height: 1.5;
		color: #1f2937;
	}
	.btns {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 16px;
	}
	.abtn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 46px;
		padding: 0 26px;
		border-radius: 999px;
		background: #18c73e;
		color: #111827;
		font-size: 16px;
		font-weight: 700;
		text-decoration: none;
		&:hover,
		&:focus {
			background: #12a833;
			color: #111827;
			text-decoration: none;
		}
		&.dark {
			background: #0b6e4f;
			color: #fff;
			&:hover,
			&:focus {
				background: #095a41;
				color: #fff;
			}
		}
	}
	.alink {
		font-size: 14px;
		font-weight: 600;
		color: #0b6e4f;
		text-decoration: underline;
		&:focus {
			color: #0b6e4f;
		}
	}
	.sec {
		padding: 32px 0;
	}
	.sec.alt {
		background: #f3f8f5;
	}
	.h2 {
		margin: 0 0 14px;
		font-size: 22px;
		line-height: 1.25;
		font-weight: 800;
		color: #00401c;
	}
	.does {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
		margin: 0;
		padding: 0;
		list-style: none;
		li {
			display: flex;
			gap: 12px;
			padding: 14px;
			border: 1px solid #e5e7eb;
			border-radius: 14px;
			background: #fff;
			min-width: 0;
		}
	}
	.ico {
		flex: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 42px;
		height: 42px;
		border-radius: 12px;
		background: #0b6e4f;
		svg {
			color: #fff;
		}
	}
	.dtxt {
		min-width: 0;
		b {
			display: block;
			font-size: 15px;
			color: #111827;
		}
		span {
			display: block;
			font-size: 14px;
			color: #4b5563;
		}
	}
	.two {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 28px;
	}
	.ticks {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 10px;
		li {
			position: relative;
			padding-left: 28px;
			font-size: 15px;
			color: #1f2937;
		}
		li::before {
			content: "✓";
			position: absolute;
			left: 0;
			top: 0;
			width: 20px;
			height: 20px;
			border-radius: 50%;
			background: #18c73e;
			color: #111827;
			font-size: 12px;
			font-weight: 800;
			display: flex;
			align-items: center;
			justify-content: center;
		}
	}
	.steps {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 10px;
		li {
			display: flex;
			gap: 12px;
			padding: 12px 14px;
			border-radius: 14px;
			background: #fff;
			border: 1px solid #e5e7eb;
		}
		.num {
			flex: none;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 28px;
			height: 28px;
			border-radius: 50%;
			background: #18c73e;
			color: #111827;
			font-size: 14px;
			font-weight: 800;
		}
	}
	.cta {
		text-align: center;
		.btns {
			justify-content: center;
		}
	}
	.ctat {
		margin: 0 0 14px;
		font-size: 20px;
		font-weight: 800;
		color: #00401c;
	}
	.small {
		margin: 16px auto 0;
		max-width: 560px;
		font-size: 13px;
		color: #4b5563;
		a {
			color: #0b6e4f;
			font-weight: 600;
			text-decoration: underline;
		}
	}
	@media (min-width: 768px) {
		.hero {
			padding: 48px 0 40px;
		}
		.h1 {
			font-size: 40px;
		}
		.h2 {
			font-size: 28px;
		}
		.sec {
			padding: 48px 0;
		}
		.does {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.two {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 40px;
		}
	}
`
