/**
 * Watch page layout with live comments and reactions: the video (with floating reactions) and stream info on the
 * left, the comments panel on the right on desktop; on phones, the reactions bar and a comments bottom sheet under
 * the video. Browser-only (loaded with next/dynamic, ssr: false).
 */
import React from "react"
import { LiveChatMobile, LiveChatSidePanel, ReactionFloats, useLiveChat } from "./LiveChat"

export default function LiveWithChat({ channel, info, children }: { channel: string; info: React.ReactNode; children: React.ReactNode }): JSX.Element {
	const chat = useLiveChat(channel)
	const loginHref = "/login"
	return (
		<div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
			<div className="min-w-0">
				<div className="relative">
					{children}
					<ReactionFloats floats={chat.floats} />
				</div>
				<LiveChatMobile chat={chat} loginHref={loginHref} />
				{info}
			</div>
			<LiveChatSidePanel chat={chat} loginHref={loginHref} />
		</div>
	)
}
