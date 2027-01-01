import "styles/index.scss"
import "animate.css"
import "@fortawesome/fontawesome-free/css/all.css"
import "react-mde/lib/styles/css/react-mde-all.css"
import "rsuite/dist/rsuite.min.css"
import "react-toastify/dist/ReactToastify.css"
import "styles/style.scss"
import "styles/workspace.css"
import Head from "next/head"
import Router from "next/router"
import { ToastContainer } from "react-toastify"
import Nprogress from "nprogress"
import axios from "axios"
import { AppProps } from "next/app"
import { RecoilRoot, useRecoilState } from "recoil"
import React, { useEffect } from "react"
import { ApolloClient, InMemoryCache, ApolloProvider } from "@apollo/client"
import { gql, useLazyQuery } from "@apollo/client"
import { useApollo } from "apollo"
import { Fragment } from "react"
import { UserAtom } from "atoms/UserAtom"
import { HTTP_URI, TOKEN_NAME, WS_URI, SERVER_URL } from "utils/constants"
import cookie from "js-cookie"
import { isInstalledApp, saveSession } from "utils/session"
import { ThemeProvider } from "styled-components"
import { theme } from "utils/theme"
// import socketIOClient from "socket.io-client";
import { getIP } from "utils"
import Cookies from "js-cookie"
import Script from "next/script"
import { GoogleOAuthProvider } from "@react-oauth/google"
import SEO from "components/SEO"

import TimeAgo from "javascript-time-ago"

import en from "javascript-time-ago/locale/en.json"
import ru from "javascript-time-ago/locale/ru.json"

TimeAgo.addDefaultLocale(en)
TimeAgo.addLocale(ru)

if (process.browser) {
	require("bootstrap/dist/js/bootstrap")
}
const token = cookie.get(TOKEN_NAME)

// export const io = socketIOClient(WS_URI as string, {
// 	extraHeaders: { Authorization: token || "" },
// });

import { io } from "socket.io-client"
const user = cookie.get("user_id")
// The server needs the sign-in token for live notifications and chat. Only connect when signed in;
// the token is read at connect time so a fresh login works without a reload.
// One shared connection for the whole site (messages, header badges, notifications).
// WebSocket first (no long-polling round trips, so messages and typing arrive at once), falling back
// to polling when a network blocks WebSockets; it reconnects by itself and the pages re-read on "connect".
export const socket = io(SERVER_URL, {
	query: {
		user_id: user,
	},
	transports: ["websocket", "polling"],
	tryAllTransports: true,
	reconnection: true,
	reconnectionDelay: 500,
	reconnectionDelayMax: 5000,
	autoConnect: !!cookie.get(TOKEN_NAME),
	auth: (cb: (data: object) => void) => cb({ token: cookie.get(TOKEN_NAME) || "" }),
})

axios.defaults.baseURL = HTTP_URI
// axios.defaults.withCredentials = true
axios.defaults.headers.common["Authorization"] = "Bearer " + token

Router.events.on("routeChangeStart", () => {
	Nprogress.start()
})
Router.events.on("routeChangeComplete", () => Nprogress.done())
Router.events.on("routeChangeError", () => Nprogress.done())

function MyApp({ Component, pageProps }: AppProps): JSX.Element {
	const client = new ApolloClient({
		uri: SERVER_URL,
		cache: new InMemoryCache(),
	})
	// const client = useApollo(pageProps.apollo);
	return (
		<Fragment>
			<Head>
				<meta charSet="utf-8" />
				<meta key="viewport" name="viewport" content="width=device-width, initial-scale=1" />
				<meta name="keywords" content="human rights, petition, complaint, activist, campaign, Nigeria" />
				<Script src="../scripts/wisernotify.js"></Script>
			</Head>
			{/* Site-wide default title/description/Open Graph tags; pages override via <SEO /> */}
			<SEO />
			<ApolloProvider client={client}>
				<ThemeProvider theme={theme}>
					<RecoilRoot>
						{/* <GoogleOAuthProvider clientId="887697567363-9ok08i91989vf3naqcdh7f2qg8558k1m.apps.googleusercontent.com"> old client id */}
						<GoogleOAuthProvider clientId="912688969936-0ms6dqg78t5tbrj8s54lfd97d27uq3sg.apps.googleusercontent.com">
							<Layout>
								<Component {...pageProps} />
							</Layout>
							{/* One place for messages on every page (each card used to bring its own, so they stacked). */}
							<ToastContainer />
						</GoogleOAuthProvider>
					</RecoilRoot>
				</ThemeProvider>
			</ApolloProvider>
		</Fragment>
	)
}

