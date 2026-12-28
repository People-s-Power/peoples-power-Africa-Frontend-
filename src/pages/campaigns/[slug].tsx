/* eslint-disable no-var */
import { useQuery } from "@apollo/client"
import { apollo } from "apollo"
import axios from "axios"
import { UserAtom } from "atoms/UserAtom"
import LoginModal from "components/auth/login/modal/LoginModal"
import SignPetitionBox from "components/campaign-comp/SignPetitionBox"
import Endorsements from "components/campaign-comp/Endorsements"
import FrontLayout from "layout/FrontLayout"
import Head from "next/head"
import { ParsedUrlQuery } from "querystring"
import React, { Fragment, useEffect, useState } from "react"
import ReactMarkdown from "react-markdown"
import { useRecoilValue } from "recoil"
import styled from "styled-components"
import { ICampaign, IEndorsement } from "types/Applicant.types"
import Link from "next/link"
import router, { useRouter } from "next/router"
import { PETITION_SIGNATURES, SINGLE_PETITION } from "apollo/queries/petitionQuery"
import AddUpdates from "components/modals/AddUpdates"
import type { InferGetServerSidePropsType, GetServerSideProps } from 'next'
import { SERVER_URL } from "utils/constants"
import { GoLiveButton } from "components/live/GoLive"
import { print } from "graphql"
import useActiveAccount from "hooks/useActiveAccount"
import { fetchSignatures, Signature } from "utils/petitionSigning"
import PetitionServicesBox from "components/services/PetitionServicesBox"

// const io = socket(SERVER_URL, {
// 	extraHeaders: {
// 		authorization: Cookies.get("token") || "",
// 	},
// });


export interface Update {
	asset: Asset
	body: string
	image: string
}
export class Asset {
	url: string;
	type: AssetEnum;
}

export enum AssetEnum {
	image = 'image',
	video = 'video'
}


type SignatureData = { count: number; signatures: Signature[] } | null

export const getServerSideProps: GetServerSideProps<{ repo: ICampaign; signatureData: SignatureData }> = async (ctx) => {
	const slug = ctx?.query?.slug
	const [main, sigs] = await Promise.all([
		axios.post(SERVER_URL + "/graphql", { query: print(SINGLE_PETITION), variables: { slug } }).catch(() => null),
		// Separate request so the page still renders if the signature fields are unavailable.
		axios.post(SERVER_URL + "/graphql", { query: print(PETITION_SIGNATURES), variables: { slug } }).catch(() => null),
	])
	const repo = main?.data?.data?.getPetition
	if (!repo) return { notFound: true }
	const p = sigs?.data?.data?.getPetition
	const signatureData: SignatureData = p
		? {
				count: typeof p.endorsementCount === "number" ? p.endorsementCount : (p.endorsements || []).length,
				signatures: p.endorsements || [],
		  }
		: null
	return {
		props: {
			repo,
			signatureData,
		},
	};
}

