/* eslint-disable react/react-in-jsx-scope */
import { useState, useRef, useEffect } from "react"
import axios from "axios"
import { ToastContainer, toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import { useRouter } from "next/router"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { ChevronDown } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { canonicalize, hashtagFor, optionsForPicker } from "@/utils/taxonomy"
import { MediaPreviewGrid } from "@/components/ui/media-preview-grid"
import { mediaAssetsOf } from "@/utils/contentActions"

const StartPetition = ({
	open,
	handelClick,
	data,
	orgs,
	activeProfile,
}: {
	open: boolean
	handelClick(): void
	data: any
	orgs: any
	activeProfile?: any
}): JSX.Element => {
	const [title, setTitle] = useState(data?.title || "")
	const [loading, setLoading] = useState(false)
	const uploadRef = useRef<HTMLInputElement>(null)
	// Empty rather than a placeholder string: the old "Add Category" default was
	// truthy, so the required-field check below could never catch a missing pick
	// and petitions launched with the placeholder as their category.
	const [category, setCategory] = useState(() => canonicalize(data?.category) ?? "")
	const author = useRecoilValue(UserAtom)
	const [active, setActive] = useState<any>(null)
	const [id, setId] = useState(data?._id || "")
	const [previewImages, setFilePreview] = useState(() => mediaAssetsOf(data))
	const router = useRouter()
	const [aim, setAim] = useState(data?.aim || "")
	const [target, setTarget] = useState(data?.target || "")
	const [body, setBody] = useState(data?.body || "")
	const [preview, setPreview] = useState(false)
	// const [countries, setCountries] = useState([])
	// const [cities, setCities] = useState([])
	// const [country, setCountry] = useState("")
	// const [city, setCity] = useState("")

	useEffect(() => {
		setActive(author)
	}, [author !== null])

	const handleDelSelected = (index: number) => {
		setFilePreview((prev: any[]) => {
			const next = [...prev]
			next.splice(index, 1)
			return next
		})
	}

	const handelPreview = () => {
		if (!title || !aim || !target || !body) {
			toast.warn("Please fill all fields!")
			return
		}
		// Same reasoning as the hashtag below: media is required, and a bare
		// "fill all fields" does not tell someone who just removed their last
		// image what is now missing.
		if (previewImages.length === 0) {
			toast.warn("Add at least one image or video for your petition")
			return
		}
		// Called out separately: a petition needs a hashtag to be routed and
		// discovered, and "fill all fields" reads as nonsense next to a chip row.
		if (!category) {
			toast.warn("Please choose a hashtag for your petition")
			return
		}
		handelClick()
		setPreview((p) => !p)
	}
	useEffect(() => {
		setActive(activeProfile || author)
	}, [author, activeProfile])

	const handleImage = (e: React.ChangeEvent<HTMLInputElement>) => {
		const files = e.target.files
		const reader = new FileReader()
		if (files && files.length > 0) {
			reader.readAsDataURL(files[0])
			reader.onloadend = () => {
				if (reader.result) {
					const type = files[0].name.substr(files[0].name.length - 3)
					setFilePreview((prev: any[]) => [...prev, { url: reader.result as string, type: type === "mp4" ? "video" : "image" }])
				}
			}
		}
	}

	const createPetition = async () => {
		try {
			setLoading(true)
			const { data: res } = await axios.post("/petition", {
				title,
				category,
				assets: previewImages,
				aim,
				target,
				body,
				author: active._id || active.id,
				country: author.country,
				state: author.city,
			})
			setLoading(false)
			setPreview(false)
			toast("Petition Created Successfully")
			router.push(`/promote?slug=${res.slug}`)
			setTitle("")
			setCategory("")
			setAim("")
			setTarget("")
			setBody("")
			setFilePreview([])
		} catch (error: any) {
			console.log(error.response)
			toast.warn("Oops! Something went wrong")
			setLoading(false)
		}
	}

	const updatePetition = async () => {
		try {
			setLoading(true)
			const ownerId = data?.author?._id || data?.author?.id
			await axios.put(
				"/petition",
				{
					title,
					category,
					assets: previewImages,
					aim,
					target,
					body,
					id,
					// The petition's own location, not the editor's — an org operator editing a
					// petition used to move it to whichever country they happened to be in.
					country: data?.country ?? author.country,
					state: data?.state ?? author.city,
				},
				// Names the profile being acted as. The server checks ownership against the
				// acting profile, and defaults it to the signed-in user — so without this an
				// operator editing their organisation's petition is refused. The id is
				// verified server-side, not trusted: it is accepted only for the user
				// themselves or an org they own or operate. Sent as a header rather than in
				// the body because the body is spread onto the document on save.
				ownerId ? { headers: { "x-acting-as": `org:${String(ownerId)}` } } : undefined,
			)
			setLoading(false)
			setPreview(false)
			toast("Petition Updated Successfully")
			setTitle("")
			setCategory("")
			setAim("")
			setTarget("")
			setBody("")
			setFilePreview([])
		} catch (error) {
			console.log(error)
			setLoading(false)
			toast.warn("Oops! Something went wrong")
		}
	}

	// Both dialogs (create and edit) render the same grid, so removal cannot be
	// present in one step and missing from the other.
	const ImageGrid = () => <MediaPreviewGrid items={previewImages} onRemove={handleDelSelected} />

	return (
		<>
			{/* ── Create / Edit dialog ── */}
			<Dialog
				open={open}
				onOpenChange={(v) => {
					if (!v) handelClick()
				}}
			>
				<DialogContent className="max-w-lg w-full rounded-xl p-0 gap-0 flex flex-col border-none shadow-2xl" style={{ maxHeight: "90vh" }} hideCloseButton>
					<DialogHeader className="px-4 py-3 border-b border-gray-200 flex-shrink-0">
						<DialogTitle>{data === null ? "Create petition" : "Edit petition"}</DialogTitle>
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

						{/* Image upload */}
						<div className="bg-gray-200 w-full p-4 text-center relative cursor-pointer" onClick={() => uploadRef.current?.click()}>
							<input type="file" ref={uploadRef} multiple className="hidden" onChange={handleImage} />
							<img src="/images/home/icons/ant-design_camera-outlined.svg" className="w-20 cursor-pointer h-20 mx-auto" alt="" />
							<div className="text-base my-3">Upload Petition Cover Image</div>
							<div className="text-sm my-2 text-gray-800">Cover image should be minimum of 500pxl/width</div>
						</div>

						<ImageGrid />

						<div className="my-3 text-sm">
							<input
								value={title}
								type="text"
								onChange={(e) => setTitle(e.target.value)}
								className="p-2 border border-gray-700 w-full rounded-sm text-sm"
								placeholder="Title of petition"
							/>
						</div>
						<div className="mt-3 text-sm">
							<textarea
								value={aim}
								onChange={(e) => setAim(e.target.value)}
								className="p-1 border border-gray-700 w-full h-20 rounded-sm"
								placeholder="What is the aim of this petition"
							/>
						</div>
						<div className="mt-3 text-sm">
							<textarea
								value={target}
								onChange={(e) => setTarget(e.target.value)}
								className="p-1 border border-gray-700 w-full h-20 rounded-sm"
								placeholder="Who are you addressing the petition to? (e.g President, Prime minister, Governor, Senator, Rep e.t.c)"
							/>
						</div>
						<div className="mt-3 text-sm">
							<textarea
								value={body}
								onChange={(e) => setBody(e.target.value)}
								className="p-1 border border-gray-700 w-full h-32 rounded-sm"
								placeholder="Type the issue that you are complaining about"
							/>
						</div>

						{/* Area of Interest hashtag — one per petition, and required, since it
						    drives where the petition surfaces. Same vocabulary and token
						    rendering as the post modal. */}
						<fieldset className="mt-4">
							<legend className="text-sm font-medium text-gray-700">
								Add hashtag <span className="font-normal text-gray-400">(required)</span>
							</legend>
							<div className="mt-2 flex flex-wrap gap-2" aria-label="Area of Interest hashtags">
								{optionsForPicker(category ? [category] : []).map((option) => {
									const selected = category === option.value
									return (
										<button
											type="button"
											key={option.value}
											aria-pressed={selected}
											title={option.label}
											onClick={() => setCategory(selected ? "" : option.value)}
											className={`min-h-[36px] rounded-full border px-3 py-1.5 text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-yellow-500 focus:ring-offset-1 ${
												selected
													? "border-yellow-500 bg-yellow-50 font-medium text-gray-900"
													: "border-gray-200 bg-white text-gray-600 hover:border-gray-400 hover:bg-gray-50"
											}`}
										>
											#{hashtagFor(option.value)}
										</button>
									)
								})}
							</div>
						</fieldset>
					</div>

					<DialogFooter className="px-4 py-3 border-t border-gray-200 flex-shrink-0">
						<div className="flex lg:justify-evenly justify-between lg:w-1/2 mx-auto">
							<button onClick={handelClick} className="p-1 text-warning border border-warning rounded-md w-20 my-4">
								Save
							</button>
							<button onClick={handelPreview} className="p-1 bg-warning text-white rounded-md w-44 my-4">
								{loading ? "Loading..." : "Launch"}
							</button>
						</div>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* ── Preview dialog ── */}
			<Dialog
				open={preview}
				onOpenChange={(v) => {
					if (!v) setPreview(false)
				}}
			>
				<DialogContent className="max-w-lg w-full rounded-xl p-0 gap-0 flex flex-col border-none shadow-2xl" style={{ maxHeight: "90vh" }}>
					<DialogHeader className="px-4 py-3 border-b border-gray-200 flex-shrink-0">
						<DialogTitle>Preview petition</DialogTitle>
					</DialogHeader>

					<div className="overflow-y-auto flex-1 px-4 py-4" style={{ minHeight: 0 }}>
						<div className="my-2 text-lg">{title}</div>
						<div className="my-4 w-full">
							<ImageGrid />
						</div>
						<div className="text-sm my-2">{body}</div>
						<div className="text-sm my-2">Hashtag: #{hashtagFor(category)}</div>
						<div className="text-sm my-2">Aim: {aim}</div>
						<div className="text-sm my-2">Target: {target}</div>
					</div>

					<DialogFooter className="px-4 py-3 border-t border-gray-200 flex-shrink-0">
						<div className="flex lg:justify-evenly justify-between lg:w-1/2 mx-auto">
							<button
								onClick={() => {
									setPreview(false)
									handelClick()
								}}
								className="p-1 text-warning border border-warning rounded-md w-20 my-4"
							>
								Edit
							</button>
							{data === null ? (
								<button onClick={createPetition} className="p-1 bg-warning text-white rounded-md w-44 my-4">
									{loading ? "Loading..." : "Launch"}
								</button>
							) : (
								<button onClick={updatePetition} className="p-1 bg-warning text-white rounded-md w-44 my-4">
									{loading ? "Loading..." : "Update"}
								</button>
							)}
						</div>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<ToastContainer />
		</>
	)
}

export default StartPetition
