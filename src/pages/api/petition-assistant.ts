/**
 * AI petition assistant.
 *
 *   GET  /api/petition-assistant -> { enabled, whisper, image }  (lets the UI hide itself;
 *        image = AI image generation via /api/petition-image is available)
 *
 *   POST /api/petition-assistant  (chat mode, default)
 *        { messages: [{role, content}], lang?: 'en' | 'pcm', categories?: string[] }
 *        -> { reply, draft?: { title, aim, body, target, category? } }
 *        `categories` is the list the form offers; draft.category is only returned when it matches one exactly.
 *
 *   POST /api/petition-assistant  (per-field mode)
 *        { mode: 'field', field: 'title'|'aim'|'body'|'target', action: 'write'|'improve'|'shorten'|'translate_en',
 *          text?: string, context?: { title?, aim?, body?, target?, category? }, lang?: 'en' | 'pcm' }
 *        -> { suggestion }
 *
 *   POST /api/petition-assistant  (from-post mode, used by "Start Petition" on a feed post)
 *        { mode: 'from_post', text: string, categories?: string[], media?: { images?: number, videos?: number },
 *          profile?: { country?, city? }, lang? }
 *        -> { reply, kind, draft: { title, aim, body, target, category? } }
 *
 *   POST /api/petition-assistant  (Go Live modes: mode 'live_title' | 'live_comment', see utils/liveAssist.ts)
 *
 *   POST /api/petition-assistant  (inbox suggested-reply chips: mode 'inbox-suggest', see utils/inboxSuggest.ts)
 *        { messages: [{ role: 'mine'|'theirs', text }], account?: { type, name?, category? }, profile?, lang? }
 *        -> { suggestions: string[] }  (up to 3, each <= 220 chars)
 *
 *   POST /api/petition-assistant  (expert mode, used by "Find Expert" on a feed post)
 *        { mode: 'expert_from_post', text: string, media?, profile?: { country?, city? } }
 *        -> { message, category: 'law'|'NGO', subCategory, kind, why, location: { country, city } }
 *
 * Env (see docs/PETITION_ASSISTANT.md):
 *   AI_API_KEY (required), AI_PROVIDER ('anthropic' | 'openai', default 'anthropic'),
 *   AI_MODEL (optional; defaults gpt-4o / claude-haiku-4-5), AI_DAILY_CAP (default 500),
 *   AI_BASE_URL / ANTHROPIC_BASE_URL (optional endpoint override, e.g. for a proxy or local testing),
 *   OPENAI_TRANSCRIBE_KEY (optional), OPENAI_IMAGE_KEY / AI_IMAGE_* (optional, see /api/petition-image).
 *
 * Rate limits are in-memory and best-effort on serverless (see utils/aiRateLimit.ts).
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { aiKey, provider } from "utils/aiProvider"
import { checkRateLimit } from "utils/aiRateLimit"
import { callModel, ChatMessage, jsonCandidates, keyAccepted } from "utils/aiCall"
import { imageAvailable } from "utils/aiImage"
import { handleLiveAssist, isLiveMode } from "utils/liveAssist"
import {
	AssistAction,
	AssistField,
	chatPrompt,
	FIELD_LIMITS,
	fieldPrompt,
	fromPostPrompt,
	expertFromPostPrompt,
	EXPERT_SUBCATEGORIES,
	locationLine,
	languageNote,
} from "utils/petitionAssistantPrompt"
import { handlePostEventAssist, isPostEventMode } from "utils/postEventAssist"
import { handleReplyAssist, isReplyMode } from "utils/replyAssist"
import { handleInboxSuggest, isInboxSuggestMode } from "utils/inboxSuggest"

const MAX_MESSAGES = 20
const MAX_MESSAGE_CHARS = 4000
const MAX_TOTAL_CHARS = 20000
const MAX_FIELD_CHARS = 6000
const MAX_CATEGORIES = 30

// Shared upstream helpers now live in utils/aiCall.ts; re-exported here for existing imports.
export { callAnthropic, callModel, callOpenAI, DEFAULT_ANTHROPIC_MODEL, DEFAULT_OPENAI_MODEL } from "utils/aiCall"

const FIELDS: AssistField[] = ["title", "aim", "body", "target", "message"]
const ACTIONS: AssistAction[] = ["write", "improve", "shorten", "translate_en"]
const CONTEXT_KEYS = ["title", "aim", "body", "target", "category"] as const

type Lang = "en" | "pcm"
type Draft = { title: string; aim?: string; body: string; target: string; category?: string }
type FieldContext = Partial<Record<(typeof CONTEXT_KEYS)[number], string>>

export function whisperAvailable(): boolean {
	return Boolean(process.env.OPENAI_TRANSCRIBE_KEY || (provider() === "openai" && aiKey()))
}

type ChatInput = { ok: true; messages: ChatMessage[]; lang: Lang; categories: string[] | null }
type FieldInput = { ok: true; field: AssistField; action: AssistAction; text: string; context: FieldContext; lang: Lang }
type Invalid = { ok: false; error: string }

function validateCategories(v: unknown): string[] | null | false {
	if (v === undefined || v === null) return null
	if (!Array.isArray(v) || v.length > MAX_CATEGORIES) return false
	const out: string[] = []
	for (const c of v) {
		if (typeof c !== "string" || !c.trim() || c.length > 60) return false
		out.push(c.trim())
	}
	return out.length ? out : null
}

export function validateChat(body: any): ChatInput | Invalid {
	if (!body || typeof body !== "object") return { ok: false, error: "invalid_body" }
	const { messages, lang } = body
	if (!Array.isArray(messages) || messages.length === 0) return { ok: false, error: "messages_required" }
	if (messages.length > MAX_MESSAGES) return { ok: false, error: "too_many_messages" }
	const categories = validateCategories(body.categories)
	if (categories === false) return { ok: false, error: "invalid_categories" }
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
	return { ok: true, messages: clean, lang: lang === "pcm" ? "pcm" : "en", categories }
}

export function validateField(body: any): FieldInput | Invalid {
	if (!body || typeof body !== "object") return { ok: false, error: "invalid_body" }
	const { field, action, text, context, lang } = body
	if (!FIELDS.includes(field)) return { ok: false, error: "invalid_field" }
	if (!ACTIONS.includes(action)) return { ok: false, error: "invalid_action" }
	if (text !== undefined && text !== null && typeof text !== "string") return { ok: false, error: "invalid_text" }
	const t = typeof text === "string" ? text : ""
	if (t.length > MAX_FIELD_CHARS) return { ok: false, error: "text_too_long" }
	if (action !== "write" && !t.trim()) return { ok: false, error: "text_required" }

	const ctx: FieldContext = {}
	if (context !== undefined && context !== null) {
		if (typeof context !== "object" || Array.isArray(context)) return { ok: false, error: "invalid_context" }
		for (const k of CONTEXT_KEYS) {
			const v = (context as any)[k]
			if (v === undefined || v === null) continue
			if (typeof v !== "string") return { ok: false, error: "invalid_context" }
			if (v.length > MAX_FIELD_CHARS) return { ok: false, error: "context_too_long" }
			if (v.trim()) ctx[k] = v.trim()
		}
	}
	if (action === "write" && !t.trim() && !Object.keys(ctx).length) return { ok: false, error: "context_required" }
	return { ok: true, field, action, text: t, context: ctx, lang: lang === "pcm" ? "pcm" : "en" }
}

type FromPostInput = {
	ok: true
	text: string
	categories: string[] | null
	images: number
	videos: number
	lang: Lang
	country: string
	city: string
}

export function validateFromPost(body: any): FromPostInput | Invalid {
	if (!body || typeof body !== "object") return { ok: false, error: "invalid_body" }
	const { text, lang, media } = body
	if (typeof text !== "string" || !text.trim()) return { ok: false, error: "text_required" }
	if (text.length > MAX_FIELD_CHARS) return { ok: false, error: "text_too_long" }
	const categories = validateCategories(body.categories)
	if (categories === false) return { ok: false, error: "invalid_categories" }
	const count = (v: unknown) => (typeof v === "number" && v >= 0 && v < 100 ? Math.floor(v) : 0)
	const place = (v: unknown) => (typeof v === "string" ? v.replace(/[\n\r<>]/g, " ").trim().slice(0, 60) : "")
	return {
		ok: true,
		text: text.trim(),
		categories,
		images: count(media?.images),
		videos: count(media?.videos),
		lang: lang === "pcm" ? "pcm" : "en",
		country: place(body.profile?.country),
		city: place(body.profile?.city),
	}
}

function postMessage(v: FromPostInput, task: string): string {
	const media = [v.images ? `${v.images} photo(s)` : "", v.videos ? `${v.videos} video(s)` : ""].filter(Boolean).join(" and ")
	return `${locationLine(v.country, v.city)}\n\nThe user's post${media ? ` (with ${media} attached)` : ""}:\n<post>\n${v.text}\n</post>\n\n${task}`
}

/** Parse the expert-mode output; category/sub-category are forced into the allowed lists. */
export function parseExpertOutput(text: string) {
	for (const obj of jsonCandidates((text || "").trim())) {
		const message = str(obj.message, 2500)
		if (!message) continue
		const category = obj.category === "NGO" ? "NGO" : "law"
		const sub = str(obj.subCategory, 60).toLowerCase()
		const subCategory = EXPERT_SUBCATEGORIES.includes(sub) ? sub : "human right action"
		const loc = obj.location && typeof obj.location === "object" ? obj.location : {}
		return {
			message,
			category,
			subCategory,
			kind: str(obj.kind, 60),
			why: str(obj.why, 300),
			location: { country: str(loc.country, 60), city: str(loc.city, 60) },
		}
	}
	return null
}

