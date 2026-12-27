import { UserAtom } from "atoms/UserAtom";
import Cookies from "js-cookie";
import Link from "next/link";
import React, { Fragment, useEffect } from "react";
import { useRecoilValue } from "recoil";
import styled from "styled-components";
import { AccountTypeEnum } from "types/Applicant.types";
import { TOKEN_NAME } from "utils/constants";
import router from "next/router";
import useActiveAccount from "hooks/useActiveAccount";
import { avatarSrc } from "utils/profileImages";

/**
 * Profile-picture menu: opens right under the picture (Bootstrap/Popper keeps it on screen).
 * Header with the active account's picture, name and email, then Dashboard (desktop), Settings, Wallet, Switch account,
 * staff tools and Log out. Follows the account switch: while an organisation is active the picture,
 * name, Settings and Wallet are the organisation's (see hooks/useActiveAccount).
 */
const UserMenu = (): JSX.Element => {
	const user = useRecoilValue(UserAtom);
	const { account, isOrg, myOrgs, loadMyOrgs, switchTo, reset } = useActiveAccount();
	const userId = user?.id || (user as any)?._id;
	const accountId = account?.id || account?._id || userId;
	useEffect(() => {
		if (userId && myOrgs === null) loadMyOrgs();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [userId]);
	const others = [
		...(isOrg && user ? [{ ...user, _id: userId, __personal: true }] : []),
		...(myOrgs || []).filter((o: any) => (o?._id || o?.id) !== accountId),
	];
	// On the Dashboard, switching also opens the chosen account's dashboard (personal or organisation).
	const switchAccount = (o: any) => {
		const target = o?.__personal ? null : o;
		switchTo(target);
		if (router.pathname.startsWith("/mycamp")) {
			const id = target ? target._id || target.id : "";
			router.push(id ? `/mycamp?page=${id}` : "/mycamp");
		}
	};
	const logout = async () => {
		reset();
		Cookies.remove(TOKEN_NAME);
		Cookies.remove("user_id");
		router.push(`/login?mode=login`);
		localStorage.clear();
	};

	return (
		<Wrapper>
			<div className="dropdown pp-user-menu">
				<button
					type="button"
					className="pp-avatar-btn"
					data-bs-toggle="dropdown"
					data-bs-offset="0,10"
					aria-expanded="false"
					aria-label="Open account menu"
				>
					<img src={avatarSrc(account?.image, isOrg ? "org" : "user")} alt="" className="pp-avatar" />
					{isOrg && (
						<span className="pp-org-dot" title="Using People Power as an organisation">
							<i className="fas fa-building" aria-hidden="true"></i>
						</span>
					)}
					<i className="fas fa-chevron-down pp-caret" aria-hidden="true"></i>
				</button>
				<ul className="dropdown-menu dropdown-menu-end pp-menu">
					<li className="pp-head">
						<img src={avatarSrc(account?.image, isOrg ? "org" : "user")} alt="" />
						<div className="pp-who">
							{isOrg && <div className="pp-badge">Organisation account</div>}
							<div className="pp-name">{account?.name}</div>
							<div className="pp-email">{isOrg ? account?.email || `Managed by ${user?.name || "you"}` : account?.email}</div>
							{accountId && (
								<Link href={isOrg ? `/org?page=${accountId}` : `/user?page=${accountId}`}>
									<a className="pp-view">{isOrg ? "View organisation page" : "View my profile"}</a>
								</Link>
							)}
						</div>
					</li>
					<li className="pp-body">
						{userId && (
							<Link href={`/user?page=${userId}`}>
								{/* Phones only: desktop keeps the original menu (Profile is in the header links there). */}
								<a className="pp-item pp-phone-only">
									<span className="pp-ico"><i className="fas fa-user"></i></span>
									<span>
										Profile
										<small>Your posts, petitions and followers</small>
									</span>
								</a>
							</Link>
						)}
						{/* Desktop website only (owner, 27 Dec 2026): Dashboard comes right before Settings. */}
						<Link href={isOrg ? `/mycamp?page=${accountId}` : "/mycamp"}>
							<a className="pp-item pp-desktop-only">
								<span className="pp-ico"><i className="fas fa-th-large"></i></span>
								<span>
									Dashboard
									<small>Your petitions, posts, events and activity</small>
								</span>
							</a>
						</Link>
						<Link href="/mycamp/profile">
							<a className="pp-item">
								<span className="pp-ico"><i className="fas fa-cog"></i></span>
								<span>
									Settings
									<small>{isOrg ? "Organisation profile, logo, social connect, team" : "Profile, social connect, security"}</small>
								</span>
							</a>
						</Link>
						<Link href={`/wallet?page=${accountId}`}>
							<a className="pp-item">
								<span className="pp-ico"><i className="fas fa-wallet"></i></span>
								<span>
									Wallet
									<small>{isOrg ? "Organisation balance and payouts" : "Balance, donations and payouts"}</small>
								</span>
							</a>
						</Link>
						{ADMIN_PANEL_EMAILS.includes(String(user?.email || (!isOrg ? account?.email : "") || "").trim().toLowerCase()) && (
							<a href={ADMIN_PANEL_URL} target="_blank" rel="noopener noreferrer" className="pp-item">
								<span className="pp-ico"><i className="fas fa-user-shield"></i></span>
								<span>
									Admin panel
									<small>Requests, ambassadors, users and prices</small>
								</span>
							</a>
						)}
						{others.length > 0 && (
							<Fragment>
								<hr className="pp-sep" />
								<div className="pp-label">Switch account</div>
								{others.map((o: any) => (
									<a key={o._id || o.id} className="pp-item pp-switch" role="button" onClick={() => switchAccount(o)}>
										<img src={avatarSrc(o.image, o.__personal ? "user" : "org")} alt="" />
										<span>
											{o.name}
											<small>{o.__personal ? "Personal account" : "Organisation"}</small>
										</span>
									</a>
								))}
							</Fragment>
						)}
						{user?.accountType === AccountTypeEnum.Staff && (
							<Fragment>
								<a href="https://teams.peoplespow.com/" className="pp-item">
									<span className="pp-ico"><i className="fas fa-balance-scale"></i></span>
									<span>Legal Connect</span>
								</a>
								<Link href="/mycamp/manage">
									<a className="pp-item">
										<span className="pp-ico"><i className="fas fa-tasks"></i></span>
										<span>Manage Campaigns</span>
									</a>
								</Link>
							</Fragment>
						)}
						<hr className="pp-sep" />
						<a className="pp-item pp-logout" role="button" onClick={logout}>
							<span className="pp-ico"><i className="fas fa-sign-out-alt"></i></span>
							<span>Log out</span>
						</a>
					</li>
				</ul>
			</div>
		</Wrapper>
	);
};

export default UserMenu;

// Owner's request: show the platform admin console link in the picture menu for his account only.
// The console still requires its own admin sign-in; this is only a shortcut.
const ADMIN_PANEL_URL = "https://project.experthubllc.com"
const ADMIN_PANEL_EMAILS = ["evansb45@yahoo.com"]

const Wrapper = styled.div`
	.pp-user-menu {
		position: relative;
	}
	.pp-avatar-btn {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-top: 0.5rem;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
	}
	.pp-avatar {
		width: 2.1rem;
		height: 2.1rem;
		border-radius: 50%;
		object-fit: cover;
		border: 3px solid #18C73E;
	}
	.pp-avatar-btn {
		position: relative;
	}
	.pp-org-dot {
		position: absolute;
		left: 22px;
		bottom: -2px;
		width: 16px;
		height: 16px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: #00401c;
		color: #fff;
		font-size: 8px;
		border: 2px solid #fff;
	}
	.pp-badge {
		display: inline-block;
		margin-bottom: 3px;
		padding: 1px 8px;
		border-radius: 999px;
		background: #18C73E;
		color: #00401c;
		font-size: 10px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.03em;
	}
	.pp-label {
		padding: 2px 10px 4px;
		font-size: 11px;
		font-weight: 700;
		color: #6b7280;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	.pp-switch img {
		width: 34px;
		height: 34px;
		flex: none;
		border-radius: 50%;
		object-fit: cover;
		border: 1px solid #e5e7eb;
	}
	.pp-caret {
		font-size: 10px;
		color: #6b7280;
		transition: transform 0.15s;
	}
	.pp-avatar-btn[aria-expanded="true"] .pp-caret {
		transform: rotate(180deg);
	}
	.pp-menu {
		width: 280px;
		max-width: calc(100vw - 24px);
		padding: 0;
		overflow: hidden;
		border: 1px solid #e5e7eb;
		border-radius: 14px;
		background: #fff;
		box-shadow: 0 14px 40px rgba(0, 64, 28, 0.18);
		z-index: 1060;
	}
	.pp-head {
		display: flex;
		gap: 12px;
		align-items: center;
		padding: 16px 14px 14px;
		background: #00401c;
		color: #fff;
		img {
			width: 48px;
			height: 48px;
			flex: none;
			border-radius: 50%;
			object-fit: cover;
			border: 2px solid #18C73E;
			background: #fff;
		}
	}
	.pp-who {
		min-width: 0;
	}
	.pp-name {
		color: #fff;
		font-weight: 700;
		font-size: 15px;
		line-height: 1.2;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pp-email {
		color: #fff;
		font-size: 12px;
		opacity: 0.8;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pp-view {
		display: inline-block;
		margin-top: 4px;
		font-size: 12px;
		font-weight: 600;
		color: #18C73E;
		text-decoration: none;
	}
	.pp-body {
		padding: 8px;
	}
	.pp-sep {
		margin: 6px 4px;
		border-color: #eef0f2;
		opacity: 1;
	}
	.pp-item {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 9px 10px;
		border-radius: 10px;
		color: #1f2937;
		font-weight: 600;
		font-size: 14px;
		line-height: 1.25;
		text-decoration: none;
		cursor: pointer;
		small {
			display: block;
			font-weight: 400;
			font-size: 12px;
			color: #6b7280;
		}
		&:hover {
			background: #f2f7f4;
			color: #00401c;
		}
	}
	.pp-ico {
		width: 34px;
		height: 34px;
		flex: none;
		display: grid;
		place-items: center;
		border-radius: 10px;
		background: #eef5f0;
		color: #00401c;
	}
	.pp-logout {
		color: #b42318;
		.pp-ico {
			background: #fdecea;
			color: #b42318;
		}
		&:hover {
			background: #fdf1f0;
			color: #b42318;
		}
	}
	/* Phones (< 768px, the header's phone layout): black icons on light grey (owner: "all nav bar icons should be
	   black") and the Profile item. Desktop keeps the original green-tinted icons and has no Profile item. */
	@media (min-width: 768px) {
		.pp-phone-only {
			display: none !important;
		}
	}
	@media (max-width: 767px) {
		.pp-desktop-only {
			display: none !important;
		}
		.pp-ico {
			background: #f3f4f6;
			color: #111111;
			i {
				color: #111111;
			}
		}
		.pp-logout .pp-ico {
			background: #f3f4f6;
			color: #111111;
		}
	}
`;
