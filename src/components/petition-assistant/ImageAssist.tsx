/* eslint-disable react/react-in-jsx-scope */
/**
 * "🎨 Generate image with AI" for petition forms.
 *
 *   <ImageAssist context={{ title, aim, body, target }} onUse={(dataUrl) => ...} />
 *
 * Opens a small panel: style (Illustration / Poster / Symbolic), optional "Anything to include?" (<= 300 chars),
 * Generate. Shows a preview with Use this image / Try again / Discard. `onUse` receives a data URL
 * (data:image/jpeg|png|webp;base64,...), the same format the forms' FileReader.readAsDataURL upload produces.
 * Renders nothing unless GET /api/petition-assistant reports image: true.
 * Uses fetch with relative URLs on purpose: axios.defaults.baseURL points at the external backend.
 */
import { Check, Loader2, RefreshCw, X } from "lucide-react"
import { KeyboardEvent as ReactKeyboardEvent, useEffect, useId, useRef, useState } from "react"
import { useAssistantStatus } from "./useAssistantStatus"

export type ImageStyle = "illustration" | "poster" | "symbolic"
export type ImageContext = { title?: string; aim?: string; body?: string; target?: string }

const STYLES: Array<{ value: ImageStyle; label: string; hint: string }> = [
	{ value: "illustration", label: "Illustration", hint: "Flat, friendly scene" },
	{ value: "poster", label: "Poster", hint: "Bold campaign poster" },
	{ value: "symbolic", label: "Symbolic", hint: "Objects, no people" },
]
const MAX_EXTRA = 300
const MAX_FIELD = 2000
const CLIENT_TIMEOUT_MS = 110000
/** Data URLs above this size are re-encoded as JPEG in the browser before use (keeps uploads/localStorage small). */
const MAX_DATA_URL_CHARS = 2_500_000

/** File name for forms that show one (e.g. "ai-illustration.jpg"). */
export function aiImageName(dataUrl: string): string {
	const m = /^data:image\/(png|jpeg|webp)/.exec(dataUrl)
	return `ai-illustration.${m ? (m[1] === "jpeg" ? "jpg" : m[1]) : "png"}`
}

export const AI_IMAGE_CAPTION = "AI-generated illustration. It does not show real people or events."

export function imageErrorMessage(status: number, error?: string, code?: string): string {
	const c = `${error || ""} ${code || ""}`.toLowerCase()
	if (/moderation|content_policy|safety|policy_violation/.test(c)) {
		return "The AI could not create an image for this petition. Try describing the issue differently (for example, focus on the problem and the solution, not on people)."
	}
	if (error === "title_or_body_required") return "Add a title or some petition text first, then try again."
	if (error === "extra_too_long") return `“Anything to include?” can be at most ${MAX_EXTRA} characters.`
	if (error === "daily_cap_reached") return "Image generation has reached its limit for today. Please try again tomorrow, or upload your own image."
	if (status === 429) return "You have made several images recently. Please wait a while and try again, or upload your own image."
	if (error === "image_unavailable" || status === 503) return "Image generation is not available at the moment. Please upload your own image."
	if (code === "timeout") return "This took too long. Please try again."
	return "Sorry, we could not create an image right now. Please try again, or upload your own image."
}

/** Re-encode a large data URL as JPEG (canvas). Returns the input unchanged if small or on any failure. */
async function compactDataUrl(dataUrl: string): Promise<string> {
	if (dataUrl.length <= MAX_DATA_URL_CHARS || typeof document === "undefined") return dataUrl
	try {
		const img = new Image()
		img.src = dataUrl
		await img.decode()
		const canvas = document.createElement("canvas")
		canvas.width = img.naturalWidth
		canvas.height = img.naturalHeight
		const ctx = canvas.getContext("2d")
		if (!ctx) return dataUrl
		ctx.fillStyle = "#ffffff"
		ctx.fillRect(0, 0, canvas.width, canvas.height)
		ctx.drawImage(img, 0, 0)
		const out = canvas.toDataURL("image/jpeg", 0.85)
		return out.startsWith("data:image/jpeg") && out.length < dataUrl.length ? out : dataUrl
	} catch {
		return dataUrl
	}
}

