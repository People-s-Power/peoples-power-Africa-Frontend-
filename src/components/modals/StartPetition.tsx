/* eslint-disable react/react-in-jsx-scope */
import { Modal, Popover, Whisper } from "rsuite"
import { useState, useRef, useEffect } from "react"
import { Dropdown } from "rsuite"
import axios from "axios"
import { ToastContainer, toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import { bodyStreamToNodeStream } from "next/dist/server/body-streams"
import { useRouter } from "next/router"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import Select from "react-select"
import type { PetitionDraft } from "components/petition-assistant/PetitionAssistant"
import FieldAssist, { AiNotice } from "components/petition-assistant/FieldAssist"
import ImageAssist from "components/petition-assistant/ImageAssist"

const PETITION_CATEGORIES = ["Human right awareness", "Social Policy", "Criminal Justice", "Human Right Action", "Development", "Environment", "Health", "Politics", "Disability", "Equality"]

/** Post assets in the shape the petition form uses ({ url, type }); recorded WebM is served as MP4. */
export function postAssets(post: any): { url: string; type: string }[] {
	return (post?.asset || [])
		.filter((a: any) => a?.url && (a.type === "image" || a.type === "video"))
		.map((a: any) => ({ url: a.type === "video" ? String(a.url).replace(/\.(webm|mkv)$/i, ".mp4") : a.url, type: a.type }))
}

/** Fallback title when the AI is unavailable: the post's first sentence, at most 100 characters. */
function titleFromText(text: string): string {
	const first = (text || "").replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s/)[0] || ""
	if (first.length <= 100) return first.replace(/[.]$/, "")
	const cut = first.slice(0, 100)
	return cut.slice(0, cut.lastIndexOf(" ") > 60 ? cut.lastIndexOf(" ") : 100)
}

