import { UserAtom } from "atoms/UserAtom";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { useState, useEffect, useRef } from "react";
import { useRecoilValue, useSetRecoilState } from "recoil";
import UserMenu from "./user-profile/UserMenu";
import { Dropdown } from 'rsuite';
import Cookies from "js-cookie"

// import { SERVER_URL } from "utils/constants"
// import { io } from "socket.io-client"
import { socket } from "pages/_app"
import { TOKEN_NAME } from "utils/constants"
import cookie from "js-cookie"
import axios from "axios";
import update from "pages/org/update";

/*
 * Top bar (owner's layout, same order on phones and desktop when signed in):
 *   logo · Home · Messages · Notifications · Apps (3x3 grid, opens the app launcher) · profile picture (UserMenu).
 * The app launcher holds My Network, Dashboard (/mycamp), Petitions, Events and, for members in Nigeria,
 * Human Rights Action. Home lives in the bar and Profile in the picture menu, so neither is in the launcher.
 * Signed-out visitors keep the old layout: Explore + Join on desktop, the ☰ menu on phones.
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
			if (route === "/about" || route.includes("/campaigns") || route.includes("Advert") || route.includes("Victory") || route.includes("Post") || route.includes("Event") || route.includes("Update") || route === "/events" || route === "/contact" || route === "/home" || route === "/" || route === "/login" || route === "/privacy" || route === "/terms" || route === "/petition-rules" || route === "/live" || route.startsWith("/live/")) {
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

	useEffect(() => {

		socket.emit('unread_count', user?.id, response =>
			// console.log('unread_count:', response),
			setMessageCount(response)
		);

		// socket.emit('unread_count', {
		// 	user_id: user?.id
		// }, (response) => {
		// 	console.log('unread_count:', response)
		// 	setMessageCount(response)
		// });
	}, [user])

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

	const openHumanRightsAction = () => {
		const url = new URL("https://teamapp-6jfl6.ondigitalocean.app/home")
		url.searchParams.set("u_refer", Cookies.get("__ed_KEY") as string)
		window.open(url.toString(), "__blank")
	}
	const rememberPage = () => localStorage.setItem("page", `${user?.id}`)

	const appItems = [
		{ title: "My Network", link: "/connection", icon: <NetworkIcon /> },
		{ title: "Dashboard", link: "/mycamp", icon: <DashboardIcon /> },
		{ title: "Petitions", link: "/campaigns", icon: <PetitionIcon /> },
		{ title: "Events", link: "/events", icon: <EventIcon /> },
	]
	const appsActive = appItems.some((a) => pathname === a.link)

	const navIcons = user ? (
		<div className="pp-nav-icons" ref={appsRef}>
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
						{user?.country === "Nigeria" && (
							<a role="menuitem" href="#" className="pp-app" onClick={(e) => { e.preventDefault(); setApps(false); openHumanRightsAction() }}>
								<span className="pp-app-ico"><RightsIcon /></span>
								<span className="pp-app-label">Human Rights Action</span>
							</a>
						)}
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
					{!user && (
						<ul className=" nav d-none d-md-flex">
							<li className="my-auto nav-item">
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
							</li>
							<li className="nav-item my-auto">
								<Link href="/login?mode=signup">
									<button className="p-2 font-black px-5 join rounded-pill bg-warning text-white">
										Join
									</button>
								</Link>
							</li>
						</ul>
					)}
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
