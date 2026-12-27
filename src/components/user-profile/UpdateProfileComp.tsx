import { UserAtom } from "atoms/UserAtom"
import axios from "axios"
import React, { useEffect, useState } from "react"
import { useRecoilValue } from "recoil"
import { Loader } from "rsuite"
import { IUser } from "types/Applicant.types"
import router from "next/router"
import { ToastContainer, toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import Select from "react-select"
import { SERVER_URL } from "utils/constants"
import { GET_BANKS, VERIFY_BANK_ACCOUNT } from "apollo/queries/wallet"
import { useMutation, useQuery } from "@apollo/client"
import { apollo } from "apollo"
import { print } from "graphql"
import CategoryPicker, { CategorySelection } from "components/CategoryPicker"
import { readUserSelection } from "utils/ppCategories"

/** Subcategories that are also People Power causes are copied to `interests` (timeline + matching). */
const CAUSE_INTERESTS = ["human right awareness", "criminal justice", "human right action", "social policy", "environment", "health", "disability", "equality", "discrimination", "development", "politics", "others"]

const UpdateProfileComp = (): JSX.Element => {
	const user = useRecoilValue(UserAtom)
	const [loading, setLoading] = useState(false)
	const [verifying, setVerifying] = useState("")
	const [description, setDescription] = useState("")
	const [countries, setCountries] = useState([])
	const [cities, setCities] = useState([])
	const [country, setCountry] = useState("")
	const [city, setCity] = useState("")
	const [info, setInfo] = useState<Partial<IUser>>(user)
	const [banks, setBanks] = useState([])
	const [bank, setBank] = useState(user?.bankName || "")
	const [code, setCode] = useState("")
	const [accountName, setAccountName] = useState(user?.accountName || "")
	const [accountNumber, setAccountNumber] = useState(user?.accountNumber || "")
	// "Why are you creating an account?" — the same category + subcategories as at sign-up.
	const [selection, setSelection] = useState<CategorySelection>(() => readUserSelection(user))
	const [selectionTouched, setSelectionTouched] = useState(false)

	const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
		const { name, value } = e.target
		setInfo({
			...info,
			[name]: value,
		})
	}

	useEffect(() => {
		// The signed-in user loads after this form mounts: fill the form once it arrives.
		if (user && (!info || !(info as any).id)) setInfo(user)
		if (user && !selectionTouched) setSelection(readUserSelection(user))
		if (user) {
			if (!bank && user.bankName) setBank(user.bankName)
			if (!accountName && user.accountName) setAccountName(user.accountName)
			if (!accountNumber && user.accountNumber) setAccountNumber(user.accountNumber)
		}
	}, [user])

	const verifyBank = async () => {
		setVerifying("Verifying...")

		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(VERIFY_BANK_ACCOUNT),
				variables: {
					code,
					account_number: accountNumber
				},
			})
			setAccountName(data.data.verifyBankAccount.account_name)
			console.log(data)
			setVerifying("Verified");

		} catch (e) {
			console.log(e.response)
			setVerifying("Invalid details");
			// checkAccount()
		}
	}


	function checkAccount() {
		if (accountNumber?.length >= 9) {
			banks.map((item: { name: any; code: React.SetStateAction<string>; }) => {
				if (item.name === bank) {
					setCode(item.code)
					verifyBank()
				} else {
					return
				}
			})
			verifyBank()
		}
	}

	useEffect(() => {
		// Get countries
		axios
			.get(window.location.origin + "/api/getCountries")
			.then((res) => {
				const calculated = res.data.map((country: any) => ({ label: country, value: country }))
				setCountries(calculated)
				setCountry(user?.country)
			})
			.catch((err) => console.log(err))
	}, [])


	useQuery(GET_BANKS, {
		client: apollo,
		onCompleted: (data) => {
			console.log(data)
			setBanks(data.getBanks)
		},
		onError: (err) => {
			console.log(err)
		},
	});

	useEffect(() => {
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

	const isLargeNumber = (element) => element.value === user?.country;

	const getUserState = (element) => element.value === user?.state;


	const handleSubmit = async (e: React.FormEvent & any) => {
		e.preventDefault()
		setLoading(true)
		try {
			const newInterests = selection.subcategories.filter((v) => CAUSE_INTERESTS.includes(v))
			const { data } = await axios.put("/user/update", {
				...info,
				country,
				state: city,
				interests: newInterests,
				ppCategory: selection.category,
				ppSubcategories: selection.subcategories,
				bankCode: code,
				bankName: bank,
				accountName,
				accountNumber,
			})
			console.log(data);
			setLoading(false)
			toast.success("Profile Updates Successfully!")
			router.push(`/user?page=${user.id}`)
		} catch (error) {
			console.log(error)
			setLoading(false)
			toast.warn("Oops an error occured!")
		}
	}


	return (
		<form onSubmit={handleSubmit} className="w-full max-w-[640px]">
			<div className="pp-sec-h mt-2 mb-3"><b className="block text-[15px] text-[#00401c]">Basic information</b></div>
			<div className=" mb-3 g-md-4 g-2">
				<div className="col">
					<label className="form-label">Full name</label>
					<input type="text" name="name" className="form-control" value={info?.name || ""} onChange={handleChange} />
				</div>
				{/* <div className="col">
					<label className="form-label">Last Name</label>
					<input
						type="text"
						name="lastName"
						className="form-control"
						value={info?.lastName}
						onChange={handleChange}
					/>
				</div> */}
			</div>
			<div className="mb-3 grid grid-cols-1 md:grid-cols-2 gap-3">
				<div className="col">
					<label className="form-label">Email</label>
					<input type="text" className="form-control" placeholder={user?.email} disabled />
				</div>

				<div className="col">
					<label className="form-label">Phone number</label>
					<input type="text" name="phone" className="form-control" value={info?.phone || ""} onChange={handleChange} />
				</div>
			</div>
			<div className=" mb-3 row-cols-1">
				<div className="col">
					<label className="form-label fw-bold" htmlFor="bio">
						Bio/Description
					</label>
					<textarea name="description" className="form-control" onChange={handleChange} cols={30} rows={3} value={info?.description || ""}></textarea>
				</div>
			</div>

			<div className="mb-4 mt-4">
				<label className="form-label fw-bold mb-0">Why you have an account</label>
				<small className="d-block text-gray-500 mb-2">Choose a category and as many subcategories as you like. Messages, petitions and experts are matched to them.</small>
				<CategoryPicker
					id="settings-why"
					value={selection}
					onChange={(next) => {
						setSelectionTouched(true)
						setSelection(next)
					}}
					categoryLabel="I have an account as"
					categoryPlaceholder="Click to choose a category"
					subcategoryPlaceholder="Click to tick one or more"
					compact
				/>
			</div>

			{/* <div className="row g-md-4 mb-3 row-cols-1 g-2 row-cols-md-2">
				<div className="col">
					<label className="form-label fw-bold" htmlFor="language">
						Language
					</label>
					<input
						type="text"
						className="form-control"
						placeholder="English (United Kingdom)"
						id="language"
					/>
				</div>
				<div className="col">
					<label className="form-label fw-bold" htmlFor="handle">
						Twitter handle
					</label>
					<input
						type="text"
						className="form-control"
						placeholder="@ Username"
						id="handle"
					/>
				</div>
			</div> */}
			<div className="pp-sec-h mt-2 mb-3"><b className="block text-[15px] text-[#00401c]">Location</b><small className="text-gray-500">Helps us suggest experts and petitions near you.</small></div>
			<div className="mb-3 grid grid-cols-1 md:grid-cols-2 gap-3">
				<div className="col">
					<label className="form-label fw-bold" htmlFor="country">
						Country
					</label>
					{countries.length !== 0 && user !== undefined ? <Select defaultValue={countries[countries?.findIndex(isLargeNumber)]} options={countries} onChange={(e: any) => setCountry(e?.value)} /> : null}
					{/* <input type="text" className="form-control" name="country" placeholder={user?.country} value={info?.country} onChange={handleChange} /> */}
				</div>

				<div className="col">
					<label className="form-label fw-bold" htmlFor="city">
						City
					</label>
					{cities.length !== 0 && user !== undefined ? <Select defaultValue={cities[cities?.findIndex(getUserState)]} options={cities} onChange={(e: any) => setCity(e?.value)} />
						: null}
				</div>
			</div>

			<div className="pp-sec-h mt-2 mb-3"><b className="block text-[15px] text-[#00401c]">Payout account</b><small className="text-gray-500">Where money from your Wallet is paid out.</small></div>
			<div className="mb-3">
				<label className="form-label fw-bold" htmlFor="">
					Select Bank
				</label>
				<div>
					<select value={bank} onChange={(e) => { setBank(e.target.value) }} className="w-full mt-2 px-3 py-2 text-gray-500 bg-transparent outline-none border focus:border-indigo-600 shadow-sm rounded-lg">
						{
							banks.map((bank: any, index: React.Key | null | undefined) => (
								<option key={index} value={bank.name}>{bank.name}</option>
							))
						}
					</select>
				</div>
				{/* <Select options={banks} onChange={(e: any) => setCountry(e?.name)} /> */}
			</div>

			<div className="my-4">
				<label className="form-label fw-bold" htmlFor="accountNumber">
					Account Number
				</label>
				<input type="number" name="accountNumber" className="form-control"
					value={accountNumber}
					onChange={(e) => {
						setAccountNumber(e.target.value)
						if(e.target.value.length < 9) {
							setVerifying("");
						}
						checkAccount()
					}
					} />
				<p className="p-1 text-warning text-xs">{verifying}</p>
			</div>
			<div className="mb-6">
				<p className="text-lg my-2">{accountName}</p>
			</div>

			<div className="flex gap-2 pt-3 border-t border-gray-100">
				<button disabled={loading} className="btn px-5 py-2 rounded-pill fw-bold text-white" style={{ background: "#00401c" }}>
					{loading ? <Loader content="processing..." /> : "Save changes"}
				</button>
				<button type="reset" className="btn px-5 text-black py-2 rounded-pill bg-light text-warning" onClick={() => setInfo(user)}>
					Cancel
				</button>
			</div>
			<ToastContainer />
		</form>
	)
}

export default UpdateProfileComp