const StartPetition = ({
	open,
	handelClick,
	data,
	orgs,
	fromPost,
}: {
	open: boolean
	handelClick(): void
	data: any
	orgs: any
	/** Feed post to turn into a petition: its text, photos and video are filled in automatically. */
	fromPost?: any
}): JSX.Element => {
	const [title, setTitle] = useState(data?.title || "")
	const [loading, setLoading] = useState(false)
	const uploadRef = useRef<HTMLInputElement>(null)
	const [category, setCategory] = useState("Add Category")
	const author = useRecoilValue(UserAtom)
	const [active, setActive] = useState<any>(null)
	const [id, setId] = useState(data?._id || "")
	const [previewImages, setFilePreview] = useState(data?.asset || []);
	const router = useRouter()
	const [aim, setAim] = useState(data?.aim || "")
	const [target, setTarget] = useState(data?.target || "")
	const [body, setBody] = useState(data?.body || "")
	// const [countries, setCountries] = useState([])
	// const [cities, setCities] = useState([])
	// const [country, setCountry] = useState("")
	// const [city, setCity] = useState("")

	// useEffect(() => {
	// 	// Get countries
	// 	// getUsers()
	// 	axios
	// 		.get(window.location.origin + "/api/getCountries")
	// 		.then((res) => {
	// 			const calculated = res.data.map((country: any) => ({ label: country, value: country }))
	// 			setCountries(calculated)
	// 		})
	// 		.catch((err) => console.log(err))
	// }, [])

	// useEffect(() => {
	// 	// Get countries
	// 	// getUsers()
	// 	if (country) {
	// 		axios
	// 			.get(`${window.location.origin}/api/getState?country=${country}`)
	// 			.then((res) => {
	// 				const calculated = res.data.map((state: any) => ({ label: state, value: state }))
	// 				setCities(calculated)
	// 			})
	// 			.catch((err) => console.log(err))
	// 	}
	// }, [country])

	const handleDelSelected = (index) => {
		setFilePreview((prev) => {
			const newPreviewImages = [...prev];
			newPreviewImages.splice(index, 1);
			return newPreviewImages;
		});
	};

	useEffect(() => {
		setActive(author)
	}, [author !== null])

	// "Start Petition" from a post: copy its photos/video and text, then let the AI write every field.
	const [preparedFor, setPreparedFor] = useState("")
	const [preparing, setPreparing] = useState(false)
	const [emptyPost, setEmptyPost] = useState(false)
	const [kind, setKind] = useState("")
	useEffect(() => {
		if (!open || !fromPost || preparedFor === (fromPost._id || fromPost.id)) return
		setPreparedFor(fromPost._id || fromPost.id)
		const raw = String(fromPost.body || "")
		const liveLine = raw.match(/^🔴 Live recording[^\n]*·\s*([^\n]+)$/m)
		const text = raw.replace(/^🔴 Live recording[^\n]*$/m, "").trim()
		const assets = postAssets(fromPost)
		setFilePreview(assets)
		setBody(text)
		setTitle(titleFromText(text))
		setEmptyPost(!text)
		const postCats = (fromPost.categories || []).map((c: string) => String(c).toLowerCase())
		const cat = PETITION_CATEGORIES.find((c) => postCats.includes(c.toLowerCase()))
		if (cat) setCategory(cat)
		if (!text) {
			// Live recordings have no text: start the body from what we know (the recording time).
			setBody(
				liveLine
					? `On ${liveLine[1].trim()}, I recorded the attached video of [add detail: what happened, where, and who was involved].`
					: ""
			)
			return
		}
		setPreparing(true)
		fetch("/api/petition-assistant", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				mode: "from_post",
				text: text.slice(0, 6000),
				categories: PETITION_CATEGORIES,
				media: { images: assets.filter((a) => a.type === "image").length, videos: assets.filter((a) => a.type === "video").length },
				profile: { country: author?.country || "", city: author?.city || "" },
			}),
		})
			.then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
			.then((res) => {
				if (res?.draft) handleUseDraft(res.draft)
				if (res?.kind) setKind(res.kind)
			})
			.catch(() => toast.info("We copied your post. Please add the aim and who the petition is addressed to."))
			.finally(() => setPreparing(false))
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open, fromPost])

	// AI assistant: fill the form fields only; submission logic is unchanged.
	const handleUseDraft = (draft: PetitionDraft) => {
		if (draft.title) setTitle(draft.title)
		if (draft.aim) setAim(draft.aim)
		if (draft.body) setBody(draft.body)
		if (draft.target) setTarget(draft.target)
		const match = PETITION_CATEGORIES.find((c) => c.toLowerCase() === (draft.category || "").toLowerCase())
		if (match) setCategory(match)
	}

	// Per-field AI helper context (other fields). Category only when one has been chosen.
	const fieldContext = { title, aim, target, body, category: PETITION_CATEGORIES.includes(category) ? category : "" }

	// AI image: appended to the cover images in the same shape handleImage produces ({ url: dataURL, type }).
	const handleUseAiImage = (dataUrl: string) => setFilePreview((prev) => [...prev, { url: dataUrl, type: "image" }])

	// Cover = the first photo, or the first item when there are no photos.
	const coverIndex = previewImages.length ? Math.max(0, previewImages.findIndex((m: any) => m?.type === "image")) : -1
	const cover: any = coverIndex >= 0 ? previewImages[coverIndex] : null

	const [preview, setPreview] = useState(false)
	const handelPreview = () => {
		if (title === "" || category === "" || aim === "" || target === "" || body === "" || previewImages.length === 0) {
			toast.warn("Please fill all fields!")
			return
		}
		handelClick()
		setPreview(!preview)
	}

	const handleImage = (e: React.ChangeEvent<HTMLInputElement>) => {
		const files = e.target.files
		const reader = new FileReader()

		if (files && files.length > 0) {
			reader.readAsDataURL(files[0])
			reader.onloadend = () => {
				if (reader.result) {
					const type = files[0].name.substr(files[0].name.length - 3)
					setFilePreview([...previewImages, {
						url: reader.result as string,
						type: type === "mp4" ? "video" : "image"
					}])
				}
			}
		}
	}



	const createPetition = async () => {

		try {
			setLoading(true)
			const { data } = await axios.post("/petition", {
				title: title,
				category: category,
				assets: previewImages,
				aim: aim,
				target: target,
				body: body,
				author: active._id || active.id,
				country: author.country,
				state: author.city
			})
			console.log(data)
			setLoading(false)
			setPreview(false)
			toast("Petition Created Successfully")
			router.push(`/promote?slug=${data.slug}`)
			setTitle("")
			setCategory("")
			setAim("")
			setTarget("")
			setBody("")
			setFilePreview([])
		} catch (error) {
			console.log(error.response)
			toast.warn("Oops! Something went wrong")
			setLoading(false)
		}
	}
	const updatePetition = async () => {
		try {
			setLoading(true)
			const { data } = await axios.put("https://api.experthubllc.com/api/v5/petition", {
				title: title,
				category: category,
				assets: previewImages,
				aim: aim,
				target: target,
				body: body,
				id: id,
				country: author.country,
				state: author.city
			})
			console.log(data)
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
	const speaker = (
		<Popover>
			<div onClick={() => setActive(author)} className="flex m-1 cursor-pointer">
				<img src={author?.image} className="w-10 h-10 rounded-full mr-4" alt="" />
				<div className="text-sm my-auto">{author?.name}</div>
			</div>
			{orgs !== null
				? orgs?.map((org: any, index: number) => (
					<div
						onClick={() => {
							setActive(org)
						}}
						key={index}
						className="flex m-1 cursor-pointer"
					>
						<img src={org?.image} className="w-8 h-8 rounded-full mr-4" alt="" />
						<div className="text-sm my-auto">{org?.name}</div>
					</div>
				))
				: null}
		</Popover>
	)

	return (
		<>
			<Modal open={open} onClose={handelClick}>
				<Modal.Header>
					<div className="border-b border-gray-200 p-3 w-full">
						{data === null ? <Modal.Title>Create petition</Modal.Title> : <Modal.Title>Edit petition</Modal.Title>}
					</div>
				</Modal.Header>
				<Modal.Body>
					{fromPost ? (
						<div className="mb-3 p-3 rounded-md bg-yellow-50 border border-warning text-sm">
							{preparing
								? "Preparing your petition from your post… The photos and video are already added."
								: emptyPost
									? "Your post's video/photos are added. Add a title, say what happened, then tap Launch. The AI buttons under each box can help."
									: kind
										? `This looks like a "${kind}" petition. We wrote it from your post and added the rights, demands and the right office to address. Please check every field (especially anything marked [add detail] or [to confirm]), then tap Launch.`
										: "We filled this in from your post. Please check every field, then tap Launch."}
						</div>
					) : null}
					{orgs !== null ? (
						<div className="p-2 w-full rounded-md">
							<Whisper placement="bottom" trigger="click" speaker={speaker}>
								<div className="flex ">
									<div className="flex cursor-pointer">
										<img src={active?.image} className="w-10 h-10 rounded-full mr-4" alt="" />
										<div className="text-sm my-auto">{active?.name}</div>
									</div>
									<div className="my-auto">
										<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="#F7A607" className="bi bi-caret-down-fill" viewBox="0 0 16 16">
											<path d="M7.247 11.14 2.451 5.658C1.885 5.013 2.345 4 3.204 4h9.592a1 1 0 0 1 .753 1.659l-4.796 5.48a1 1 0 0 1-1.506 0z" />
										</svg>
									</div>
								</div>
							</Whisper>
						</div>
					) : null}
					<div className="my-3 text-sm">
						<input
							value={title}
							type="text"
							onChange={(e) => setTitle(e.target.value)}
							className="p-2 border border-gray-700 w-full rounded-sm text-sm"
							placeholder="Title of petition"
						/>
						<FieldAssist field="title" value={title} onChange={setTitle} context={fieldContext} />
					</div>
					<ImageAssist className="mb-3" context={fieldContext} onUse={handleUseAiImage} />
					{/* The first photo (or the first video when there is no photo) fills the cover box; the rest are listed below it. */}
					<div
						className={`bg-gray-200 w-full text-center relative cursor-pointer overflow-hidden ${cover ? "h-52" : "p-4"}`}
						onClick={() => uploadRef.current?.click()}
					>
						<input type="file" ref={uploadRef} multiple={true} className="d-none" onChange={handleImage} />
						{cover ? (
							<>
								{cover.type === "video" ? (
									<video src={cover.url} autoPlay muted loop playsInline className="absolute inset-0 w-full h-full object-cover" />
								) : (
									<img src={cover.url} alt="Petition cover" className="absolute inset-0 w-full h-full object-cover" />
								)}
								<div className="absolute bottom-0 inset-x-0 flex justify-between items-center p-2 bg-gradient-to-t from-black/70 to-transparent text-white text-xs">
									<span style={{ color: "#fff", textShadow: "0 1px 3px rgba(0,0,0,.9)" }}>Cover {cover.type === "video" ? "video" : "image"} · tap to add more</span>
									<span
										className="bg-white/90 text-[red] rounded px-2 py-0.5"
										onClick={(e) => {
											e.stopPropagation()
											handleDelSelected(coverIndex)
										}}
									>
										Delete
									</span>
								</div>
							</>
						) : (
							<>
								<img src="/images/home/icons/ant-design_camera-outlined.svg" className="w-20 cursor-pointer h-20 mx-auto" alt="" />
								<div className="text-base my-3">Upload Petition Cover Image</div>
								<div className="text-sm my-2 text-gray-800">Cover image should be minimum of 500pxl/width</div>
							</>
						)}
					</div>
					{previewImages.length > 1 && (
						<div className="flex flex-wrap my-4 w-full">
							{previewImages.map((image, index) =>
								index === coverIndex ? null : image.type === "image" ? (
									<div className="w-[100px] h-[100px] m-[3px]" key={index}>
										<img src={image.url} alt={`Preview ${index}`} className=" object-cover w-full h-full" />
										<div className="flex  cursor-pointer text-[red] justify-center items-center" onClick={() => handleDelSelected(index)}>
											Delete
										</div>
									</div>
								) : (
									<div className="w-[100px] h-[100px] m-[3px]" key={index}>
										<video src={image.url} width="500" autoPlay muted playsInline className="embed-responsive-item w-full object-cover h-full">
											<source src={image.url} type="video/mp4" />
										</video>
										<div className="flex  cursor-pointer text-[red] justify-center items-center" onClick={() => handleDelSelected(index)}>
											Delete
										</div>
									</div>
								)
							)}
						</div>
					)}
					<div className="mt-3 text-sm">
						<textarea
							value={aim}
							onChange={(e) => setAim(e.target.value)}
							className="p-1 border border-gray-700 w-full h-20 rounded-sm"
							placeholder="What is the aim of this petition"
						/>
						<FieldAssist field="aim" value={aim} onChange={setAim} context={fieldContext} />
					</div>

					<div className="mt-3 text-sm">
						<textarea
							value={target}
							onChange={(e) => setTarget(e.target.value)}
							className="p-1 border border-gray-700 w-full h-20 rounded-sm"
							placeholder="Who are you addressing the petition to ? ( e.g Presidnt, Prime minister, Governor, Senator, Rep e.t.c)"
						/>
						<FieldAssist field="target" value={target} onChange={setTarget} context={fieldContext} />
					</div>
					<div className="mt-3 text-sm">
						<textarea
							value={body}
							onChange={(e) => setBody(e.target.value)}
							className="p-1 border border-gray-700 w-full h-32 rounded-sm"
							placeholder="Type the issue that you are complaining about"
						/>
						<FieldAssist field="body" value={body} onChange={setBody} context={fieldContext} />
					</div>
					{/* <div className="lg:flex my-2 justify-between">
						<div className="w-[45%] text-xs">
							<div className="my-1">Country</div>
							<div>
								<Select options={countries} onChange={(e: any) => setCountry(e?.value)} />
							</div>
						</div>
						<div className="w-[45%] text-xs">
							<div className="my-1">City</div>
							<div>
								<Select options={cities} onChange={(e: any) => setCity(e?.value)} />
							</div>
						</div>
					</div> */}
					<div className="z-40">
						<Dropdown placement="topStart" title={<div className="text-sm text-warning">{category}</div>}>
							<Dropdown.Item onClick={() => setCategory("Human right awareness")}>Human right awareness</Dropdown.Item>
							<Dropdown.Item onClick={() => setCategory("Social Policy")}>Social Policy</Dropdown.Item>
							<Dropdown.Item onClick={() => setCategory("Criminal Justice")}>Criminal Justice</Dropdown.Item>
							<Dropdown.Item onClick={() => setCategory("Human Right Action")}>Human Rights Action</Dropdown.Item>
							<Dropdown.Item onClick={() => setCategory("Development")}>Development</Dropdown.Item>
							<Dropdown.Item onClick={() => setCategory("Environment")}>Environment</Dropdown.Item>
							<Dropdown.Item onClick={() => setCategory("Health")}>Health</Dropdown.Item>
							<Dropdown.Item onClick={() => setCategory("Politics")}>Politics</Dropdown.Item>
							<Dropdown.Item onClick={() => setCategory("Disability")}>Disability</Dropdown.Item>
							<Dropdown.Item onClick={() => setCategory("Equality")}>Equality</Dropdown.Item>
						</Dropdown>
					</div>
					<AiNotice className="mt-3" />
				</Modal.Body>
				<Modal.Footer>
					<div className="flex lg:justify-evenly justify-between lg:w-1/2 mx-auto">
						<button onClick={handelClick} className="p-1 text-warning border border-warning rounded-md w-20 my-4">
							Save
						</button>
						<button onClick={handelPreview} className="p-1 bg-warning text-white rounded-md w-44 my-4">
							{loading ? "Loading..." : "Launch"}
						</button>
					</div>
				</Modal.Footer>
			</Modal>

			<Modal open={preview} onClose={handelPreview}>
				<Modal.Header>
					<div className="border-b border-gray-200 p-3 w-full">
						<Modal.Title>Preview petition</Modal.Title>
					</div>
				</Modal.Header>
				<Modal.Body>
					<div>
						<div className="my-2 text-lg">{title}</div>
						<div className="my-4 w-full">
							{previewImages.length > 0 && (
								<div className="flex flex-wrap my-2 w-full">
									{previewImages.map((image, index) => (
										image.type === 'image' ?
											<div className="w-[100px] h-[100px] m-[3px]" key={index}>
												<img
													src={image.url}
													alt={`Preview ${index}`}
													className=" object-cover w-full h-full"
												/>
												<div
													className="flex  cursor-pointer text-[red] justify-center items-center"
													onClick={() => handleDelSelected(index)}
												>
													Delete
												</div>
											</div>
											: <div className="w-[100px] h-[100px] m-[3px]" key={index}>
												<video
													src={image.url}
													width="500"
													autoPlay muted
													className="embed-responsive-item w-full object-cover h-full"
												>
													<source src={image.file} type="video/mp4" />
												</video>
												<div
													className="flex  cursor-pointer text-[red] justify-center items-center"
													onClick={() => handleDelSelected(index)}
												>
													Delete
												</div>
											</div>
									))}
								</div>
							)}
						</div>
						<div className="text-sm my-2">{body}</div>
						<div className="text-sm my-2">Category: {category}</div>
						<div className="text-sm my-2">Aim: {aim}</div>
						<div className="text-sm my-2">Target: {target}</div>
					</div>
				</Modal.Body>
				<Modal.Footer>
					<div className="flex lg:justify-evenly justify-between lg:w-1/2 mx-auto">
						<button
							onClick={() => {
								handelPreview()
								handelClick()
							}}
							className="p-1 text-warning border border-warning rounded-md w-20 my-4"
						>
							Edit
						</button>
						{data === null ? (
							<button
								onClick={() => {
									createPetition()
								}}
								className="p-1 bg-warning text-white rounded-md w-44 my-4"
							>
								{loading ? "Loading..." : "Launch"}
							</button>
						) : (
							<button
								onClick={() => {
									updatePetition()
								}}
								className="p-1 bg-warning text-white rounded-md w-44 my-4"
							>
								{loading ? "Loading..." : "Update"}
							</button>
						)}
					</div>
				</Modal.Footer>
			</Modal>
			<ToastContainer />
		</>
	)
}
export default StartPetition
