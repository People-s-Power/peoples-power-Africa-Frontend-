/**
 * Watch page layout with live comments and reactions: the video (with floating reactions) and stream info on the
 * left, the comments panel on the right on desktop; on phones, the reactions bar and the comments under the video.
 * Browser-only (loaded with next/dynamic, ssr: false).
 *
 * Signed-out viewers see the normal comment box and reactions. Nothing pops up by itself and the video is never
 * covered: tapping the comment box (or a reaction) opens the "Log in to comment and react" popover right on the
 * box (or the reactions bar), with a close (×).
 */
import React, { useMemo, useState } from "react"
import { currentPath, loginHrefFor, signupHrefFor, viewerSignedOut } from "utils/live/authLinks"
import { LiveChatMobile, LiveChatSidePanel, ReactionFloats, useLiveChat } from "./LiveChat"
import { signInToken } from "./useLiveStatus"

export default function LiveWithChat({ channel, info, children, title }: { channel: string; info: React.ReactNode; children: React.ReactNode; title?: string }): JSX.Element {
	const chat = useLiveChat(channel)
	// This page including its ?t= ticket, so the viewer comes back to the full stream details after logging in.
	const here = useMemo(() => currentPath(), [])
	const loginHref = loginHrefFor(here)
	const signupHref = signupHrefFor(here)
	const [hasToken] = useState(() => !!signInToken())
	const signedOut = viewerSignedOut(chat.state, !!chat.me, hasToken) === true
	const popover = useMemo(() => (signedOut ? { loginHref, signupHref } : undefined), [signedOut, loginHref, signupHref])

	return (
		<div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
			<div className="min-w-0">
				<div className="relative">
					{children}
					<ReactionFloats floats={chat.floats} />
				</div>
				<LiveChatMobile chat={chat} loginHref={loginHref} popover={popover} title={title} />
				{info}
			</div>
			<LiveChatSidePanel chat={chat} loginHref={loginHref} popover={popover} title={title} />
		</div>
	)
}