export default MyApp

const Environments = gql`
	{
		getEnvs {
			name
			value
		}
	}
`
const Layout = ({ children }: { children: React.ReactChild }) => {
	const [user, setUser] = useRecoilState(UserAtom)
	// const [getEnvironments] = useLazyQuery(Environments, {
	// 	onCompleted: (d) => {
	// 		const data = d.getEnvs
	// 		data.forEach((d: { name: string; value: string }) => Cookies.set(d.name, d.value))
	// 	},
	// 	onError: (er) => console.log(er.message),
	// })

	useEffect(() => {
		// Broken pictures (deleted users, blocked default avatars, videos saved as images):
		// show the default avatar for small images, a still frame for videos, and hide other broken images.
		const DEFAULT_AVATAR = "/images/default-avatar.svg"
		const isBad = (src: string) => /^(User deleted|Upload Image|undefined|null)$/i.test(decodeURIComponent(src.split("/").pop() || "")) || /vecteezy\.com/.test(src)
		const fix = (img: HTMLImageElement) => {
			if (img.getAttribute("src") === DEFAULT_AVATAR || img.style.display === "none") return
			const src = img.getAttribute("src") || ""
			if (/\.(mp4|webm|mov)(\?|$)/i.test(src)) {
				// Videos saved as pictures: Cloudinary can give a still frame of the same video.
				if (/res\.cloudinary\.com\/.+\/video\/upload\//.test(src)) img.src = src.replace(/\.(mp4|webm|mov)(\?.*)?$/i, ".jpg")
				else img.style.display = "none"
				return
			}
			img.dataset.ehFixed = "1"
			const w = img.width || img.clientWidth
			if (w && w > 160) img.style.display = "none"
			else img.src = DEFAULT_AVATAR
		}
		const onError = (e: Event) => {
			const t = e.target as HTMLElement
			if (t && t.tagName === "IMG") fix(t as HTMLImageElement)
		}
		window.addEventListener("error", onError, true)
		// Images whose address is clearly not a picture never fire a useful error everywhere: fix them up front.
		const sweep = () => document.querySelectorAll("img").forEach((img) => {
			const src = img.getAttribute("src") || ""
			if (isBad(src) || /\.(mp4|webm|mov)(\?|$)/i.test(src)) fix(img as HTMLImageElement)
		})
		let queued = false
		const mo = new MutationObserver(() => {
			if (queued) return
			queued = true
			setTimeout(() => { queued = false; sweep() }, 300)
		})
		mo.observe(document.body, { childList: true, subtree: true })
		sweep()
		return () => {
			window.removeEventListener("error", onError, true)
			mo.disconnect()
		}
	}, [])

	useEffect(() => {
		// getEnvironments()
		async function getUser() {
			try {
				const { data } = await axios.get("/auth/me")
				saveSession(data?.id)
				setUser(data)
				if (!socket.connected) socket.connect()
			} catch (error: any) {
				console.log(error)
				// Only sign out when the server says the token is invalid, not on a network hiccup
				// or a request cut short by leaving the page.
				if (error?.response?.status === 401) {
					cookie.remove(TOKEN_NAME)
					cookie.remove("user_id")
					// In the app, a log-in that no longer works goes back to the log-in page.
					if (isInstalledApp() && window.location.pathname === "/feeds") window.location.replace("/app")
				}
			}
		}
		if (process.browser) {
			if (!user) getUser()
		}
	}, [])

	// useEffect(() => {
	// 	async function setIp() {
	// 		const ip = await getIP()
	// 		cookie.set("ed_LOCAL", ip as string)
	// 	}
	// 	setIp()
	// }, [])

	return <Fragment>{children}</Fragment>
}