export default function ImageAssist({
	context,
	onUse,
	className = "",
}: {
	context: ImageContext
	/** Receives the image as a data URL string. */
	onUse: (dataUrl: string) => void
	className?: string
}): JSX.Element | null {
	const status = useAssistantStatus()
	const [open, setOpen] = useState(false)
	const [style, setStyle] = useState<ImageStyle>("illustration")
	const [extra, setExtra] = useState("")
	const [loading, setLoading] = useState(false)
	const [elapsed, setElapsed] = useState(0)
	const [error, setError] = useState("")
	const [image, setImage] = useState<string | null>(null)
	const [done, setDone] = useState("")
	const abortRef = useRef<AbortController | null>(null)
	const triggerRef = useRef<HTMLButtonElement>(null)
	const panelRef = useRef<HTMLDivElement>(null)
	const previewRef = useRef<HTMLDivElement>(null)
	const id = useId()

	useEffect(() => () => abortRef.current?.abort(), [])

	useEffect(() => {
		if (!loading) return
		setElapsed(0)
		const t0 = Date.now()
		const iv = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000)
		return () => clearInterval(iv)
	}, [loading])

	useEffect(() => {
		if (open) setTimeout(() => panelRef.current?.querySelector<HTMLElement>("input[type=radio]:checked")?.focus(), 0)
	}, [open])

	useEffect(() => {
		if (image) setTimeout(() => previewRef.current?.focus(), 0)
	}, [image])

	if (!status.image) return null

	const hasText = Boolean((context.title || "").trim() || (context.body || "").trim())

	const close = () => {
		const c = abortRef.current
		abortRef.current = null
		c?.abort()
		setLoading(false)
		setOpen(false)
		setImage(null)
		setError("")
		setTimeout(() => triggerRef.current?.focus(), 0)
	}

	const generate = async () => {
		if (loading) return
		setError("")
		setDone("")
		if (!hasText) {
			setError(imageErrorMessage(400, "title_or_body_required"))
			return
		}
		abortRef.current?.abort()
		const ctrl = new AbortController()
		abortRef.current = ctrl
		const timer = setTimeout(() => ctrl.abort(), CLIENT_TIMEOUT_MS)
		setLoading(true)
		setImage(null)
		try {
			const payload: Record<string, string> = { style }
			;(["title", "aim", "body", "target"] as const).forEach((k) => {
				const v = (context[k] || "").trim()
				if (v) payload[k] = v.slice(0, MAX_FIELD)
			})
			if (extra.trim()) payload.extra = extra.trim().slice(0, MAX_EXTRA)
			const r = await fetch("/api/petition-image", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(payload),
				signal: ctrl.signal,
			})
			const data = await r.json().catch(() => null)
			if (!r.ok || typeof data?.image !== "string" || !data.image.startsWith("data:image/")) {
				setError(imageErrorMessage(r.status, data?.error, data?.code))
				return
			}
			setImage(data.image)
		} catch (e: any) {
			if (e?.name === "AbortError") {
				if (abortRef.current === ctrl) setError(imageErrorMessage(502, "image_error", "timeout"))
			} else setError(imageErrorMessage(0))
		} finally {
			clearTimeout(timer)
			if (abortRef.current === ctrl) {
				abortRef.current = null
				setLoading(false)
			}
		}
	}

	const cancel = () => {
		const c = abortRef.current
		abortRef.current = null
		c?.abort()
		setLoading(false)
	}

	const use = async () => {
		if (!image) return
		const dataUrl = await compactDataUrl(image)
		onUse(dataUrl)
		setImage(null)
		setOpen(false)
		setDone("AI image added as the petition image.")
		setTimeout(() => triggerRef.current?.focus(), 0)
	}

	const discard = () => {
		setImage(null)
		setTimeout(() => panelRef.current?.querySelector<HTMLElement>("[data-generate]")?.focus(), 0)
	}

	const onPanelKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
		if (e.key === "Escape") {
			e.preventDefault()
			e.stopPropagation()
			if (loading) cancel()
			else close()
		}
	}

	const btn =
		"inline-flex items-center justify-center gap-1 rounded-md border px-3 py-2 text-sm font-medium leading-none min-h-[40px] focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 disabled:opacity-50"

	return (
		<div className={`pp-image-assist w-full ${className}`} onClick={(e) => e.stopPropagation()}>
			<button
				ref={triggerRef}
				type="button"
				onClick={() => (open ? close() : (setOpen(true), setDone("")))}
				aria-expanded={open}
				aria-controls={`${id}-panel`}
				className={`${btn} border-warning text-warning bg-white hover:bg-yellow-50`}
			>
				<span aria-hidden="true">🎨</span>
				<span>Generate image with AI</span>
			</button>
			{done && (
				<span role="status" className="ml-2 text-xs text-green-700">
					{done}
				</span>
			)}

			{open && (
				<div
					ref={panelRef}
					id={`${id}-panel`}
					role="group"
					aria-label="Generate a petition image with AI"
					onKeyDown={onPanelKeyDown}
					className="mt-2 w-full rounded-md border border-gray-200 bg-white p-3 text-left text-sm shadow-sm"
				>
					{!image && (
						<>
							<fieldset className="mb-3" disabled={loading}>
								<legend className="mb-1 text-xs font-semibold text-gray-700">Style</legend>
								<div className="flex flex-wrap gap-2">
									{STYLES.map((s) => (
										<label
											key={s.value}
											className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 min-h-[40px] ${
												style === s.value ? "border-warning bg-yellow-50" : "border-gray-300 bg-white"
											}`}
										>
											<input
												type="radio"
												name={`${id}-style`}
												value={s.value}
												checked={style === s.value}
												onChange={() => setStyle(s.value)}
												className="accent-yellow-500"
											/>
											<span>
												<span className="block text-sm text-gray-900">{s.label}</span>
												<span className="block text-[11px] text-gray-500">{s.hint}</span>
											</span>
										</label>
									))}
								</div>
							</fieldset>
							<label htmlFor={`${id}-extra`} className="mb-1 block text-xs font-semibold text-gray-700">
								Anything to include? <span className="font-normal text-gray-500">(optional)</span>
							</label>
							<input
								id={`${id}-extra`}
								type="text"
								value={extra}
								maxLength={MAX_EXTRA}
								disabled={loading}
								onChange={(e) => setExtra(e.target.value.slice(0, MAX_EXTRA))}
								onKeyDown={(e) => {
									// This sits inside the petition <form>: Enter must not submit it.
									if (e.key === "Enter") {
										e.preventDefault()
										void generate()
									}
								}}
								placeholder="e.g. a borehole, market women, a rainy street"
								aria-describedby={`${id}-extra-count`}
								className="w-full rounded-sm border border-gray-300 p-2 text-sm"
							/>
							<div id={`${id}-extra-count`} className="mt-1 text-right text-[11px] text-gray-500">
								{extra.length}/{MAX_EXTRA}
							</div>
							{!hasText && <p className="m-0 mb-2 text-xs text-gray-600">Add a title or some petition text first.</p>}
							<div className="mt-1 flex flex-wrap items-center gap-2">
								{!loading ? (
									<button
										type="button"
										data-generate
										onClick={() => void generate()}
										disabled={!hasText}
										className={`${btn} border-warning bg-warning text-white`}
									>
										<span aria-hidden="true">🎨</span>
										<span>Generate</span>
									</button>
								) : (
									<button type="button" onClick={cancel} className={`${btn} border-gray-300 text-gray-700 bg-white`}>
										<X className="w-4 h-4" aria-hidden="true" />
										<span>Cancel</span>
									</button>
								)}
								<button type="button" onClick={close} disabled={loading} className={`${btn} border-transparent text-gray-600 bg-white`}>
									Close
								</button>
							</div>
							<div role="status" aria-live="polite" className="mt-2 text-xs text-gray-600">
								{loading && (
									<span className="inline-flex items-center gap-2">
										<Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
										<span>
											Creating your illustration… this usually takes 15–60 seconds
											{elapsed > 0 ? ` (${elapsed}s)` : ""}.
										</span>
									</span>
								)}
							</div>
						</>
					)}

					{error && (
						<div role="alert" className="mt-2 flex items-start gap-2 rounded bg-red-50 px-2 py-1 text-xs text-red-700">
							<span className="flex-1">{error}</span>
							<button type="button" onClick={() => setError("")} aria-label="Dismiss message" className="p-0.5">
								<X className="w-3 h-3" aria-hidden="true" />
							</button>
						</div>
					)}

					{image && (
						<div ref={previewRef} tabIndex={-1} role="region" aria-label="Generated image preview" className="focus:outline-none">
							<figure className="m-0">
								<img
									src={image}
									alt="AI-generated illustration for your petition"
									className="block h-auto w-full max-w-full rounded-md border border-gray-200"
								/>
								<figcaption className="mt-1 text-[11px] leading-snug text-gray-500">{AI_IMAGE_CAPTION}</figcaption>
							</figure>
							<div className="mt-2 flex flex-wrap gap-2">
								<button type="button" onClick={() => void use()} className={`${btn} border-warning bg-warning text-white`}>
									<Check className="w-4 h-4" aria-hidden="true" />
									<span>Use this image</span>
								</button>
								<button type="button" onClick={() => void generate()} className={`${btn} border-warning text-warning bg-white`}>
									<RefreshCw className="w-4 h-4" aria-hidden="true" />
									<span>Try again</span>
								</button>
								<button type="button" onClick={discard} className={`${btn} border-gray-300 text-gray-700 bg-white`}>
									<X className="w-4 h-4" aria-hidden="true" />
									<span>Discard</span>
								</button>
							</div>
						</div>
					)}
				</div>
			)}
		</div>
	)
}
