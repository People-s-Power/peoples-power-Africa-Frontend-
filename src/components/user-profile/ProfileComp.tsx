import { UserAtom } from "atoms/UserAtom";
import { useRouter } from "next/router";
import Link from "next/link";
import React, { useEffect } from "react";
import { useRecoilValue } from "recoil";
import styled from "styled-components";
import ChangePasswordComp from "./ChangePasswordComp";
import UpdateProfileComp from "./UpdateProfileComp";
import SocialConnect from "./SocialConnect";
import SmsSettings from "./SmsSettings";
import { OrgPayoutPanel, OrgProfilePanel, PersonalOnlyNote } from "./OrgSettings";
import useActiveAccount from "hooks/useActiveAccount";
import CoverEditor from "components/profile-media/CoverEditor";
import useImageEditor from "components/profile-media/useImageEditor";
import { MediaOwner, avatarSrc } from "utils/profileImages";

import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

/**
 * Settings page (/mycamp/profile). Sections: Profile, Social connect, Password & security, SMS updates (personal only), Account.
 * Side menu on desktop, scrollable tabs on phones; the open section is kept in ?tab=.
 * Follows the account switch: while an organisation is active every section shows and saves the
 * organisation's data (logo, profile, payout account, social accounts, team); personal-only
 * settings say so and offer a switch back instead of editing the personal account.
 */
const TABS = [
	{ id: "profile", label: "Profile", icon: "fas fa-user", hint: "Name, photo, bio, location and payout account" },
	{ id: "social", label: "Social connect", icon: "fas fa-share-alt", hint: "Connect your social accounts and auto-share petitions" },
	{ id: "security", label: "Password & security", icon: "fas fa-lock", hint: "Change your password" },
	{ id: "sms", label: "SMS updates", icon: "fas fa-sms", hint: "Text messages about your requests, letters and petitions" },
	{ id: "account", label: "Account", icon: "fas fa-user-cog", hint: "Disable your account" },
];
const ORG_TABS = [
	{ id: "profile", label: "Profile", icon: "fas fa-building", hint: "Logo, name, contact details, social links and payout account" },
	{ id: "social", label: "Social connect", icon: "fas fa-share-alt", hint: "Connect the organisation's social accounts" },
	{ id: "security", label: "Security", icon: "fas fa-lock", hint: "Who can sign in and act for the organisation" },
	{ id: "account", label: "Account", icon: "fas fa-user-cog", hint: "Organisation account" },
	{ id: "workspace", label: "Organisation settings", icon: "fas fa-sliders-h", hint: "Organisation profile, AI assistant, social connect, pipeline, contact types & tags, quick replies, chat widget and automation" },
];
// Sections of the organisation dashboard's Organization Settings (same as experthubllc.com).
const WORKSPACE_SETTINGS = [
	{ key: "profile", label: "Organization Profile", icon: "fas fa-building" },
	{ key: "assistant", label: "AI Assistant", icon: "fas fa-robot" },
	{ key: "social", label: "Social Connect", icon: "fas fa-share-alt" },
	{ key: "pipeline", label: "Pipeline", icon: "fas fa-stream" },
	{ key: "contactMeta", label: "Contact Types & Tags", icon: "fas fa-tags" },
	{ key: "quickReplies", label: "Quick Replies", icon: "fas fa-reply" },
	{ key: "chatWidget", label: "Chat Widget", icon: "fas fa-comment-dots" },
	{ key: "automation", label: "Automation", icon: "fas fa-project-diagram" },
];

