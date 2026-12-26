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
	// Organisations this user created; shown in the dropdown next to the avatar (feed only).
	orgs: PropTypes.array,
	onOrgClick: PropTypes.func,
	me: PropTypes.object,
	onMeClick: PropTypes.func,
	activeOrgId: PropTypes.string,
}

/**
 * Triangle dropdown between the avatar and Start Petition: my timeline, the organisations I created
 * (picking one switches to its timeline), then Create Organisation.
 */
function OrgMenu({
	orgs,
	onOrgClick,
	me,
	onMeClick,
	activeOrgId,
}: {
	orgs: any[]
	onOrgClick?: (id: string) => void
	me?: { name?: string; image?: string } | null
	onMeClick?: () => void
	activeOrgId?: string
}): JSX.Element {
	const [open, setOpen] = React.useState(false)
	const ref = React.useRef<HTMLDivElement>(null)
	React.useEffect(() => {
		if (!open) return
		const onDoc = (e: MouseEvent | TouchEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
		}
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
		document.addEventListener("mousedown", onDoc)
		document.addEventListener("touchstart", onDoc)
		document.addEventListener("keydown", onKey)
		return () => {
			document.removeEventListener("mousedown", onDoc)
			document.removeEventListener("touchstart", onDoc)
			document.removeEventListener("keydown", onKey)
		}
	}, [open])
	const validImg = (s: any) => typeof s === "string" && /^https?:\/\//.test(s)
	return (
		<div ref={ref} className="relative shrink-0">
			<button
				type="button"
				aria-label="Your organisations"
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={() => setOpen((o) => !o)}
				className="pp-press flex items-center justify-center w-9 h-9 rounded-full hover:bg-gray-100 sm:w-11 sm:h-11"
			>
				<svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true" className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}>
					<path d="M1 1h12L7 9z" fill="currentColor" />
				</svg>
			</button>
			{open && (
				<div role="menu" className="pp-fade-in absolute left-0 top-full mt-1 z-[60] w-64 max-h-80 overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
					{me && (
						<button
							type="button"
							role="menuitem"
							onClick={() => {
								setOpen(false)
								onMeClick && onMeClick()
							}}
							className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50 min-h-[44px] ${!activeOrgId ? "font-semibold" : ""}`}
						>
							{validImg(me.image) ? (
								<img src={me.image} className="w-8 h-8 rounded-full object-cover shrink-0" alt="" />
							) : (
								<img src="/images/logo.svg" className="w-8 h-8 opacity-30 shrink-0" alt="" />
							)}
							<span className="min-w-0 flex-1">
								<span className="block truncate">{me.name || "Me"}</span>
								<span className="block text-xs font-normal text-gray-500">My timeline</span>
							</span>
							{!activeOrgId && <span className="text-warning" aria-label="current">✓</span>}
						</button>
					)}
					<p className="px-3 pt-2 pb-1 m-0 text-xs font-semibold uppercase text-gray-500">My organisations</p>
					{(orgs || []).length === 0 && <p className="px-3 py-2 m-0 text-sm text-gray-500">You haven&apos;t created an organisation yet.</p>}
					{(orgs || []).map((org: any, i: number) => (
						<button
							key={org?._id || org?.id || i}
							type="button"
							role="menuitem"
							onClick={() => {
								setOpen(false)
								onOrgClick && onOrgClick(org?._id || org?.id)
							}}
							className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50 min-h-[44px]"
						>
							{validImg(org?.image) ? (
								<img src={org.image} className="w-8 h-8 rounded-full object-cover shrink-0" alt="" />
							) : (
								<img src="/images/logo.svg" className="w-8 h-8 opacity-30 shrink-0" alt="" />
							)}
							<span className={`truncate flex-1 ${activeOrgId && activeOrgId === String(org?._id || org?.id) ? "font-semibold" : ""}`}>{org?.name}</span>
							{activeOrgId && activeOrgId === String(org?._id || org?.id) && <span className="text-warning" aria-label="current">✓</span>}
						</button>
					))}
					<div className="my-1 border-t border-gray-200" />
					<a href="/org/create" role="menuitem" className="flex items-center gap-3 px-3 py-2 text-sm font-semibold text-warning no-underline hover:bg-gray-50 min-h-[44px]">
						<span className="flex w-8 h-8 items-center justify-center rounded-full border border-current text-lg leading-none">+</span>
						Create Organisation
					</a>
				</div>
			)}
		</div>
	)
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
	orgs,
	onOrgClick,
	me,
	onMeClick,
	activeOrgId,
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
			<div className="flex items-center justify-center gap-2 px-4 pt-2 sm:!justify-start sm:!px-3">
				<img src={authorImage ? authorImage : ""} className="w-14 h-14 rounded-full shrink-0 object-cover sm:w-10 sm:h-10" alt="" />
				{orgs && <OrgMenu orgs={orgs as any[]} onOrgClick={onOrgClick as any} me={me as any} onMeClick={onMeClick as any} activeOrgId={(activeOrgId as any) || ""} />}
				<div
					role="button"
					tabIndex={0}
					onClick={() => handelPetition()}
					onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handelPetition()}
					className="pp-press p-3 pl-8 rounded-full w-[70%] border border-black text-sm cursor-pointer sm:flex-1 sm:w-auto sm:max-w-[85%] sm:min-w-0 sm:!pl-4 sm:!py-2.5 sm:min-h-[44px] sm:text-[14px] sm:leading-snug sm:rounded-3xl"
				>
					Have any human rights challenge? Start Petition
				</div>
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
					<div className="my-auto text-sm ml-3">Find NGO/Lawyer</div>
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
