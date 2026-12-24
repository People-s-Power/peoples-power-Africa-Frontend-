/**
 * AI petition assistant.
 *
 *   GET  /api/petition-assistant -> { enabled, whisper }  (lets the UI hide itself)
 *   POST /api/petition-assistant  { messages: [{role, content}], lang: 'en' | 'pcm' }
 *        -> { reply, draft?: { title, body, target, category? } }
 *
 * Env (see docs/PETITION_ASSISTANT.md):
 *   AI_API_KEY (required), AI_PROVIDER ('anthropic' | 'openai', default 'anthropic'),
 *   AI_MODEL (optional), AI_DAILY_CAP (default 500), AI_BASE_URL / ANTHROPIC_BASE_URL (optional
 *   endpoint override, e.g. for a proxy or local testing), OPENAI_TRANSCRIBE_KEY (optional).
 *
 * Rate limits are in-memory and best-effort on serverless (see utils/aiRateLimit.ts).
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { aiKey, provider } from "utils/aiProvider"
import { checkRateLimit } from "utils/aiRateLimit"
import { languageNote, PETITION_ASSISTANT_PROMPT } from "utils/petitionAssistantPrompt"

const MAX_MESSAGES = 20
const MAX_MESSAGE_CHARS = 4000
const MAX_TOTAL_CHARS = 20000
const UPSTREAM_TIMEOUT_MS = 45000

type Role = "user" | "assistant"
type ChatMessage = { role: Role; content: string }
type Draft = { title: string; body: string; target: string; category?: string }


function stripSlash(s: string): string {
	return s.replace(/\/+$/, "")
}

export function whisperAvailable(): boolean {
	return Boolean(process.env.OPENAI_TRANSCRIBE_KEY || (provider() === "openai" && aiKey()))
}

function validate(body: any): { ok: true; messages: ChatMessage[]; lang: "en" | "pcm" } | { ok: false; error: string } {
	if (!body || typeof body !== "object") return { ok: false, error: "invalid_body" }
	const { messages, lang } = body
	if (!Array.isArray(messages) || messages.length === 0) return { ok: false, error: "messages_required" }
	if (messages.length > MAX_MESSAGES) return { ok: false, error: "too_many_messages" }
	let total = 0
	const clean: ChatMessage[] = []
	for (const m of messages) {
		if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") {
			return { ok: false, error: "invalid_message" }
		}
		if (m.content.length > MAX_MESSAGE_CHARS) return { ok: false, error: "message_too_long" }
		total += m.content.length
		if (m.content.trim()) clean.push({ role: m.role, content: m.content })
	}
	if (total > MAX_TOTAL_CHARS) return { ok: false, error: "conversation_too_long" }
	if (!clean.length || clean[clean.length - 1].role !== "user") return { ok: false, error: "last_message_must_be_user" }
	// Anthropic requires the conversation to start with a user turn.
	while (clean.length && clean[0].role !== "user") clean.shift()
	return { ok: true, messages: clean, lang: lang === "pcm" ? "pcm" : "en" }
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
	const ctrl = new AbortController()
	const t = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS)
	try {
		return await fetch(url, { ...init, signal: ctrl.signal })
	} finally {
		clearTimeout(t)
	}
}

async function callAnthropic(system: string, messages: ChatMessage[], key: string): Promise<string> {
	const base = stripSlash(process.env.ANTHROPIC_BASE_URL || process.env.AI_BASE_URL || "https://api.anthropic.com")
	const res = await fetchWithTimeout(`${base}/v1/messages`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"x-api-key": key,
			"anthropic-version": "2023-06-01",
		},
		body: JSON.stringify({
			model: process.env.AI_MODEL || "claude-haiku-4-5",
			max_tokens: 1500,
			system,
			messages,
		}),
	})
	if (!res.ok) throw new Error(`upstream_${res.status}`)
	const data: any = await res.json()
	const parts = Array.isArray(data?.content) ? data.content : []
	return parts
		.filter((p: any) => p && p.type === "text" && typeof p.text === "string")
		.map((p: any) => p.text)
		.join("")
}

async function callOpenAI(system: string, messages: ChatMessage[], key: string): Promise<string> {
	const base = stripSlash(process.env.AI_BASE_URL || "https://api.openai.com")
	const res = await fetchWithTimeout(`${base}/v1/chat/completions`, {
		method: "POST",
		headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
		body: JSON.stringify({
			model: process.env.AI_MODEL || "gpt-4o-mini",
			max_tokens: 1500,
			temperature: 0.4,
			response_format: { type: "json_object" },
			messages: [{ role: "system", content: system }, ...messages],
		}),
	})
	if (!res.ok) {
		let reason = ""
		try {
			const e: any = await res.json()
			reason = String(e?.error?.code || e?.error?.type || "").replace(/[^a-z0-9_]/gi, "").slice(0, 40)
		} catch {}
		throw new Error(`upstream_${res.status}${reason ? ":" + reason : ""}`)
	}
	const data: any = await res.json()
	const content = data?.choices?.[0]?.message?.content
	return typeof content === "string" ? content : ""
}

function str(v: unknown, max: number): string {
	return typeof v === "string" ? v.trim().slice(0, max) : ""
}

/** Parse the model output defensively; fall back to treating it as a plain reply. */
export function parseModelOutput(text: string): { reply: string; draft?: Draft } {
	const raw = (text || "").trim()
	const candidates: string[] = [raw]
	const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
	if (fence) candidates.push(fence[1].trim())
	const first = raw.indexOf("{")
	const last = raw.lastIndexOf("}")
	if (first !== -1 && last > first) candidates.push(raw.slice(first, last + 1))

	for (const c of candidates) {
		try {
			const obj = JSON.parse(c)
			if (!obj || typeof obj !== "object") continue
			const reply = str(obj.reply, 6000)
			let draft: Draft | undefined
			const d = obj.draft
			if (d && typeof d === "object") {
				const title = str(d.title, 100)
				const body = str(d.body, 8000)
				const target = str(d.target ?? d.addressed_to ?? d.addressedTo, 300)
				const category = str(d.category, 60)
				if (title && body) draft = { title, body, target, ...(category ? { category } : {}) }
			}
			if (reply || draft) return { reply: reply || "Here is a draft you can review.", ...(draft ? { draft } : {}) }
		} catch {
			/* try next candidate */
		}
	}
	return { reply: raw.slice(0, 6000) || "Sorry, I could not answer that. Please try again." }
}

