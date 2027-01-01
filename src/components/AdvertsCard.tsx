import React, { useState } from "react"
import { Dropdown } from "rsuite"
import ReactTimeAgo from "react-time-ago"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import Interaction from "./Interaction"
import FollowLink from "./FollowLink"
import HideComp from "./HideComp"
import Link from "next/link"
import UnHideComp from "./UnHideComp"
import ImageCarousel from "./ImageCarousel"

interface IProps {
	advert: any;
	timeLine?: boolean;
}

const AdvertsComp = ({ advert, timeLine }: IProps): JSX.Element => {
	const author = useRecoilValue(UserAtom)
	const [more, setMore] = useState(advert.message.length > 250 ? true : false)
	const [show, setShow] = useState(false)

	const toggle = val => {
		setShow(val)
	}

	return (
		<div>
			{show === false && <div className={timeLine ? "p-3 mb-3" : "p-3 border rounded-md mb-3"}>
				<div className=" border-b border-gray-200 pb-3">
					{/* <div className="flex justify-between"> */}
					<div className="flex">
						<Link href={`user?page=${advert.author._id}`}>
							<div className="flex cursor-pointer">
								<img className="w-12 h-12 rounded-full" src={advert.author.image} alt="" />
								<div className="ml-2 w-full">
									<div className="text-base capitalize">
										{advert.author.name} <span className="text-xs">{author?.id === advert.author._id ? ". You" : ""}</span>
									</div>
									<div className="text-xs">
										<ReactTimeAgo date={new Date(advert.createdAt)} locale="en-US" />
									</div>
								</div>
							</div>
						</Link>
						{timeLine ? <FollowLink profileId={advert.author?._id} /> : <HideComp id={advert._id} toggle={toggle} />}
					</div>
					{/* </div> */}
					<div>sponsored</div>
				</div>
				{more ? (
					<div className="text-sm p-2 leading-loose">
						{advert.message.slice(0, 250)}{" "}
						<span className="text-warning underline" onClick={() => setMore(!more)}>
							..see more
						</span>
					</div>
				) : (
					<div className="text-sm p-2 leading-loose">
						{advert.message}
						{advert.message.length > 250 ? (
							<span className="text-warning underline" onClick={() => setMore(!more)}>
								see less
							</span>
						) : null}
					</div>
				)}
				{/* <div className="text-sm p-2 leading-loose">{advert.message}</div> */}
				<div className="p-2">
					<ImageCarousel image={advert.asset} />
				</div>
				<div className="text-sm p-2 leading-loose">{advert.caption}</div>
				<div className="pt-3 flex justify-between">
					<div className="w-2/3">{advert.link}</div>
					<div>
						<a href={advert.link}>
							<button className="p-2 bg-warning text-white">{advert.action}</button>
						</a>
					</div>
					{/* <Dropdown placement="leftStart" title={<img className="h-6 w-6" src="/images/edit.svg" alt="" />} noCaret>
					{author?.id === advert.author._id && <Dropdown.Item>Edit</Dropdown.Item>}
					<Dropdown.Item>
						<span onClick={() => share()}>Share ads</span>
					</Dropdown.Item>
				</Dropdown> */}
				</div>
				<Interaction post={advert} />
			</div>
			}
			{show && <UnHideComp toggle={toggle} id={advert._id} />}
		</div>
	)
}

export default AdvertsComp