const SingleCampaignPage = ({ repo, signatureData }: InferGetServerSidePropsType<typeof getServerSideProps>): JSX.Element => {
	// console.log(repo)
	const [endorsements, setEndorsements] = useState<IEndorsement[]>([])
	const [isLiked, setIsLiked] = useState(false)
	const [showEndorsement, setShowEndorsement] = useState(false)
	const [showLogin, setShowLogin] = useState(false)
	const { query, replace, asPath } = useRouter()
	const user = useRecoilValue(UserAtom)
	const { account, isOrg, orgId } = useActiveAccount()
	// Signatures (= endorsements). Count and list update as soon as someone signs.
	const [signatureCount, setSignatureCount] = useState<number>(signatureData?.count ?? 0)
	const [signatures, setSignatures] = useState<Signature[]>(signatureData?.signatures || [])
	const [countUnknown, setCountUnknown] = useState(!signatureData)
	const [resume, setResume] = useState(false)
	const [update, setUpdate] = useState<Update[]>([])
	const [open, setOpen] = useState(false)
	const [camp, setCamp] = useState<any>(null)
	const [single, setSingle] = useState(null)
	const [likes, setLikes] = useState([])

	// useQuery(SINGLE_PETITION, {
	// 	client: apollo,
	// 	variables: { slug: query.slug },
	// 	onCompleted: (data) => {
	// 		// console.log(data)
	// 		setCamp(data.getPetition)
	// 		setEndorsements(data.getPetition.comments)
	// 		setUpdate(data.getPetition.updates)
	// 		setLikes(data.getPetition.likes)
	// 	},
	// 	onError: (err) => console.log(err),
	// })
	useEffect(() => {
		// console.log(repo)
		setCamp(repo)
		setEndorsements(repo.comments || [])
		setUpdate(repo.updates || [])
		setLikes(repo.likes || [])
	}, [])

	// The page may come from a cache: refresh the count in the browser.
	useEffect(() => {
		if (!repo?.slug) return
		fetchSignatures(repo.slug).then((d) => {
			if (!d) return
			setSignatureCount(d.count)
			setSignatures(d.signatures)
			setCountUnknown(false)
		})
	}, [repo?.slug])

	// ?sign=1: back from sign-up / log-in to finish a signature.
	useEffect(() => {
		if (query?.sign === "1") setResume(true)
	}, [query?.sign])

	const clearResumeFlag = () => {
		setResume(false)
		if (query?.sign) replace(asPath.replace(/([?&])sign=1(&|$)/, (_m, a, b) => (b ? a : "")).replace(/[?&]$/, ""), undefined, { shallow: true }).catch(() => null)
	}

	const actorId = String(isOrg ? orgId : user?.id || (user as any)?._id || "")
	const actor = { id: actorId, isOrg: !!isOrg, name: isOrg ? account?.name : user?.name, orgId: isOrg ? orgId : undefined }

	const onSigned = (signature: Signature, count: number | null) => {
		setSignatures((list) => [signature, ...list.filter((s) => s.id !== signature?.id)])
		setSignatureCount((n) => (typeof count === "number" ? count : n + 1))
		setCountUnknown(false)
	}

	// const handleLike = async () => {
	// 	// io.emit("likeCampaign", { id: camp?.id });
	// 	console.log("handlike")
	// }

	// const viewCamp = async () => {
	// 	if (!user) return
	// 	const data = {
	// 		userId: user?.id,
	// 	}
	// 	const res = await axios.put(`/campaign/viewCamp/${camp?._id}`, data)
	// 	// console.log(res)
	// }

	// useEffect(() => {
	// if (camp?.likes?.includes(user?.id)) {
	// 	setIsLiked(true)
	// } else {
	// 	setIsLiked(false)
	// }
	// viewCamp()
	// }, [camp, user])

	let target = 2000

	return (
		<Fragment>
			<Head>
				<title key="title">{`Petition || ${repo?.title || ""}`}</title>

				<meta key="og:type" property="og:type" content="website" />
				<meta key="og:title" property="og:title" content={repo?.title || repo?.body || repo?.caption || repo?.name} />
				<meta key="description" name="description" content={(repo?.excerpt || repo?.body || "").slice(0, 300)} />
				<meta key="og:description" property="og:description" content={repo?.body} />
				<meta key="og:image" property="og:image" content={repo?.asset?.[0]?.url || "https://peoplespower.live/og-image.png"} />
				<meta key="og:url" property="og:url" content={`https://peoplespower.live/campaigns/${repo?.slug}`} />
				<meta key="og:site_name" property="og:site_name" content="People Power" />

				<meta key="twitter:title" name="twitter:title" content={repo?.title || repo?.body || repo?.caption || repo?.name} />
				<meta key="twitter:description" name="twitter:description" content={repo?.body} />
				<meta key="twitter:image" name="twitter:image" content={repo?.asset?.[0]?.url || "https://peoplespower.live/og-image.png"} />

			</Head>
			<FrontLayout showFooter={false}>
				<Wrapper className="single-camp py-4 ">
					<LoginModal show={showLogin} onHide={() => setShowLogin(false)} />
					<div className="container inner py-2">
						<div className="">
							<main className="single-camp-wrap px-2 d-flex flex-column flex-md-row align-items-sm-start justify-content-sm-between">
								<div className="sec-1 lg:pl-5 mb-5 left lg:w-[50%]">
									<div className="top">
										<h1 className="m-0 p-0 text-warning fw-bold mb-3 fs-4">Explore Petition</h1>
										<div className="grid grid-flow-col auto-cols-auto grid-flow-row auto-rows-auto gap-1">
											{
												camp?.asset?.slice(0, 4).map((image, index) =>
													image.type === 'image' ? <img key={index} className="w-full h-80 rounded-md object-cover" src={image.url} alt="" />
														: <video
															src={image.url}
															autoPlay muted
															key={index}
															className="embed-responsive-item w-full object-cover h-80"
														>
															<source src={image.url} type="video/mp4" />
														</video>
												)
											}
										</div>
										{/* <div className="d-flex  share-like align-items-center">
											<a
												className={`btn rounded-circle me-5 like-btn 
                   								 ${isLiked ? "bg-sky text-primary" : "text-muted"}`}
												onClick={() => {
													user?.id !== camp?.author?._id && handleLike()
												}}
											>
												<i className="fas fa-thumbs-up small"></i>
											</a>
											<CampaignShareMenuList camp={camp}>
												<button className="btn p-0 px-0">
													<i className="fas fa-share small text-muted"></i>
												</button>
											</CampaignShareMenuList>
										</div> */}
									</div>
									<h3 className="mb-0 p-0 fw-bold m-0 capitalize">{camp?.title}</h3>
									<div className="m-0 mt-2 fw-bold flex">
										<img className="w-8 h-8 rounded-full" src={camp?.author?.image} alt="" />
										<p className="ml-3 my-auto">
											{`${camp?.author?.name}`} launched this Petition to {camp?.target}
										</p>
									</div>
									<div className="fs-5 my-3">{camp?.body}</div>
									<Link href={`/report?page=${camp?._id}`}>
										<div className="text-red-500 cursor-pointer">Report Abuse</div>
									</Link>
									{camp?.slug && <GoLiveButton petitionSlug={camp.slug} className="mt-3" />}
									{update.length >= 1 ? (
										<div className="bg-gray-100 p-3 mt-5">
											<div className="text-xl font-bold my-2">PETITION UPDATE</div>
											{update.map((item, i) => (
												<div key={i}>
													<div className="text-lg my-1">
														{
															item?.asset[0]?.type === 'image' ?
																<img src={item.asset[0]?.url} className="w-full h-80 rounded-md object-cover" alt="" />
																: <video
																	src={item.asset[0]?.url}
																	autoPlay muted
																	className="embed-responsive-item w-full object-cover h-80"
																>
																	<source src={item.asset[0]?.url} type="video/mp4" />
																</video>
														}
														<div className="text-sm">
															{item.body}
														</div>
														<button onClick={() => { setSingle(update[i]); setOpen(!open) }} className="bg-transparent p-2 text-warning ml-auto">
															<span>&#x270E;</span> Edit
														</button>
													</div>
												</div>
											))}
										</div>
									) : null}
								</div>

								<aside className="sec-2 align-items-center flex-column d-flex right">
									<SignPetitionBox
										camp={camp || repo}
										user={user}
										actor={actor}
										count={signatureCount}
										signatures={signatures}
										countUnknown={countUnknown}
										resume={resume}
										onSigned={onSigned}
										onResumeHandled={clearResumeFlag}
									/>

									<PetitionServicesBox camp={camp} user={user} />

									{endorsements?.length ? (
										<p className="mb-2 mt-4 w-100 text-sm font-bold text-[#00401C]">Comments</p>
									) : null}
									<div className="mb-3 w-100">
										{endorsements?.map((endorsement, i) => (
											<Endorsements endorsement={endorsement} key={i} />
										))}
									</div>

								</aside>
							</main>
						</div>
						{single !== null ? <AddUpdates open={open} handelClick={() => setOpen(!open)} update={single} petition={camp} /> : null}
					</div>
				</Wrapper>
			</FrontLayout>
		</Fragment>
	)
}

export default SingleCampaignPage


const Wrapper = styled.div`
					.camp-image {
						width: 100%;
					max-height: 30rem;
					object-fit: cover;
	}
					.mde-textarea-wrapper {
		.mde - text {
						background - color: inherit;
					border: 0;
					outline: 0;
					-webkit-box-shadow: 0;
					-moz-box-shadow: 0;
					box-shadow: 0;
					resize: none;
		}
	}
					#text {
						display: none;
	}
					`
