import React, { useState } from "react"

type Props = {
	onClick: () => void
	followed?: boolean
	loading?: boolean
	className?: string
	label?: string
}

/**
 * Follow button with motion only (the follow request stays with the caller): presses down on tap,
 * shows a ripple, then pops and turns green with a check mark once `followed` is true.
 * CSS: .pp-follow / .pp-ripple in styles/_motion.scss.
 */
export default function FollowButton({ onClick, followed = false, loading = false, className = "", label = "Follow" }: Props): JSX.Element {
	const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([])

	const addRipple = (e: React.PointerEvent<HTMLButtonElement>) => {
		const r = e.currentTarget.getBoundingClientRect()
		const id = Date.now() + Math.random()
		setRipples((list) => [...list, { id, x: e.clientX - r.left, y: e.clientY - r.top }])
		setTimeout(() => setRipples((list) => list.filter((x) => x.id !== id)), 450)
	}

	return (
		<button
			type="button"
			className={`pp-follow pp-press ${followed ? "is-followed" : ""} ${className}`.trim()}
			onPointerDown={followed || loading ? undefined : addRipple}
			onClick={() => {
				if (!followed && !loading) onClick()
			}}
			aria-busy={loading || undefined}
			aria-pressed={followed}
			disabled={followed}
		>
			{ripples.map((r) => (
				<span key={r.id} className="pp-ripple" style={{ left: r.x, top: r.y }} aria-hidden="true" />
			))}
			{followed ? (
				<>
					<svg className="pp-follow-check" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
						<path d="M3 8.5l3.2 3L13 4.5" />
					</svg>
					<span>Following</span>
				</>
			) : loading ? (
				<span className="text-warning">Following...</span>
			) : (
				<>
					<span className="text-lg leading-none" aria-hidden="true">
						+
					</span>
					<span>{label}</span>
				</>
			)}
		</button>
	)
}
