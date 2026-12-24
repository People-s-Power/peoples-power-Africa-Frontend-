/**
 * Optional server-side speech-to-text for the petition assistant (OpenAI Whisper).
 *
 *   POST /api/transcribe  { audio: <base64, no data: prefix needed>, mime: 'audio/webm' }  -> { text }
 *
 * Uses OPENAI_TRANSCRIBE_KEY, or AI_API_KEY when AI_PROVIDER === 'openai'. Returns 503 if neither is set
 * (the client then falls back to the browser's Web Speech API). Same best-effort rate limits as the assistant.
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { checkRateLimit } from "utils/aiRateLimit"
import { provider } from "utils/aiProvider"

export const config = { api: { bodyParser: { sizeLimit: "5mb" } } }

const MAX_AUDIO_BYTES = 4 * 1024 * 1024
const ALLOWED = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/m4a", "audio/x-m4a"]
const EXT: Record<string, string> = {
	"audio/webm": "webm",
	"audio/ogg": "ogg",
	"audio/mp4": "mp4",
	"audio/mpeg": "mp3",
	"audio/mp3": "mp3",
	"audio/wav": "wav",
	"audio/x-wav": "wav",
	"audio/m4a": "m4a",
	"audio/x-m4a": "m4a",
}

function transcribeKey(): string | undefined {
	if (process.env.OPENAI_TRANSCRIBE_KEY) return process.env.OPENAI_TRANSCRIBE_KEY
	if (provider() === "openai" && process.env.AI_API_KEY) return process.env.AI_API_KEY
	return undefined
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	res.setHeader("Cache-Control", "no-store")
	if (req.method !== "POST") {
		res.setHeader("Allow", "POST")
		return res.status(405).json({ error: "method_not_allowed" })
	}
	const key = transcribeKey()
	if (!key || typeof FormData === "undefined" || typeof Blob === "undefined") {
		return res.status(503).json({ error: "transcription_unavailable" })
	}

	const { audio, mime } = (req.body || {}) as { audio?: unknown; mime?: unknown }
	if (typeof audio !== "string" || !audio) return res.status(400).json({ error: "audio_required" })
	const baseMime = (typeof mime === "string" ? mime : "audio/webm").split(";")[0].trim().toLowerCase()
	if (!ALLOWED.includes(baseMime)) return res.status(400).json({ error: "unsupported_audio_type" })

	const b64 = audio.replace(/^data:[^,]*,/, "")
	const buf = Buffer.from(b64, "base64")
	if (!buf.length) return res.status(400).json({ error: "audio_required" })
	if (buf.length > MAX_AUDIO_BYTES) return res.status(413).json({ error: "audio_too_large" })

	const rl = checkRateLimit(req, "transcribe")
	if (rl.ok === false) {
		res.setHeader("Retry-After", String(rl.retryAfter))
		return res.status(429).json({ error: rl.reason })
	}

	try {
		const form = new FormData()
		form.append("file", new Blob([buf], { type: baseMime }), `voice.${EXT[baseMime] || "webm"}`)
		form.append("model", "whisper-1")
		const base = (process.env.OPENAI_BASE_URL || process.env.AI_BASE_URL || "https://api.openai.com").replace(/\/+$/, "")
		const ctrl = new AbortController()
		const t = setTimeout(() => ctrl.abort(), 60000)
		let upstream: Response
		try {
			upstream = await fetch(`${base}/v1/audio/transcriptions`, {
				method: "POST",
				headers: { authorization: `Bearer ${key}` },
				body: form as any,
				signal: ctrl.signal,
			})
		} finally {
			clearTimeout(t)
		}
		if (!upstream.ok) throw new Error(`upstream_${upstream.status}`)
		const data: any = await upstream.json()
		const text = typeof data?.text === "string" ? data.text.trim() : ""
		return res.status(200).json({ text })
	} catch (err: any) {
		console.error("transcribe upstream error:", err?.name === "AbortError" ? "timeout" : err?.message || "unknown")
		return res.status(502).json({ error: "transcription_error" })
	}
}
