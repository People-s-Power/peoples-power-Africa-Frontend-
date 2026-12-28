/**
 * /promote?slug=<petition slug or id>            promotion page: the petition, why promote, recent promoters
 * /promote?slug=...&view=true | &endorse=true    the promotion steps (audience, package, payment)
 * Older links (`&views`, `&message=true`) still work: both open the views promotion (promotion to
 * inboxes is not offered any more).
 */
import { gql, useQuery } from "@apollo/client"
import { apollo } from "apollo"
import { UserAtom } from "atoms/UserAtom"
import ChoosePromotion from "components/ChoosePromotion"
import PromoteModalComp from "components/PromoteModalComp"
import PromoteFlow from "components/promote/PromoteFlow"
import PromoterCarousel from "components/promote/PromoterCarousel"
import { PromoteShell } from "components/promote/PromoteStyles"
import FrontLayout from "layout/FrontLayout"
import Head from "next/head"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useMemo, useState } from "react"
import { useRecoilValue } from "recoil"
import { count, getRecentPromoters, Promoter, PromotionKind } from "utils/promotions"

const PETITION_FIELDS = `
	_id
	title
	slug
	target
	image
	asset { url type }
	endorsementCount
	numberOfPaidViewsCount
	promoted
	status
`
export const PROMOTE_PETITION = gql`
	query promotePetition($slug: String) {
		getPetition(slug: $slug) { ${PETITION_FIELDS} }
	}
`
export const PROMOTE_PETITION_ID = gql`
	query promotePetitionById($id: ID!) {
		getPetitionByID(id: $id) { ${PETITION_FIELDS} }
	}
`

export enum AudienceEnum {
	EVERYONE = "EVERYONE",
	INTEREST = "INTEREST",
	LOCATION = "LOCATION",
}
/** Kept for utils/formateMoney. The promotion currency is now chosen by the server (NGN or USD). */
export enum CurrencyListEnum {
	NGN = "NGN",
	GHS = "GHS",
	ZAR = "ZAR",
	USD = "USD",
}
export interface ITransactions {
	purpose: string
	length: number
}

const isObjectId = (v: string) => /^[a-f0-9]{24}$/i.test(v)
const firstImage = (p: any): string => {
	const a = (p?.asset || []).find((x: any) => x?.type !== "video" && /^https?:/.test(String(x?.url || "")))
	if (a) return a.url
	const i = Array.isArray(p?.image) ? p.image[0] : p?.image
	return /^https?:/.test(String(i || "")) ? i : ""
}

