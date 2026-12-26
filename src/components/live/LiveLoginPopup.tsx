/**
 * "Log in to comment and react" popover for signed-out viewers on the live watch page (/live/[id]).
 * Owner: it must not come up by itself and must never cover the video; it pops up on the comment box when the
 * viewer taps it to type (or on the reactions bar when they tap a reaction). Render it inside the anchor's
 * `relative` wrapper: it sits directly above the anchor with a small arrow pointing at it (or below, when there
 * is no room above), never wider than the anchor, so it stays on screen at 360 px. × / Escape / tapping
 * elsewhere closes it; only one is open at a time.
 */
import Link from "next/link"
import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
import { popoverPlacement } from "utils/live/authLinks"

const OPEN_EVENT = "pp-live-login-open"

/** Open/close state for one anchor; opening one popover closes any other on the page. */
export function useLoginPopover(): { open: boolean; show: () => void; close: () => void } {
	const [open, setOpen] = useState(false)
	const id = useRef(`p${Math.random().toString(36).slice(2, 9)}`).current
	useEffect(() => {
		const onOther = (e: Event) => (e as CustomEvent).detail !== id && setOpen(false)
		window.addEventListener(OPEN_EVENT, onOther)
		return () => window.removeEventListener(OPEN_EVENT, onOther)
	}, [id])
	const show = React.useCallback(() => {
		window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: id }))
		setOpen(true)
	}, [id])
	const close = React.useCallback(() => setOpen(false), [])
	return { open, show, close }
}

export default function LiveLoginPopup({
	loginHref,
	signupHref,
	onClose,
	anchorRef,
	prefer = "above",
	flip = true,
	testId = "live-login-popover",
}: {
	loginHref: string
	signupHref: string
	onClose: () => void
	/** The comment box / reactions bar wrapper: taps inside it do not close the popover. */
	anchorRef: React.RefObject<HTMLElement>
	/** Preferred side of the anchor; flip: may move to the other side when there is no room. */
	prefer?: "above" | "below"
	flip?: boolean
	testId?: string
}): JSX.Element {
	const cardRef = useRef<HTMLDivElement>(null)
	const loginRef = useRef<HTMLAnchorElement>(null)
	const [place, setPlace] = useState<"above" | "below">(prefer)

	useLayoutEffect(() => {
		const a = anchorRef.current?.getBoundingClientRect()
		const h = cardRef.current?.offsetHeight || 0
		if (a) setPlace(popoverPlacement(a.top, a.bottom, h, window.innerHeight, prefer, flip))
	}, [anchorRef, prefer, flip])

	useEffect(() => {
		// Keep the whole card in view (e.g. the comment box near the bottom of a phone screen).
		const card = cardRef.current?.getBoundingClientRect()
		if (card && (card.top < 0 || card.bottom > window.innerHeight)) cardRef.current?.scrollIntoView({ block: "nearest" })
	}, [place])

	useEffect(() => {
		loginRef.current?.focus({ preventScroll: true })
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
		const onDown = (e: MouseEvent | TouchEvent) => {
			const t = e.target as Node
			if (cardRef.current?.contains(t) || anchorRef.current?.contains(t)) return
			onClose()
		}
		window.addEventListener("keydown", onKey)
		document.addEventListener("mousedown", onDown)
		document.addEventListener("touchstart", onDown)
		return () => {
			window.removeEventListener("keydown", onKey)
			document.removeEventListener("mousedown", onDown)
			document.removeEventListener("touchstart", onDown)
		}
	}, [onClose, anchorRef])

	const above = place === "above"
	return (
		<div
			ref={cardRef}
			role="dialog"
			aria-modal="false"
			aria-labelledby={`${testId}-title`}
			aria-describedby={`${testId}-text`}
			data-testid={testId}
			data-place={place}
			className={`absolute left-0 right-0 z-30 mx-auto w-full max-w-[360px] rounded-xl border border-gray-200 bg-white px-4 pb-4 pt-3 text-center text-gray-800 ${above ? "bottom-full mb-3" : "top-full mt-3"}`}
			style={{ boxShadow: "0 10px 30px rgba(11,110,79,.18), 0 2px 6px rgba(0,0,0,.08)" }}
		>
			{/* Arrow pointing at the comment box / reactions bar. */}
			<span
				aria-hidden="true"
				className={`absolute left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-gray-200 bg-white ${above ? "-bottom-[7px] border-b border-r" : "-top-[7px] border-l border-t"}`}
			/>
			<button
				type="button"
				onClick={onClose}
				aria-label="Close"
				className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-transparent text-xl leading-none text-gray-600 hover:bg-gray-100"
			>
				×
			</button>
			<h2 id={`${testId}-title`} className="m-0 px-6 text-base font-bold leading-snug text-[#0B6E4F]">
				Log in to comment and react
			</h2>
			<p id={`${testId}-text`} className="m-0 mt-1 text-[13px] leading-snug text-gray-700">
				Join the conversation on this live stream. It&apos;s free.
			</p>
			<div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
				<Link href={loginHref}>
					<a ref={loginRef} className="rounded-full bg-[#18C73E] px-6 py-2 text-sm font-bold text-gray-900 no-underline hover:bg-[#12A833] hover:text-gray-900 hover:no-underline focus:text-gray-900 focus:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6E4F] focus-visible:ring-offset-2">
						Log in
					</a>
				</Link>
				<span className="text-sm text-gray-700">
					New here?{" "}
					<Link href={signupHref}>
						<a className="font-bold text-[#0B6E4F] underline underline-offset-2 hover:text-[#0B6E4F] focus:text-[#0B6E4F]">Sign up</a>
					</Link>
				</span>
			</div>
		</div>
	)
}
