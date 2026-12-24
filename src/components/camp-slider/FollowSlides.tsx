import { useQuery } from "@apollo/client"
import { GET_CAMPAIGNS } from "apollo/queries/campaignQuery"
// import { UserCampaignAtom } from "atoms/UserAtom";
import React, { Fragment, useState, useEffect } from "react"
import SliderTwo from "react-slick"
// import { useRecoilValue } from "recoil";
import styled from "styled-components"
import { ICampaign } from "types/Applicant.types"
import * as timeago from "timeago.js"
import Link from "next/link"
import { apollo } from "apollo"
import { UserAtom } from "atoms/UserAtom"
import { useRecoilValue } from "recoil"
import { CONNECTIONS, FOLLOW } from "apollo/queries/generalQuery"
import { IUser } from "types/Applicant.types"
import axios from "axios"

import { SERVER_URL } from "utils/constants"
import { print } from "graphql"
import FollowButton from "components/motion/FollowButton"
const FollowSlides = () => {
	const [users, setUsers] = useState<IUser[]>([])
	const author = useRecoilValue(UserAtom)
	const [following, setFollow] = useState(false)
	// Per-card state for the follow animation (pressed -> "Following" pop with a check mark).
	const [busyId, setBusyId] = useState<string | null>(null)
	const [followedIds, setFollowedIds] = useState<string[]>([])

	const getUsers = async () => {
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(CONNECTIONS),
				variables: {
					authorId: author?.id,
				},
			})
			setUsers(data.data.connections)
		} catch (e) {
			console.log(e)
		}
	}

	useEffect(() => {
		getUsers()
	}, [])

	const follow = async (user: any) => {
		setBusyId(user?._id)
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(FOLLOW),
				variables: {
					followerId: author?.id,
					followId: user?._id,
				},
			})
			console.log(data)
			setFollow(true)
			setFollowedIds((ids) => [...ids, user?._id])
			// Let the "Following" pop play before the list refreshes.
			setTimeout(() => getUsers(), 700)
		} catch (error) {
			console.log(error.response)
		}
		setBusyId(null)
	}

	const settings = {
		infinite: false,
		speed: 500,
		slidesToShow: 3,
		slidesToScroll: 1,
		initialSlide: 0,
		autoplay: false,
		arrows: false,
		responsive: [
			{
				breakpoint: 1024,
				settings: {
					slidesToShow: 3,
					slidesToScroll: 1,
					infinite: false,
					autoplay: false,
					autoplaySpeed: 100,
				},
			},
			{
				breakpoint: 600,
				settings: {
					slidesToShow: 2,
					slidesToScroll: 2,
					initialSlide: 2,
					infinite: false,
					autoplay: false,
					autoplaySpeed: 2000,
				},
			},
			{
				breakpoint: 480,
				settings: {
					slidesToShow: 2,
					slidesToScroll: 1,
					infinite: false,
					autoplay: false,
					autoplaySpeed: 2000,
				},
			},
		],
	}

	return (
		<>
			{users.length > 0 ? (
				<div className="lg:hidden sm:block my-3 rounded-lg border border-gray-200 bg-white py-3">
					<div className="text-center font-bold text-lg my-3 sm:!mt-0 sm:!mb-2 sm:px-3 sm:!text-left sm:text-[15px]">Grow Your Supporters</div>
					{/* Native swipe row (scroll-snap) instead of a JS slider: lighter and smoother on phones. */}
					<div className="pp-hscroll gap-3 px-3 pb-1">
						{users.map((user, i) =>
							user?._id !== author?.id ? (
								<div key={i} className="w-40 text-center rounded-xl border border-gray-200 px-2 py-3 flex flex-col items-center">
									<img src={user?.image} className="w-14 mx-auto h-14 rounded-full object-cover" alt="" />
									<div className="w-full">
										<div className="text-base font-light truncate mt-1">{user?.name} </div>
										<div className="text-xs"></div>
										<FollowButton
											className="mt-2 w-full"
											onClick={() => follow(user)}
											loading={busyId === user?._id}
											followed={followedIds.includes(user?._id)}
										/>
									</div>
								</div>
							) : null
						)}
						<div className="w-40 text-center rounded-xl border border-gray-200 p-1 flex items-center justify-center">
							<Link href="/connection">
								<a className="text-warning cursor-pointer text-sm no-underline min-h-[44px] flex items-center px-3">view more</a>
							</Link>
						</div>
					</div>
					<div className="text-sm text-center mt-3">
						<Link href="/connection">
							<div className="text-warning cursor-pointer text-sm">view more connections</div>
						</Link>
					</div>
				</div>
			) : null}
		</>
	)
}

export default FollowSlides
