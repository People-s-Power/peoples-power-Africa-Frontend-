import { useCompatQuery } from "@/apollo/use-compat-query"
import React, { useState, useEffect } from "react"
import { Dropdown } from "rsuite"
import ReactTimeAgo from "react-time-ago"
import Link from "next/link"
import StartPetition from "@/workspace/components/modals/StartPetition"
import CreateVictories from "@/workspace/components/modals/CreateVictories"
import { GET_ORGANIZATIONS, GET_ORGANIZATION } from "@/workspace/apollo/queries/orgQuery"
import { useQuery } from "@apollo/client"
import { apollo } from "apollo"
import { IOrg } from "types/Applicant.types"
import { ToastContainer, toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import AddUpdates from "@/workspace/components/modals/AddUpdates"
import axios from "axios"
import ShareModal from "@/components/modals/ShareModal"
import Interaction from "@/workspace/components/Interaction"
import HideComp from "@/components/HideComp"
import { SERVER_URL } from "utils/constants"
import { FOLLOW } from "@/workspace/apollo/queries/generalQuery"
import { print } from "graphql"
import UnHideComp from "@/components/UnHideComp"
import ImageCarousel from "@/workspace/components/ImageCarousel"

interface IProps {
	petition: any;
	timeLine?: boolean;
}

const PetitionComp = ({ petition, timeLine }: IProps): JSX.Element => {
	const author = useRecoilValue(UserAtom)
	const [open, setOpen] = useState(false)
	const handelPetition = () => setOpenPetition(!openPetition)
	const [openPetition, setOpenPetition] = useState(false)
	const handelVictory = () => setOpenVictory(!openVictory)
	const [openVictory, setOpenVictory] = useState(false)
	const handelUpdates = () => setOpenUpdates(!openUpdates)
	const [openUpdates, setOpenUpdates] = useState(false)
	const [orgs, setOrgs] = useState<IOrg[]>([])
	const [following, setFollowing] = useState(false)

	const [show, setShow] = useState(false)

	const toggle = val => {
		setShow(val)
	}

	useCompatQuery(GET_ORGANIZATIONS, {
		variables: { ID: String(author?.id ?? "") },
		client: apollo,
		onCompleted: (data) => {
			// console.log(data.getUserOrganizations)
			setOrgs(data.getUserOrganizations)
		},
		onError: (err) => {
			// console.log(err)
		},
	})

	author?.orgOperating.map((org) => {
		useCompatQuery(GET_ORGANIZATION, {
			variables: { ID: String(org ?? "") },
			client: apollo,
			onCompleted: (data) => {
				// console.log(data)
				setOrgs([...orgs, data.getOrganzation])
			},
			onError: (err) => {
				console.log(err.message)
			},
		})
	})

	const deletePetition = () => {
		axios.delete(`petition/single/${petition.id}`).then((response) => {
			console.log(response.data)
			toast("Petition Deleted Successfully")
		})
		// .then((error) => {
		//     console.log(error);
		//     toast.warn("Oops an error occoured!")
		// })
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

	function searchForValue(id) {
		let matchingStrings = false;
		for (const string of author.following) {
			if (string.includes(id)) {
				matchingStrings = true
			}
		}
		return matchingStrings;
	}

	return (
		<div>
			{show === false && <div className={timeLine ? "p-3 mb-3" : "p-3 border rounded-md mb-3"}>
				<div className="border-b border-gray-200">
					<div className="flex">
						<Link href={`/user?page=${petition?.author._id}`}>
							<div className="flex cursor-pointer">
								<img className="w-12 h-12 rounded-full" src={petition.author?.image} alt="" />
								<div className="ml-2 w-full">
									<div className="text-base capitalize">
										{petition.author.name} <span className="text-xs">{author?.id === petition.author._id ? ". You" : ""}</span>
									</div>
									<div className="text-xs">
										<ReactTimeAgo date={new Date(petition.createdAt)} />
									</div>
								</div>
							</div>
						</Link>

						{timeLine ? searchForValue(petition.author._id) ? null : <div className="w-[15%] ml-auto text-sm">
							{following ? <span>Following</span> : <span onClick={() => follow(petition.author._id)} className="cursor-pointer">+ Follow</span>}
						</div> : <HideComp id={petition._id} toggle={toggle} />}
					</div>
					<div className="text-sm my-1">{petition.author.description}</div>
				</div>
				{
					petition.promoted &&
					<div className="flex my-2">
						<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" className="bi bi-arrow-up-left-square-fill" viewBox="0 0 16 16">
							<path d="M2 0a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V2a2 2 0 0 0-2-2H2zm8.096 10.803L6 6.707v2.768a.5.5 0 0 1-1 0V5.5a.5.5 0 0 1 .5-.5h3.975a.5.5 0 1 1 0 1H6.707l4.096 4.096a.5.5 0 1 1-.707.707z" />
						</svg>
						<div className="ml-3">sponsored</div>
					</div>
				}
				<div className="p-2">
					<p className="text-lg">{petition.title}</p>
					<ImageCarousel image={petition.asset} />
					<div className="text-sm p-2 leading-loose">{petition.excerpt}</div>
					<div className="my-3 flex justify-end">
						<Link href={`/campaigns/${petition?.slug}`}>
							<button className="p-2 ml-auto w-40 bg-warning text-white">View Full Petition</button>
						</Link>
					</div>
				</div>
				<div>
					<Interaction post={petition} />
				</div>
				{/* <div className="pt-3 flex justify-between">
				<Link href={`/campaigns/${petition?.slug}`}>
					<div className="flex cursor-pointer">
						<img className="w-8 h-8 my-auto" src="/images/home/icons/ion_finger-print-sharp.png" alt="" />
						<div className="text-sm my-auto ml-2 bg-warning p-2 rounded-sm">Endorse petition</div>
					</div>
				</Link>
				<div className="flex cursor-pointer" onClick={() => setOpen(!open)}>
					<img className="w-8 h-8 my-auto" src="/images/home/icons/clarity_share-line.svg" alt="" />
					<div className="text-sm my-auto ml-2">{petition.shares} Shares</div>
				</div>
				<Link href={`/campaigns/${petition?.slug}`}>
					<div className="flex">
						<img className="w-8 h-8 my-auto" src="/images/home/icons/akar-icons_people-group.png" alt="" />
						<div className="text-sm my-auto ml-2">{petition.endorsements.length} endorsements</div>
					</div>
				</Link>
				<Dropdown placement="leftStart" title={<img className="h-6 w-6" src="/images/edit.svg" alt="" />} noCaret>
					<Link href={`/promote?slug=${petition?.slug}`}>
						<Dropdown.Item>Promote</Dropdown.Item>
					</Link>
					{author?.id === petition.author._id ? (
						<div>
							<Dropdown.Item onClick={() => handelVictory()}>Celebrate Victory</Dropdown.Item>
							<Dropdown.Item onClick={() => handelUpdates()}>Update</Dropdown.Item>
							<Dropdown.Item onClick={() => handelPetition()}>Edit</Dropdown.Item>
							<Dropdown.Item onClick={() => deletePetition()}>Delete</Dropdown.Item>
						</div>
					) : null}
				</Dropdown>
			</div> */}
				<AddUpdates open={openUpdates} handelClick={handelUpdates} petition={petition} update={null} />
				<StartPetition open={openPetition} handelClick={handelPetition} data={petition} orgs={null} />
				<CreateVictories open={openVictory} handelClick={handelVictory} victory={petition} />
				<ToastContainer />
				<ShareModal open={open} handelClick={() => setOpen(!open)} single={petition} orgs={orgs} />
			</div >}
			{show && <UnHideComp toggle={toggle} id={petition._id} />}
		</div>
	)
}

export default PetitionComp
