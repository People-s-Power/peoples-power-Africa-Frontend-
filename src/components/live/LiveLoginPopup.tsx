/**
 * "Log in to comment and react" pop-up over the live video on the watch page (/live/[id]) for signed-out viewers.
 * Same look as ReplaySignUp (white card, People Power green), but the stream keeps playing: only a light dim
 * over the video area, and a close (×) button so the viewer can keep watching. Place it inside the video's
 * `relative` box.
 */
import Link from "next/link"
import React, { useEffect, useRef } from "react"

export default function LiveLoginPopup({ loginHref, signupHref, onClose, focus }: { loginHref: string; signupHref: string; onClose: () => void; focus?: boolean }): JSX.Element {
	const loginRef = useRef<HTMLAnchorElement>(null)
	useEffect(() => {
		// Opened by a tap (comment box, Comments, a reaction): move focus into the pop-up. Not on page load.
		if (focus) loginRef.current?.focus()
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [focus, onClose])
	return (
		<div className="absolute inset-0 z-20 flex items-center justify-center p-3" data-testid="live-login-popup">
			{/* Light dim over the video area only, so the stream stays visible. Tapping it closes the pop-up. */}
			<div className="absolute inset-0" style={{ background: "rgba(0, 20, 10, 0.4)" }} onClick={onClose} aria-hidden="true" />
			<div
				role="dialog"
				aria-labelledby="live-login-title"
				aria-describedby="live-login-text"
				className="relative w-full max-w-[340px] rounded-xl bg-white px-4 pb-4 pt-3 text-center shadow-xl sm:px-3 sm:pb-3 sm:pt-2 md:max-w-[420px] md:px-6 md:pb-5 md:pt-4"
			>
				<button
					type="button"
					onClick={onClose}
					aria-label="Close"
					className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full text-xl leading-none text-gray-600 hover:bg-gray-100"
				>
					×
				</button>
				<h2 id="live-login-title" className="m-0 px-6 text-base font-bold leading-snug text-[#0B6E4F] md:text-lg">
					Log in to comment and react
				</h2>
				<p id="live-login-text" className="m-0 mt-1 text-[13px] leading-snug text-gray-700 md:text-sm">
					Join the conversation on this live stream. It&apos;s free.
				</p>
				<div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
					<Link href={loginHref}>
						<a ref={loginRef} className="rounded-full bg-[#18C73E] px-6 py-2 text-sm font-bold text-gray-900 no-underline hover:bg-[#12A833]">
							Log in
						</a>
					</Link>
					<span className="text-sm text-gray-700">
						New here?{" "}
						<Link href={signupHref}>
							<a className="font-bold text-[#0B6E4F] underline underline-offset-2">Sign up</a>
						</Link>
					</span>
				</div>
			</div>
		</div>
	)
}
