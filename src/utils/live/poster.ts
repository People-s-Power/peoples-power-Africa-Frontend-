/**
 * Poster picture for a replay: one frame from the host's own camera track, taken in the studio while live
 * (about 15 s after the recording starts, or at End), turned into a small JPEG and uploaded once with
 * POST /api/live/record { action: "poster", rec, image }. Browser-only helpers (canvas); best effort.
 */

export const POSTER_MAX_WIDTH = 640
/** The studio aims below this (decoded bytes); the server refuses more than 200 KB. */
export const POSTER_TARGET_BYTES = 120 * 1024
/** First (automatic) cover after the recording starts; then every POSTER_RETRY_MS while the camera is off (up to 6 tries). */
export const POSTER_FIRST_MS = 15000
export const POSTER_RETRY_MS = 10000
/** Another candidate frame for the end-screen cover picker every this long while live. */
export const CANDIDATE_EVERY_MS = 45000
/** Candidates kept in memory: the first one plus the most recent 5. */
export const MAX_CANDIDATES = 6

export type CoverCandidate = { key: number; image: string }

/** Adds a candidate, keeping the first one plus the most recent (max - 1). In memory only. */
export function keepCandidates<T>(list: T[], item: T, max = MAX_CANDIDATES): T[] {
	const next = [...list, item]
	if (next.length <= max) return next
	return [next[0], ...next.slice(1).slice(-(max - 1))]
}

/** Canvas size: at most maxWidth wide, same shape. */
export function posterSize(w: number, h: number, maxWidth = POSTER_MAX_WIDTH): { width: number; height: number } {
	if (!(w > 0) || !(h > 0)) return { width: 0, height: 0 }
	const scale = Math.min(1, maxWidth / w)
	return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) }
}

/** Decoded size of a base64 data: URL. */
export function dataUrlBytes(url: string): number {
	const i = url.indexOf(",")
	const b64 = i >= 0 ? url.slice(i + 1) : url
	const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0
	return Math.max(0, Math.floor((b64.length * 3) / 4) - pad)
}

/** True for a black / nearly black frame (camera off, not started yet): sampled RGBA average below 12. */
export function mostlyBlack(data: ArrayLike<number>, samples = 400): boolean {
	const px = Math.floor(data.length / 4)
	if (!px) return true
	const step = Math.max(1, Math.floor(px / samples))
	let sum = 0
	let n = 0
	for (let p = 0; p < px; p += step) {
		const i = p * 4
		sum += (data[i] + data[i + 1] + data[i + 2]) / 3
		n++
	}
	return sum / n < 12
}

/** [max width, JPEG quality] tried in order until the picture is below POSTER_TARGET_BYTES. */
const ATTEMPTS: Array<[number, number]> = [
	[640, 0.75],
	[640, 0.6],
	[480, 0.6],
	[360, 0.55],
]

/**
 * One JPEG data: URL from the camera, or null (no frame, black frame, too big, canvas blocked).
 * `track` is the Agora camera track (getCurrentFrameData); `video` is the preview <video> as a fallback.
 */
export function captureFrame(track: any, video?: HTMLVideoElement | null, doc: Document = document): string | null {
	try {
		if (track?.muted || track?.enabled === false) return null
		let source: CanvasImageSource | null = null
		let w = 0
		let h = 0
		const frame: ImageData | undefined = typeof track?.getCurrentFrameData === "function" ? track.getCurrentFrameData() : undefined
		if (frame && frame.width > 0 && frame.height > 0) {
			if (mostlyBlack(frame.data)) return null
			const full = doc.createElement("canvas")
			full.width = frame.width
			full.height = frame.height
			const ctx = full.getContext("2d")
			if (!ctx) return null
			ctx.putImageData(frame, 0, 0)
			source = full
			w = frame.width
			h = frame.height
		} else if (video && video.videoWidth > 0 && video.videoHeight > 0) {
			source = video
			w = video.videoWidth
			h = video.videoHeight
		}
		if (!source) return null
		for (const [maxWidth, quality] of ATTEMPTS) {
			const size = posterSize(w, h, maxWidth)
			const c = doc.createElement("canvas")
			c.width = size.width
			c.height = size.height
			const ctx = c.getContext("2d")
			if (!ctx) return null
			ctx.drawImage(source, 0, 0, size.width, size.height)
			if (source === video && mostlyBlack(ctx.getImageData(0, 0, size.width, size.height).data)) return null
			const url = c.toDataURL("image/jpeg", quality)
			if (url.startsWith("data:image/jpeg;base64,") && dataUrlBytes(url) <= POSTER_TARGET_BYTES) return url
		}
		return null
	} catch {
		return null
	}
}

/** Uploads the poster (fire and forget). Resolves true when the server accepted it. */
export async function uploadPoster(rec: string, image: string): Promise<boolean> {
	try {
		const r = await fetch("/api/live/record", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ action: "poster", rec, image }),
		})
		return r.ok
	} catch {
		return false
	}
}
