import { UserAtom } from "atoms/UserAtom";
import axios from "axios";
import { useRouter } from "next/router";
import React, { useRef, useState } from "react";
import { useRecoilState } from "recoil";
import styled from "styled-components";
import ChangePasswordComp from "./ChangePasswordComp";
import UpdateProfileComp from "./UpdateProfileComp";
import SocialConnect from "./SocialConnect";

import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

/**
 * Settings page (/mycamp/profile). Sections: Profile, Social connect, Password & security, Account.
 * Side menu on desktop, scrollable tabs on phones; the open section is kept in ?tab=.
 */
const TABS = [
	{ id: "profile", label: "Profile", icon: "fas fa-user", hint: "Name, photo, bio, location and payout account" },
	{ id: "social", label: "Social connect", icon: "fas fa-share-alt", hint: "Connect your social accounts and auto-share petitions" },
	{ id: "security", label: "Password & security", icon: "fas fa-lock", hint: "Change your password" },
	{ id: "account", label: "Account", icon: "fas fa-user-cog", hint: "Disable your account" },
];

const ProfileComp = (): JSX.Element => {
	const router = useRouter();
	const uploadRef = useRef<HTMLInputElement>(null);
	const [user, setUser] = useRecoilState(UserAtom);
	const [loading, setLoading] = useState(false);
	const [img, setImg] = useState("");

	const q = String(router.query.tab || "profile");
	const tab = TABS.find((t) => t.id === q) || TABS[0];
	const go = (id: string) => router.replace({ pathname: router.pathname, query: { ...router.query, tab: id } }, undefined, { shallow: true });

	const handleImg = (e: React.ChangeEvent<HTMLInputElement>) => {
		const files = e.target.files;
		if (!files || !files.length) return;
		const reader = new FileReader();
		reader.readAsDataURL(files[0]);
		reader.onloadend = () => {
			if (reader.result) setImg(reader.result as string);
		};
	};

	const savePhoto = async () => {
		if (!img) return uploadRef.current?.click();
		try {
			setLoading(true);
			const { data } = await axios.post("/user/upload", { image: img });
			toast("Photo updated");
			setUser({ ...user, image: data });
			setImg("");
		} catch (error) {
			console.log(error);
			toast.warn("Could not upload the photo");
		} finally {
			setLoading(false);
		}
	};

	return (
		<Page>
			<div className="set-head">
				<h1>Settings</h1>
				<p>Manage your profile, connected accounts and security.</p>
			</div>

			<div className="set-grid">
				<aside className="set-side">
					<div className="side-user">
						<img src={user?.image} alt="" />
						<div>
							<b>{user?.name}</b>
							<small>{user?.email}</small>
						</div>
					</div>
					<nav className="set-nav" role="tablist">
						{TABS.map((t) => (
							<button
								key={t.id}
								role="tab"
								aria-selected={t.id === tab.id}
								className={`nav-btn ${t.id === tab.id ? "on" : ""}`}
								onClick={() => go(t.id)}
							>
								<i className={t.icon}></i>
								<span>{t.label}</span>
							</button>
						))}
					</nav>
				</aside>

				<section className="set-main">
					<div className="sec-title">
						<h2>{tab.label}</h2>
						<p>{tab.hint}</p>
					</div>

					{tab.id === "profile" && (
						<>
							<div className="panel photo-row">
								<div className="photo">
									<img src={img || user?.image} alt="" />
								</div>
								<div className="photo-text">
									<b>Profile photo</b>
									<small>{img ? "Looks good? Save it." : "A clear face photo helps people trust your petitions."}</small>
									<div className="photo-btns">
										<input type="file" accept="image/*" ref={uploadRef} onChange={handleImg} hidden />
										<button type="button" className="btn-pp" disabled={loading} onClick={savePhoto}>
											{loading ? "Saving…" : img ? "Save photo" : "Change photo"}
										</button>
										{img && (
											<button type="button" className="btn-pp ghost" onClick={() => setImg("")}>
												Cancel
											</button>
										)}
									</div>
								</div>
							</div>
							<div className="panel">
								<UpdateProfileComp />
							</div>
						</>
					)}

					{tab.id === "social" && <SocialConnect />}

					{tab.id === "security" && (
						<div className="panel">
							<h3>Change password</h3>
							<p className="muted">
								<span className="warn">Tip:</span> a strong password mixes numbers, letters and symbols.
							</p>
							<div className="narrow">
								<ChangePasswordComp />
							</div>
						</div>
					)}

					{tab.id === "account" && (
						<div className="panel danger-zone">
							<h3>Disable account</h3>
							<p>
								When you disable your account you will not be able to log in and support the campaigns you care
								about, and any active memberships will be closed. If you use your existing email to sign a new
								petition in the future we will reactivate your account.
							</p>
							<button className="btn btn-danger text-white px-4 py-2 rounded-pill fw-bold">Disable Account</button>
						</div>
					)}
				</section>
			</div>
			<ToastContainer />
		</Page>
	);
};

export default ProfileComp;

