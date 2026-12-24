import { UserAtom } from "atoms/UserAtom";
import Cookies from "js-cookie";
import Link from "next/link";
import React, { Fragment } from "react";
import { useRecoilValue } from "recoil";
import styled from "styled-components";
import { AccountTypeEnum } from "types/Applicant.types";
import { TOKEN_NAME } from "utils/constants";
import router from "next/router";

/**
 * Profile-picture menu: opens right under the picture (Bootstrap/Popper keeps it on screen).
 * Header with the member's photo, name and email, then Settings, Wallet, staff tools and Log out.
 */
const UserMenu = (): JSX.Element => {
	const user = useRecoilValue(UserAtom);
	const logout = async () => {
		Cookies.remove(TOKEN_NAME);
		Cookies.remove("user_id");
		router.push(`/login?mode=login`);
		localStorage.clear();
	};
	const userId = user?.id || (user as any)?._id;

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
					<img src={user?.image} alt="" className="pp-avatar" />
					<i className="fas fa-chevron-down pp-caret" aria-hidden="true"></i>
				</button>
				<ul className="dropdown-menu dropdown-menu-end pp-menu">
					<li className="pp-head">
						<img src={user?.image} alt="" />
						<div className="pp-who">
							<div className="pp-name">{user?.name}</div>
							<div className="pp-email">{user?.email}</div>
							{userId && (
								<Link href={`/user?page=${userId}`}>
									<a className="pp-view">View my profile</a>
								</Link>
							)}
						</div>
					</li>
					<li className="pp-body">
						<Link href="/mycamp/profile">
							<a className="pp-item">
								<span className="pp-ico"><i className="fas fa-cog"></i></span>
								<span>
									Settings
									<small>Profile, social connect, security</small>
								</span>
							</a>
						</Link>
						<Link href={`/wallet?page=${userId}`}>
							<a className="pp-item">
								<span className="pp-ico"><i className="fas fa-wallet"></i></span>
								<span>
									Wallet
									<small>Balance, donations and payouts</small>
								</span>
							</a>
						</Link>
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
		border: 3px solid #f7a815;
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
			border: 2px solid #f7a815;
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
		color: #f7a815;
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
`;
