import { UserAtom } from "atoms/UserAtom";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { useState, useEffect, useRef } from "react";
import { useRecoilValue, useSetRecoilState } from "recoil";
import UserMenu from "./user-profile/UserMenu";
import { Dropdown } from 'rsuite';

// import { SERVER_URL } from "utils/constants"
// import { io } from "socket.io-client"
import { socket } from "pages/_app"
import useActiveAccount from "hooks/useActiveAccount"
import { MESSAGES_CHANGED_EVENT, getOpenConversation } from "utils/socketAck"
import { TOKEN_NAME } from "utils/constants"
import cookie from "js-cookie"
import axios from "axios";
import update from "pages/org/update";

/*
 * Top bar (owner's layout).
 * PHONES ONLY (below Bootstrap md, < 768px): logo · Home · Messages · Notifications · Apps (3x3 grid, opens the
 *   app launcher) · profile picture (UserMenu). Desktop (>= 768px) keeps the original header: Home / My Profile /
 *   My Network links, Explore, Get help (/services, every country), Messages, bell and the profile picture.
 * The app launcher holds My Network, Dashboard (/mycamp), Petitions, Events and Get help (/services: petition
 * review, letters, SMS updates; shown to members in every country). Home lives in the bar and Profile in the picture
 * menu, so neither is in the launcher. (Get help replaced the old Human Rights Action link, a dead third-party
 * host that was sent the sign-in cookie.)
 * Signed-out visitors: Explore + Join on desktop (original), the ☰ menu (Explore + Join) on phones.
 */

