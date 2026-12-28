/**
 * Recent promoters, as an auto-rotating carousel: picture (or initials), name, what they promoted
 * ("promoted views") and when ("3 years ago"). Moves one card at a time every few seconds in a
 * continuous loop; pauses while hovered, focused or touched; does not move at all when the visitor
 * prefers reduced motion (the arrows and dots still work).
 */
import React, { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { Promoter, timeAgo } from "utils/promotions"

const INTERVAL_MS = 3200

const initials = (name: string) =>
	String(name || "?")
		.trim()
		.split(/\s+/)
		.slice(0, 2)
		.map((w) => w.charAt(0).toUpperCase())
		.join("") || "?"

function Avatar({ name, image }: { name: string; image?: string }) {
	const [broken, setBroken] = useState(false)
	if (image && !broken) {
		// eslint-disable-next-line @next/next/no-img-element
		return <img className="ppc-avatar" src={image} alt="" onError={() => setBroken(true)} loading="lazy" />
	}
	return (
		<span className="ppc-avatar ppc-initials" aria-hidden="true">
			{initials(name)}
		</span>
	)
}

function usePerView(): number {
	const [n, setN] = useState(1)
	useEffect(() => {
		const calc = () => setN(window.innerWidth >= 1024 ? 3 : window.innerWidth >= 700 ? 2 : 1)
		calc()
		window.addEventListener("resize", calc)
		return () => window.removeEventListener("resize", calc)
	}, [])
	return n
}

function useReducedMotion(): boolean {
	const [r, setR] = useState(false)
	useEffect(() => {
		if (typeof window === "undefined" || !window.matchMedia) return
		const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
		const on = () => setR(mq.matches)
		on()
		mq.addEventListener?.("change", on)
		return () => mq.removeEventListener?.("change", on)
	}, [])
	return r
}

const PromoterCarousel = ({ items, title, loading }: { items: Promoter[]; title: string; loading?: boolean }): JSX.Element => {
	const perView = usePerView()
	const reduced = useReducedMotion()
	const n = items.length
	const loops = n > perView
	const slides = useMemo(() => (loops ? [...items, ...items.slice(0, perView)] : items), [items, loops, perView])
	const [index, setIndex] = useState(0)
	const [animate, setAnimate] = useState(true)
	const [paused, setPaused] = useState(false)
	const resume = useRef<any>(null)

	useEffect(() => setIndex(0), [n, perView])

	useEffect(() => {
		if (!loops || paused || reduced) return
		const t = setInterval(() => {
			setAnimate(true)
			setIndex((i) => i + 1)
		}, INTERVAL_MS)
		return () => clearInterval(t)
	}, [loops, paused, reduced])

	// After sliding onto the cloned head, jump back to the real first card without animation.
	const onEnd = () => {
		if (index >= n) {
			setAnimate(false)
			setIndex(0)
		}
	}
	useEffect(() => {
		if (!animate) {
			const r = requestAnimationFrame(() => setAnimate(true))
			return () => cancelAnimationFrame(r)
		}
	}, [animate])

	const go = (delta: number) => {
		setAnimate(true)
		setIndex((i) => {
			const next = i + delta
			if (next < 0) return n - 1
			return next > n ? 1 : next
		})
	}
	const pauseBriefly = () => {
		setPaused(true)
		clearTimeout(resume.current)
		resume.current = setTimeout(() => setPaused(false), 6000)
	}
	useEffect(() => () => clearTimeout(resume.current), [])

	const active = n ? index % n : 0

	return (
		<section className="ppc" aria-roledescription="carousel" aria-label={title}>
			<div className="ppc-head">
				<h2 className="ppc-title">{title}</h2>
				{loops && (
					<div className="ppc-arrows">
						<button type="button" className="ppc-arrow" aria-label="Previous promoter" onClick={() => { go(-1); pauseBriefly() }}>
							‹
						</button>
						<button type="button" className="ppc-arrow" aria-label="Next promoter" onClick={() => { go(1); pauseBriefly() }}>
							›
						</button>
					</div>
				)}
			</div>
			{loading ? (
				<div className="ppc-skeleton" aria-busy="true">
					<span className="ppc-avatar ppc-initials" />
					<span className="ppc-skel-lines">
						<i />
						<i />
					</span>
				</div>
			) : n === 0 ? (
				<p className="ppc-empty">No one has promoted this petition yet. Be the first: your name and picture will appear here.</p>
			) : (
				<div
					className="ppc-viewport"
					onMouseEnter={() => setPaused(true)}
					onMouseLeave={() => setPaused(false)}
					onFocus={() => setPaused(true)}
					onBlur={() => setPaused(false)}
					onTouchStart={pauseBriefly}
				>
					<ul
						className="ppc-track"
						style={{
							transform: `translateX(-${(index * 100) / perView}%)`,
							transition: animate && !reduced ? "transform 600ms cubic-bezier(.22,.8,.3,1)" : "none",
						}}
						onTransitionEnd={onEnd}
						aria-live={paused || reduced ? "polite" : "off"}
					>
						{slides.map((p, i) => (
							<li key={`${p.id}-${i}`} className="ppc-slide" style={{ flex: `0 0 ${100 / perView}%` }} aria-hidden={i < index || i >= index + perView} aria-roledescription="slide">
								<div className="ppc-card">
									<Avatar name={p.name} image={p.image} />
									<div className="ppc-text">
										<p className="ppc-name" title={p.name}>
											{p.name}
										</p>
										<p className="ppc-what">
											<span className={`ppc-pill ${p.kind === "views" ? "v" : "e"}`}>{p.label}</span>
											<span className="ppc-when">{timeAgo(p.at)}</span>
										</p>
										{p.petitionTitle ? (
											p.petitionSlug ? (
												<Link href={`/campaigns/${encodeURIComponent(p.petitionSlug)}`}>
													<a className="ppc-petition" tabIndex={i < index || i >= index + perView ? -1 : 0}>
														{p.petitionTitle}
													</a>
												</Link>
											) : (
												<p className="ppc-petition">{p.petitionTitle}</p>
											)
										) : null}
									</div>
								</div>
							</li>
						))}
					</ul>
				</div>
			)}
			{loops && (
				<div className="ppc-dots" role="tablist" aria-label="Choose a promoter">
					{items.map((p, i) => (
						<button
							key={p.id}
							type="button"
							role="tab"
							aria-selected={i === active}
							aria-label={`Show ${p.name}`}
							className={`ppc-dot ${i === active ? "on" : ""}`}
							onClick={() => {
								setAnimate(true)
								setIndex(i)
								pauseBriefly()
							}}
						/>
					))}
				</div>
			)}
		</section>
	)
}

export default PromoterCarousel
