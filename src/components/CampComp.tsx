import React, { useState, useEffect, useCallback } from "react"
import ReactTimeAgo from "react-time-ago"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { ToastContainer, toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import Interaction from "./Interaction"
import HideComp from "./HideComp"
import { SERVER_URL } from "utils/constants"
import { FOLLOW } from "apollo/queries/generalQuery"
import axios from "axios"
import { print } from "graphql"
import Link from "next/link"
import UnHideComp from "./UnHideComp"
import ImageCarousel from "./ImageCarousel"
import StartPetition from "./modals/StartPetition"
import FindExpartModal from "./modals/FindExpartModal"


interface IProps {
	open?: any;
	post: any;
	openPetition?: any;
	timeLine?: boolean;
}

const CampComp: React.FC<IProps> = ({ post, open, openPetition, timeLine }: IProps): JSX.Element => {
	const author = useRecoilValue(UserAtom)
	const [more, setMore] = useState(post.body?.length > 250 ? true : false)
	const [following, setFollowing] = useState(false)
	const [show, setShow] = useState(false)
	// "Start Petition" on this post opens the petition form pre-filled from the post.
	const [petitionOpen, setPetitionOpen] = useState(false)
	const [expertOpen, setExpertOpen] = useState(false)
	const isMine = !!author && (author.id || (author as any)._id) === (post.author?._id || post.author?.id)
	// Find Expert from a post always uses the post (the page-level modal knows nothing about it).
	const [expertMounted, setExpertMounted] = useState(false)
	const findExpert = () => {
		setExpertMounted(true)
		setExpertOpen(true)
	}
	// Stay mounted after the first open: the petition preview step lives inside StartPetition.
	const [petitionMounted, setPetitionMounted] = useState(false)
	const startPetition = () => {
		setPetitionMounted(true)
		setPetitionOpen(true)
	}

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
								{following ? <span className="inline-block pp-follow-pop">&#10003; Following</span> : <span onClick={() => follow(post.author._id)} className="cursor-pointer inline-block pp-press"><span className="px-1 sm:hidden">+</span> Follow</span>}
							</div> : <HideComp id={post._id} toggle={toggle} />}
						</div>
						<div className="text-sm my-1">{post.author.description?.slice(0, 70)} {post.author.description?.length > 100 && '...'}</div>
					</div>
					{more ? (
						<div className="text-sm p-2 leading-loose sm:text-base sm:!px-0">
							{post.body.slice(0, 250)}{" "}
							<span className="text-warning underline" onClick={() => setMore(!more)}>
								..see more
							</span>
						</div>
					) : (
						<div className="text-sm p-2 leading-loose sm:text-base sm:!px-0">
							{post.body}
							{post.body.length > 250 ? (
								<span className="text-warning underline" onClick={() => setMore(!more)}>
									see less
								</span>
							) : null}
						</div>
					)}
					<div className="p-2 sm:!px-0">
						<ImageCarousel image={post.asset} />
						{isMine && post.isPetition !== true ? (
							<div className="mt-2 flex gap-2 rounded-md border border-warning bg-[#EBFFEB] p-3 text-sm text-gray-800" role="note">
								<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="#18C73E" className="shrink-0 mt-0.5" viewBox="0 0 16 16" aria-hidden="true">
									<path d="M8 16a2 2 0 0 0 2-2H6a2 2 0 0 0 2 2zM8 1.918l-.797.161A4.002 4.002 0 0 0 4 6c0 .628-.134 2.197-.459 3.742-.16.767-.376 1.566-.663 2.258h10.244c-.287-.692-.502-1.49-.663-2.258C12.134 8.197 12 6.628 12 6a4.002 4.002 0 0 0-3.203-3.92L8 1.917z" />
								</svg>
								<div>
									<div>You can resolve your complaint speedily by finding an NGO or lawyer or converting your complaint to a petition.</div>
									<div className="mt-2 flex flex-wrap gap-2">
										<button className="pp-press border border-warning px-3 py-1 text-black rounded-md bg-white sm:min-h-[44px] sm:px-4" onClick={findExpert}>Find NGO/Lawyer</button>
										<button className="pp-press px-3 py-1 text-white rounded-md bg-warning sm:min-h-[44px] sm:px-4" onClick={startPetition}>Start Petition</button>
									</div>
								</div>
							</div>
						) : null}
						{author?.id === post.author?._id && post.likes >= 10 ? (
							<div>
								<div className="text-gray-400 p-1">
									N:B : With more than 10 persons supporting this camplaint concern we recomend thatyou make this post a petition/campaign for the issues raised to
									be addresed.Making this post a petition will send your campaign to the right person/authority who will address it.
								</div>
								<button className="border border-black p-2" onClick={startPetition}>Start Petition</button>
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
			{petitionMounted && <StartPetition open={petitionOpen} handelClick={() => setPetitionOpen(false)} orgs={null} data={null} fromPost={post} />}
			{expertMounted && <FindExpartModal author={author} open={expertOpen} handelClose={() => setExpertOpen(false)} orgs={null} fromPost={post} />}
		</div>
	)
}

export default CampComp
