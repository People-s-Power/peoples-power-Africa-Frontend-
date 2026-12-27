/**
 * /services: public page for the People Power services (phase 1 + SMS).
 * Sections #review, #letters, #sms. Prices and turnaround come from GET /pp-services/catalog; if it fails the
 * page says "Price shown at checkout". Request buttons go to /services/request?type=review|letter (log-in first
 * for signed-out visitors, returning here via next=); SMS goes to the Settings SMS panel.
 */
import SEO from "components/SEO"
import SiteFooter from "components/site/SiteFooter"
import SiteNav from "components/site/SiteNav"
import { Disclaimer, Shell } from "components/services/ServicesUi"
import useCatalog from "components/services/useCatalog"
import { ArrowRight, FileCheck2, Mail, Smartphone } from "lucide-react"
import Link from "next/link"
import React, { useEffect, useState } from "react"
import styled from "styled-components"
import { Currency, loginHref, money, ServiceType, signedIn, SMS_SETTINGS_HREF, Tier, turnaround } from "utils/ppServices"

/** How members pay: Paystack or the wallet in Nigeria (NGN), card checkout everywhere else (USD). */
const payText = (cur: Currency | null | undefined): string =>
	cur === "NGN" ? "Pay with Paystack or your People Power wallet." : cur === "USD" ? "Pay by card on a secure checkout page." : "Pay securely online."
const reviewSteps = (cur: Currency | null | undefined) => [
	["Pick your petition", "Choose one of your petitions and tell us anything you are unsure about. You can add up to 3 documents."],
	["Pay securely", `${payText(cur)} Your request goes to our team as soon as it is paid.`],
	["We review it", "A People Power reviewer checks your facts, who the petition is addressed to, your demands, the tone, and personal details that should not be public."],
	["You decide", "You get a checklist, notes and suggested edits to the title, aim and text. Accept the edits with one tap, or ask for one revision."],
]
const letterSteps = (cur: Currency | null | undefined) => [
	["Tell us who and what", "Who the letter is for, what you want them to do, the facts, and any deadline. Link it to your petition if you have one."],
	["Pay securely", payText(cur)],
	["We draft the letter", "Our team writes a clear, formal letter for you to read."],
	["You approve it", "Approve the letter or ask for changes. Nothing is sent until you approve it."],
	["We send it", "We email it from mail@peoplespower.live in your name, with you in copy. The letter says it is sent by People Power at your request."],
]
const SMS_STEPS = [
	["Add your phone", "In Settings, add your phone number and confirm it with the code we text you."],
	["Choose your updates", "Your requests, letters, news on petitions you started or support, and victories."],
	["Stop any time", "Texts come from PeoplePower. Reply STOP to unsubscribe."],
]

