/**
 * Watch page layout with live comments and reactions: the video (with floating reactions) and stream info on the
 * left, the comments panel on the right on desktop; on phones, the reactions bar and a comments bottom sheet under
 * the video. Browser-only (loaded with next/dynamic, ssr: false).
 *
 * Signed-out viewers get the "Log in to comment and react" pop-up over the video when the page opens; they can
 * close it (×) and keep watching, and it comes back when they tap the comment box, Comments or a reaction.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { currentPath, loginHrefFor, signupHrefFor, viewerSignedOut } from "utils/live/authLinks"
import { LiveChatMobile, LiveChatSidePanel, ReactionFloats, useLiveChat } from "./LiveChat"
import LiveLoginPopup from "./LiveLoginPopup"
import { signInToken } from "./useLiveStatus"

export default function LiveWithChat({ channel, info, children }: { channel: string; info: React.ReactNode; children: React.ReactNode }): JSX.Element {
	const chat = useLiveChat(channel)
	// This page including its ?t= ticket, so the viewer comes back to the full stream details after logging in.
	const here = useMemo(() => currentPath(), [])
	const loginHref = loginHrefFor(here)
	const signupHref = signupHrefFor(here)
	const [hasToken] = useState(() => !!signInToken())
	const signedOut = viewerSignedOut(chat.state, !!chat.me, hasToken) === true
	const [popup, setPopup] = useState<"closed" | "auto" | "tap">("closed")
	const autoShown = useRef(false)

	useEffect(() => {
		if (signedOut && !autoShown.current) {
			autoShown.current = true
			setPopup("auto")
		}
		if (!signedOut && chat.state === "ready") setPopup("closed")
	}, [signedOut, chat.state])

	const openLogin = useCallback(() => setPopup("tap"), [])
	const close = useCallback(() => setPopup("closed"), [])
	const onLogin = signedOut ? openLogin : undefined

	return (
		<div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
			<div className="min-w-0">
				<div className="relative">
					{children}
					<ReactionFloats floats={chat.floats} />
					{signedOut && popup !== "closed" && <LiveLoginPopup loginHref={loginHref} signupHref={signupHref} onClose={close} focus={popup === "tap"} />}
				</div>
				<LiveChatMobile chat={chat} loginHref={loginHref} onLogin={onLogin} />
				{info}
			</div>
			<LiveChatSidePanel chat={chat} loginHref={loginHref} onLogin={onLogin} />
		</div>
	)
}
