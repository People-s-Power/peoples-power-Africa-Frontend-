/**
 * AI image generator for petitions (OpenAI Images).
 *
 *   POST /api/petition-image
 *        { title?, aim?, body?, target?, style?: 'illustration'|'poster'|'symbolic', extra?: string (<= 300) }
 *        -> { image: 'data:image/<png|jpeg|webp>;base64,...' }
 *
 * title or body is required; title/aim/body/target are capped at 2,000 characters each.
 * Flow: text model -> short safe visual description (template fallback) -> fixed safety prompt -> image model.
 *
 * Errors: 400 validation, 405, 429 rate_limited / daily_cap_reached, 503 image_unavailable,
 *         502 { error: 'image_error', code: 'upstream_<status>:<code>' | 'timeout' | ... }.
 *
 * Env (see docs/PETITION_ASSISTANT.md): OPENAI_IMAGE_KEY, AI_IMAGE_MODEL (gpt-image-1), AI_IMAGE_QUALITY (medium),
 * AI_IMAGE_DAILY_CAP (100), AI_IMAGE_FORMAT (jpeg; gpt-image models only), AI_BASE_URL.
 * Generation can take up to ~60 s: raise the Vercel function duration for this route (see the docs).
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { aiKey } from "utils/aiProvider"
import { keyAccepted } from "utils/aiCall"
import { checkRateLimit } from "utils/aiRateLimit"
import { generateImage, IMAGE_TIMEOUT_MS, imageKey } from "utils/aiImage"
import { buildImagePrompt, getVisualDescription, IMAGE_STYLES, ImageInput, ImageStyle } from "utils/petitionImagePrompt"

export const config = {
	api: {
		bodyParser: { sizeLimit: "32kb" },
		responseLimit: "8mb",
	},
	// Read by Vercel on newer Next.js versions; on Next 12 set it in vercel.json (see docs).
	maxDuration: 120,
}

const MAX_FIELD_CHARS = 2000
const MAX_EXTRA_CHARS = 300
const PER_IP_PER_HOUR = 5
const HOUR_MS = 60 * 60 * 1000

function dailyImageCap(): number {
	const n = parseInt(process.env.AI_IMAGE_DAILY_CAP || "", 10)
	return Number.isFinite(n) && n > 0 ? n : 100
}

type Invalid = { ok: false; error: string }

export function validateImageInput(body: any): ({ ok: true } & ImageInput) | Invalid {
	if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "invalid_body" }
	const out: ImageInput = { style: "illustration" }
	for (const k of ["title", "aim", "body", "target"] as const) {
		const v = body[k]
		if (v === undefined || v === null) continue
		if (typeof v !== "string") return { ok: false, error: "invalid_field" }
		const t = v.trim().slice(0, MAX_FIELD_CHARS)
		if (t) out[k] = t
	}
	if (body.style !== undefined && body.style !== null) {
		if (!IMAGE_STYLES.includes(body.style)) return { ok: false, error: "invalid_style" }
		out.style = body.style as ImageStyle
	}
	if (body.extra !== undefined && body.extra !== null) {
		if (typeof body.extra !== "string") return { ok: false, error: "invalid_extra" }
		if (body.extra.length > MAX_EXTRA_CHARS) return { ok: false, error: "extra_too_long" }
		if (body.extra.trim()) out.extra = body.extra.trim()
	}
	if (!out.title && !out.body) return { ok: false, error: "title_or_body_required" }
	return { ok: true, ...out }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	res.setHeader("Cache-Control", "no-store")
	if (req.method !== "POST") {
		res.setHeader("Allow", "POST")
		return res.status(405).json({ error: "method_not_allowed" })
	}
	const key = imageKey()
	if (!key || !(await keyAccepted(key, "openai"))) return res.status(503).json({ error: "image_unavailable" })

	const v = validateImageInput(req.body)
	if (v.ok === false) return res.status(400).json({ error: v.error })

	const rl = checkRateLimit(req, "image", {
		max: PER_IP_PER_HOUR,
		windowMs: HOUR_MS,
		dailyScope: "image",
		dailyCap: dailyImageCap(),
	})
	if (rl.ok === false) {
		res.setHeader("Retry-After", String(rl.retryAfter))
		return res.status(429).json({ error: rl.reason })
	}

	const started = Date.now()
	try {
		const { description, source } = await getVisualDescription(v, aiKey())
		const prompt = buildImagePrompt(description, v.style)
		const remaining = Math.max(30000, IMAGE_TIMEOUT_MS - (Date.now() - started))
		const image = await generateImage(prompt, key, remaining)
		res.setHeader("X-Image-Description", source)
		return res.status(200).json({ image })
	} catch (err: any) {
		// Never log request content, prompts or keys; only the error class.
		const msg = String(err?.message || "")
		console.error("petition-image upstream error:", err?.name === "AbortError" ? "timeout" : msg || "unknown")
		const m = /^upstream_\d+(:\w+)?$/.exec(msg)
		const code = m ? m[0] : err?.name === "AbortError" ? "timeout" : /^[a-z0-9_]{1,40}$/.test(msg) ? msg : "unknown"
		return res.status(502).json({ error: "image_error", code })
	}
}
