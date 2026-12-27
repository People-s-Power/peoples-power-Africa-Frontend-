"use client"
/* eslint-disable react/react-in-jsx-scope */
import { useState, useRef, useEffect } from "react"
import { CREATE_POST, UPDATE_POST } from "@/workspace/apollo/queries/postQuery"
import axios from "axios"
import { SERVER_URL, HTTP_URI } from "utils/constants"
import { print } from "graphql"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import NotificationCard from "@/workspace/components/NotificationCard"
import FindExpartModal from "@/workspace/components/modals/FindExpartModal"
import CreateEvent from "@/workspace/components/modals/CreateEvent"
import { ToastContainer, toast } from "react-toastify"
import { useRouter } from "next/router"
import "react-toastify/dist/ReactToastify.css"
import { X, Users, FileText, Calendar, Clock, CalendarDays, ChevronDown, Info, Lock } from "lucide-react"
import { SOCIALS } from "@/workspace/utils"
import MediaPickerDropdown from "@/components/modals/MediaPicker"
import { format, isBefore, addMinutes } from "date-fns"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar as ShadCalendar } from "@/components/ui/calendar"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import Link from "next/link"
import { MAX_CONTENT_HASHTAGS, canonicalize, canonicalizeList, hashtagFor, optionsForPicker } from "@/utils/taxonomy"
import { MediaPreviewGrid } from "@/components/ui/media-preview-grid"
import { mediaAssetsOf } from "@/utils/contentActions"
import { useSocialEntitlements } from "@/hooks/useSocialEntitlements"
import { AddChannelLink } from "@/components/social-billing/LockBadge"

// ─── Types ────────────────────────────────────────────────────────────────────

interface SocialConnection {
	id: string
	platform: string
	platformUsername?: string
	profilePicture?: string
	isActive: boolean
	connectedAt: string
	pageId?: string
	pageName?: string
}

interface FileAsset {
	url: string
	type: "image" | "video"
}

// ─── Time options ─────────────────────────────────────────────────────────────