function kindOf(text: string): string {
	for (const obj of jsonCandidates((text || "").trim())) if (typeof obj.kind === "string") return str(obj.kind, 60)
	return ""
}

function str(v: unknown, max: number): string {
	return typeof v === "string" ? v.trim().slice(0, max) : ""
}

function matchCategory(value: string, allowed: string[] | null): string {
	if (!value || !allowed) return ""
	return allowed.find((c) => c.toLowerCase() === value.toLowerCase()) || ""
}

/** Parse the chat-mode output defensively; fall back to treating it as a plain reply. */
export function parseModelOutput(text: string, categories: string[] | null = null): { reply: string; draft?: Draft } {
	const raw = (text || "").trim()
	for (const obj of jsonCandidates(raw)) {
		const reply = str(obj.reply, 6000)
		let draft: Draft | undefined
		const d = obj.draft
		if (d && typeof d === "object") {
			const title = str(d.title, 100)
			const aim = str(d.aim ?? d.goal, 300)
			const body = str(d.body, 8000)
			const target = str(d.target ?? d.addressed_to ?? d.addressedTo, 300)
			const category = matchCategory(str(d.category, 60), categories)
			if (title && body) draft = { title, ...(aim ? { aim } : {}), body, target, ...(category ? { category } : {}) }
		}
		if (reply || draft) return { reply: reply || "Here is a draft you can review.", ...(draft ? { draft } : {}) }
	}
	return { reply: raw.slice(0, 6000) || "Sorry, I could not answer that. Please try again." }
}