const PromoteComp = (): JSX.Element => {
	const user = useRecoilValue(UserAtom)
	const { query, isReady } = useRouter()
	const slug = String(query.slug || "").trim()
	const byId = isObjectId(slug)
	const [showChoose, setShowChoose] = useState(false)
	const [showLater, setShowLater] = useState(false)
	const [promoters, setPromoters] = useState<Promoter[]>([])
	const [petitionScoped, setPetitionScoped] = useState(true)
	const [loadingPromoters, setLoadingPromoters] = useState(true)

	const bySlug = useQuery(PROMOTE_PETITION, { client: apollo, variables: { slug }, skip: !slug || byId })
	const byIdQ = useQuery(PROMOTE_PETITION_ID, { client: apollo, variables: { id: slug }, skip: !slug || !byId })
	const petition: any = byId ? byIdQ.data?.getPetitionByID : bySlug.data?.getPetition
	const loadingPetition = byId ? byIdQ.loading : bySlug.loading

	const kind: PromotionKind | null = useMemo(() => {
		if (query.endorse !== undefined && query.endorse !== "false") return "endorsements"
		if ((query.view !== undefined && query.view !== "false") || query.views !== undefined || (query.message !== undefined && query.message !== "false")) return "views"
		return null
	}, [query])

	useEffect(() => {
		if (!isReady || kind) return
		let alive = true
		setLoadingPromoters(true)
		;(async () => {
			try {
				const mine = slug ? await getRecentPromoters(slug) : []
				if (mine.length) {
					if (alive) {
						setPromoters(mine)
						setPetitionScoped(true)
					}
					return
				}
				const all = await getRecentPromoters()
				if (alive) {
					setPromoters(all)
					setPetitionScoped(false)
				}
			} catch {
				if (alive) setPromoters([])
			} finally {
				if (alive) setLoadingPromoters(false)
			}
		})()
		return () => {
			alive = false
		}
	}, [isReady, slug, kind])

	const image = firstImage(petition)
	const title = petition?.title

	return (
		<FrontLayout showFooter={false}>
			<>
				<Head>
					<title>{title ? `Promote: ${title} | People Power` : "Promote a petition | People Power"}</title>
				</Head>
				<PromoteShell className="pp-promote">
					{kind ? (
						<div className="narrow">
							{loadingPetition ? (
								<div className="card pad">Loading petition…</div>
							) : petition ? (
								<PromoteFlow petition={{ _id: petition._id, slug: petition.slug, title, image }} initialKind={kind} />
							) : (
								<NoPetition />
							)}
						</div>
					) : (
						<div className="wrap">
							<ChoosePromotion show={showChoose} onHide={() => setShowChoose(false)} />
							<PromoteModalComp show={showLater} onHide={() => setShowLater(false)} />
							{!slug ? (
								<NoPetition />
							) : (
								<>
									<span className="eyebrow">📣 Promote</span>
									<h1 className="pt">Get more people behind this petition</h1>
									<p className="sub">Show it to the right people on People Power, by country, region or cause. Pay from your wallet or by card.</p>
									<div className="grid">
										<div className="card" data-testid="petition-card">
											<div className="petition-media">
												{/* eslint-disable-next-line @next/next/no-img-element */}
												{image ? <img src={image} alt="" /> : <img src="/images/logo.svg" alt="" style={{ objectFit: "contain", padding: 40 }} />}
											</div>
											<div className="pad">
												<h2 className="petition-title">{loadingPetition ? "Loading…" : title || "Petition not found"}</h2>
												{petition?.target && (
													<p className="meta">
														<b>Campaign target:</b> {petition.target}
													</p>
												)}
												{petition && (
													<div className="stats">
														<div className="stat">
															<b>{count(petition.endorsementCount || 0)}</b>signatures
														</div>
														<div className="stat">
															<b>{count(petition.numberOfPaidViewsCount || 0)}</b>promoted views bought
														</div>
														{petition.promoted && (
															<div className="stat" style={{ background: "#e2f4ea" }}>
																<b style={{ color: "#0B6E4F" }}>● Live</b>being promoted
															</div>
														)}
													</div>
												)}
											</div>
										</div>
										<div className="card pad" data-testid="promote-panel">
											<p style={{ margin: 0, fontWeight: 700, fontSize: 17 }}>Hello {user?.firstName || user?.name?.split(" ")[0] || "there"},</p>
											<p className="sub" style={{ margin: "4px 0 0" }}>
												let our community of supporters know about this campaign for support and more endorsements by promoting it.
											</p>
											<ul className="bullets">
												<li>
													<span className="tick">✓</span>
													<span>Promoting pushes it to interested supporters who will endorse it and help you reach your campaign goal.</span>
												</li>
												<li>
													<span className="tick">✓</span>
													<span>Our community of supporters can also help: anyone can promote a campaign they care about.</span>
												</li>
												<li>
													<span className="tick">✓</span>
													<span>Pay in Naira (wallet or Paystack) in Nigeria, or in US dollars (wallet or card via Stripe) anywhere else.</span>
												</li>
											</ul>
											<div className="actions">
												<button type="button" className="btn primary block" onClick={() => setShowChoose(true)} disabled={!petition}>
													Promote now
												</button>
												<button type="button" className="btn link" onClick={() => setShowLater(true)}>
													I will promote later
												</button>
											</div>
										</div>
									</div>
									<PromoterCarousel
										items={promoters}
										loading={loadingPromoters}
										title={petitionScoped && promoters.length ? "People who promoted this petition" : "Recent promoters on People Power"}
									/>
									<div className="how">
										<div className="how-step">
											<span className="n">1</span>
											<b>Choose your audience</b>
											<span>Everyone, or members by country, region and cause, with a live estimate.</span>
										</div>
										<div className="how-step">
											<span className="n">2</span>
											<b>Pick a package</b>
											<span>Views or signatures. Prices in your currency, set automatically.</span>
										</div>
										<div className="how-step">
											<span className="n">3</span>
											<b>Pay by wallet or card</b>
											<span>Your promotion starts as soon as payment is confirmed.</span>
										</div>
									</div>
								</>
							)}
						</div>
					)}
				</PromoteShell>
			</>
		</FrontLayout>
	)
}

const NoPetition = () => (
	<div className="card pad" style={{ textAlign: "center" }}>
		<h1 className="pt" style={{ fontSize: 22 }}>
			Choose a petition to promote
		</h1>
		<p className="sub">Open a petition and tap Promote, or pick one from your dashboard.</p>
		<div className="actions" style={{ maxWidth: 360, margin: "0 auto" }}>
			<Link href="/mycamp">
				<a className="btn primary block">My petitions</a>
			</Link>
			<Link href="/campaigns">
				<a className="btn ghost block">Browse petitions</a>
			</Link>
		</div>
	</div>
)

export default PromoteComp
