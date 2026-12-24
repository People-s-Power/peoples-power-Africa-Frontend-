/**
 * Shared upstream calls for the AI routes (petition assistant, petition image).
 * Moved out of src/pages/api/petition-assistant.ts so other routes can reuse them;
 * petition-assistant.ts re-exports these names, so existing imports keep working.
 */
import { createHash } from "crypto"
import { provider } from "utils/aiProvider"

export const UPSTREAM_TIMEOUT_MS = 45000
export const DEFAULT_OPENAI_MODEL = "gpt-4o"
export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-4-5"

export type ChatMessage = { role: "user" | "assistant"; content: string }
export type CallOpts = { maxTokens?: number; temperature?: number; timeoutMs?: number }

export function stripSlash(s: string): string {
	return s.replace(/\/+$/, "")
}

export function openaiBase(): string {
	return stripSlash(process.env.AI_BASE_URL || "https://api.openai.com")
}

export function anthropicBase(): string {
	return stripSlash(process.env.ANTHROPIC_BASE_URL || process.env.AI_BASE_URL || "https://api.anthropic.com")
}

export async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number = UPSTREAM_TIMEOUT_MS): Promise<Response> {
	const ctrl = new AbortController()
	const t = setTimeout(() => ctrl.abort(), timeoutMs)
	try {
		return await fetch(url, { ...init, signal: ctrl.signal })
	} finally {
		clearTimeout(t)
	}
}

/** Builds an Error with message `upstream_<status>[:<code>]` (code sanitised; never includes content). */
export async function upstreamError(res: Response): Promise<Error> {
	let reason = ""
	try {
		const e: any = await res.json()
		reason = String(e?.error?.code || e?.error?.type || "").replace(/[^a-z0-9_]/gi, "").slice(0, 40)
	} catch {
		/* ignore */
	}
	return new Error(`upstream_${res.status}${reason ? ":" + reason : ""}`)
}

/** Anthropic Messages API. JSON output is requested through the system prompt (parsed defensively). */
export async function callAnthropic(system: string, messages: ChatMessage[], key: string, opts: CallOpts = {}): Promise<string> {
	const res = await fetchWithTimeout(
		`${anthropicBase()}/v1/messages`,
		{
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-api-key": key,
				"anthropic-version": "2023-06-01",
			},
			body: JSON.stringify({
				model: process.env.AI_MODEL || DEFAULT_ANTHROPIC_MODEL,
				max_tokens: opts.maxTokens ?? 1500,
				temperature: opts.temperature ?? 0.4,
				system: `${system}\n\nReturn only the JSON object, with no text before or after it.`,
				messages,
			}),
		},
		opts.timeoutMs,
	)
	if (!res.ok) throw await upstreamError(res)
	const data: any = await res.json()
	const parts = Array.isArray(data?.content) ? data.content : []
	return parts
		.filter((p: any) => p && p.type === "text" && typeof p.text === "string")
		.map((p: any) => p.text)
		.join("")
}

/** OpenAI Chat Completions with response_format json_object. */
export async function callOpenAI(system: string, messages: ChatMessage[], key: string, opts: CallOpts = {}): Promise<string> {
	const res = await fetchWithTimeout(
		`${openaiBase()}/v1/chat/completions`,
		{
			method: "POST",
			headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
			body: JSON.stringify({
				model: process.env.AI_MODEL || DEFAULT_OPENAI_MODEL,
				max_tokens: opts.maxTokens ?? 1500,
				temperature: opts.temperature ?? 0.4,
				response_format: { type: "json_object" },
				messages: [{ role: "system", content: system }, ...messages],
			}),
		},
		opts.timeoutMs,
	)
	if (!res.ok) throw await upstreamError(res)
	const data: any = await res.json()
	const content = data?.choices?.[0]?.message?.content
	return typeof content === "string" ? content : ""
}

/** Calls the configured text provider and returns the raw text output. */
export function callModel(system: string, messages: ChatMessage[], key: string, opts: CallOpts = {}): Promise<string> {
	return provider() === "openai" ? callOpenAI(system, messages, key, opts) : callAnthropic(system, messages, key, opts)
}

/** All plausible JSON objects in a model output: the raw text, a fenced block, or the outermost {...}. */
export function jsonCandidates(text: string): any[] {
	const raw = (text || "").trim()
	const candidates: string[] = [raw]
	const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
	if (fence) candidates.push(fence[1].trim())
	const first = raw.indexOf("{")
	const last = raw.lastIndexOf("}")
	if (first !== -1 && last > first) candidates.push(raw.slice(first, last + 1))
	const out: any[] = []
	for (const c of candidates) {
		try {
			const obj = JSON.parse(c)
			if (obj && typeof obj === "object" && !Array.isArray(obj)) out.push(obj)
		} catch {
			/* try next candidate */
		}
	}
	return out
}

/**
 * Cheap, cached check that a key is accepted (GET /v1/models), so the UI hides itself if the key is invalid.
 * Cached per provider + key hash: 30 min when OK, 2 min when rejected. Network errors count as OK.
 */
const keyChecks = new Map<string, { ok: boolean; at: number }>()
export async function keyAccepted(key: string, which: "openai" | "anthropic" = provider()): Promise<boolean> {
	const id = `${which}:${createHash("sha256").update(key).digest("hex").slice(0, 16)}`
	const now = Date.now()
	const cached = keyChecks.get(id)
	if (cached && now - cached.at < (cached.ok ? 30 * 60_000 : 2 * 60_000)) return cached.ok
	let ok = true
	try {
		const r =
			which === "openai"
				? await fetchWithTimeout(`${openaiBase()}/v1/models`, { headers: { authorization: `Bearer ${key}` } })
				: await fetchWithTimeout(`${anthropicBase()}/v1/models`, { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } })
		ok = r.status !== 401 && r.status !== 403
	} catch {
		ok = true // network hiccup: don't hide the feature
	}
	keyChecks.set(id, { ok, at: now })
	return ok
}