/** Cheap, cached check that the key is accepted, so the UI hides itself if the key is invalid. */
let keyCheck: { ok: boolean; at: number } | null = null
async function keyAccepted(key: string): Promise<boolean> {
	const now = Date.now()
	if (keyCheck && now - keyCheck.at < (keyCheck.ok ? 30 * 60_000 : 2 * 60_000)) return keyCheck.ok
	let ok = true
	try {
		if (provider() === "openai") {
			const base = stripSlash(process.env.AI_BASE_URL || "https://api.openai.com")
			const r = await fetchWithTimeout(`${base}/v1/models`, { headers: { authorization: `Bearer ${key}` } })
			ok = r.status !== 401 && r.status !== 403
		} else {
			const base = stripSlash(process.env.ANTHROPIC_BASE_URL || process.env.AI_BASE_URL || "https://api.anthropic.com")
			const r = await fetchWithTimeout(`${base}/v1/models`, { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } })
			ok = r.status !== 401 && r.status !== 403
		}
	} catch {
		ok = true // network hiccup: don't hide the feature
	}
	keyCheck = { ok, at: now }
	return ok
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	res.setHeader("Cache-Control", "no-store")
	const key = aiKey()

	if (req.method === "GET") {
		const enabled = Boolean(key) && (await keyAccepted(key as string))
		return res.status(200).json({ enabled, whisper: enabled && whisperAvailable() })
	}
	if (req.method !== "POST") {
		res.setHeader("Allow", "GET, POST")
		return res.status(405).json({ error: "method_not_allowed" })
	}
	if (!key) return res.status(503).json({ error: "assistant_unavailable" })

	const v = validate(req.body)
	if (v.ok === false) return res.status(400).json({ error: v.error })

	const rl = checkRateLimit(req, "assistant")
	if (rl.ok === false) {
		res.setHeader("Retry-After", String(rl.retryAfter))
		return res.status(429).json({ error: rl.reason })
	}

	const system = `${PETITION_ASSISTANT_PROMPT}\n\n${languageNote(v.lang)}`
	try {
		const text =
			provider() === "openai" ? await callOpenAI(system, v.messages, key) : await callAnthropic(system, v.messages, key)
		return res.status(200).json(parseModelOutput(text))
	} catch (err: any) {
		// Never log request content or keys; only the error class.
		console.error("petition-assistant upstream error:", err?.name === "AbortError" ? "timeout" : err?.message || "unknown")
		const m = /^upstream_\d+(:\w+)?$/.exec(String(err?.message || ""))
		return res.status(502).json({ error: "assistant_error", code: m ? m[0] : err?.name === "AbortError" ? "timeout" : "unknown" })
	}
}
