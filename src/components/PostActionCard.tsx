import React from "react"
import PropTypes, { InferProps } from "prop-types"
import GoLive from "./GoLive"
import { LiveIcon, useGoLive } from "components/live/GoLive"

const PostActionCardProp = {
	authorImage: PropTypes.string,
	handelClick: PropTypes.func.isRequired,
	handelEventClick: PropTypes.func.isRequired,
	handelPetition: PropTypes.func.isRequired,
	handelOpenFindExpart: PropTypes.func.isRequired,
	count: PropTypes.any,
	refresh: PropTypes.func,
	hashtag: PropTypes.string,
	// When set, shows the Go Live button (record an event and post it as this account).
	goLiveAuthorId: PropTypes.string,
	goLiveAuthorName: PropTypes.string,
}

export default function PostActionCard({
	authorImage,
	handelClick,
	handelEventClick,
	handelPetition,
	handelOpenFindExpart,
	count,
	refresh,
	hashtag,
	goLiveAuthorId,
	goLiveAuthorName,
}: InferProps<typeof PostActionCardProp>): JSX.Element {
	const goLive = useGoLive()
	return (
		<div className="border-b border-gray-300">
			{hashtag && <div className="flex gap-3 px-3 py-2 mb-3 border-b border-b-zinc-200">
				<div className="lg:w-32 lg:h-32 w-20 h-20 flex justify-center lg:ml-20 items-center rounded-full border border-zinc-400 text-4xl font-bold">#</div>
				<div className="text lg:mt-10">
					<h1 className="text-2xl font-semibold">#{hashtag || "Social Policy"}</h1>
					<p className="text-sm text-zinc-400 my-1">202240</p>
					<div className="the-hash hidden">{hashtag}</div>
					<button className="pp-press text-white bg-warning p-3 py-2 rounded sm:min-h-[44px]">+ Follow</button>
				</div>
			</div>}
			<div className="flex items-center gap-3 px-4 pt-2 sm:!px-3">
				<img src={authorImage ? authorImage : ""} className="w-12 h-12 rounded-full shrink-0 object-cover sm:w-10 sm:h-10" alt="" />
				<button
					type="button"
					onClick={() => handelPetition()}
					className="pp-press inline-flex items-center justify-center px-6 py-2 rounded-full border border-black bg-white text-sm font-semibold whitespace-nowrap cursor-pointer sm:min-h-[44px] sm:text-[14px]"
				>
					Start Petition
				</button>
			</div>
			{/* Phones: equal columns, icon above a short label (styles/_motion.scss .pp-action-row). */}
			<div className="pp-action-row flex justify-evenly my-4 sm:!my-3">
				<div className="flex w-16 justify-between sm:hidden">
					<div onClick={() => handelClick()} className="w-6 cursor-pointer">
						<img className="w-6 h-6 my-auto" src="/images/home/icons/ic_outline-photo-camera.svg" alt="" />
					</div>
					<div onClick={() => handelClick()} className="w-6 cursor-pointer">
						<img className="w-6 h-6 my-auto" src="/images/home/icons/charm_camera-video.svg" alt="" />
					</div>
				</div>
				<div className="flex  cursor-pointer" onClick={() => handelOpenFindExpart()}>
					<img className="w-6 h-6 my-auto" src="/images/home/icons/experts.svg" alt="" />
					<div className="my-auto text-sm ml-3">Find Expert</div>
				</div>
				<div className="flex  cursor-pointer" onClick={() => handelEventClick()}>
					<img className="w-6 h-6 my-auto" src="/images/home/icons/fe_sitemap.svg" alt="" />
					<div className="my-auto text-sm ml-3">Events</div>
				</div>
				<div className="flex  cursor-pointer" onClick={() => handelClick()}>
					<img className="w-6 h-6 my-auto" src="/images/home/icons/tabler_article.svg" alt="" />
					<div className="my-auto text-sm ml-3">Make a Post</div>
				</div>
				{goLiveAuthorId ? (
					<GoLive
						authorId={goLiveAuthorId}
						authorName={goLiveAuthorName || ""}
						onPosted={() => refresh?.()}
						onStreamLive={goLive.enabled ? () => goLive.start() : undefined}
					/>
				) : (
					goLive.enabled && (
						<div className="flex  cursor-pointer" onClick={() => goLive.start()}>
							<LiveIcon className="w-6 h-6 my-auto" />
							<div className="my-auto text-sm ml-3">Go Live</div>
						</div>
					)
				)}
			</div>

			{count > 0 && (
				<div
					className="w-40 mx-auto flex justify-evenly text-center text-warning border border-warning rounded-full text-xs p-2 m-1 cursor-pointer"
					onClick={() => refresh()}
				>
					<img src="/images/arrow-up.svg" className="w-3" alt="" />
					{count} New Post
				</div>
			)}
			{goLive.modal}
		</div>
	)
}
