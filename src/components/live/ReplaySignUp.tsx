/**
 * Locked replay frame for signed-out visitors on /live/replay/[id]: the video frame in the replay's shape
 * (the poster picture from the recording when there is one, dimmed and blurred; play glyph and title faintly
 * visible) with a "Sign up to watch this replay" pop-up on top of it.
 * There is no close button and no video: the replay only loads once the person is signed in.
 */
import Link from "next/link"
import React from "react"

export default function ReplaySignUp({
	title,
	portrait,
	signupHref,
	loginHref,
	posterUrl,
}: {
	title: string
	portrait: boolean
	signupHref: string
	loginHref: string
	/** Picture from the recording, shown dimmed and blurred behind the pop-up (no video, no media URL). */
	posterUrl?: string | null
}): JSX.Element {
	const [posterFailed, setPosterFailed] = React.useState(false)
	const poster = posterUrl && !posterFailed ? posterUrl : null
	return (
		<div
			className="relative mx-auto overflow-hidden rounded-lg"
			style={{
				maxWidth: portrait ? 420 : undefined,
				// Tall enough for the pop-up even when a landscape frame is small (phones).
				minHeight: 320,
				maxHeight: portrait ? "80vh" : undefined,
				background: "linear-gradient(135deg, #F3F4F6 0%, #E5E7EB 55%, #D1D5DB 100%)",
			}}
			data-testid="replay-locked"
		>
			{/* Gives the frame the replay's shape (aspect-ratio on the frame itself would widen it past the page). */}
			<div aria-hidden="true" style={{ width: "100%", aspectRatio: portrait ? "9 / 16" : "16 / 9" }} />
			{poster && (
				<img
					src={poster}
					alt=""
					aria-hidden="true"
					onError={() => setPosterFailed(true)}
					className="absolute inset-0 block h-full w-full object-cover"
					style={{ transform: "scale(1.04)" }}
					data-testid="replay-locked-poster"
				/>
			)}
			{/* What is behind the pop-up: faint play glyph and title, like a paused video. Glyph above the centre so the pop-up does not hide it on taller frames. */}
			<div className="absolute left-0 right-0 flex justify-center" aria-hidden="true" style={{ top: "8%", opacity: 0.45 }}>
				<span className="flex h-16 w-16 items-center justify-center rounded-full text-2xl" style={{ background: "#ffffff", color: "#4B5563", boxShadow: "0 2px 8px rgba(0,0,0,0.15)" }}>
					▶
				</span>
			</div>
			<p className="absolute bottom-3 left-3 right-3 m-0 line-clamp-2 break-words text-sm font-bold" aria-hidden="true" style={{ color: "#374151", opacity: 0.45 }}>
				{title}
			</p>
			{/* Dimmed, slightly blurred backdrop over the video area only. */}
			<div
				className="absolute inset-0"
				style={{
					// With a poster: darker dim so the white pop-up stands out; the picture stays recognisable.
					background: poster ? "rgba(17, 24, 39, 0.38)" : "rgba(107, 114, 128, 0.18)",
					backdropFilter: "blur(3px)",
					WebkitBackdropFilter: "blur(3px)",
				}}
			/>
			<div className="absolute inset-0 flex items-center justify-center p-4">
				<div
					role="dialog"
					aria-labelledby="replay-signup-title"
					aria-describedby="replay-signup-text"
					className="w-full rounded-xl border border-gray-200 bg-white p-5 text-center shadow-xl"
					style={{ maxWidth: 340 }}
				>
					<h2 id="replay-signup-title" className="m-0 text-lg font-bold leading-snug text-gray-900">
						Sign up to watch this replay
					</h2>
					<p id="replay-signup-text" className="m-0 mt-2 text-sm text-gray-700">
						Replays of People Power live streams are for members. It&apos;s free.
					</p>
					<Link href={signupHref}>
						<a className="mt-4 block w-full rounded-full bg-[#18C73E] px-5 py-2.5 text-base font-bold text-gray-900 no-underline hover:bg-[#12A833]">Sign up</a>
					</Link>
					<p className="m-0 mt-3 text-sm text-gray-700">
						Already a member?{" "}
						<Link href={loginHref}>
							<a className="font-bold text-[#0B6E4F] underline underline-offset-2">Log in</a>
						</Link>
					</p>
				</div>
			</div>
		</div>
	)
}
