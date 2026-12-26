import React, { useCallback, useEffect, useRef, useState } from "react"
import styled from "styled-components"
import { cropImage, loadImage } from "utils/profileImages"

/**
 * "Adjust" step for a profile picture or cover photo: drag to position, zoom with the slider
 * (mouse wheel / two-finger pinch too), then the cropped picture is handed to onConfirm as a
 * small JPEG data URL. Nothing is uploaded here.
 */
type Props = {
	open: boolean
	/** Object URL of a picked file, or the current (Cloudinary) picture for re-adjusting. */
	src: string
	/** Remote picture: load with CORS so the canvas can read it. */
	cors?: boolean
	/** Width / height of the result (cover 3, avatar 1). */
	aspect: number
	round?: boolean
	title: string
	confirmLabel?: string
	outW: number
	outH: number
	saving?: boolean
	error?: string
	onCancel: () => void
	onConfirm: (dataUrl: string) => void
}

const clamp = (v: number, lo: number, hi: number) => (lo > hi ? 0.5 : Math.min(hi, Math.max(lo, v)))

const ImageAdjustModal = ({ open, src, cors, aspect, round, title, confirmLabel = "Save", outW, outH, saving, error, onCancel, onConfirm }: Props) => {
	const frameRef = useRef<HTMLDivElement>(null)
	const [img, setImg] = useState<HTMLImageElement | null>(null)
	const [loadErr, setLoadErr] = useState("")
	const [W, setW] = useState(0)
	const [zoom, setZoom] = useState(1)
	const [c, setC] = useState({ x: 0.5, y: 0.5 }) // centre of the frame, in image fractions
	const pointers = useRef<Map<number, { x: number; y: number }>>(new Map())
	const pinch = useRef<{ d: number; z: number } | null>(null)
	const [localErr, setLocalErr] = useState("")

	useEffect(() => {
		if (!open || !src) return
		let alive = true
		setImg(null)
		setLoadErr("")
		setLocalErr("")
		setZoom(1)
		setC({ x: 0.5, y: 0.5 })
		loadImage(src, !!cors)
			.then((i) => alive && setImg(i))
			.catch((e) => alive && setLoadErr(e?.message || "This photo can't be opened."))
		return () => {
			alive = false
		}
	}, [open, src, cors])

	// Frame width follows the dialog (phones and desktop).
	useEffect(() => {
		if (!open) return
		const el = frameRef.current
		if (!el) return
		const measure = () => setW(el.clientWidth)
		measure()
		const RO = (window as any).ResizeObserver
		if (RO) {
			const ro = new RO(measure)
			ro.observe(el)
			return () => ro.disconnect()
		}
		window.addEventListener("resize", measure)
		return () => window.removeEventListener("resize", measure)
	}, [open, img])

	// Close on Escape.
	useEffect(() => {
		if (!open) return
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && !saving && onCancel()
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [open, saving, onCancel])

	const H = W / aspect
	const iw = img?.naturalWidth || 1
	const ih = img?.naturalHeight || 1
	const base = W && img ? Math.max(W / iw, H / ih) : 1
	const s = base * zoom
	const hx = W / (2 * iw * s)
	const hy = H / (2 * ih * s)
	const cx = clamp(c.x, hx, 1 - hx)
	const cy = clamp(c.y, hy, 1 - hy)

	const moveBy = useCallback(
		(dx: number, dy: number) => setC((p) => ({ x: clamp(p.x - dx / (iw * s), hx, 1 - hx), y: clamp(p.y - dy / (ih * s), hy, 1 - hy) })),
		[iw, ih, s, hx, hy]
	)

	const onDown = (e: React.PointerEvent) => {
		;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
		pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
		if (pointers.current.size === 2) {
			const [a, b] = Array.from(pointers.current.values())
			pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom }
		}
	}
	const onMove = (e: React.PointerEvent) => {
		const prev = pointers.current.get(e.pointerId)
		if (!prev) return
		pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
		if (pointers.current.size === 2 && pinch.current) {
			const [a, b] = Array.from(pointers.current.values())
			const d = Math.hypot(a.x - b.x, a.y - b.y)
			setZoom(clamp((pinch.current.z * d) / (pinch.current.d || 1), 1, 4))
			return
		}
		moveBy(e.clientX - prev.x, e.clientY - prev.y)
	}
	const onUp = (e: React.PointerEvent) => {
		pointers.current.delete(e.pointerId)
		if (pointers.current.size < 2) pinch.current = null
	}
	const onWheel = (e: React.WheelEvent) => setZoom((z) => clamp(z * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 1, 4))

	const onKeyFrame = (e: React.KeyboardEvent) => {
		const step = 10
		if (e.key === "ArrowLeft") moveBy(step, 0)
		else if (e.key === "ArrowRight") moveBy(-step, 0)
		else if (e.key === "ArrowUp") moveBy(0, step)
		else if (e.key === "ArrowDown") moveBy(0, -step)
		else return
		e.preventDefault()
	}

	const confirm = () => {
		if (!img || !W) return
		setLocalErr("")
		try {
			const sw = W / s
			const sh = H / s
			const box = { sx: cx * iw - sw / 2, sy: cy * ih - sh / 2, sw, sh }
			onConfirm(cropImage(img, box, outW, outH))
		} catch (e: any) {
			setLocalErr(e?.ppMessage || e?.message || "Could not prepare the photo.")
		}
	}

	if (!open) return null
	const shownErr = loadErr || localErr || error

	return (
		<Overlay role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.target === e.currentTarget && !saving && onCancel()}>
			<Box>
				<div className="adj-top">
					<b>{title}</b>
					<button type="button" className="adj-x" aria-label="Close" onClick={onCancel} disabled={saving}>
						×
					</button>
				</div>
				<div
					ref={frameRef}
					className={`adj-frame ${round ? "round" : ""}`}
					style={{ aspectRatio: `${aspect}`, height: W ? H : undefined }}
					onPointerDown={onDown}
					onPointerMove={onMove}
					onPointerUp={onUp}
					onPointerCancel={onUp}
					onWheel={onWheel}
					onKeyDown={onKeyFrame}
					tabIndex={0}
					aria-label="Drag to position the picture"
				>
					{img && W ? (
						<img
							src={img.src}
							crossOrigin={cors ? "anonymous" : undefined}
							alt=""
							draggable={false}
							style={{
								width: iw * s,
								height: ih * s,
								transform: `translate(${W / 2 - cx * iw * s}px, ${H / 2 - cy * ih * s}px)`,
							}}
						/>
					) : (
						!loadErr && <span className="adj-loading">Loading…</span>
					)}
					{round && img && <span className="adj-mask" aria-hidden="true" />}
				</div>
				<p className="adj-hint">Drag to position · use the slider to zoom</p>
				<div className="adj-zoom">
					<button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => clamp(z - 0.2, 1, 4))}>
						−
					</button>
					<input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" />
					<button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => clamp(z + 0.2, 1, 4))}>
						+
					</button>
				</div>
				{shownErr && (
					<p className="adj-err" role="alert">
						{shownErr}
					</p>
				)}
				<div className="adj-btns">
					<button type="button" className="adj-ghost" onClick={onCancel} disabled={saving}>
						Cancel
					</button>
					<button type="button" className="adj-ok" onClick={confirm} disabled={!img || saving || !!loadErr}>
						{saving ? "Saving…" : confirmLabel}
					</button>
				</div>
			</Box>
		</Overlay>
	)
}

