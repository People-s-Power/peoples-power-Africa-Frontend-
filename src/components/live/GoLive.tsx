/**
 * Go Live entry point shared by the feed action row, the feed sidebar and petition pages.
 *
 * useGoLive() returns whether the feature is on, a start(petitionSlug?) function and a modal element.
 * Logged-out people are sent to log in; people without a verified email see a message telling them
 * to verify it. Everyone else goes to the host studio. The server checks all of this again.
 */
import { UserAtom } from "atoms/UserAtom"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useState } from "react"
import { useRecoilValue } from "recoil"
import { LOGIN_ROUTE, VERIFY_EMAIL_ROUTE } from "utils/siteConfig"
import { useLiveStatus } from "./useLiveStatus"

export function studioHref(petitionSlug?: string | null): string {
	return petitionSlug ? `/live/studio?petition=${encodeURIComponent(petitionSlug)}` : "/live/studio"
}

export function VerifyEmailModal({ open, onClose }: { open: boolean; onClose: () => void }): JSX.Element | null {
	if (!open) return null
	return (
		<div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="verify-live-title" onClick={onClose}>
			<div className="w-full max-w-md rounded-lg bg-white p-5 text-left shadow-lg" onClick={(e) => e.stopPropagation()}>
				<h2 id="verify-live-title" className="mb-2 text-lg font-bold">Verify your email to go live</h2>
				<p className="mb-4 text-sm text-gray-700">
					Only members with a verified email address can start a live stream. Enter the code we sent to your email address, or ask for a new code.
				</p>
				<div className="flex flex-wrap justify-end gap-2">
					<button type="button" className="rounded-full border border-gray-300 px-4 py-2 text-sm" onClick={onClose}>
						Close
					</button>
					<Link href={VERIFY_EMAIL_ROUTE}>
						<a className="rounded-full bg-warning px-4 py-2 text-sm font-bold text-white no-underline">Verify my email</a>
					</Link>
				</div>
			</div>
		</div>
	)
}

export function useGoLive(): { enabled: boolean; start: (petitionSlug?: string | null) => void; modal: JSX.Element | null } {
	const { enabled } = useLiveStatus()
	const user = useRecoilValue(UserAtom)
	const router = useRouter()
	const [open, setOpen] = useState(false)
	const start = (petitionSlug?: string | null) => {
		if (!user) {
			router.push(LOGIN_ROUTE)
			return
		}
		if (user.emailVerified !== true) {
			setOpen(true)
			return
		}
		router.push(studioHref(petitionSlug))
	}
	return { enabled, start, modal: <VerifyEmailModal open={open} onClose={() => setOpen(false)} /> }
}

/** Small red camera icon used next to "Go Live" labels. */
export function LiveIcon({ className = "w-6 h-6" }: { className?: string }): JSX.Element {
	return (
		<svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
			<rect x="2" y="6" width="14" height="12" rx="2" stroke="#DC2626" strokeWidth="2" />
			<path d="M16 10.5 22 7v10l-6-3.5" stroke="#DC2626" strokeWidth="2" strokeLinejoin="round" />
			<circle cx="9" cy="12" r="2.5" fill="#DC2626" />
		</svg>
	)
}

/** The "🔴 Go Live" button used on petition pages. Renders nothing when the feature is off or nobody is logged in. */
export function GoLiveButton({ petitionSlug, className = "" }: { petitionSlug?: string | null; className?: string }): JSX.Element | null {
	const user = useRecoilValue(UserAtom)
	const { enabled, start, modal } = useGoLive()
	if (!enabled || !user) return null
	return (
		<>
			<button
				type="button"
				onClick={() => start(petitionSlug)}
				className={`inline-flex items-center gap-2 rounded-full border border-red-600 bg-white px-4 py-2 text-sm font-bold text-red-700 hover:bg-red-50 ${className}`}
			>
				🔴 Go Live
			</button>
			{modal}
		</>
	)
}
