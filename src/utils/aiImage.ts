/**
 * OpenAI Images helper for the petition image generator (src/pages/api/petition-image.ts).
 *
 * Key order: OPENAI_IMAGE_KEY, else AI_API_KEY when AI_PROVIDER is openai, else OPENAI_API_KEY.
 * Anthropic has no image API, so with an Anthropic text key and no OpenAI key, images are unavailable.
 */
import { aiKey, provider } from "utils/aiProvider"
import { fetchWithTimeout, keyAccepted, openaiBase, upstreamError } from "utils/aiCall"

export const IMAGE_TIMEOUT_MS = 90000
export const DEFAULT_IMAGE_MODEL = "gpt-image-1"
const MAX_IMAGE_BYTES = 10 * 1024 * 1024

export function imageKey(): string | undefined {
	const k = (process.env.OPENAI_IMAGE_KEY || (provider() === "openai" ? aiKey() : process.env.OPENAI_API_KEY) || "").trim()
	return k || undefined
}

/** For GET /api/petition-assistant. `textEnabled` = the text assistant key was accepted. */
export async function imageAvailable(textEnabled: boolean): Promise<boolean> {
	const key = imageKey()
	if (!key) return false
	if (provider() === "openai" && key === aiKey()) return textEnabled
	return keyAccepted(key, "openai")
}

let resolved: { model: string; at: number } | null = null

/** Compare gpt-image ids by version, e.g. gpt-image-2.6-x > gpt-image-2 > gpt-image-1.5. */
function versionKey(id: string): number[] {
	const m = /^gpt-image-(\d+)(?:\.(\d+))?/.exec(id)
	return m ? [parseInt(m[1], 10), parseInt(m[2] || "0", 10)] : [0, 0]
}

/**
 * AI_IMAGE_MODEL if set. Otherwise the newest non-mini gpt-image model this key can use (from /v1/models,
 * cached 6h), then a mini model, then dall-e-3. OpenAI retires image models often, so none is hard-coded.
 */
export async function imageModel(key?: string): Promise<string> {
	const explicit = (process.env.AI_IMAGE_MODEL || "").trim()
	if (explicit) return explicit
	if (resolved && Date.now() - resolved.at < 6 * 3600_000) return resolved.model
	let model = DEFAULT_IMAGE_MODEL
	if (key) {
		try {
			const r = await fetchWithTimeout(`${openaiBase()}/v1/models`, { headers: { authorization: `Bearer ${key}` } }, 10000)
			if (r.ok) {
				const d: any = await r.json()
				const ids: string[] = (Array.isArray(d?.data) ? d.data : []).map((x: any) => String(x?.id || ""))
				const img = ids.filter((id) => id.startsWith("gpt-image"))
				const sortDesc = (a: string, b: string) => {
					const [a1, a2] = versionKey(a)
					const [b1, b2] = versionKey(b)
					return b1 - a1 || b2 - a2 || a.length - b.length
				}
				const full = img.filter((id) => !/mini/i.test(id)).sort(sortDesc)
				const mini = img.filter((id) => /mini/i.test(id)).sort(sortDesc)
				model = full[0] || mini[0] || (ids.includes("dall-e-3") ? "dall-e-3" : DEFAULT_IMAGE_MODEL)
			}
		} catch {
			/* keep default */
		}
	}
	resolved = { model, at: Date.now() }
	return model
}

/** Landscape banner size for the model. */
export function imageSize(model: string): string {
	if (model === "dall-e-3") return "1792x1024"
	if (model === "dall-e-2") return "1024x1024" // dall-e-2 has no landscape size
	return "1536x1024"
}

function imageQuality(model: string): string | undefined {
	const q = (process.env.AI_IMAGE_QUALITY || "medium").trim().toLowerCase()
	if (model === "dall-e-3") return q === "high" || q === "hd" ? "hd" : "standard"
	if (model === "dall-e-2") return undefined
	return ["low", "medium", "high", "auto"].includes(q) ? q : "medium"
}

