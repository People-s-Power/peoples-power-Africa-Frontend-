/**
 * Studio setup: "Turn on your camera" pop-up at the side of the screen (owner: it must be a pop-up so the host
 * knows there is an action to take, not static text). Desktop (700 px and up): a 320 px card fixed at the
 * bottom-right corner, clear of the setup form. Phones: a card sliding in from the right edge near the bottom, above the site's chat
 * bubble and the safe area, never covering the whole screen. Shows the camera errors with "Try again".
 * Not a modal: the rest of the studio stays usable ("Not now" tucks it away).
 */
import React, { useEffect } from "react"

export default function CameraPrompt({
	open,
	busy,
	error,
	onTurnOn,
	onDismiss,
}: {
	open: boolean
	busy: boolean
	error: string
	onTurnOn: () => void
	onDismiss: () => void
}): JSX.Element | null {
	useEffect(() => {
		if (!open) return
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onDismiss()
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [open, onDismiss])
	if (!open) return null
	return (
		<div
			role="dialog"
			aria-modal="false"
			aria-labelledby="pp-cam-title"
			aria-describedby="pp-cam-text"
			data-testid="camera-popup"
			className="pp-cam-pop fixed z-[1000] rounded-xl border border-gray-200 bg-white p-4 text-gray-800"
		>
			<style>{`
				.pp-cam-pop { right: 12px; bottom: calc(env(safe-area-inset-bottom, 0px) + 88px); width: min(320px, calc(100vw - 24px));
					max-height: calc(100vh - 120px); overflow-y: auto; box-shadow: 0 10px 30px rgba(11,110,79,.18), 0 2px 6px rgba(0,0,0,.08);
					animation: pp-cam-in .35s ease-out both; }
				@media (min-width: 700px) { .pp-cam-pop { right: 24px; bottom: calc(env(safe-area-inset-bottom, 0px) + 24px); width: 320px; } }
				@keyframes pp-cam-in { from { opacity: 0; transform: translateX(110%); } to { opacity: 1; transform: translateX(0); } }
				.pp-cam-ring { animation: pp-cam-pulse 1.8s ease-out infinite; }
				@keyframes pp-cam-pulse { 0% { transform: scale(1); opacity: .55; } 80%, 100% { transform: scale(1.6); opacity: 0; } }
				@media (prefers-reduced-motion: reduce) { .pp-cam-pop, .pp-cam-ring { animation: none !important; } .pp-cam-ring { opacity: .35; } }
			`}</style>
			<div className="flex items-start gap-3">
				<span className="relative flex h-11 w-11 flex-none items-center justify-center" aria-hidden="true">
					<span className="pp-cam-ring absolute inset-0 rounded-full bg-[#18C73E]" />
					<span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-[#EBFFEB] text-[#0B6E4F]">
						<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
							<path d="M15 10l4.55-2.28A1 1 0 0 1 21 8.62v6.76a1 1 0 0 1-1.45.9L15 14" />
							<rect x="3" y="6" width="12" height="12" rx="2" />
						</svg>
					</span>
				</span>
				<div className="min-w-0 flex-1">
					<h2 id="pp-cam-title" className="m-0 text-base font-bold leading-snug text-[#0B6E4F]">
						Turn on your camera
					</h2>
					<p id="pp-cam-text" className="m-0 mt-1 text-sm leading-snug text-gray-700">
						You need your camera and microphone to go live. Your browser will ask for permission.
					</p>
				</div>
			</div>
			{error && (
				<p className="m-0 mt-3 rounded border border-red-200 bg-red-50 p-2 text-sm text-red-700" role="alert" data-testid="camera-popup-error">
					{error}
				</p>
			)}
			<div className="mt-3 flex items-center justify-between gap-3">
				<button
					type="button"
					onClick={onTurnOn}
					disabled={busy}
					className="rounded-full bg-[#18C73E] px-4 py-2 text-sm font-bold text-gray-900 hover:bg-[#12A833] disabled:opacity-60"
				>
					{busy ? "Starting camera..." : error ? "Try again" : "Turn on camera"}
				</button>
				<button type="button" onClick={onDismiss} className="bg-transparent p-1 text-sm text-gray-600 underline underline-offset-2 hover:text-gray-900">
					Not now
				</button>
			</div>
		</div>
	)
}