const ServicesPage = (): JSX.Element => {
	const cat = useCatalog()
	const [isIn, setIsIn] = useState(false)
	useEffect(() => setIsIn(signedIn()), [])
	const reqHref = (type: ServiceType) => {
		const path = `/services/request?type=${type}`
		return isIn ? path : loginHref(path)
	}
	const smsHref = isIn ? SMS_SETTINGS_HREF : loginHref(SMS_SETTINGS_HREF)

	const Prices = ({ type }: { type: ServiceType }) => {
		if (cat.loading)
			return (
				<div className="prices" aria-busy="true">
					<div className="skel" style={{ width: "70%" }} />
					<div className="skel" style={{ width: "55%" }} />
				</div>
			)
		if (cat.failed) return <p className="price-fallback">Price shown at checkout</p>
		return (
			<ul className="prices">
				{(["standard", "urgent"] as Tier[]).map((tier) => {
					const it = cat.find(type, tier)
					const p = cat.priceOf(it)
					if (!it || !p) return null
					return (
						<li key={tier}>
							<span className="tname">{tier === "urgent" ? "Urgent" : "Standard"}</span>
							<span className="tprice">{money(p.minor, p.currency)}</span>
							<span className="ttime">{turnaround(it.turnaroundHours)}</span>
						</li>
					)
				})}
			</ul>
		)
	}

	const Steps = ({ steps }: { steps: string[][] }) => (
		<ol className="steps">
			{steps.map(([t, d], i) => (
				<li key={t}>
					<span className="num" aria-hidden="true">
						{i + 1}
					</span>
					<div className="stxt">
						<b>{t}</b>
						<span>{d}</span>
					</div>
				</li>
			))}
		</ol>
	)

	return (
		<>
			<SEO
				title="Petition review, letters and SMS updates"
				description="Have Professional Petition Review, Legal Letters Sent on Your Behalf, and receive SMS Updates on People Power."
				path="/services"
			/>
			<div className="min-h-screen bg-white">
				<SiteNav />
				<Page>
					<Shell>
						<section className="hero">
							<div className="wrap-wide">
								<p className="eyebrow">People Power services</p>
								<h1 className="h1">Get help to be heard</h1>
								<p className="lead">
									Have <b>Professional Petition Review</b>, <b>Legal Letters Sent on Your Behalf</b>, and receive <b>SMS Updates</b>.
								</p>
								<div className="hero-btns">
									<Link href={reqHref("review")}>
										<a className="pbtn">Get my petition reviewed</a>
									</Link>
									<Link href={reqHref("letter")}>
										<a className="pbtn ghost">Send a letter</a>
									</Link>
								</div>
								<nav className="jump" aria-label="On this page">
									<a href="#review">
										<FileCheck2 size={16} aria-hidden="true" /> Petition review
									</a>
									<a href="#letters">
										<Mail size={16} aria-hidden="true" /> Letters
									</a>
									<a href="#sms">
										<Smartphone size={16} aria-hidden="true" /> SMS updates
									</a>
								</nav>
								{isIn && (
									<p className="mine">
										<Link href="/services/requests">
											<a>
												See my requests <ArrowRight size={15} aria-hidden="true" />
											</a>
										</Link>
									</p>
								)}
							</div>
						</section>

						<section id="review" className="svc">
							<div className="wrap-wide grid2">
								<div className="intro">
									<span className="ico">
										<FileCheck2 size={26} aria-hidden="true" />
									</span>
									<h2 className="h2">Professional Petition Review</h2>
									<p className="ptxt">
										A second pair of eyes before you share widely. We check that your petition is clear, addressed to the right office and
										asks for specific action, and we suggest edits you can accept in one tap.
									</p>
									<Prices type="review" />
									<Link href={reqHref("review")}>
										<a className="pbtn dark">Get my petition reviewed</a>
									</Link>
								</div>
								<Steps steps={reviewSteps(cat.currency)} />
							</div>
						</section>

						<section id="letters" className="svc alt">
							<div className="wrap-wide grid2">
								<div className="intro">
									<span className="ico">
										<Mail size={26} aria-hidden="true" />
									</span>
									<h2 className="h2">Legal Letters Sent on Your Behalf</h2>
									<p className="ptxt">
										A formal letter to the person or office that can fix the problem: a demand, a complaint, or a follow-up on your petition.
										You approve every word before we send it.
									</p>
									<Prices type="letter" />
									<Link href={reqHref("letter")}>
										<a className="pbtn dark">Send a letter</a>
									</Link>
								</div>
								<Steps steps={letterSteps(cat.currency)} />
							</div>
						</section>

						<section id="sms" className="svc">
							<div className="wrap-wide grid2">
								<div className="intro">
									<span className="ico">
										<Smartphone size={26} aria-hidden="true" />
									</span>
									<h2 className="h2">SMS Updates</h2>
									<p className="ptxt">
										Get a text when something happens: your request is ready, your letter was sent, or a petition you care about has news.
									</p>
									<Link href={smsHref}>
										<a className="pbtn dark">Turn on SMS updates</a>
									</Link>
								</div>
								<Steps steps={SMS_STEPS} />
							</div>
						</section>

						<section className="legal">
							<div className="wrap-wide">
								<Disclaimer />
							</div>
						</section>
					</Shell>
				</Page>
				<SiteFooter />
			</div>
		</>
	)
}