const Page = styled.main`
	max-width: 1040px;
	margin: 0 auto;
	padding: 20px 0 48px;
	.set-head {
		margin-bottom: 18px;
		h1 {
			margin: 0 !important;
			padding: 0;
			line-height: 1.2;
			font-size: 26px;
			font-weight: 800;
			color: #00401c;
		}
		p {
			margin: 4px 0 0 !important;
			padding: 0;
			color: #6b7280;
			font-size: 14px;
		}
	}
	.set-grid {
		display: grid;
		grid-template-columns: 260px minmax(0, 1fr);
		gap: 20px;
		align-items: start;
	}
	.set-side {
		position: sticky;
		top: 90px;
		background: #fff;
		border: 1px solid #e7ebe8;
		border-radius: 14px;
		overflow: hidden;
	}
	.side-user {
		display: flex;
		gap: 10px;
		align-items: center;
		padding: 16px;
		background: #00401c;
		color: #fff;
		img {
			width: 44px;
			height: 44px;
			flex: none;
			border-radius: 50%;
			object-fit: cover;
			border: 2px solid #f7a815;
			background: #fff;
		}
		div {
			min-width: 0;
		}
		b,
		small {
			display: block;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		b {
			color: #fff;
			font-size: 15px;
		}
		small {
			color: #fff;
			opacity: 0.8;
			font-size: 12px;
		}
	}
	.set-nav {
		display: flex;
		flex-direction: column;
		padding: 8px;
		gap: 2px;
	}
	.nav-btn {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 11px 12px;
		border: 0;
		border-radius: 10px;
		background: transparent;
		color: #374151;
		font-weight: 600;
		font-size: 14px;
		text-align: left;
		i {
			width: 18px;
			text-align: center;
			color: #6b7280;
		}
		&:hover {
			background: #f2f7f4;
		}
		&.on {
			background: #eef5f0;
			color: #00401c;
			box-shadow: inset 3px 0 0 #f7a815;
			i {
				color: #00401c;
			}
		}
	}
	.set-side {
		min-width: 0;
	}
	.set-main {
		min-width: 0;
		display: grid;
		gap: 16px;
	}
	.sec-title {
		h2 {
			margin: 0;
			font-size: 20px;
			font-weight: 700;
			color: #111827;
		}
		p {
			margin: 2px 0 0;
			font-size: 13px;
			color: #6b7280;
		}
	}
	.panel {
		background: #fff;
		border: 1px solid #e7ebe8;
		border-radius: 14px;
		padding: 20px;
		h3 {
			margin: 0 0 4px;
			font-size: 17px;
			font-weight: 700;
			color: #00401c;
		}
		.muted {
			color: #6b7280;
			font-size: 13px;
		}
		.warn {
			color: #c98200;
			font-weight: 700;
		}
		.narrow {
			max-width: 420px;
		}
	}
	.photo-row {
		display: flex;
		gap: 18px;
		align-items: center;
	}
	.photo {
		width: 88px;
		height: 88px;
		flex: none;
		border-radius: 50%;
		overflow: hidden;
		border: 3px solid #f7a815;
		background: #f3f4f6;
		img {
			width: 100%;
			height: 100%;
			object-fit: cover;
		}
	}
	.photo-text {
		b {
			display: block;
			font-size: 15px;
		}
		small {
			display: block;
			color: #6b7280;
			font-size: 13px;
		}
	}
	.photo-btns {
		display: flex;
		gap: 8px;
		margin-top: 10px;
	}
	.btn-pp {
		height: 36px;
		padding: 0 18px;
		border: 0;
		border-radius: 999px;
		background: #00401c;
		color: #fff;
		font-size: 13px;
		font-weight: 600;
		&:disabled {
			opacity: 0.6;
		}
		&.ghost {
			background: #eef5f0;
			color: #00401c;
		}
	}
	.danger-zone {
		border-color: #f5c2bd;
		h3 {
			color: #b42318;
		}
		p {
			color: #4b5563;
			font-size: 14px;
			max-width: 640px;
		}
	}

	@media (max-width: 860px) {
		padding-top: 12px;
		.set-head h1 {
			font-size: 22px;
		}
		.set-grid {
			grid-template-columns: minmax(0, 1fr);
			gap: 14px;
		}
		.set-side {
			min-width: 0;
			position: static;
			border: 0;
			background: transparent;
			overflow: visible;
		}
		.side-user {
			display: none;
		}
		.set-nav {
			flex-direction: row;
			overflow-x: auto;
			padding: 0 0 4px;
			gap: 8px;
			scrollbar-width: none;
		}
		.set-nav::-webkit-scrollbar {
			display: none;
		}
		.nav-btn {
			flex: none;
			padding: 8px 14px;
			border: 1px solid #e5e7eb;
			border-radius: 999px;
			background: #fff;
			font-size: 13px;
			gap: 8px;
			&.on {
				background: #00401c;
				border-color: #00401c;
				color: #fff;
				box-shadow: none;
				span {
					color: #fff;
				}
				i {
					color: #f7a815;
				}
			}
		}
		.panel {
			padding: 16px;
		}
		.photo {
			width: 72px;
			height: 72px;
		}
	}
`;
