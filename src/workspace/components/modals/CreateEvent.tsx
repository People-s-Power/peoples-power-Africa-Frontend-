/* eslint-disable react/react-in-jsx-scope */
import { Loader } from "rsuite"
import { useState, useRef, useEffect } from "react"
import { CREATE_EVENT, UPDATE_EVENT } from "@/workspace/apollo/queries/eventQuery"
import axios from "axios"
import { SERVER_URL } from "utils/constants"
import { print } from "graphql"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import NotificationCard from "@/workspace/components/NotificationCard"
import { ToastContainer, toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import * as CreateMeeting from "plugins/createMeeting"
import { ChevronDown } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { mediaAssetsOf } from "@/utils/contentActions"
import { MediaPreviewGrid } from "@/components/ui/media-preview-grid"

const CreateEvent = ({
	open,
	handelClick,
	event,
	orgs,
	activeProfile,
}: {
	open: boolean
	handelClick(): void
	event: any
	orgs: any
	activeProfile?: any
}): JSX.Element => {
	const author = useRecoilValue(UserAtom)
	const [name, setName] = useState(event?.name || "")
	const [des, setDes] = useState(event?.description || "")
	const [endDate, setEndDate] = useState(event?.endDate || "")
	const [startDate, setStartDate] = useState(event?.startDate || "")
	const [time, setTime] = useState(event?.time || "")
	const [type, setType] = useState(event?.type || "")
	const [loading, setLoading] = useState(false)
	const uploadRef = useRef<HTMLInputElement>(null)
	// See CreateAdvert: `image` holds bare URL strings, `assets` needs objects.
	const [previewImages, setFilePreview] = useState(() => mediaAssetsOf(event))
	const [active, setActive] = useState<any>(author)
	const [notication, setNotication] = useState(false)
	const [msg, setMsg] = useState("")
	const [link, setLink] = useState("")
	const [meetingLink, setMeetingsLink] = useState(event?.meetingLink || "")

	const handleImage = (e: React.ChangeEvent<HTMLInputElement>) => {
		const files = e.target.files
		if (files && files.length <= 6) {
			const reader = new FileReader()
			if (files && files.length > 0) {
				reader.readAsDataURL(files[0])
				reader.onloadend = () => {
					if (reader.result) {
						const ext = files[0].name.substr(files[0].name.length - 3)
						setFilePreview([
							...previewImages,
							{
								url: reader.result as string,
								type: ext === "mp4" ? "video" : "image",
							},
						])
					}
				}
			}
		}
	}

	useEffect(() => {
		/**
		 * When editing, act as the event's existing owner rather than as whoever opened
		 * the form. The API checks ownership against the acting profile, so sending the
		 * operator's own id had an organisation's event refuse every edit — and an edit
		 * must not reassign ownership in any case.
		 */
		setActive(event?.author ?? author)
	}, [author !== null, event])

	const handleSubmit = async () => {
		if (!name || !des || !endDate || !startDate || !time || !type) {
			toast.warn("Please fill all fields!")
			return
		}
		// Named separately so removing the last cover image reads as the specific
		// thing it is rather than as an unfilled text field.
		if (previewImages.length === 0) {
			toast.warn("Add a cover image or video for this event")
			return
		}
		setLoading(true)
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(CREATE_EVENT),
				variables: {
					author: active.id || active._id,
					name,
					description: des,
					endDate,
					startDate,
					time,
					type,
					assets: previewImages,
					country: author.country,
					state: author.city,
					audience: "",
					meetingLink,
				},
			})
			setLink(`/${data.data.createEvent.__typename}?page=${data.data.createEvent._id}`)
			setMsg("Event Created Successfully!")
			setNotication(true)
			setLoading(false)
			setFilePreview([])
			handelClick()
		} catch (error) {
			console.log(error)
			setLoading(false)
		}
	}

	const handleEdit = async () => {
		setLoading(true)
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(UPDATE_EVENT),
				variables: {
					authorId: active.id || active._id,
					eventId: event._id,
					name,
					description: des,
					endDate,
					startDate,
					time,
					type,
					assets: previewImages,
					// The event's own location, not the editor's. An org operator in another
					// country used to relocate every event they touched just by saving it.
					country: event?.country ?? author.country,
					state: event?.state ?? author.city,
					meetingLink,
				},
			})
			setLoading(false)
			setLink(`/${data.data.updateEvent.__typename}?page=${data.data.updateEvent._id}`)
			setMsg("Event Edited Successfully!")
			setNotication(true)
			setFilePreview([])
			handelClick()
		} catch (error) {
			console.log(error)
			setLoading(false)
		}
	}

	const handleDelSelected = (index: number) => {
		setFilePreview((prev: any[]) => {
			const next = [...prev]
			next.splice(index, 1)
			return next
		})
	}

	return (
		<>
			<Dialog
				open={open}
				onOpenChange={(v) => {
					if (!v) handelClick()
				}}
			>
				<DialogContent className="min-w-lg w-full rounded-xl p-0 gap-0 flex flex-col border-none shadow-2xl" style={{ maxHeight: "90vh" }}>
					<DialogHeader className="px-4 py-3 border-b border-gray-200 flex-shrink-0">
						<DialogTitle>{event === null ? "Create event" : "Edit event"}</DialogTitle>
					</DialogHeader>

					<div className="overflow-y-auto flex-1 px-4 py-4" style={{ minHeight: 0 }}>
						{/* Author switcher */}
						{orgs !== null && (
							<div className="p-2 w-full rounded-md mb-3">
								<DropdownMenu>
									<DropdownMenuTrigger asChild>
										<div className="flex items-center gap-2 cursor-pointer">
											<img src={active?.image} className="w-10 h-10 rounded-full" alt="" />
											<div className="text-sm my-auto">{active?.name}</div>
											<ChevronDown className="w-4 h-4 text-yellow-500 my-auto" />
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
							</div>
						)}

						{/* Image upload zone */}
						<div className="bg-gray-200 w-full p-4 text-center relative cursor-pointer" onClick={() => uploadRef.current?.click()}>
							<input type="file" ref={uploadRef} multiple className="hidden" onChange={handleImage} />
							<img src="/images/home/icons/ant-design_camera-outlined.svg" className="w-20 h-20 mx-auto" alt="" />
							<div className="text-base my-3">Upload Event Cover Image</div>
							<div className="text-sm my-2 text-gray-800">Cover image should be minimum of 500pxl/width</div>
						</div>

						<MediaPreviewGrid items={previewImages} onRemove={handleDelSelected} />

						{/* Event type */}
						<div>
							<div className="text-sm my-2 mt-4">Event type</div>
							<div className="flex my-3">
								<div className="flex">
									<input onChange={() => setType("online")} type="radio" checked={type === "online"} className="p-2" />
									<div className="ml-4 text-sm my-auto">Online</div>
								</div>
								<div className="flex ml-8">
									<input onChange={() => setType("offline")} type="radio" checked={type === "offline"} className="p-2" />
									<div className="ml-4 text-sm my-auto">Offline</div>
								</div>
							</div>
						</div>

						{type === "online" && (
							<CreateMeeting.ViewBox
								theme="dropdowm"
								userId={author?.id}
								meetingLink={meetingLink}
								setMeetingsLink={setMeetingsLink}
								setStartDate={setStartDate}
								setEndDate={setEndDate}
								setTime={setTime}
							/>
						)}

						<div className="mt-2">
							<div className="text-sm my-1">Title of Event</div>
							<input value={name} onChange={(e) => setName(e.target.value)} type="text" className="p-1 border border-gray-700 w-full rounded-sm" />
						</div>
						<div className="mt-2">
							<div className="text-sm my-1">About event</div>
							<textarea value={des} onChange={(e) => setDes(e.target.value)} className="p-1 border border-gray-700 w-full h-20 rounded-sm" />
						</div>

						{type !== "online" && (
							<div className="flex justify-between mt-2">
								<div className="w-[45%]">
									<div className="text-sm my-1">Date</div>
									<input onChange={(e) => setStartDate(e.target.value)} type="date" className="w-full border border-gray-700 text-sm" />
								</div>
								<div className="w-[45%] text-sm">
									<div className="text-sm my-1">Time</div>
									<input type="time" onChange={(e) => setTime(e.target.value)} className="w-full border border-gray-700 text-sm" />
								</div>
							</div>
						)}

						{type !== "online" && (
							<div className="flex justify-between mt-2">
								<div className="w-[45%] text-sm">
									<div className="text-sm my-1">End date</div>
									<input type="date" onChange={(e) => setEndDate(e.target.value)} className="w-full border border-gray-700 text-sm" />
								</div>
							</div>
						)}
					</div>

					<DialogFooter className="px-4 py-3 border-t border-gray-200 flex-shrink-0">
						{event === null ? (
							<button onClick={handleSubmit} className="p-1 bg-warning text-white rounded-md w-44 my-4">
								{loading ? <Loader /> : "Create Event"}
							</button>
						) : (
							<button onClick={handleEdit} className="p-1 bg-warning text-white rounded-md w-44 my-4">
								{loading ? <Loader /> : "Edit Event"}
							</button>
						)}
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{notication && <NotificationCard hide={notication} msg={msg} link={link} close={() => setNotication(!notication)} />}
			<ToastContainer />
		</>
	)
}

export default CreateEvent