function wordLimit(s: string, max: number): string {
	const words = s.split(/(\s+)/)
	let n = 0
	let out = ""
	for (const w of words) {
		if (w.trim()) n++
		if (n > max) break
		out += w
	}
	return out.trim()
}

function charLimit(s: string, max: number): string {
	if (s.length <= max) return s
	const cut = s.slice(0, max)
	const sp = cut.lastIndexOf(" ")
	return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:-]+$/, "")
}

/** Normalise a field suggestion and enforce the field limits. */
export function cleanSuggestion(field: AssistField, s: string): string {
	let out = (s || "").replace(/\r\n/g, "\n").trim()
	// strip wrapping quotes and a leading "Title:"-style label
	out = out.replace(/^(title|aim|target|body|addressed to)\s*:\s*/i, "")
	if (/^["'“‘][\s\S]*["'”’]$/.test(out) && out.length > 1) out = out.slice(1, -1).trim()
	if (field !== "body" && field !== "message") out = out.replace(/\s*\n+\s*/g, " ")
	if (field === "title") {
		out = out.replace(/\.$/, "")
		const letters = out.replace(/[^A-Za-z]/g, "")
		if (letters.length >= 4 && letters === letters.toUpperCase()) {
			out = out.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (_m, a, b) => a + b.toUpperCase())
		}
	}
	if (field === "body") out = wordLimit(out.replace(/\n{3,}/g, "\n\n"), 420)
	if (field === "message") out = wordLimit(out.replace(/\n{3,}/g, "\n\n"), 230)
	return charLimit(out, FIELD_LIMITS[field])
}

/** Parse the field-mode output defensively. */
export function parseSuggestion(field: AssistField, text: string): string {
	const raw = (text || "").trim()
	for (const obj of jsonCandidates(raw)) {
		const v = obj.suggestion ?? obj.text ?? obj.value ?? obj.result ?? obj[field]
		if (typeof v === "string" && v.trim()) return cleanSuggestion(field, v)
	}
	// Not JSON: accept plain text unless it looks like a broken JSON object.
	if (raw && !raw.startsWith("{")) return cleanSuggestion(field, raw.replace(/```(?:\w+)?/g, ""))
	return ""
}

function fieldUserMessage(v: FieldInput): string {
	const lines: string[] = []
	const ctx = v.context
	const label: Record<string, string> = { title: "Title", aim: "Aim", target: "Addressed to (target)", body: "Body", message: "Message to expert", category: "Category" }
	const others = CONTEXT_KEYS.filter((k) => k !== v.field && ctx[k])
	lines.push("Petition form context (other fields, written by the user):")
	if (others.length) others.forEach((k) => lines.push(`${label[k]}:\n<${k}>\n${ctx[k]}\n</${k}>`))
	else lines.push("(none)")
	lines.push("")
	lines.push(`Current text of the ${v.field.toUpperCase()} field:`)
	lines.push(v.text.trim() ? `<current>\n${v.text.trim()}\n</current>` : "(empty)")
	lines.push("")
	lines.push(`Task: ${v.action}. Reply with {"suggestion": "..."} only.`)
	return lines.join("\n")
}

function upstreamFailure(res: NextApiResponse, err: any) {
	// Never log request content or keys; only the error class.
	console.error("petition-assistant upstream error:", err?.name === "AbortError" ? "timeout" : err?.message || "unknown")
	const m = /^upstream_\d+(:\w+)?$/.exec(String(err?.message || ""))
	return res.status(502).json({ error: "assistant_error", code: m ? m[0] : err?.name === "AbortError" ? "timeout" : "unknown" })
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	res.setHeader("Cache-Control", "no-store")
	const key = aiKey()

	if (req.method === "GET") {
		const enabled = Boolean(key) && (await keyAccepted(key as string))
		const image = await imageAvailable(enabled)
		return res.status(200).json({ enabled, whisper: enabled && whisperAvailable(), image })
	}
	if (req.method !== "POST") {
		res.setHeader("Allow", "GET, POST")
		return res.status(405).json({ error: "method_not_allowed" })
	}
	if (!key) return res.status(503).json({ error: "assistant_unavailable" })
	if (!(await keyAccepted(key))) return res.status(503).json({ error: "assistant_unavailable" })
	// Make a Post / Create Event writing help (modes "post" and "event"): utils/postEventAssist.ts
	if (isPostEventMode(req.body)) return handlePostEventAssist(req, res, key)
	// Feed comments/replies and inbox messages (modes "comment" and "message"): utils/replyAssist.ts
	if (isReplyMode(req.body)) return handleReplyAssist(req, res, key)
	// Inbox suggested-reply chips (mode "inbox-suggest"): utils/inboxSuggest.ts
	if (isInboxSuggestMode(req.body)) return handleInboxSuggest(req, res, key)

	// ---- Go Live modes (live_title, live_comment): own module utils/liveAssist.ts; same key check, rate limit and cap.
	if (isLiveMode(req.body)) return handleLiveAssist(req, res, key, upstreamFailure)
	// ---- end Go Live modes

	const isField = req.body && typeof req.body === "object" && req.body.mode === "field"
	const isFromPost = req.body && typeof req.body === "object" && req.body.mode === "from_post"
	const isExpert = req.body && typeof req.body === "object" && req.body.mode === "expert_from_post"
	if (req.body && typeof req.body === "object" && req.body.mode !== undefined && !["field", "chat", "from_post", "expert_from_post"].includes(req.body.mode)) {
		return res.status(400).json({ error: "invalid_mode" })
	}

	if (isField) {
		const v = validateField(req.body)
		if (v.ok === false) return res.status(400).json({ error: v.error })
		const rl = checkRateLimit(req, "assistant")
		if (rl.ok === false) {
			res.setHeader("Retry-After", String(rl.retryAfter))
			return res.status(429).json({ error: rl.reason })
		}
		const system = `${fieldPrompt(v.field, v.action)}\n\n${
			v.lang === "pcm"
				? "The user may write in Nigerian Pidgin (lang = 'pcm'). Write the suggestion in clear English."
				: "Write the suggestion in clear English."
		}`
		try {
			const text = await callModel(system, [{ role: "user", content: fieldUserMessage(v) }], key, {
				maxTokens: v.field === "body" ? 1200 : v.field === "message" ? 700 : 300,
				temperature: 0.3,
			})
			const suggestion = parseSuggestion(v.field, text)
			if (!suggestion) return res.status(502).json({ error: "assistant_error", code: "empty_suggestion" })
			return res.status(200).json({ suggestion })
		} catch (err: any) {
			return upstreamFailure(res, err)
		}
	}

	if (isFromPost) {
		const v = validateFromPost(req.body)
		if (v.ok === false) return res.status(400).json({ error: v.error })
		const rl = checkRateLimit(req, "assistant")
		if (rl.ok === false) {
			res.setHeader("Retry-After", String(rl.retryAfter))
			return res.status(429).json({ error: rl.reason })
		}
		try {
			const text = await callModel(
				`${fromPostPrompt(v.categories)}\n\n${languageNote(v.lang)}`,
				[{ role: "user", content: postMessage(v, "Write the full petition draft now.") }],
				key,
				{ maxTokens: 2000, temperature: 0.4 }
			)
			const out = parseModelOutput(text, v.categories)
			if (!out.draft) return res.status(502).json({ error: "assistant_error", code: "no_draft" })
			return res.status(200).json({ ...out, kind: kindOf(text) })
		} catch (err: any) {
			return upstreamFailure(res, err)
		}
	}

	if (isExpert) {
		const v = validateFromPost(req.body)
		if (v.ok === false) return res.status(400).json({ error: v.error })
		const rl = checkRateLimit(req, "assistant")
		if (rl.ok === false) {
			res.setHeader("Retry-After", String(rl.retryAfter))
			return res.status(429).json({ error: rl.reason })
		}
		try {
			const text = await callModel(
				expertFromPostPrompt(),
				[{ role: "user", content: postMessage(v, "Prepare the expert request now.") }],
				key,
				{ maxTokens: 1200, temperature: 0.3 }
			)
			const out = parseExpertOutput(text)
			if (!out) return res.status(502).json({ error: "assistant_error", code: "no_message" })
			return res.status(200).json(out)
		} catch (err: any) {
			return upstreamFailure(res, err)
		}
	}

	const v = validateChat(req.body)
	if (v.ok === false) return res.status(400).json({ error: v.error })

	const rl = checkRateLimit(req, "assistant")
	if (rl.ok === false) {
		res.setHeader("Retry-After", String(rl.retryAfter))
		return res.status(429).json({ error: rl.reason })
	}

	const system = `${chatPrompt(v.categories)}\n\n${languageNote(v.lang)}`
	try {
		const text = await callModel(system, v.messages, key)
		return res.status(200).json(parseModelOutput(text, v.categories))
	} catch (err: any) {
		return upstreamFailure(res, err)
	}
}