// Inline SVG icons (24x24 grid, stroke style) so every glyph has the same size and weight.
const Svg = ({ children, size = 22 }: { children: React.ReactNode; size?: number }) => (
	<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
		{children}
	</svg>
)
const HomeIcon = () => (
	<Svg>
		<path d="M3 10.5 12 3l9 7.5" />
		<path d="M5 9v11a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9" />
	</Svg>
)
const ChatIcon = () => (
	<Svg>
		<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z" />
		<path d="M8.5 12h.01M12 12h.01M15.5 12h.01" strokeWidth="2.6" />
	</Svg>
)
const BellIcon = () => (
	<Svg>
		<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8.5 3 8.5H3S6 15 6 8" />
		<path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" />
	</Svg>
)
const AppsIcon = () => (
	<svg viewBox="0 0 24 24" width={22} height={22} fill="currentColor" aria-hidden="true" focusable="false">
		{[4.5, 12, 19.5].map((y) => [4.5, 12, 19.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.1" />))}
	</svg>
)
const NetworkIcon = () => (
	<Svg>
		<circle cx="9" cy="8" r="3.2" />
		<path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
		<circle cx="17.5" cy="9" r="2.5" />
		<path d="M16 14.2c2.8.3 5 2.6 5 5.8" />
	</Svg>
)
const DashboardIcon = () => (
	<Svg>
		<rect x="3" y="3" width="7.5" height="9" rx="1.5" />
		<rect x="13.5" y="3" width="7.5" height="5.5" rx="1.5" />
		<rect x="13.5" y="11.5" width="7.5" height="9.5" rx="1.5" />
		<rect x="3" y="15" width="7.5" height="6" rx="1.5" />
	</Svg>
)
const PetitionIcon = () => (
	<Svg>
		<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
		<path d="M14 3v5h5M9 13h6M9 17h4" />
	</Svg>
)
const EventIcon = () => (
	<Svg>
		<rect x="3" y="5" width="18" height="16" rx="2" />
		<path d="M3 10h18M8 3v4M16 3v4" />
		<path d="M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" strokeWidth="2.6" />
	</Svg>
)
const RightsIcon = () => (
	<Svg>
		<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6z" />
		<path d="m8.8 12 2.2 2.2 4.2-4.4" />
	</Svg>
)

const Badge = ({ n }: { n: number }) => (n > 0 ? <span className="pp-nav-badge">{n > 100 ? "99+" : n}</span> : null)

const Header = (): JSX.Element => {
	const user = useRecoilValue(UserAtom);
	const setUser = useSetRecoilState(UserAtom);
	const [menu, setMenu] = useState(false);
	const [apps, setApps] = useState(false);
	const [count, setCount] = useState(0);
	const [messageCount, setMessageCount] = useState(0)
	const appsRef = useRef<HTMLDivElement>(null)
	const appsBtnRef = useRef<HTMLButtonElement>(null)
	const [arrowRight, setArrowRight] = useState(64)

	// const socket = io(SERVER_URL, {
	// 	query: {
	// 		user_id: user?.id,
	// 	},
	// })

	const token = cookie.get(TOKEN_NAME)

	const getUser = () => {
		axios
			.get(`/user/single/${user.id}`)
			.then(function (response) {
				console.log(response.data.user)
				setUser(response.data.user)
			})
	}



	// useEffect(() => {
	// 	updateCountry()
	// }, [country])

	// useEffect(() => {
	// 	const route = window.location.pathname
	// 	if (route === '/about' || '/campaigns' || '/events' || '/contact') {
	// 		return
	// 	}
	// }, [])

	useEffect(() => {
		const route = window.location.pathname

		if (token === undefined && user === null) {
			if (route === "/about" || route.includes("/campaigns") || route.includes("Advert") || route.includes("Victory") || route.includes("Post") || route.includes("Event") || route.includes("Update") || route === "/Petition" || route === "/events" || route === "/contact" || route === "/home" || route === "/" || route === "/login" || route === "/privacy" || route === "/terms" || route === "/petition-rules" || route === "/live" || route.startsWith("/live/")) {
				console.log(true)
			} else {
				// Logged-out visitors on member-only pages go to the public landing page.
				window.location.href = "/"
			}
		}
	}, [])

	useEffect(() => {
		if (!user?.id) return
		const load = () =>
			socket.emit("notifications", {
				userId: user?.id,
				page: 1,
				limit: 80
			}, (response) => {
				setCount(response?.unReadCount || 0)
			})
		if (socket.connected) load()
		else socket.once("connect", load)
		// New notices sent in real time (for example "<Name> is live") raise the count straight away.
		const onCreated = () => setCount((c) => c + 1)
		socket.on("notificationCreated", onCreated)
		return () => {
			socket.off("connect", load)
			socket.off("notificationCreated", onCreated)
		}
	}, [user])

	// Unread messages: the member's own, plus the organisation's when they are using one of their
	// organisations (switched in the picture menu). Refreshed when a message arrives (`dm`) and when
	// the Messages page reads or marks a conversation.
	const { isOrg: actingAsOrg, orgId: actingOrgId } = useActiveAccount()
	useEffect(() => {
		if (!user?.id) return
		let alive = true
		let personal = 0
		let org = 0
		const show = () => alive && setMessageCount(personal + org)
		const asNumber = (n: any) => (typeof n === "number" && isFinite(n) ? n : 0)
		const load = () => {
			socket.emit("unread_count", user?.id, (response) => {
				personal = asNumber(response)
				show()
			})
			// `orgId` makes the server count that organisation's inbox (it checks the member may act for it).
			if (actingAsOrg && actingOrgId) {
				socket.emit("unread_count", { orgId: actingOrgId }, (response) => {
					org = asNumber(response)
					show()
				})
			} else org = 0
		}
		let timer: ReturnType<typeof setTimeout> | undefined
		// Several events can arrive together (a message plus a read): count once.
		const reload = () => {
			if (timer) clearTimeout(timer)
			timer = setTimeout(load, 300)
		}
		// A new message raises the badge at once; the server's count follows a moment later.
		const onDm = (payload: any) => {
			const dm = payload && typeof payload === "object" && payload.dm && typeof payload.dm === "object" ? payload.dm : payload
			const msgs = Array.isArray(dm?.messages) ? dm.messages : []
			const last = payload?.message && typeof payload.message === "object" ? payload.message : msgs[msgs.length - 1]
			const to = String(last?.to || "")
			const mine = to && (to === String(user?.id) || (actingAsOrg && to === String(actingOrgId)))
			const dmId = String(dm?.id || dm?._id || "")
			if (mine && last?.received === false && String(last?.from || "") !== to && dmId !== getOpenConversation()) {
				if (to === String(user?.id)) personal += 1
				else org += 1
				show()
			}
			reload()
		}
		load()
		socket.on("connect", reload)
		socket.on("dm", onDm)
		window.addEventListener(MESSAGES_CHANGED_EVENT, reload)
		return () => {
			alive = false
			if (timer) clearTimeout(timer)
			socket.off("connect", reload)
			socket.off("dm", onDm)
			window.removeEventListener(MESSAGES_CHANGED_EVENT, reload)
		}
	}, [user, actingAsOrg, actingOrgId])

	const { pathname, asPath } = useRouter();
	const text = `People Power`
	// const token = cookie.get(TOKEN_NAME);

	// The app launcher closes on navigation, outside taps and Escape.
	useEffect(() => {
		setApps(false)
	}, [asPath])
	useEffect(() => {
		if (!apps) return
		// Point the launcher's arrow at the Apps icon (the card is right-aligned to the icon row).
		const row = appsRef.current?.getBoundingClientRect()
		const btn = appsBtnRef.current?.getBoundingClientRect()
		if (row && btn) setArrowRight(Math.max(12, Math.round(row.right - (btn.left + btn.width / 2) - 7)))
		const onDown = (e: MouseEvent | TouchEvent) => {
			if (appsRef.current && !appsRef.current.contains(e.target as Node)) setApps(false)
		}
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				setApps(false)
				appsBtnRef.current?.focus()
			}
		}
		document.addEventListener("mousedown", onDown)
		document.addEventListener("touchstart", onDown)
		document.addEventListener("keydown", onKey)
		return () => {
			document.removeEventListener("mousedown", onDown)
			document.removeEventListener("touchstart", onDown)
			document.removeEventListener("keydown", onKey)
		}
	}, [apps])

	// eslint-disable-next-line no-empty
	if (typeof window !== 'undefined') { }

	const rememberPage = () => localStorage.setItem("page", `${user?.id}`)

	// Desktop text links (unchanged from before the phone redesign).
	const navItems = (loggedIn: boolean) => [
		{ title: "Home", link: loggedIn ? `/feeds` : "auth" },
		{ title: "My Profile", link: loggedIn ? `/user?page=${user.id}` : "auth" },
		{ title: "My Network", link: loggedIn ? "/connection" : "auth" },
		// { title: "Messages", link: "/messages" },
		// { title: "My Connection", link: "/connection" },
		// { title: "Explore", link: "campaigns" },
	];

	const appItems = [
		{ title: "My Network", link: "/connection", icon: <NetworkIcon /> },
		{ title: "Dashboard", link: "/mycamp", icon: <DashboardIcon /> },
		{ title: "Petitions", link: "/campaigns", icon: <PetitionIcon /> },
		{ title: "Events", link: "/events", icon: <EventIcon /> },
		{ title: "Get help", link: "/services", icon: <RightsIcon /> },
	]
	const appsActive = appItems.some((a) => pathname === a.link)

	const navIcons = user ? (
		<div className="pp-nav-icons d-flex d-md-none" ref={appsRef}>
			<Link href="/feeds">
				<a onClick={rememberPage} className={`pp-nav-btn ${pathname === "/feeds" ? "is-active" : ""}`} aria-label="Home" title="Home" aria-current={pathname === "/feeds" ? "page" : undefined}>
					<HomeIcon />
				</a>
			</Link>
			<Link href="/messages">
				<a className={`pp-nav-btn ${pathname === "/messages" ? "is-active" : ""}`} aria-label={messageCount > 0 ? `Messages, ${messageCount} unread` : "Messages"} title="Messages" aria-current={pathname === "/messages" ? "page" : undefined}>
					<ChatIcon />
					<Badge n={messageCount} />
				</a>
			</Link>
			<Link href="/notifications">
				<a className={`pp-nav-btn ${pathname === "/notifications" ? "is-active" : ""}`} aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"} title="Notifications" aria-current={pathname === "/notifications" ? "page" : undefined}>
					<BellIcon />
					<Badge n={count} />
				</a>
			</Link>
			<button
				ref={appsBtnRef}
				type="button"
				className={`pp-nav-btn ${apps || appsActive ? "is-active" : ""}`}
				onClick={() => setApps((v) => !v)}
				aria-haspopup="true"
				aria-expanded={apps}
				aria-controls="pp-apps-menu"
				aria-label="Apps"
				title="Apps"
			>
				<AppsIcon />
			</button>
			<div className="pp-nav-avatar">
				<UserMenu />
			</div>
			{apps && (
				<div id="pp-apps-menu" className="pp-apps" role="menu" aria-label="People Power apps">
					<span className="pp-apps-arrow" style={{ right: arrowRight }} aria-hidden="true" />
					<div className="pp-apps-grid">
						{appItems.map((a) => (
							<Link href={a.link} key={a.link}>
								<a role="menuitem" onClick={rememberPage} className={`pp-app ${pathname === a.link ? "is-active" : ""}`} aria-current={pathname === a.link ? "page" : undefined}>
									<span className="pp-app-ico">{a.icon}</span>
									<span className="pp-app-label">{a.title}</span>
								</a>
							</Link>
						))}
					</div>
				</div>
			)}
		</div>
	) : null

	return (
		<header>
			<nav className="navbar sticky-top text-xs">
				<div className={`container header ${user ? "pp-signed-in" : ""}`}>
					<div className="navbar-brand d-flex justify-content-between align-items-center justify-content-md-start min">
						{/* <Link href="/home"> */}
						<a className="navbar-brand d-flex align-items-center" style={{ gap: "0.75rem" }}>
							<img src="/images/logo.svg" className="rounded-full" alt="" loading="lazy" />
							<h5 className="mb-0" style={{ marginLeft: "0.25rem" }}>{text}</h5>
						</a>
						{/* </Link> */}

						{!user && (
							<div className="flex d-md-none items-center pp-top-icons">
								<menu
									className="menu btn d-flex d-md-none flex-column"
									onClick={() => setMenu(!menu)}
									id="button"
									role="button"
								>
									<div className="bars"></div>
									<div className="bars"></div>
									<div className="bars"></div>
								</menu>
							</div>
						)}
					</div>
					{navIcons}
					{/* Desktop (md and up, >= 768px): the header exactly as before the phone redesign (owner: the icon row was for phones only). */}
					<ul className=" nav d-none d-md-flex">
						{/* {navItems(Boolean(user)).map((nav, i) => (
							<li onClick={() => localStorage.setItem("page", `${user?.id}`)} className="nav-item pt-2" key={i}>
								<Link href={`/${nav.link}`}>
									<a
										className={
											pathname == `/${nav.link}`
												? `border-b border-warning nav-link`
												: ` nav-link`
										}
									>
										{nav.title}
									</a>
								</Link>
							</li>
						))} */}
						{/* <li className="nav-item pt-2">
							<Link href={`/`}>
								<a
									className={
										pathname == `/`
											? `border-b border-warning nav-link`
											: ` nav-link`
									}
								>
									Home
								</a>
							</Link>
						</li> */}
						{user ? (
							navItems(Boolean(user)).map((nav, i) => (
								<li onClick={() => localStorage.setItem("page", `${user?.id}`)} className="nav-item pt-2" key={i}>
									<Link href={`${nav.link}`}>
										<a
											className={
												pathname == `/${nav.link}`
													? `border-b border-warning nav-link`
													: ` nav-link`
											}
										>
											{nav.title}
										</a>
									</Link>
								</li>
							))
						) : null}
						<li className="my-auto nav-item">
							<Dropdown title="Explore">
								{/* Owner, 27 Dec 2026: Dashboard first in Explore, before Petitions (members only). */}
								{user && (
									<Dropdown.Item>
										<Link href="/mycamp">
											Dashboard
										</Link>
									</Dropdown.Item>
								)}
								<Dropdown.Item>
									<Link href="/campaigns">
										Petitions
									</Link>
								</Dropdown.Item>
								<Dropdown.Item>
									<Link href="/events">
										Events
									</Link>
								</Dropdown.Item>
							</Dropdown>
						</li>
						{user && <li className="nav-item cursor-pointer pt-2">
							<Link href="/services">
								<a className="nav-link">Get help</a>
							</Link>
						</li>}
						<li className="nav-item">
							{!user ? (
								<Link href="/login?mode=signup">
									<button className="p-2 font-black px-5 mt-2 join rounded-pill bg-warning text-white">
										Join
									</button>
								</Link>
							) : (
								<div className='flex'>
									<Link href="/messages">
										<div
											className='notify-bell pt-3 group cursor-pointer relative'

										>
											{/* <img src="/images/ci_notification-outline-dot.svg" alt="" /> */}
											{messageCount > 0 && (
												<div className="text-white text-[8px] absolute text-center px-1 bg-red-500 h-[15px] font-semibold top-3 right-2 rounded-full">{messageCount > 100 ? "99+" : messageCount}</div>
											)}
											<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" fill="currentColor" className="bi bi-chat-dots-fill" viewBox="0 0 16 16">
												<path d="M16 8c0 3.866-3.582 7-8 7a9.06 9.06 0 0 1-2.347-.306c-.584.296-1.925.864-4.181 1.234-.2.032-.352-.176-.273-.362.354-.836.674-1.95.77-2.966C.744 11.37 0 9.76 0 8c0-3.866 3.582-7 8-7s8 3.134 8 7zM5 8a1 1 0 1 0-2 0 1 1 0 0 0 2 0zm4 0a1 1 0 1 0-2 0 1 1 0 0 0 2 0zm3 1a1 1 0 1 0 0-2 1 1 0 0 0 0 2z" />
											</svg>
										</div>
									</Link>
									<Link href="/notifications">
										<div
											className='notify-bell pt-3 group cursor-pointer relative'

										>
											{/* <img src="/images/ci_notification-outline-dot.svg" alt="" /> */}
											{count > 0 && (
												<div className="text-white text-[8px] absolute text-center px-1 bg-red-500 h-[15px] font-semibold top-3 right-2 rounded-full">{count > 100 ? "99+" : count}</div>
											)}
											<svg
												width="19"
												height="25"
												xmlns="http://www.w3.org/2000/svg"
												viewBox="0 0 448 512"
											>
												<path d="M256 32V51.2C329 66.03 384 130.6 384 208V226.8C384 273.9 401.3 319.2 432.5 354.4L439.9 362.7C448.3 372.2 450.4 385.6 445.2 397.1C440 408.6 428.6 416 416 416H32C19.4 416 7.971 408.6 2.809 397.1C-2.353 385.6-.2883 372.2 8.084 362.7L15.5 354.4C46.74 319.2 64 273.9 64 226.8V208C64 130.6 118.1 66.03 192 51.2V32C192 14.33 206.3 0 224 0C241.7 0 256 14.33 256 32H256zM224 512C207 512 190.7 505.3 178.7 493.3C166.7 481.3 160 464.1 160 448H288C288 464.1 281.3 481.3 269.3 493.3C257.3 505.3 240.1 512 224 512z" /></svg>

										</div>
									</Link>
									{/* <div className='p-1'></div> */}

									<UserMenu />
								</div>
							)}
						</li>
					</ul>
				</div>
			</nav>
			{menu && !user && (
				<menu className="animate__animated animate__fadeInDown d-flex flex-column align-items-start d-md-none sm:p-3">
					<div className="my-auto nav-item">
						<Dropdown title="Explore">
							<Dropdown.Item>
								<Link href="/campaigns">
									Petitions
								</Link>
							</Dropdown.Item>
							<Dropdown.Item>
								<Link href="/events">
									Events
								</Link>
							</Dropdown.Item>
						</Dropdown>
					</div>
					<Link href="/login?mode=signup">
						<button className="btn px-5 join rounded-pill bg-warning text-white font-weight-bold">
							Join
						</button>
					</Link>
				</menu>
			)}
		</header>
	);
};

export default Header;
