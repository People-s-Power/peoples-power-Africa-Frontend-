/* eslint-disable react/react-in-jsx-scope */
import React, { useEffect } from "react"
import { Modal, Popover, Whisper } from "rsuite"
import { useState, useRef } from "react"
import { CREATE_POST, UPDATE_POST } from "apollo/queries/postQuery"
import { Dropdown } from "rsuite"
import axios from "axios"
import { HTTP_URI, SERVER_URL, states } from "utils/constants"
import { print } from "graphql"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import PropTypes, { InferProps } from "prop-types"
import Select from "react-select"
import { io } from "socket.io-client"
import { ToastContainer, toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import { socket } from "pages/_app"
import FieldAssist, { AiNotice } from "components/petition-assistant/FieldAssist"
import { emitWithAck } from "utils/socketAck"

const MESSAGE_TEMPLATE = ""
/** Server answers that mean nothing was sent (not your organisation, nobody matched, no country). */
const NOT_SENT = /^(You can't send this as|No organisation or expert matches|Choose a country)/

const FindExpartModalProp = {
	author: PropTypes.shape({ image: PropTypes.string, name: PropTypes.string }).isRequired,
	open: PropTypes.bool.isRequired,
	handelClose: PropTypes.func.isRequired,
	orgs: PropTypes.any,
	/** Feed post this request comes from: the message, expert type and location are prepared from it. */
	fromPost: PropTypes.any,
}

type Place = { country: string; city: string; users: number; orgs: number; total: number }
const same = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()
// Some profiles store "----" (or similar) as the city: show just the country for those.
const realCity = (c?: string) => (c && /[a-z]/i.test(c) ? c : "")
const placeLabel = (p: { city?: string; country?: string }) => [realCity(p.city), p.country].filter(Boolean).join(", ")

/**
 * Sub-categories nobody has registered under yet fall back to the closest one that has experts
 * (live data 24 Dec 2026: "human right action", "equality" and "others" had none).
 */
const SUB_FALLBACK: Record<string, string> = {
	"human right action": "human right awareness",
	equality: "human right awareness",
	others: "social policy",
}

/** Media links from the post, so the expert can see the evidence. Recorded WebM is linked as MP4. */
function evidenceLines(post: any): string {
	const urls = (post?.asset || [])
		.filter((a: any) => a?.url && /^https?:/.test(a.url) && (a.type === "image" || a.type === "video"))
		.map((a: any) => (a.type === "video" ? String(a.url).replace(/\.(webm|mkv)$/i, ".mp4") : a.url))
	return urls.length ? `\n\nPhotos/video from my post:\n${urls.join("\n")}` : ""
}

const FindExpartModal = ({ author, open, handelClose, orgs, fromPost }: InferProps<typeof FindExpartModalProp>): JSX.Element => {
	const [screen, setScreen] = React.useState(1)
	const [country, setCountry] = useState("")
	const [countries, setCountries] = useState([])
	const [cities, setCities] = useState([])
	const [categoryValue, setCategoryValue] = React.useState("")
	const [subCategoryValue, setSubCategoryValue] = React.useState("")
	const [city, setCity] = useState("")
	const user = useRecoilValue(UserAtom)
	const [loading, setLoading] = useState(false)
	const [active, setActive] = useState<any>(author)
	const [message, setMessage] = React.useState(MESSAGE_TEMPLATE)
	/** Cancels the wait for the server's answer to find_experts (a closed page must not update state). */
	const cancelWait = useRef<null | (() => void)>(null)
	useEffect(() => () => cancelWait.current?.(), [])

	// ---- Prepared from a post: AI picks the expert type and rewrites the message; the location
	// is chosen where matching experts actually are (the profile city first). ----
	const [preparedFor, setPreparedFor] = useState("")
	const [preparing, setPreparing] = useState(false)
	const [suggestion, setSuggestion] = useState<{ kind?: string; why?: string } | null>(null)
	const [postPlace, setPostPlace] = useState<{ country?: string; city?: string }>({})
	const [places, setPlaces] = useState<Place[] | null>(null)
	const [pickedByUser, setPickedByUser] = useState(false)
	const [subFallbackFrom, setSubFallbackFrom] = useState("")

	useEffect(() => {
		if (!open || !fromPost || preparedFor === (fromPost._id || fromPost.id)) return
		setPreparedFor(fromPost._id || fromPost.id)
		setPickedByUser(false)
		const raw = String(fromPost.body || "")
		const live = raw.match(/^🔴 Live recording[^\n]*·\s*([^\n]+)$/m)
		let text = raw.replace(/^🔴 Live recording[^\n]*$/m, "").trim()
		if (!text && live) text = `I recorded a video of an incident on ${live[1].trim()}. [add detail: what happened, where, and who was involved]`
		const evidence = evidenceLines(fromPost)
		const assets = fromPost.asset || []
		setMessage(text + evidence)
		if (!text) return
		setPreparing(true)
		fetch("/api/petition-assistant", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				mode: "expert_from_post",
				text: text.slice(0, 6000),
				media: { images: assets.filter((a: any) => a?.type === "image").length, videos: assets.filter((a: any) => a?.type === "video").length },
				profile: { country: user?.country || "", city: user?.city || "" },
			}),
		})
			.then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
			.then((res) => {
				if (res?.message) setMessage(res.message + evidence)
				if (res?.category) setCategoryValue(res.category)
				if (res?.subCategory) setSubCategoryValue(res.subCategory)
				setSuggestion({ kind: res?.kind, why: res?.why })
				setPostPlace(res?.location || {})
			})
			.catch(() => {
				setCategoryValue("law")
				setSubCategoryValue("human right awareness")
				toast.info("We copied your post into the message. Please check it and pick the expert type.")
			})
			.finally(() => setPreparing(false))
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open, fromPost])

	// Where are experts for this category? Then suggest the best location.
	useEffect(() => {
		if (!open || !categoryValue || !subCategoryValue) return
		let stop = false
		axios
			.get(`${HTTP_URI}/experts/availability`, { params: { category: categoryValue, subCategory: subCategoryValue, country: user?.country || "" } })
			.then(({ data }) => {
				if (stop) return
				const list: Place[] = data?.places || []
				// Nobody registered under the suggested sub-category: move to the closest one that has experts.
				if (fromPost && !pickedByUser && !list.length && SUB_FALLBACK[subCategoryValue] && !subFallbackFrom) {
					setSubFallbackFrom(subCategoryValue)
					setSubCategoryValue(SUB_FALLBACK[subCategoryValue])
					return
				}
				setPlaces(list)
				if (!fromPost || pickedByUser || !list.length) return
				const find = (c?: string, t?: string) => list.find((p) => same(p.country, c) && (!t || same(p.city, t)))
				const best =
					find(postPlace.country, postPlace.city) ||
					find(user?.country, user?.city) ||
					find(postPlace.country) ||
					(data?.inCountry || [])[0] ||
					list[0]
				if (best) {
					setCountry(best.country)
					setCity(best.city || "")
				}
			})
			.catch(() => !stop && setPlaces(null))
		return () => {
			stop = true
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open, categoryValue, subCategoryValue, postPlace.country, postPlace.city])

	const reach = places ? places.filter((p) => same(p.country, country) && (!city || same(p.city, city))).reduce((n, p) => n + p.total, 0) : null
	const otherPlaces = (places || []).filter((p) => !(same(p.country, country) && same(p.city, city))).slice(0, 4)
	const usePlace = (p: Place) => {
		setPickedByUser(true)
		setCountry(p.country)
		setCity(p.city || "")
	}

	useEffect(() => {
		setActive(author)
	}, [author !== null])



	useEffect(() => {
		// Get countries
		axios
			.get(window.location.origin + "/api/getCountries")
			.then((res) => {
				const calculated = res.data.map((country: any) => ({ label: country, value: country }))
				setCountries(calculated)
			})
			.catch((err) => console.log(err))
	}, [])

	useEffect(() => {
		// Get countries
		if (country) {
			axios
				.get(`${window.location.origin}/api/getState?country=${country}`)
				.then((res) => {
					const calculated = res.data.map((state: any) => ({ label: state, value: state }))
					setCities(calculated)
				})
				.catch((err) => console.log(err))
		}
	}, [country])

	// const socket = io(SERVER_URL, {
	// 	query: {
	// 		user_id: user?.id,
	// 	},
	// })
	const category = [
		{ value: "NGO", label: "Non-Governmental Organization (NGO)" },
		// { value: "coaching and mentoring", label: "Coaching and mentoring" },
		// { value: "health", label: "Health" },
		// { value: "leadership development", label: "Leadership development" },
		{ value: "law", label: "Law" },
		// { value: "information technology", label: "Information technology" },
		// { value: "others", label: "Others" },
	]
	const subCategory = [
		{ value: "human right awareness", label: "Human right awareness" },
		{ value: "social policy", label: "Social Policy" },
		{ value: "criminal justice", label: "Criminal Justice" },
		{ value: "human right action", label: "Human Rights Action" },
		{ value: "environment", label: "Environment" },
		{ value: "health", label: "Health" },
		{ value: "disability", label: "Disability" },
		{ value: "equality", label: "Equality" },
		{ value: "others", label: "Others" },
	]
	const handleSubmit = () => {
		if (screen === 1) {
			if (!categoryValue) {
				toast.error("Please select the category of service provider.")
				return
			}
			if (message.trim().length < 20) {
				toast.error("Please describe your complaint before continuing.")
				return
			}
			setScreen(2)
			return
		}
		if (screen === 2 && categoryValue) {
			if (loading) return
			setLoading(true)
			// Send as the profile picked above: the member, or one of their organisations.
			// The server checks that the member may act for that organisation.
			const senderId = String(active?.id || active?._id || "")
			const authorId = String((author as any)?.id || (author as any)?._id || "")
			const asOrg = !!senderId && senderId !== authorId
			cancelWait.current?.()
			cancelWait.current = emitWithAck<string>(
				socket,
				"find_experts",
				{
					category: categoryValue,
					subCategory: subCategoryValue,
					country: country,
					city: city,
					userId: active.id || active._id,
					actingAsType: asOrg ? "org" : "user",
					actingAsId: senderId,
					message: message,
				},
				{
					timeoutMs: 20000,
					onAck: (response) => {
						cancelWait.current = null
						setLoading(false)
						// Refusals and "nobody matched" keep the request open so it can be changed and sent again.
						if (typeof response === "string" && NOT_SENT.test(response)) {
							toast.error(response)
							return
						}
						toast.success(response)
						handelClose()
						setScreen(1)
						setCategoryValue("")
						setSubCategoryValue("")
						setMessage(MESSAGE_TEMPLATE)
					},
					onTimeout: () => {
						cancelWait.current = null
						setLoading(false)
						toast.error("We couldn't confirm your message was sent. Check Messages before you send it again.")
					},
				}
			)
		}
	}
	const speaker = (
		<Popover>
			<div onClick={() => setActive(author)} className="flex m-1 cursor-pointer">
				<img src={author?.image} className="w-10 h-10 rounded-full mr-4" alt="" />
				<div className="text-sm my-auto">{author?.name}</div>
			</div>
			{
				orgs?.map((org: any, index: number) => (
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
			}
		</Popover>
	)

	return (
		<>
			<Modal open={open} onClose={handelClose}>
				<Modal.Header>
					<div className="border-b border-gray-200 p-3 w-full">
						<Modal.Title>Find NGO/Lawyer</Modal.Title>
					</div>
				</Modal.Header>
				<Modal.Body>
					{orgs !== null ? (
						<div className="p-2 w-full rounded-md">
							<Whisper placement="bottom" trigger="click" speaker={speaker}>
								<div className="flex ">
									<div className="flex cursor-pointer">
										<img src={active?.image} className="w-10 h-10 rounded-full mr-4" alt="" />
										<div className="text-sm my-auto">{active?.name}</div>
									</div>
									<div className="my-auto">
										<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="#18C73E" className="bi bi-caret-down-fill" viewBox="0 0 16 16">
											<path d="M7.247 11.14 2.451 5.658C1.885 5.013 2.345 4 3.204 4h9.592a1 1 0 0 1 .753 1.659l-4.796 5.48a1 1 0 0 1-1.506 0z" />
										</svg>
									</div>
								</div>
							</Whisper>
						</div>
					) : null}
					{/* <div className="flex mb-4">
						<img src={author?.image || ""} className="w-10 h-10 rounded-full mr-4" alt="" />
						<div className="text-sm">{author?.name || ""}</div>
					</div> */}
					{screen === 1 ? (
						<div>
							<div className="min-h-[24rem]">
								{fromPost ? (
									<div className="mb-4 p-3 rounded-md bg-[#EBFFEB] border border-warning text-sm text-gray-800">
										{preparing ? (
											"Reading your post and preparing your request…"
										) : (
											<>
												<div className="font-semibold">
													Suggested: {categoryValue === "NGO" ? "an NGO" : "a lawyer"}
													{subCategoryValue ? ` (${subCategory.find((c) => c.value === subCategoryValue)?.label || subCategoryValue})` : ""}
													{suggestion?.kind ? ` for "${suggestion.kind}"` : ""}
												</div>
												{suggestion?.why ? <div className="mt-1">{suggestion.why}</div> : null}
												{places && places.length === 0 ? (
													<div className="mt-1">No expert on People Power covers this yet. Try another sub-category, or start a petition instead.</div>
												) : null}
												{otherPlaces.length ? (
													<div className="mt-2 flex flex-wrap gap-2 items-center">
														<span className="text-xs text-gray-600">Experts also in:</span>
														{otherPlaces.map((p, i) => (
															<button key={i} type="button" onClick={() => usePlace(p)} className="text-xs border border-warning rounded-full px-2 py-0.5 bg-white">
																{placeLabel(p)} ({p.total})
															</button>
														))}
													</div>
												) : null}
												<div className="mt-2 text-xs text-gray-600">We rewrote your post as a message to the expert below. Check it before you send.</div>
											</>
										)}
									</div>
								) : null}
								<Select
									className="mb-4"
									classNamePrefix="select"
									placeholder="Select Category of Service Provider"
									value={category.find((c) => c.value === categoryValue) || null}
									onChange={(val: any) => setCategoryValue(val?.value || "")}
									isClearable={true}
									isSearchable={true}
									name="color"
									options={category}
								/>
								{categoryValue ? (
									<Select
										className="mb-4"
										classNamePrefix="select"
										value={subCategory.find((c) => c.value === subCategoryValue) || null}
										onChange={(val: any) => setSubCategoryValue(val?.value || "")}
										placeholder="Select Sub-Category of Service Provider"
										isClearable={true}
										isSearchable={true}
										name="color"
										options={subCategory}
									/>
								) : null}
								{/* <Select
									className="mb-4"
									classNamePrefix="select"
									placeholder="Select Location of Service Provider"
									isClearable={true}
									isSearchable={true}
									name="color"
									options={states}
								/> */}
								<Select
									className="mb-4"
									classNamePrefix="select"
									placeholder="Select Country of Service Provider"
									isClearable={true}
									isSearchable={true}
									name="color"
									value={country ? { label: country, value: country } : null}
									onChange={(val: any) => {
										setPickedByUser(true)
										setCountry(val?.value || "")
									}}
									options={countries}
								/>
								<Select
									className="mb-4"
									classNamePrefix="select"
									placeholder="Select City"
									isClearable={true}
									isSearchable={true}
									name="color"
									value={city ? { label: city, value: city } : null}
									onChange={(val: any) => {
										setPickedByUser(true)
										setCity(val?.value || "")
									}}
									options={cities}
								/>
								{reach !== null && categoryValue && subCategoryValue && country ? (
									<div className={`-mt-2 mb-3 text-xs ${reach ? "text-green-700" : "text-red-600"}`}>
										{reach
											? `${reach} expert${reach === 1 ? "" : "s"} in ${placeLabel({ city, country })} will receive your message.`
											: `No matching expert in ${placeLabel({ city, country })} yet. Pick another location${otherPlaces.length ? " (see the suggestions above)" : ""}.`}
									</div>
								) : null}
								<textarea
									name=""
									onChange={(e) => setMessage(e.target.value)}
									value={message}
									className="w-full h-40 border border-white bg-gray-100 text-sm p-2"
									placeholder="Describe your complaint: what happened, where and when, and what help you need..."
									aria-label="Your message to the expert"
								></textarea>
								<FieldAssist field="message" value={message} onChange={setMessage} context={{ category: subCategoryValue || categoryValue || "" }} />
								{!fromPost && <div className="mt-3 text-sm text-gray-700">
									<p className="font-bold mb-1">Examples:</p>
									<ul className="list-disc pl-5 mb-2">
										<li>My brother was arrested by police in Port Harcourt on 2 March and has been held for three weeks without being charged to court. We need a lawyer to help secure his release.</li>
										<li>Our community in Ogoni has been affected by an oil spill for six months, and no clean-up or compensation has been done. We want help to file a petition to the authorities.</li>
										<li>I was dismissed from my job after I reported that I was pregnant. I need advice on my rights and how to file a complaint.</li>
									</ul>
								</div>}
								<AiNotice className="mt-1" />
							</div>
						</div>
					) : (
						<div>
							<div className="text-bold">{categoryValue}</div>
							<div className="mb-6">{subCategoryValue}</div>
							<div style={{ whiteSpace: "pre-wrap" }}>{message}</div>
						</div>
					)}
				</Modal.Body>

				<Modal.Footer>
					{screen === 2 && (
						<button
							type="button"
							onClick={() => setScreen(1)}
							disabled={loading}
							className="p-1 px-3 mr-2 border border-gray-400 text-gray-800 bg-white rounded-sm"
						>
							Edit
						</button>
					)}
					<button onClick={handleSubmit} disabled={loading} className="p-1 px-3 bg-warning text-white rounded-sm ">
						{screen === 1 ? "Next" : loading ? "Loading..." : "Send Message"}
					</button>
				</Modal.Footer>
			</Modal>
			<ToastContainer />
		</>
	)
}
export default FindExpartModal