function generateTimeOptions(): string[] {
	const times: string[] = []
	for (let h = 0; h < 24; h++) {
		for (const m of [0, 15, 30, 45]) {
			times.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`)
		}
	}
	return times
}
const TIME_OPTIONS = generateTimeOptions()

function formatTimeLabel(t: string): string {
	const [hStr, mStr] = t.split(":")
	const h = parseInt(hStr)
	const period = h >= 12 ? "PM" : "AM"
	const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h
	return `${h12}:${mStr} ${period}`
}

// ─── Component ────────────────────────────────────────────────────────────────

const CreatePost = ({
	open,
	handelClick,
	post,
	handelPetition,
	orgs,
	activeProfile,
}: {
	open: boolean
	handelClick(): void
	post: any
	handelPetition(): void
	orgs: any
	activeProfile?: any
}): JSX.Element => {
	const [filesPreview, setFilePreview] = useState<FileAsset[]>(() => mediaAssetsOf(post) as FileAsset[])
	const author = useRecoilValue(UserAtom)
	const [openEvent, setOpenEvent] = useState(false)
	const [active, setActive] = useState<any>(author)
	const [loading, setLoading] = useState(false)
	const [body, setBody] = useState(post?.body || "")
	const uploadRef = useRef<HTMLInputElement>(null)
	const [categories, setCategories] = useState<string[]>(() => canonicalizeList(post?.categories).slice(0, MAX_CONTENT_HASHTAGS))
	const [notication, setNotication] = useState(false)
	const [msg, setMsg] = useState("")
	const [link, setLink] = useState("")
	const [openFindExpart, setOpenFindExpart] = useState(false)
	const router = useRouter()

	const [connections, setConnections] = useState<SocialConnection[]>([])
	const [autoPostEnabled, setAutoPostEnabled] = useState(true)
	const [isOrgPost, setIsOrgPost] = useState(false)
	const [platformActive, setPlatformActive] = useState<Record<string, boolean>>({})

	const [scheduleEnabled, setScheduleEnabled] = useState(false)
	const [scheduleDate, setScheduleDate] = useState<Date | undefined>(undefined)
	const [scheduleTime, setScheduleTime] = useState<string>("09:00")
	const [calendarOpen, setCalendarOpen] = useState(false)
	const [submitIntent, setSubmitIntent] = useState<"publish" | "draft">("publish")

	// Per-channel subscription gating (no-op unless the server reports enforcement on).
	const postingOrgId = active?._id && String(active._id) !== String(author?.id) ? String(active._id) : null
	const entitlements = useSocialEntitlements(postingOrgId)

	const scheduledAt: string | undefined = (() => {
		if (!scheduleEnabled || !scheduleDate) return undefined
		const [h, m] = scheduleTime.split(":").map(Number)
		const d = new Date(scheduleDate)
		d.setHours(h, m, 0, 0)
		return d.toISOString()
	})()

	const scheduleIsInPast = scheduledAt ? isBefore(new Date(scheduledAt), addMinutes(new Date(), 1)) : false

	useEffect(() => {
		if (open && author?.id) {
			const postingAsOrg = active?._id && active._id !== author.id
			setIsOrgPost(postingAsOrg)
			fetchConnections(postingAsOrg ? active._id : null)
		}
	}, [open, author?.id, active])

	const fetchConnections = async (orgId?: string) => {
		try {
			// Identity is derived from the JWT server-side; only orgId is needed to scope org vs personal.
			const url = orgId ? `${HTTP_URI}/social/connections?orgId=${orgId}` : `${HTTP_URI}/social/connections`
			const { data } = await axios.get(url, {
				headers: orgId ? { "x-acting-as": `org:${orgId}` } : undefined,
			})
			if (data.success && data.data) {
				setConnections(data.data)
				const activeMap: Record<string, boolean> = {}
				data.data.forEach((conn: SocialConnection) => {
					if (!(conn.platform in activeMap)) activeMap[conn.platform] = conn.isActive
					else activeMap[conn.platform] = activeMap[conn.platform] || conn.isActive
				})
				setPlatformActive(activeMap)
			}
		} catch {
			console.error("Failed to fetch social connections")
		}
	}

	const togglePlatform = async (platformKey: string, currentState: boolean) => {
		const newState = !currentState
		setPlatformActive((prev) => ({ ...prev, [platformKey]: newState }))
		setConnections((prev) => prev.map((conn) => (conn.platform === platformKey ? { ...conn, isActive: newState } : conn)))
		try {
			const params = new URLSearchParams()
			if (isOrgPost && active?._id) params.append("orgId", active._id)
			const query = params.toString()
			const { data } = await axios.patch(
				`${HTTP_URI}/social/platforms/${platformKey}/toggle${query ? `?${query}` : ""}`,
				{ isActive: newState },
				{ headers: isOrgPost && active?._id ? { "x-acting-as": `org:${active._id}` } : undefined },
			)
			if (!data.success) {
				setPlatformActive((prev) => ({ ...prev, [platformKey]: currentState }))
				setConnections((prev) => prev.map((conn) => (conn.platform === platformKey ? { ...conn, isActive: currentState } : conn)))
				toast.error("Failed to update platform status")
			}
		} catch {
			setPlatformActive((prev) => ({ ...prev, [platformKey]: currentState }))
			setConnections((prev) => prev.map((conn) => (conn.platform === platformKey ? { ...conn, isActive: currentState } : conn)))
			toast.error("Failed to update platform status")
		}
	}

	const handleLocalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const files = e.target.files
		if (!files || files.length === 0) return
		const file = files[0]
		const reader = new FileReader()
		reader.readAsDataURL(file)
		reader.onloadend = () => {
			if (reader.result) {
				const type: "image" | "video" = file.type.startsWith("video/") ? "video" : "image"
				addFile({ url: reader.result as string, type })
			}
		}
		e.target.value = ""
	}

	const addFile = (file: FileAsset) => setFilePreview((prev) => [...prev, file])
	const clearFile = (index: number) => setFilePreview((prev) => prev.filter((_, i) => i !== index))

	/**
	 * Hashtags are optional and capped. Going past the cap is a no-op rather than
	 * silently evicting an earlier pick — chips are disabled once the cap is hit,
	 * so this only has to hold the line against a stale render.
	 */
	const toggleCategory = (value: string) => {
		setCategories((prev) => {
			if (prev.includes(value)) return prev.filter((c) => c !== value)
			if (prev.length >= MAX_CONTENT_HASHTAGS) return prev
			return [...prev, value]
		})
	}

	const handleSubmit = async (intent: "publish" | "draft" = "publish") => {
		if (!body.trim()) {
			toast.warn("Please fill in the post body!")
			return
		}
		if (intent !== "draft" && scheduleEnabled && !scheduleDate) {
			toast.warn("Please select a date for the scheduled post")
			return
		}
		if (intent !== "draft" && scheduleEnabled && scheduleIsInPast) {
			toast.warn("Scheduled time must be in the future")
			return
		}

		setSubmitIntent(intent)
		setLoading(true)
		try {
			const postingAsOrg = Boolean(active?._id && String(active._id) !== String(author?.id))
			const { data } = await axios.post(`${SERVER_URL}/graphql`, {
				query: print(CREATE_POST),
				variables: {
					authorId: active.id || active._id,
					body,
					assets: filesPreview,
					categories,
					autoPostEnabled: localStorage.getItem("autoPostEnabled") !== "false",
					orgId: postingAsOrg ? active._id : undefined,
					scheduledAt: intent === "draft" ? null : scheduledAt ?? null,
					status: intent === "draft" ? "Draft" : postingAsOrg && scheduledAt ? "Pending" : scheduledAt ? "Scheduled" : "Active",
				},
			}, {
				headers: postingAsOrg ? { "x-acting-as": `org:${active._id}` } : undefined,
			})
			if (data?.errors?.length) {
				throw new Error(data.errors[0]?.message || "Failed to create post")
			}
			const created = data?.data?.createPost
			handelClick()
			setBody("")
			setFilePreview([])
			setCategories([])
			setScheduleEnabled(false)
			setScheduleDate(undefined)
			setScheduleTime("09:00")
			setLoading(false)
			setLink(`/${created?.__typename}?page=${created?._id}`)
			setMsg(
				intent === "draft"
					? "Draft saved successfully"
					: postingAsOrg && scheduledAt
						? "Post submitted for review"
						: scheduleEnabled
							? `Post scheduled for ${scheduledAt ? format(new Date(scheduledAt), "MMM d, yyyy h:mm a") : ""}`
							: "Post Created Successfully!"
			)
			setNotication(true)
		} catch (error: any) {
			setLoading(false)
			toast.error(error?.message || "Failed to create post")
		}
	}

	const handleUpdate = async () => {
		if (!body.trim()) {
			toast.warn("Please fill in the post body!")
			return
		}
		setLoading(true)
		try {
			const postingAsOrg = Boolean(active?._id && String(active._id) !== String(author?.id))
			const { data } = await axios.post(`${SERVER_URL}/graphql`, {
				query: print(UPDATE_POST),
				variables: {
					authorId: active.id || active._id,
					body,
					postId: post._id,
					assets: filesPreview,
					categories,
					scheduledAt: scheduledAt ?? null,
					status: scheduledAt
						? postingAsOrg
							? "Pending"
							: "Scheduled"
						: ["Pending", "Scheduled"].includes(post?.status)
							? "Draft"
							: post?.status,
				},
			}, {
				headers: postingAsOrg ? { "x-acting-as": `org:${active._id}` } : undefined,
			})
			if (data?.errors?.length) {
				throw new Error(data.errors[0]?.message || "Failed to update post")
			}
			const updated = data?.data?.updatePost
			handelClick()
			setBody("")
			setFilePreview([])
			setScheduleEnabled(false)
			setScheduleDate(undefined)
			setScheduleTime("09:00")
			setLoading(false)
			setLink(`/${updated?.__typename}?page=${updated?._id}`)
			setMsg("Post Updated Successfully!")
			setNotication(true)
		} catch (error: any) {
			setLoading(false)
			toast.error(error?.message || "Failed to update post")
		}
	}

	useEffect(() => {
		if (!open) return

		const savedAutoPost = localStorage.getItem("autoPostEnabled") !== "false"
		setAutoPostEnabled(post?.autoPostEnabled ?? savedAutoPost)
		setBody(post?.body || "")
		setFilePreview(mediaAssetsOf(post) as FileAsset[])

		if (post) {
			setActive(post.author || activeProfile || author)
			setCategories(canonicalizeList(post.categories).slice(0, MAX_CONTENT_HASHTAGS))
		} else {
			setActive(activeProfile || author)
			const theHashtag = document.querySelector(".the-hash") as HTMLDivElement | null
			const linked = canonicalize(theHashtag?.innerText || "")
			setCategories(linked ? [linked] : [])
		}

		if (post?.scheduledAt && !Number.isNaN(new Date(post.scheduledAt).getTime())) {
			setScheduleEnabled(true)
			const d = new Date(post.scheduledAt)
			setScheduleDate(d)
			setScheduleTime(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`)
		} else {
			setScheduleEnabled(false)
			setScheduleDate(undefined)
			setScheduleTime("09:00")
		}
	}, [open, post, activeProfile, author])

	const connectedPlatforms = SOCIALS.filter((s) => connections.some((c) => c.platform === s.key))
	const canSubmit = !loading && !!body.trim() && (!scheduleEnabled || (!!scheduleDate && !scheduleIsInPast))

	// Media-based platform eligibility (mirrors the backend capability matrix).
	// Video wins over image: a post with a video is a VIDEO post; else IMAGE; else TEXT.
	const hasVideo = filesPreview.some((f) => f.type === "video")
	const hasImage = filesPreview.some((f) => f.type === "image")
	const mediaKind: "video" | "image" | "text" = hasVideo ? "video" : hasImage ? "image" : "text"
	const isPlatformEligible = (s: (typeof SOCIALS)[number]) =>
		mediaKind === "video" ? s.supportsVideo : mediaKind === "image" ? s.supportsImage : s.supportsText
	const ineligibilityReason = (s: (typeof SOCIALS)[number]) => {
		if (mediaKind === "video") return "No video support"
		if (mediaKind === "image") return "Video only"
		return s.supportsImage ? "Needs an image or video" : "Needs a video"
	}
	const ineligiblePlatforms = connectedPlatforms.filter((s) => !isPlatformEligible(s))
	const lockedPlatforms = connectedPlatforms.filter((s) => entitlements.isPostingLocked(s.key))
	const lockedNote =
		lockedPlatforms.length > 0 ? (
			<p className="text-xs text-[#095a41] mt-2 flex flex-wrap items-center gap-x-2">
				<span>
					{lockedPlatforms.map((s) => s.name).join(", ")} {lockedPlatforms.length === 1 ? "isn't" : "aren't"} on your plan and won&apos;t be posted to.
				</span>
				<AddChannelLink orgId={postingOrgId} />
			</p>
		) : null

	const isPickerTarget = (e: any) => !!(e.target as HTMLElement)?.closest?.(".picker-dialog, .picker-dialog-bg")
	return (
		<>
			{/* ── Main Dialog ── */}
			<Dialog
				open={open}
				onOpenChange={(v) => {
					if (!v) handelClick()
				}}
			>
				<DialogContent
					className="p-0 gap-0 !min-w-xl !max-w-xl w-full rounded-xl overflow-hidden flex flex-col border-none shadow-2xl"
					style={{ maxHeight: "90vh" }}
					hideCloseButton
					onPointerDownOutside={(e) => {
						if (isPickerTarget(e)) e.preventDefault()
					}}
					onInteractOutside={(e) => {
						if (isPickerTarget(e)) e.preventDefault()
					}}
					onFocusOutside={(e) => {
						if (isPickerTarget(e)) e.preventDefault()
					}}
				>
					{/* ── Header ── */}
					<div className="bg-white border-b px-4 md:px-6 py-4 flex justify-between items-center flex-shrink-0">
						<div className="flex items-center gap-3">
							{post === null ? (
								/* Whisper replacement: shadcn DropdownMenu */
								<DropdownMenu>
									<DropdownMenuTrigger asChild>
										<div className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 p-2 rounded-md transition">
											<img src={active?.image} className="w-10 h-10 rounded-full" alt="" />
											<div>
												<div className="text-lg font-semibold">{active?.name}</div>
												<p className="text-xs text-gray-500">Create Post</p>
											</div>
											<ChevronDown className="w-4 h-4 text-yellow-500" />
										</div>
									</DropdownMenuTrigger>
									<DropdownMenuContent align="start" className="w-56 z-[99999]">
										<DropdownMenuItem onClick={() => setActive(author)} className="flex items-center gap-3 p-2 cursor-pointer">
											<img src={author?.image} className="w-8 h-8 rounded-full" alt="" />
											<span className="text-sm">{author?.name}</span>
										</DropdownMenuItem>
										{orgs?.map((org: any, index: number) => (
											<DropdownMenuItem key={index} onClick={() => setActive(org)} className="flex items-center gap-3 p-2 cursor-pointer">
												<img src={org?.image} className="w-8 h-8 rounded-full" alt="" />
												<span className="text-sm">{org?.name}</span>
											</DropdownMenuItem>
										))}
									</DropdownMenuContent>
								</DropdownMenu>
							) : (
								<div className="flex items-center gap-3">
									<img src={active?.image} className="w-10 h-10 rounded-full" alt="" />
									<div>
										<div className="text-lg font-semibold">{active?.name}</div>
										<p className="text-xs text-gray-500">Update Post</p>
									</div>
								</div>
							)}
						</div>
						<button onClick={handelClick} className="p-2 hover:bg-gray-100 rounded-full transition">
							<X className="w-5 h-5" />
						</button>
					</div>

					{/* ── Social toggles ── */}
					{autoPostEnabled && post === null && !scheduleEnabled && (
						<div className="px-4 md:px-6 py-4 border-b bg-gray-50 flex-shrink-0">
							<div className="text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
								Post to Social Media
								{isOrgPost && <span className="text-xs text-gray-400 font-normal">(Organization)</span>}
							</div>
							{connectedPlatforms.length === 0 ? (
								<p className="text-xs text-gray-400">No social accounts connected.</p>
							) : (
								<div className="flex items-center justify-between">
									<div className="flex flex-wrap gap-2">
										{connectedPlatforms.map((s) => {
											const { name, key, color, Icon } = s
											const isOn = platformActive[key] ?? false
											if (entitlements.isPostingLocked(key)) {
												// Not on the subscription plan: locked, not selectable.
												return (
													<div
														key={key}
														title={`${name} isn't on your plan. Add it in Settings → Subscription.`}
														className="relative flex rounded-full items-center justify-center p-2 border-2 border-gray-200 opacity-50 grayscale cursor-not-allowed"
													>
														<Icon className="w-6 h-6" style={{ color: "#9ca3af" }} />
														<Lock className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full bg-white p-[1px] text-[#095a41]" aria-label="Not on your plan" />
													</div>
												)
											}
											if (!isPlatformEligible(s)) {
												// Ineligible for the current media type — greyed out, not clickable.
												return (
													<div
														key={key}
														title={`${name}: ${ineligibilityReason(s)} for this post`}
														className="flex rounded-full items-center justify-center p-2 border-2 border-gray-200 opacity-40 grayscale cursor-not-allowed"
													>
														<Icon className="w-6 h-6" style={{ color: "#9ca3af" }} />
													</div>
												)
											}
											return (
												<button
													key={key}
													onClick={() => togglePlatform(key, isOn)}
													title={`${isOn ? "Disable" : "Enable"} ${name}`}
													className={`flex rounded-full items-center justify-center p-2 border-2 transition-all duration-200 ${isOn ? "shadow-sm scale-105" : "border-gray-200 hover:border-gray-300 hover:bg-gray-100"}`}
													style={{ borderColor: isOn ? color : "#e5e7eb" }}
												>
													<Icon className="w-6 h-6 transition-colors" style={{ color: isOn ? color : "#9ca3af" }} />
												</button>
											)
										})}
									</div>
									<Link
										href={isOrgPost ? `/mycamp?tab=settings&page=${active._id}&sub_tab=social` : `/mycamp/profile?tab=social-connections`}
										className="!bg-primary !shadow-sm !text-black !rounded-md hover:!opacity-60 !px-3 !py-2 text-sm whitespace-nowrap"
									>
										Manage Socials
									</Link>
								</div>
							)}
							{lockedNote}
							{connectedPlatforms.length > 0 && ineligiblePlatforms.length > 0 && (
								<p className="text-xs text-gray-400 mt-2">
									{mediaKind === "video"
										? `${ineligiblePlatforms.map((s) => s.name).join(", ")} can't post video and ${ineligiblePlatforms.length === 1 ? "is" : "are"} unavailable for this post.`
										: mediaKind === "image"
											? `${ineligiblePlatforms.map((s) => s.name).join(", ")} need a video — add one or they'll be skipped.`
											: `${ineligiblePlatforms.map((s) => s.name).join(", ")} need media — add an image or video to enable ${ineligiblePlatforms.length === 1 ? "it" : "them"}.`}
								</p>
							)}
						</div>
					)}

					{/* ── Scheduling info banner ── */}
					{scheduleEnabled && connections.length > 0 && (
						<div className="px-4 md:px-6 py-3 border-b bg-indigo-50/60 flex-shrink-0">
							<div className="flex items-center gap-2 text-indigo-700 text-xs font-medium">
								<Info className="w-3.5 h-3.5 flex-shrink-0" />
								Scheduled post will auto-post to all active platforms at the scheduled time.
							</div>
							{lockedNote}
						</div>
					)}

					{/* ── Scrollable body ── */}
					<div className="overflow-y-auto flex-1" style={{ minHeight: 0 }}>
						<div className="px-4 md:px-6 py-4">
							<textarea
								value={body}
								onChange={(e) => setBody(e.target.value)}
								placeholder="Start your complaint..."
								className="w-full h-32 p-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-yellow-500 resize-none text-sm"
							/>

							{/* Media preview grid — removal lives here, always visible. */}
							<MediaPreviewGrid items={filesPreview} onRemove={clearFile} />

							{/* Area of Interest hashtags — optional, capped at MAX_CONTENT_HASHTAGS */}
							<fieldset className="mt-4">
								<legend className="text-sm font-medium text-gray-700">
									Add hashtag{" "}
									<span className="font-normal text-gray-400">
										(optional
										{categories.length > 0 ? ` · ${categories.length} of ${MAX_CONTENT_HASHTAGS}` : ""})
									</span>
								</legend>
								<div className="mt-2 flex flex-wrap gap-2" aria-label="Area of Interest hashtags">
									{optionsForPicker(categories).map((option) => {
										const selected = categories.includes(option.value)
										const atCap = !selected && categories.length >= MAX_CONTENT_HASHTAGS
										return (
											<button
												type="button"
												key={option.value}
												aria-pressed={selected}
												disabled={atCap}
												title={atCap ? `Up to ${MAX_CONTENT_HASHTAGS} hashtags — remove one to add ${option.label}` : option.label}
												onClick={() => toggleCategory(option.value)}
												className={`min-h-[36px] rounded-full border px-3 py-1.5 text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-yellow-500 focus:ring-offset-1 ${
													selected
														? "border-yellow-500 bg-yellow-50 font-medium text-gray-900"
														: atCap
															? "cursor-not-allowed border-gray-100 bg-white text-gray-300"
															: "border-gray-200 bg-white text-gray-600 hover:border-gray-400 hover:bg-gray-50"
												}`}
											>
												#{hashtagFor(option.value)}
											</button>
										)
									})}
								</div>
							</fieldset>

							{/* Schedule section */}
							<div className="mt-5 rounded-xl border border-zinc-200 overflow-hidden">
								<div
									className={`flex items-center justify-between px-4 py-3 transition-colors ${scheduleEnabled ? "bg-indigo-50 border-b border-indigo-100" : "bg-zinc-50"}`}
								>
									<div className="flex items-center gap-2.5">
										<div className={`p-1.5 rounded-lg ${scheduleEnabled ? "bg-indigo-100" : "bg-zinc-200"}`}>
											<Clock className={`w-3.5 h-3.5 ${scheduleEnabled ? "text-indigo-600" : "text-zinc-500"}`} />
										</div>
										<div>
											<Label htmlFor="schedule-toggle" className="text-sm font-semibold text-gray-800 cursor-pointer">
												Schedule Post
											</Label>
											<p className="text-[11px] text-gray-400 leading-none mt-0.5">
												{scheduleEnabled ? "Choose date and time below" : "Post at a specific time"}
											</p>
										</div>
									</div>
									<Switch
										id="schedule-toggle"
										checked={scheduleEnabled}
										onCheckedChange={(v) => {
											setScheduleEnabled(v)
											if (!v) {
												setScheduleDate(undefined)
												setScheduleTime("09:00")
											}
										}}
									/>
								</div>

								{scheduleEnabled && (
									<div className="px-4 py-4 bg-white space-y-3">
										<div className="flex gap-3 flex-wrap">
											<div className="flex-1 min-w-[160px]">
												<Label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wider">Date</Label>
												<Popover modal={false} open={calendarOpen} onOpenChange={setCalendarOpen}>
													<PopoverTrigger asChild>
														<Button
															variant="outline"
															className={`w-full justify-start text-left font-normal h-10 rounded-xl border-zinc-200 text-sm gap-2 ${!scheduleDate ? "text-zinc-400" : "text-zinc-900"}`}
														>
															<CalendarDays className="w-4 h-4 text-zinc-400 flex-shrink-0" />
															{scheduleDate ? format(scheduleDate, "EEE, MMM d, yyyy") : "Pick a date"}
														</Button>
													</PopoverTrigger>
													<PopoverContent className="w-auto p-0 z-[999999]" align="start">
														<ShadCalendar
															mode="single"
															selected={scheduleDate}
															onSelect={(d) => {
																setScheduleDate(d)
																setCalendarOpen(false)
															}}
															disabled={(date) => isBefore(date, new Date(new Date().setHours(0, 0, 0, 0)))}
															initialFocus
														/>
													</PopoverContent>
												</Popover>
											</div>

											<div className="flex-1 min-w-[140px]">
												<Label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wider">Time</Label>
												<Select value={scheduleTime} onValueChange={setScheduleTime}>
													<SelectTrigger className="h-10 rounded-xl border-zinc-200 text-sm">
														<div className="flex items-center gap-2">
															<Clock className="w-4 h-4 text-zinc-400 flex-shrink-0" />
															<SelectValue>{formatTimeLabel(scheduleTime)}</SelectValue>
														</div>
													</SelectTrigger>
													<SelectContent className="max-h-60 z-[999999]">
														{TIME_OPTIONS.map((t) => (
															<SelectItem key={t} value={t}>
																{formatTimeLabel(t)}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											</div>
										</div>

										{scheduleDate && (
											<div
												className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium ${scheduleIsInPast ? "bg-red-50 text-red-700 border border-red-200" : "bg-indigo-50 text-gray-500 border border-indigo-100"}`}
											>
												<CalendarDays className="w-3.5 h-3.5 flex-shrink-0" />
												{scheduleIsInPast ? (
													"⚠️ Scheduled time is in the past — please pick a future time"
												) : (
													<>
														Will post on{" "}
														<span className="ml-1 text-[13px]">
															{format(new Date(scheduledAt!), "MMM d, yyyy")} at {formatTimeLabel(scheduleTime)}
														</span>
													</>
												)}
											</div>
										)}
									</div>
								)}
							</div>
						</div>
					</div>

					{/* ── Footer ── */}
					<div className="bg-white border-t px-4 md:px-6 py-4 flex-shrink-0">
						<input type="file" ref={uploadRef} className="hidden" onChange={handleLocalFileChange} accept="image/*,video/*" />

						<div className="flex flex-wrap items-center justify-between gap-3 mb-4">
							<div className="flex gap-2 md:gap-3 text-sm w-full justify-between">
								<div className="flex gap-2">
									<MediaPickerDropdown
										label="Photo"
										icon="image"
										userId={author?.id}
										orgId={isOrgPost ? active?._id : undefined}
										onFileAdded={addFile}
										fileInputRef={uploadRef}
										onLocalFileClick={() => {
											if (uploadRef.current) {
												uploadRef.current.accept = "image/*"
												uploadRef.current.click()
											}
										}}
									/>
									<MediaPickerDropdown
										label="Video"
										icon="video"
										userId={author?.id}
										orgId={isOrgPost ? active?._id : undefined}
										onFileAdded={addFile}
										fileInputRef={uploadRef}
										onLocalFileClick={() => {
											if (uploadRef.current) {
												uploadRef.current.accept = "video/*"
												uploadRef.current.click()
											}
										}}
									/>
								</div>
								<button
									onClick={() => {
										handelClick()
										setOpenFindExpart(true)
									}}
									className="flex items-center gap-2 px-2 md:px-3 py-2 hover:bg-gray-100 rounded-md transition"
								>
									<Users className="w-4 h-4 text-gray-600" />
									<span className="text-gray-700">Find Expert</span>
								</button>
								<button
									onClick={() => {
										handelClick()
										handelPetition()
									}}
									className="flex items-center gap-2 px-2 md:px-3 py-2 hover:bg-gray-100 rounded-md transition"
								>
									<FileText className="w-4 h-4 text-gray-600" />
									<span className="text-gray-700">Petition</span>
								</button>
								<button
									onClick={() => {
										handelClick()
										setOpenEvent(!openEvent)
									}}
									className="flex items-center gap-2 px-2 md:px-3 py-2 hover:bg-gray-100 rounded-md transition"
								>
									<Calendar className="w-4 h-4 text-gray-600" />
									<span className="text-gray-700">Events</span>
								</button>
							</div>
						</div>

						<TooltipProvider>
							<Tooltip>
								<TooltipTrigger asChild>
									<div className="block w-full">
										<div className="flex gap-2">
											{post === null && (
												<button
													type="button"
													onClick={() => handleSubmit("draft")}
													disabled={loading || !body.trim()}
													className="w-1/3 py-2.5 rounded-md border border-gray-300 bg-white text-gray-700 font-medium transition hover:bg-gray-50 disabled:opacity-60 disabled:cursor-not-allowed"
												>
													{loading && submitIntent === "draft" ? "Saving..." : "Save draft"}
												</button>
											)}
										<button
											onClick={post === null ? () => handleSubmit("publish") : handleUpdate}
											disabled={!canSubmit}
											className={`${post === null ? "flex-1" : "w-full"} py-2.5 rounded-md transition font-medium text-white
                        bg-primary hover:bg-primary hover:opacity-70 disabled:opacity-60 duration-300 disabled:bg-gray-300 
                         disabled:cursor-not-allowed`}
										>
											{loading ? (
												<span className="flex items-center justify-center gap-2">
													<svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
														<circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
														<path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
													</svg>
													{submitIntent === "draft" ? "Saving..." : scheduleEnabled ? "Scheduling..." : "Posting..."}
												</span>
											) : post !== null ? (
												"Update"
											) : scheduleEnabled ? (
												<span className="flex items-center justify-center gap-2">
													<Clock className="w-4 h-4" />
													{isOrgPost
														? "Submit for review"
														: scheduleDate
															? `Schedule for ${format(scheduleDate, "MMM d")} · ${formatTimeLabel(scheduleTime)}`
															: "Schedule Post"}
												</span>
											) : (
												"Post"
											)}
										</button>
										</div>
									</div>
								</TooltipTrigger>
							</Tooltip>
						</TooltipProvider>
					</div>
				</DialogContent>
			</Dialog>

			{notication && <NotificationCard hide={notication} msg={msg} link={link} close={() => setNotication(!notication)} />}
			<FindExpartModal
				author={author}
				open={openFindExpart}
				handelClose={() => {
					setOpenFindExpart(false)
					const query = { ...router.query }
					delete query.findExpert
					router.replace({ pathname: router.pathname, query }, undefined, { shallow: true })
				}}
				orgs={orgs}
			/>
			<CreateEvent open={openEvent} handelClick={() => setOpenEvent(!openEvent)} event={null} orgs={orgs} />
			<ToastContainer />
		</>
	)
}

export default CreatePost
