import React, { useState, useEffect, useCallback } from "react"
import ReactTimeAgo from "react-time-ago"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { ToastContainer, toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import Interaction from "@/workspace/components/Interaction"
import HideComp from "@/components/HideComp"
import { SERVER_URL } from "utils/constants"
import { FOLLOW } from "@/workspace/apollo/queries/generalQuery"
import axios from "axios"
import { print } from "graphql"
import Link from "next/link"
import UnHideComp from "@/components/UnHideComp"
import ImageCarousel from "@/workspace/components/ImageCarousel"
import { canonicalizeList, hashtagFor, labelFor } from "utils/taxonomy"


interface IProps {
	open?: any;
	post: any;
	openPetition?: any;
	timeLine?: boolean;
	/**
	 * Supplied by surfaces that can filter themselves by hashtag (the feed).
	 * Omitted elsewhere — profile and share views render the same chips as plain
	 * text rather than links that would navigate out of context.
	 */
	onHashtagClick?: (value: string) => void;
}

const CampComp: React.FC<IProps> = ({ post, open, openPetition, timeLine, onHashtagClick }: IProps): JSX.Element => {
	const author = useRecoilValue(UserAtom)
	// Canonicalised so historical casing drift renders as one hashtag, not several.
	const postHashtags = canonicalizeList(post?.categories)
	const [more, setMore] = useState(post.body?.length > 250 ? true : false)
	const [following, setFollowing] = useState(false)
	const [show, setShow] = useState(false)

	const toggle = val => {
		setShow(val)
	}


	function searchForValue(id) {
		let matchingStrings = false;
		for (const string of author.following) {
			if (string.includes(id)) {
				matchingStrings = true
			}
		}
		return matchingStrings;
	}

	const follow = async (id) => {
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(FOLLOW),
				variables: {
					followerId: author.id,
					followId: id,
				},
			})
			console.log(data)
			setFollowing(true)
		} catch (error) {
			console.log(error)
		}
	}

	return (
		<div>
			{
				show === false &&
				<div className={timeLine ? "p-3 mb-3" : "p-3 border rounded-md mb-3"}>
					<div className="border-b border-gray-200 pb-3">
						<div className="flex">
							<Link href={`user?page=${post.author._id}`}>
								<div className="flex cursor-pointer">
									<img className="w-12 h-12 rounded-full" src={post.author?.image} alt="" />
									<div className="ml-2 w-full">
										<div className="text-base font-bold capitalize">
											{post.author?.name} <span className="text-xs">{author?.id === post.author?._id ? ". You" : ""}</span>
										</div>
										<div className="text-base">
											created this post <ReactTimeAgo date={new Date(post.createdAt)} />
										</div>
									</div>
								</div>
							</Link>

							{timeLine ? searchForValue(post.author._id) ? null : <div className="w-[15%] ml-auto text-sm">
								{following ? <span>Following</span> : <span onClick={() => follow(post.author._id)} className="cursor-pointer"><span className="px-1 sm:hidden">+</span> Follow</span>}
							</div> : <HideComp id={post._id} toggle={toggle} />}
						</div>
						<div className="text-sm my-1">{post.author.description}</div>
					</div>
					{
						post.promoted && <div className="flex my-2">
							<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" className="bi bi-arrow-up-left-square-fill" viewBox="0 0 16 16">
								<path d="M2 0a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V2a2 2 0 0 0-2-2H2zm8.096 10.803L6 6.707v2.768a.5.5 0 0 1-1 0V5.5a.5.5 0 0 1 .5-.5h3.975a.5.5 0 1 1 0 1H6.707l4.096 4.096a.5.5 0 1 1-.707.707z" />
							</svg>
							<div className="ml-3">sponsored</div>
						</div>
					}
					{more ? (
						<div className="text-sm p-2 leading-loose">
							{post.body.slice(0, 250)}{" "}
							<span className="text-warning underline" onClick={() => setMore(!more)}>
								..see more
							</span>
						</div>
					) : (
						<div className="text-sm p-2 leading-loose">
							{post.body}
							{post.body.length > 250 ? (
								<span className="text-warning underline" onClick={() => setMore(!more)}>
									see less
								</span>
							) : null}
						</div>
					)}
					<div className="p-2">
						{postHashtags.length > 0 && (
							<div className="flex flex-wrap gap-1.5 pb-2" aria-label="Post hashtags">
								{postHashtags.map((cat) =>
									onHashtagClick ? (
										<button
											type="button"
											key={cat}
											title={labelFor(cat)}
											onClick={() => onHashtagClick(cat)}
											className="rounded-full bg-[#f1f6f2] px-2.5 py-1 text-xs font-medium text-[#2f7a55] transition-colors hover:bg-[#e2ede6]"
										>
											#{hashtagFor(cat)}
										</button>
									) : (
										<span key={cat} title={labelFor(cat)} className="rounded-full bg-[#f1f6f2] px-2.5 py-1 text-xs font-medium text-[#2f7a55]">
											#{hashtagFor(cat)}
										</span>
									)
								)}
							</div>
						)}
						<ImageCarousel image={post.asset} />
						{author?.id === post.author?._id ? (
							<div className="text-gray-400 p-1">Hello {author.name}, you can  resolve your complaint speedily by finding an expert or converting your complaint to a petition
								<button className="border border-warning p-1 mt-1 mr-4 text-black rounded-md bg-white" onClick={() => open()}>Find Expert</button>
								<button className="border border-warning p-1 mt-1 text-black rounded-md bg-white" onClick={() => openPetition()}>Start Petition</button>
							</div>
						) : null}
						{author?.id === post.author?._id && post.likes >= 10 ? (
							<div>
								<div className="text-gray-400 p-1">
									N:B : With more than 10 persons supporting this camplaint concern we recomend thatyou make this post a petition/campaign for the issues raised to
									be addresed.Making this post a petition will send your campaign to the right person/authority who will address it.
								</div>
								<button className="border border-black p-2" onClick={() => openPetition()}>Start Petition</button>
							</div>
						) : null}
						{post.isPetition === true ? (
							<div>
								<div className="text-gray-400 p-1">N:B: There is a petition for this post</div>
								<button className="border border-black p-2">View Petition</button>
							</div>
						) : null}
					</div>
					<Interaction post={post} />
					<ToastContainer />
				</div>
			}
			{show && <UnHideComp toggle={toggle} id={post._id} />}
		</div>
	)
}

export default CampComp