export default ServicesPage

const Page = styled.main`
	.hero {
		background: #ebffeb;
		border-bottom: 1px solid #8fe3a2;
		padding: 28px 0 24px;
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
		max-width: 680px;
		font-size: 17px;
		line-height: 1.5;
		color: #1f2937;
		b {
			color: #00401c;
			font-weight: 700;
		}
	}
	.hero-btns {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
	.jump {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 18px;
		a {
			display: inline-flex;
			align-items: center;
			gap: 6px;
			padding: 6px 12px;
			border-radius: 999px;
			background: #fff;
			border: 1px solid #8fe3a2;
			color: #0b6e4f;
			font-size: 13px;
			font-weight: 600;
			text-decoration: none;
		}
	}
	.mine {
		margin: 14px 0 0;
		a {
			display: inline-flex;
			align-items: center;
			gap: 4px;
			color: #0b6e4f;
			font-weight: 700;
			font-size: 14px;
			text-decoration: underline;
		}
	}
	.svc {
		padding: 32px 0;
		scroll-margin-top: 80px;
	}
	.svc.alt {
		background: #f3f8f5;
	}
	.grid2 {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
	}
	.intro {
		min-width: 0;
	}
	.ico {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		border-radius: 14px;
		background: #0b6e4f;
		color: #fff;
		svg {
			color: #fff;
		}
	}
	.h2 {
		margin: 12px 0 6px;
		font-size: 22px;
		line-height: 1.25;
		font-weight: 800;
		color: #00401c;
	}
	.ptxt {
		margin: 0 0 14px;
		font-size: 15px;
		color: #374151;
	}
	.prices {
		display: grid;
		gap: 8px;
		margin: 0 0 16px;
		padding: 0;
		list-style: none;
		li {
			display: flex;
			flex-wrap: wrap;
			align-items: baseline;
			gap: 4px 10px;
			padding: 10px 12px;
			border: 1px solid #8fe3a2;
			border-radius: 12px;
			background: #fff;
		}
		.tname {
			min-width: 76px;
			font-size: 14px;
			font-weight: 700;
			color: #111827;
		}
		.tprice {
			font-size: 18px;
			font-weight: 800;
			color: #0b6e4f;
		}
		.ttime {
			font-size: 13px;
			color: #4b5563;
		}
	}
	.price-fallback {
		display: inline-block;
		margin: 0 0 16px;
		padding: 8px 12px;
		border-radius: 10px;
		background: #f3f4f6;
		font-size: 14px;
		font-weight: 600;
		color: #374151;
	}
	.steps {
		display: grid;
		gap: 10px;
		margin: 0;
		padding: 0;
		list-style: none;
		min-width: 0;
		li {
			display: flex;
			gap: 12px;
			padding: 14px;
			border-radius: 14px;
			background: #fff;
			border: 1px solid #e5e7eb;
		}
		.num {
			flex: none;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 30px;
			height: 30px;
			border-radius: 50%;
			background: #18c73e;
			color: #111827;
			font-size: 14px;
			font-weight: 800;
		}
		.stxt {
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
	}
	.legal {
		padding: 8px 0 36px;
	}
	@media (min-width: 768px) {
		.hero {
			padding: 48px 0 40px;
		}
		.h1 {
			font-size: 40px;
		}
		.lead {
			font-size: 19px;
		}
		.svc {
			padding: 48px 0;
		}
		.grid2 {
			grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
			gap: 40px;
			align-items: start;
		}
		.h2 {
			font-size: 28px;
		}
	}
`