export default ImageAdjustModal

const Overlay = styled.div`
	position: fixed;
	inset: 0;
	z-index: 2000;
	background: rgba(17, 24, 39, 0.55);
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16px;
`

const Box = styled.div`
	width: 100%;
	max-width: 560px;
	background: #fff;
	border-radius: 16px;
	padding: 16px;
	box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
	color: #111827;
	max-height: calc(100vh - 32px);
	overflow-y: auto;

	.adj-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 12px;
		b {
			font-size: 1.05rem;
			color: #111827;
		}
	}
	.adj-x {
		width: 36px;
		height: 36px;
		border-radius: 999px;
		border: 0;
		background: #f3f4f6;
		color: #111827;
		font-size: 1.4rem;
		line-height: 1;
	}
	.adj-frame {
		position: relative;
		width: 100%;
		overflow: hidden;
		border-radius: 12px;
		background: #e5e7eb;
		cursor: grab;
		touch-action: none;
		user-select: none;
		outline: none;
		&:active {
			cursor: grabbing;
		}
		&:focus-visible {
			box-shadow: 0 0 0 3px #8fe3a2;
		}
		img {
			position: absolute;
			top: 0;
			left: 0;
			max-width: none !important;
			max-height: none !important;
			pointer-events: none;
			user-select: none;
		}
		&.round {
			max-width: 320px;
			margin: 0 auto;
		}
	}
	.adj-mask {
		position: absolute;
		inset: 0;
		border-radius: 999px;
		box-shadow: 0 0 0 999px rgba(255, 255, 255, 0.65);
		pointer-events: none;
	}
	.adj-loading {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		color: #4b5563;
		font-size: 0.9rem;
	}
	.adj-hint {
		margin: 10px 0 4px;
		font-size: 0.85rem;
		color: #4b5563;
		text-align: center;
	}
	.adj-zoom {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 6px 0 4px;
		input {
			flex: 1;
			accent-color: #18c73e;
		}
		button {
			width: 34px;
			height: 34px;
			border-radius: 999px;
			border: 1px solid #d1d5db;
			background: #fff;
			color: #111827;
			font-size: 1.2rem;
			line-height: 1;
			flex: none;
		}
	}
	.adj-err {
		margin: 8px 0 0;
		padding: 8px 10px;
		border-radius: 8px;
		background: #fef2f2;
		color: #b91c1c;
		font-size: 0.875rem;
	}
	.adj-btns {
		display: flex;
		justify-content: flex-end;
		gap: 10px;
		margin-top: 14px;
		button {
			min-height: 40px;
			padding: 0 18px;
			border-radius: 999px;
			font-weight: 600;
			font-size: 0.95rem;
		}
		.adj-ghost {
			border: 1px solid #d1d5db;
			background: #fff;
			color: #111827;
		}
		.adj-ok {
			border: 0;
			background: #18c73e;
			color: #111827;
			&:hover {
				background: #12a833;
			}
			&:disabled {
				opacity: 0.6;
			}
		}
	}
`