/** gpt-image models: JPEG by default (a PNG banner is 2-3 MB; JPEG ~200-400 KB), override with AI_IMAGE_FORMAT. */
function outputFormat(): "png" | "jpeg" | "webp" {
	const f = (process.env.AI_IMAGE_FORMAT || "jpeg").trim().toLowerCase()
	return f === "png" || f === "webp" ? f : "jpeg"
}

/** Detects the image type from magic bytes. */
export function sniffMime(buf: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
	if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png"
	if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg"
	if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp"
	return null
}

async function fetchImageUrl(url: string, deadline: number): Promise<Buffer> {
	let u: URL
	try {
		u = new URL(url)
	} catch {
		throw new Error("invalid_image_url")
	}
	// Only https in production; http only when a custom AI_BASE_URL (proxy / local mock) is configured.
	if (u.protocol !== "https:" && !(u.protocol === "http:" && process.env.AI_BASE_URL)) throw new Error("invalid_image_url")
	const r = await fetchWithTimeout(u.toString(), { method: "GET" }, Math.max(5000, deadline - Date.now()))
	if (!r.ok) throw new Error(`image_download_${r.status}`)
	const len = parseInt(r.headers.get("content-length") || "0", 10)
	if (len > MAX_IMAGE_BYTES) throw new Error("image_too_large")
	const buf = Buffer.from(await r.arrayBuffer())
	if (buf.length > MAX_IMAGE_BYTES) throw new Error("image_too_large")
	return buf
}

/**
 * POST /v1/images/generations and return a data URL. Handles both `b64_json` and `url` responses.
 * Throws Error("upstream_<status>:<code>") on API errors, AbortError on timeout.
 */
export async function generateImage(prompt: string, key: string, timeoutMs: number = IMAGE_TIMEOUT_MS): Promise<string> {
	const deadline = Date.now() + timeoutMs
	const model = await imageModel(key)
	const isGptImage = !model.startsWith("dall-e")
	const body: Record<string, unknown> = { model, prompt, n: 1, size: imageSize(model) }
	const quality = imageQuality(model)
	if (quality) body.quality = quality
	if (isGptImage) {
		const fmt = outputFormat()
		body.output_format = fmt
		if (fmt !== "png") body.output_compression = 85
	} else {
		body.response_format = "b64_json"
	}
	const res = await fetchWithTimeout(
		`${openaiBase()}/v1/images/generations`,
		{
			method: "POST",
			headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
			body: JSON.stringify(body),
		},
		timeoutMs,
	)
	let ok = res
	if (!res.ok) {
		const err = await upstreamError(res)
		// Newer models may reject some parameters (size/quality/format): retry once with the minimal request.
		// Never retry content-policy blocks.
		if (res.status === 400 && !/moderation|content_policy|safety/i.test(String(err?.message))) {
			const retry = await fetchWithTimeout(
				`${openaiBase()}/v1/images/generations`,
				{
					method: "POST",
					headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
					body: JSON.stringify({ model, prompt, n: 1 }),
				},
				Math.max(5000, deadline - Date.now()),
			)
			if (!retry.ok) throw await upstreamError(retry)
			ok = retry
		} else {
			throw err
		}
	}
	const data: any = await ok.json()
	const item = Array.isArray(data?.data) ? data.data[0] : null
	let buf: Buffer | null = null
	if (item && typeof item.b64_json === "string" && item.b64_json) {
		buf = Buffer.from(item.b64_json, "base64")
	} else if (item && typeof item.url === "string" && item.url) {
		buf = await fetchImageUrl(item.url, deadline)
	}
	if (!buf || !buf.length) throw new Error("empty_image")
	const mime = sniffMime(buf)
	if (!mime) throw new Error("invalid_image")
	return `data:${mime};base64,${buf.toString("base64")}`
}
