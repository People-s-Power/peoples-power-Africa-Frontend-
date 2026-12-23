import axios from "axios";
import Link from "next/link";
import React, { useState } from "react";
import cookie from "js-cookie";
import { HTTP_URI, TOKEN_NAME } from "utils/constants";
import { useRouter } from 'next/router'
import { Loader } from "rsuite";
import GoogleAuthComp from "../GoogleAuth";
import Facebook from "../Facebook";

import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

const RegisterComp = (): JSX.Element => {
	const router = useRouter()

	return (
		<div className="signup-main">
			<div className="d-flex flex-column justify-content-end">
				<h2 className="text-secondary fw-bold">Sign Up</h2>
				<p className="m-0 mb-3 fs-5">
					Already have an account?{" "}
					<Link href="/login?mode=login">
						<a className="text-warning fw-bold c-hand ms-2">Log In </a>
					</Link>
				</p>
			</div>
			<p className="fs-5 mb-3">
				Create your free account. Start petitions, sign them and share them, all in one place. Response tracking is coming soon.
			</p>
			<div className="lg:w-1/2 mx-auto">
				<h4 className="text-center">Sign Up</h4>
				<div className="flex justify-center center w-[88px] m-auto">
					{/* <Facebook onSuccess={() => (window.location.href = "/mycamp")} /> */}
					<GoogleAuthComp onSuccess={() => (window.location.href = "/buildprofile")} />
				</div>
				<SignupCom text="Sign up" onSucess={(d) => console.log(d)} />
			</div>
			<Link href="/login?mode=login">
				<a className="text-decoration-none text-center d-block">
					Login instead
				</a>
			</Link>
		</div>
	);
};

export default RegisterComp;

export const SignupCom = ({
	onSucess,
	text
}: {
	onSucess(data?: any): void;
	text: String
}): JSX.Element => {
	// const router = useRouter()
	const [loading, setLoading] = useState(false);
	const [info, setInfo] = useState({
		email: "",
		password: "",
		// password2: "",
		name: "",
	});
	const [passwordShown, setPasswordShown] = useState(false);
	// Optional marketing consent, unticked by default (launch pack Part B).
	// TODO: send `marketingOptIn` to the backend once /auth/register is confirmed
	// to accept it; it is deliberately NOT added to the register payload yet so
	// signup cannot break on an unknown field.
	const [marketingOptIn, setMarketingOptIn] = useState(false);
	const togglePassword = () => {
		setPasswordShown(!passwordShown);
	};

	const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const { name, value } = e.target;
		setInfo({
			...info,
			[name]: value,
		});
	};

	const handleLogin = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!info.email || !info.password) return;
		// if (info.password !== info.password2) return alert("Passwords must match");
		setLoading(true);
		try {
			const { data } = await axios.post(HTTP_URI + "/auth/register", info);
			cookie.set("user_id", data?.id);

			cookie.set(TOKEN_NAME, data?.token);
			// router.push("/mycamp/profile");
			window.location.href = '/buildprofile'
			onSucess(data);
			setLoading(false);
		} catch (error) {
			const e = error as any;
			toast.warn(error && e?.response?.data?.message);
			setLoading(false);
			console.log({ error });
		}
	};

	return (
		<div className="form">
			<form className="" onSubmit={handleLogin}>
				<div className="mb-1">
					<label className="form-label">Full Name</label>
					<input
						type="text"
						name="name"
						className="form-control py-2 h-10"
						value={info.name}
						onChange={handleChange}
						required
						placeholder="Enter your Name"
					/>
				</div>

				<div className="mb-1">
					<label htmlFor="exampleInputEmail1" className="form-label">
						Email address
					</label>
					<input
						type="email"
						name="email"
						className="form-control py-2 h-10"
						value={info.email}
						onChange={handleChange}
						required
						placeholder="Your Email Address"
					/>
				</div>
				<div className="mb-1 relative">
					<label htmlFor="exampleInputPassword1" className="form-label">
						Password
					</label>
					<input
						type={passwordShown ? "text" : "password"}
						className="form-control py-2 h-10"
						name="password"
						value={info.password}
						onChange={handleChange}
						required
						placeholder="Password"
					/>
					<div className="absolute top-10 right-6" onClick={togglePassword}>
						<i className="fa fa-eye"></i>
					</div>
				</div>
				{/* <div className="mb-3">
					<label htmlFor="exampleInputPassword1" className="form-label">
						Confirm Password
					</label>
					<input
						type="password"
						className="form-control py-2"
						name="password2"
						value={info.password2}
						onChange={handleChange}
						required
					/>
				</div> */}
				<div className="mb-2 flex items-start">
					<input id="signup-terms" className="mr-3 mt-2" type="checkbox" required />
					<label className="p-1" htmlFor="signup-terms">
						I agree to the{" "}
						<a href="/terms" target="_blank" rel="noopener noreferrer" className="text-warning fw-bold">Terms of Use</a>{" "}
						and{" "}
						<a href="/petition-rules" target="_blank" rel="noopener noreferrer" className="text-warning fw-bold">Petition Rules</a>,
						and I have read the{" "}
						<a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-warning fw-bold">Privacy Policy</a>
					</label>
				</div>
				<div className="mb-3 flex items-start">
					<input
						id="signup-marketing"
						className="mr-3 mt-2"
						type="checkbox"
						checked={marketingOptIn}
						onChange={(e) => setMarketingOptIn(e.target.checked)}
					/>
					<label className="p-1" htmlFor="signup-marketing">
						Send me updates about petitions and campaigns by email/SMS
					</label>
				</div>
				<button
					disabled={loading}
					className="btn btn-warning d-block w-100 text-white fw-bold py-2"
				>
					{loading ? <Loader content="Loading...." /> : text}
				</button>
			</form>
			<ToastContainer />
		</div>
	);
};