const ProfileComp = (): JSX.Element => {
	const router = useRouter();
	const user = useRecoilValue(UserAtom);
	const { account, isOrg, orgId, switchTo, switchToPersonal, updateActiveOrg } = useActiveAccount();
	const tabs = isOrg ? ORG_TABS : TABS;

	// Back from an organisation's social-connect consent screen (?org=<id>): make that organisation active.
	// The hook checks the member really runs it and falls back to personal otherwise.
	const orgParam = String(router.query.org || "");
	useEffect(() => {
		if (orgParam && orgParam !== orgId) switchTo({ _id: orgParam });
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [orgParam]);

	const q = String(router.query.tab || "profile");
	const tab = tabs.find((t) => t.id === q) || tabs[0];
	const go = (id: string) => router.replace({ pathname: router.pathname, query: { ...router.query, tab: id } }, undefined, { shallow: true });
	// Phones: the section pills scroll sideways; keep the open one in view (e.g. ?tab=sms from a link).
	useEffect(() => {
		const el = document.querySelector(".set-nav .nav-btn.on") as HTMLElement | null;
		const nav = el?.parentElement;
		if (el && nav && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, nav.scrollLeft + el.getBoundingClientRect().left - nav.getBoundingClientRect().left - 16);
	}, [tab.id]);

	// Picture and cover: pick → Adjust (crop/zoom, resized in the browser) → upload → header/menu refresh.
	// Shared with the profile pages (components/profile-media).
	const mediaOwner: MediaOwner | null = isOrg ? (orgId ? { kind: "org", id: orgId } : null) : user?.id ? { kind: "user", id: String(user.id) } : null
	const photo = useImageEditor({ owner: mediaOwner, target: "avatar" })

	return (
		<Page>
			<div className="set-head">
				<h1>Settings</h1>
				{isOrg ? (
					<p>
						Manage <b>{account?.name || "the organisation"}</b>&apos;s profile, connected accounts and team.
						<span className="acting-pill">
							<i className="fas fa-building" aria-hidden="true"></i> Organisation account
							<button type="button" onClick={switchToPersonal}>
								Switch to personal
							</button>
						</span>
					</p>
				) : (
					<p>Manage your profile, connected accounts and security.</p>
				)}
			</div>

			<div className="set-grid">
				<aside className="set-side">
					<div className="side-user">
						<img src={avatarSrc(account?.image, isOrg ? "org" : "user")} alt="" />
						<div>
							<b>{account?.name}</b>
							<small>{isOrg ? account?.email || "Organisation" : account?.email}</small>
						</div>
					</div>
					<nav className="set-nav" role="tablist">
						{tabs.map((t) => (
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
									<img src={avatarSrc(account?.image, isOrg ? "org" : "user")} alt="" />
								</div>
								<div className="photo-text">
									<b>{isOrg ? "Organisation logo" : "Profile photo"}</b>
									<small>
										{isOrg
											? "Shown on the organisation's page, posts and petitions."
											: "A clear face photo helps people trust your petitions."}
									</small>
									<div className="photo-btns">
										{photo.input}
										<button type="button" className="btn-pp" disabled={photo.saving || !mediaOwner} onClick={photo.pick}>
											{photo.saving ? "Saving…" : isOrg ? "Change logo" : "Change photo"}
										</button>
									</div>
									{photo.error && (
										<p className="photo-err" role="alert">
											{photo.error}
										</p>
									)}
								</div>
								{photo.modal}
							</div>
							<div className="panel">
								<h3>Cover photo</h3>
								<p className="muted">
									{isOrg ? "The wide picture across the top of the organisation's page." : "The wide picture across the top of your profile."}
								</p>
								<CoverEditor key={mediaOwner ? mediaOwner.kind + mediaOwner.id : "none"} variant="panel" owner={mediaOwner} src={(account as any)?.coverImage} canEdit={!!mediaOwner} />
							</div>
							{isOrg ? (
								<>
									<div className="panel">
										<h3>Organisation profile</h3>
										<OrgProfilePanel org={account} onSaved={updateActiveOrg} />
									</div>
									<div className="panel">
										<h3>Payout account</h3>
										<p className="muted">Bank account for withdrawals from the organisation&apos;s wallet.</p>
										<OrgPayoutPanel orgId={orgId} />
									</div>
								</>
							) : (
								<div className="panel">
									<UpdateProfileComp />
								</div>
							)}
						</>
					)}

					{tab.id === "workspace" && isOrg && (
						<div className="panel">
							<p className="muted">
								These settings open in the organisation dashboard, next to the menu (Messages, Contacts, Pipeline, Automation, Forms…).
							</p>
							<div className="photo-btns" style={{ flexWrap: "wrap" }}>
								{WORKSPACE_SETTINGS.map((w) => (
									<Link key={w.key} href={`/mycamp?page=${orgId}&tab=settings&sub_tab=${w.key}`}>
										<a className="btn-pp ghost link-btn">
											<i className={w.icon}></i> {w.label}
										</a>
									</Link>
								))}
							</div>
						</div>
					)}

					{tab.id === "social" && <SocialConnect key={orgId || "me"} orgId={isOrg ? orgId : undefined} orgName={isOrg ? account?.name : undefined} />}

					{tab.id === "security" && isOrg && (
						<>
							<div className="panel">
								<h3>Sign-in and team</h3>
								<p className="muted">
									Organisations don&apos;t have a password of their own: each admin signs in with their personal account and then
									switches to {account?.name || "the organisation"}. Control who can do that here.
								</p>
								<div className="photo-btns">
									<Link href={`/manageadmins?page=${orgId}`}>
										<a className="btn-pp link-btn">
											<i className="fas fa-user-shield"></i> Manage admins
										</a>
									</Link>
									<Link href={`/addadmin?page=${orgId}`}>
										<a className="btn-pp ghost link-btn">
											<i className="fas fa-user-plus"></i> Add an admin
										</a>
									</Link>
								</div>
							</div>
							<PersonalOnlyNote orgName={account?.name} what="Your password belongs to your personal account." onSwitch={switchToPersonal} />
						</>
					)}

					{tab.id === "security" && !isOrg && (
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

					{tab.id === "sms" && !isOrg && <SmsSettings />}

					{tab.id === "account" && isOrg && (
						<>
							<div className="panel">
								<h3>{account?.name || "Organisation"}</h3>
								<p className="muted">View the organisation&apos;s public page, or edit and delete it from there.</p>
								<div className="photo-btns">
									<Link href={`/org?page=${orgId}`}>
										<a className="btn-pp link-btn">View organisation page</a>
									</Link>
								</div>
							</div>
							<PersonalOnlyNote orgName={account?.name} what="Disabling an account only applies to your personal account." onSwitch={switchToPersonal} />
						</>
					)}

					{tab.id === "account" && !isOrg && (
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
			border: 2px solid #18C73E;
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
			box-shadow: inset 3px 0 0 #18C73E;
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
			color: #0B6E4F;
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
		border: 3px solid #18C73E;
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
	.photo-err {
		margin: 8px 0 0;
		padding: 8px 10px;
		border-radius: 8px;
		background: #fef2f2;
		color: #b91c1c;
		font-size: 13px;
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
	.acting-pill {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		margin-left: 10px;
		padding: 2px 4px 2px 10px;
		border-radius: 999px;
		background: #eef5f0;
		color: #00401c;
		font-size: 12px;
		font-weight: 600;
		button {
			border: 0;
			border-radius: 999px;
			padding: 2px 10px;
			background: #00401c;
			color: #fff;
			font-size: 12px;
		}
	}
	.link-btn {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		text-decoration: none;
		line-height: 36px;
		&:hover {
			color: #fff;
		}
		&.ghost:hover {
			color: #00401c;
		}
	}
	.org-form {
		display: grid;
		gap: 14px;
		label {
			display: grid;
			gap: 4px;
			margin: 0;
			span {
				font-size: 13px;
				font-weight: 600;
				color: #374151;
			}
			small {
				color: #6b7280;
				font-size: 12px;
			}
		}
		.btn-pp {
			justify-self: start;
		}
	}
	.org-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px 16px;
		label {
			display: grid;
			gap: 4px;
			margin: 0;
			span {
				font-size: 13px;
				font-weight: 600;
				color: #374151;
			}
		}
	}
	.org-actions {
		display: flex;
		gap: 8px;
		align-items: end;
	}
	.org-sub {
		margin: 6px 0 0;
		font-size: 15px;
		font-weight: 700;
		color: #00401c;
	}
	.org-bank {
		display: grid;
		gap: 10px;
		margin-top: 10px;
	}
	.bank-card {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		padding: 12px 14px;
		border: 1px solid #e7ebe8;
		border-radius: 12px;
		b,
		small {
			display: block;
		}
		small {
			color: #6b7280;
			font-size: 13px;
		}
		.ok {
			color: #15803d;
		}
		.warn {
			color: #c98200;
		}
	}
	.personal-note {
		display: flex;
		gap: 14px;
		align-items: flex-start;
		background: #fffaf0;
		border-color: #f3dfb2;
		> i {
			margin-top: 3px;
			color: #c98200;
			font-size: 18px;
		}
		p {
			margin: 4px 0 10px;
			color: #4b5563;
			font-size: 14px;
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
					color: #18C73E;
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
		.org-grid {
			grid-template-columns: minmax(0, 1fr);
		}
		.acting-pill {
			margin: 6px 0 0;
		}
	}
`;
