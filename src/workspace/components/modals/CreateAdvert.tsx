/* eslint-disable react/react-in-jsx-scope */
import { useEffect } from "react"
import { Modal } from "rsuite"
import { useRef, useState } from "react"
import axios from "axios"
import { SERVER_URL } from "utils/constants"
import { print } from "graphql"
import { CREATE_ADVERT, UPDATE_ADVERT } from "@/workspace/apollo/queries/advertsQuery"
import { ToastContainer, toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import NotificationCard from "@/workspace/components/NotificationCard"
import Select from "react-select"
import { mediaAssetsOf } from "@/utils/contentActions"
import { MediaPreviewGrid } from "@/components/ui/media-preview-grid"

const CreateAdvert = ({ open, handelClick, advert }: { open: boolean; handelClick(): void; advert: any }): JSX.Element => {
	// Seeded from `asset` rather than the legacy `image` string array: `updateAd` takes
	// `[AssetInput!]`, and sending bare URL strings failed validation, so an advert
	// with media could not be edited at all.
	const [previewImages, setFilePreview] = useState(() => mediaAssetsOf(advert));
	const [countries, setCountries] = useState([])
	const [cities, setCities] = useState([])
	// The edit path resends both on every save, and the create form requires them, so
	// leaving these empty when editing wiped the advert's targeting.
	const [country, setCountry] = useState(advert?.country || "")
	const [city, setCity] = useState(advert?.state || "")
	const uploadRef = useRef<HTMLInputElement>(null)
	const [caption, setCaption] = useState(advert?.caption || "")
	const [link, setLink] = useState(advert?.link || "")
	const [duration, setDuration] = useState(advert?.duration || "")
	const [message, setMessage] = useState(advert?.message || "")
	const [email, setEmail] = useState(advert?.email || "")
	const [audience, setAudience] = useState(advert?.audience || "")
	const [action, setAction] = useState(advert?.action || "")
	const [loading, setLoading] = useState(false)
	const author = useRecoilValue(UserAtom)
	const [notication, setNotication] = useState(false)
	const [msg, setMsg] = useState("")
	const [link2, setLink2] = useState("")

	useEffect(() => {
		// Get countries
		// getUsers()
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
		// getUsers()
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

	const handleSubmit = async () => {
		if (message === "" || caption === "" || action === "" || link === "" || duration == "" || email === "" || country === "" || city === "") {
			toast.warn("Please fill all fields!")
			return
		}
		setLoading(true)
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(CREATE_ADVERT),
				variables: {
					author: author.id,
					message: message,
					caption: caption,
					action: action,
					link: link,
					duration: duration,
					email: email,
					assets: previewImages,
					country: country,
					state: city
				},
			})
			setMsg("Advert Created Successfully!")
			setLink2(`/${data.data.createdAd.__typename}?page=${data.data.createdAd._id}`)
			setNotication(true)
			console.log(data)
			handelClick()
			setMessage("")
			setCaption("")
			setAudience("")
			setLink("")
			setAction("")
			setEmail("")
			setDuration("")
			setLoading(true)
			setFilePreview([])
		} catch (error) {
			console.log(error.response)
			toast.warn("Oops something happened")
		}
	}
	const handleEdit = async () => {
		setLoading(true)
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(UPDATE_ADVERT),
				variables: {
					// The advert's own owner: the API resolves the acting profile from this and
					// checks ownership against it, so the operator's id refused every edit of
					// an organisation's advert.
					authorId: advert?.author?._id ?? advert?.author?.id ?? author.id,
					message: message,
					caption: caption,
					action: action,
					link: link,
					duration: duration,
					email: email,
					assets: previewImages,
					advertId: advert._id,
					country: country,
					state: city
				},
			})
			setMsg("Advert Edited Successfully!")
			setLink2(`/${data.data.updateAd.__typename}?page=${data.data.updateAd._id}`)
			setNotication(true)
			console.log(data)
			handelClick()
			setMessage("")
			setCaption("")
			setAudience("")
			setLink("")
			setAction("")
			setEmail("")
			setDuration("")
			setLoading(true)
			setFilePreview([])
		} catch (error) {
			console.log(error)
			toast.warn("Oops something happened")
		}
	}
	const handleDelSelected = (index) => {
		setFilePreview((prev) => {
			const newPreviewImages = [...prev];
			newPreviewImages.splice(index, 1);
			return newPreviewImages;
		});
	};

	return (
		<>
			<Modal open={open} onClose={handelClick}>
				<Modal.Header>
					<div className="border-b border-gray-200 p-3 w-full">
						<Modal.Title>Create Product</Modal.Title>
					</div>
				</Modal.Header>
				{/* <Modal.Body> */}
				<div className="bg-gray-200 w-full p-4 text-center relative">
					<input type="file" ref={uploadRef} multiple={true} className="d-none" onChange={handleImage} />
					<img onClick={() => uploadRef.current?.click()} src="/images/home/icons/ant-design_camera-outlined.svg" className="w-20 h-20 mx-auto" alt="" />
					<div className="text-base my-3">Upload Product Cover Image</div>
					<div className="text-sm my-2 text-gray-800">Cover image should be minimum of 500pxl/width</div>
				</div>
				<MediaPreviewGrid items={previewImages} onRemove={handleDelSelected} />
				<div className="mt-2">
					<div className="text-sm my-1">Caption</div>
					<input value={caption} type="text" onChange={(e) => setCaption(e.target.value)} className="p-1 border border-gray-700 w-full rounded-sm" />
				</div>
				<div className="mt-2">
					<div className="text-sm my-1">Message</div>
					<textarea value={message} onChange={(e) => setMessage(e.target.value)} className="p-1 border border-gray-700 w-full h-20 rounded-sm" />
				</div>
				<div className="flex justify-between mt-2">
					{/* <div className="w-[45%]">
						<div className="text-sm my-1">Email</div>
						<input value={email} onChange={(e) => setEmail(e.target.value)} type="email" className="w-full border border-gray-700 text-sm" />
					</div> */}
					<div className="w-[45%] text-sm">
						<div className="text-sm my-1">Website/Email/ Phone No</div>
						<input value={link} onChange={(e) => setLink(e.target.value)} type="text" className="w-full border border-gray-700 text-sm" />
					</div>
					<div className="w-[45%] text-sm">
						<div className="text-sm my-1">Duration</div>
						<input value={duration} onChange={(e) => setDuration(e.target.value)} type="text" className="w-full border border-gray-700 text-sm" />
					</div>
				</div>
				<div className="flex justify-between mt-2">
					{/* <div className="w-[45%]">
						<div className="text-sm my-1">Phone number</div>
						<input type="number" className="w-full border border-gray-700 text-sm" />
					</div> */}
				</div>
				<div className="lg:flex my-2 justify-between">
					<div className="w-[45%] text-xs">
						<div className="my-1">Country</div>
						<div>
							{/* <input onChange={(e) => setCountry(e.target.value)} type="text" className="rounded-sm" placeholder="Nigeria" /> */}
							<Select options={countries} onChange={(e: any) => setCountry(e?.value)} />
						</div>
					</div>
					<div className="w-[45%] text-xs">
						<div className="my-1">City</div>
						<div>
							{/* <input onChange={(e) => setCity(e.target.value)} type="text" className="rounded-sm" placeholder="Lagis" /> */}
							<Select options={cities} onChange={(e: any) => setCity(e?.value)} />
						</div>
					</div>
				</div>
				<div className="flex justify-between mt-2">
					<div className="w-[45%] text-sm">
						<div className="text-sm my-1">Call to action</div>
						<select onChange={(e) => setAction(e.target.value)} name="" id="" className="w-full border border-gray-700 text-sm">
							<option value="Book now">Book now</option>
							<option value="Call us">Call us</option>
							<option value="Learn More">Learn More</option>
							<option value="Email us">Email us</option>
							<option value="Apply Now">Apply Now</option>
						</select>
					</div>
				</div>
				{/* </Modal.Body> */}
				<Modal.Footer>
					{advert === null ? (
						<button onClick={handleSubmit} className="p-1 bg-warning text-white rounded-md w-44 my-4">
							{loading ? "Loading..." : "Create Product"}
						</button>
					) : (
						<button onClick={handleEdit} className="p-1 bg-warning text-white rounded-md w-44 my-4">
							{loading ? "Loading..." : "Update Product"}
						</button>
					)}
				</Modal.Footer>
			</Modal>
			<ToastContainer />
			{
				notication && <NotificationCard hide={notication} msg={msg} link={link2} close={() => setNotication(!notication)} />
			}
		</>
	)
}
export default CreateAdvert
