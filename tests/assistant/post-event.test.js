/**
 * Unit tests for the Make a Post / Create Event AI help (modes "post" and "event" of /api/petition-assistant)
 * and the compact comment / inbox message help (modes "comment" and "message").
 * No network: fetch is mocked for the AI provider. Run from the repo root with Node 18+:
 *
 *   node tests/assistant/post-event.test.js
 *
 * TypeScript sources are transpiled on the fly with the repo's own `typescript` package (no extra dependency).
 */
const path = require("path")
const fs = require("fs")
const Module = require("module")
const test = require("node:test")
const assert = require("node:assert/strict")

const ROOT = path.resolve(__dirname, "../..")
const SRC = path.join(ROOT, "src")
const ts = require(path.join(ROOT, "node_modules/typescript"))

require.extensions[".tsx"] = require.extensions[".ts"] = (m, file) => {
	const out = ts.transpileModule(fs.readFileSync(file, "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
		fileName: file,
	}).outputText
	m._compile(out, file)
}
const origResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, ...rest) {
	if (/^(utils|components|pages)\//.test(request)) request = path.join(SRC, request)
	return origResolve.call(this, request, parent, ...rest)
}

process.env.AI_API_KEY = "test-key-not-real"
process.env.AI_PROVIDER = "anthropic"
process.env.ANTHROPIC_BASE_URL = "http://fake-ai.invalid"
delete process.env.OPENAI_IMAGE_KEY
delete process.env.OPENAI_API_KEY

const pe = require(path.join(SRC, "utils/postEventAssist.ts"))
const ra = require(path.join(SRC, "utils/replyAssist.ts"))
const route = require(path.join(SRC, "pages/api/petition-assistant.ts"))
const handler = route.default

// ---- fake AI provider ----------------------------------------------------------------------------
let calls = []
let nextReply = { suggestion: "ok" }
global.fetch = async (url, init = {}) => {
	const u = String(url)
	if (u.endsWith("/v1/models")) return new Response(JSON.stringify({ data: [] }), { status: 200 })
	if (u.endsWith("/v1/messages")) {
		const body = JSON.parse(init.body)
		calls.push(body)
		const text = typeof nextReply === "string" ? nextReply : JSON.stringify(nextReply)
		return new Response(JSON.stringify({ content: [{ type: "text", text }] }), { status: 200 })
	}
	throw new Error("unexpected fetch " + u)
}

let ipCounter = 0
function call(body, { method = "POST", ip } = {}) {
	return new Promise((resolve) => {
		const headers = {}
		const res = {
			statusCode: 200,
			setHeader: (k, v) => (headers[k.toLowerCase()] = v),
			status(c) {
				this.statusCode = c
				return this
			},
			json(obj) {
				resolve({ status: this.statusCode, body: obj, headers })
				return this
			},
		}
		const req = { method, body, headers: { "x-forwarded-for": ip || `10.0.0.${++ipCounter}` }, socket: {} }
		handler(req, res)
	})
}

const compact = require(path.join(SRC, "components/petition-assistant/CompactAssist.tsx"))

// ---- validation ----------------------------------------------------------------------------------
test("validatePostEvent: post mode", () => {
	assert.equal(pe.isPostEventMode({ mode: "post" }), true)
	assert.equal(pe.isPostEventMode({ mode: "field" }), false)
	const v = pe.validatePostEvent({ mode: "post", action: "improve", text: " Police collected 5k at Rumuokoro ", context: { category: "Criminal Justice" }, profile: { country: "Nigeria", city: "Port Harcourt\n<x>" } })
	assert.equal(v.ok, true)
	assert.equal(v.field, "post")
	assert.deepEqual(v.context, { category: "Criminal Justice" })
	assert.equal(v.city, "Port Harcourt  x")
	assert.equal(pe.validatePostEvent({ mode: "post", action: "write", text: "" }).error, "text_required")
	assert.equal(pe.validatePostEvent({ mode: "post", action: "improve", text: "  " }).error, "text_required")
	assert.equal(pe.validatePostEvent({ mode: "post", action: "delete", text: "x" }).error, "invalid_action")
	assert.equal(pe.validatePostEvent({ mode: "post", field: "title", action: "improve", text: "x" }).error, "invalid_field")
	assert.equal(pe.validatePostEvent({ mode: "post", action: "improve", text: "x".repeat(6001) }).error, "text_too_long")
	assert.equal(pe.validatePostEvent({ mode: "post", action: "improve", text: "x", context: "nope" }).error, "invalid_context")
	assert.equal(pe.validatePostEvent({ mode: "post", action: "improve", text: "x", context: { category: 5 } }).error, "invalid_context")
	// keys that do not belong to the mode are dropped
	assert.deepEqual(pe.validatePostEvent({ mode: "post", action: "improve", text: "x", context: { aim: "y" } }).context, {})
})

test("validatePostEvent: event mode", () => {
	assert.equal(pe.validatePostEvent({ mode: "event", action: "write", text: "" }).error, "invalid_field")
	assert.equal(pe.validatePostEvent({ mode: "event", field: "body", action: "write", text: "x" }).error, "invalid_field")
	assert.equal(pe.validatePostEvent({ mode: "event", field: "title", action: "write", text: "" }).error, "context_required")
	const v = pe.validatePostEvent({
		mode: "event",
		field: "title",
		action: "write",
		text: "",
		context: { title: "ignored (own field)", description: "Town hall on the Eleme road", type: "offline", startDate: "2027-01-09", time: "10:00" },
	})
	assert.equal(v.ok, true)
	assert.deepEqual(Object.keys(v.context).sort(), ["description", "startDate", "time", "type"])
	assert.equal(pe.validatePostEvent({ mode: "event", field: "description", action: "write", context: { type: "x".repeat(61) } }).error, "context_too_long")
})

// ---- prompts -------------------------------------------------------------------------------------
test("prompts ask for inference and context, never invented incident facts", () => {
	const post = pe.postEventPrompt("post", "post", "improve", "en")
	assert.match(post, /Make a Post/)
	assert.match(post, /rights or laws involved/)
	assert.match(post, /office or body responsible/)
	assert.match(post, /clear ask/)
	assert.match(post, /Do not just restate/)
	assert.match(post, /NEVER invent facts about this specific incident/)
	assert.match(post, /\{"suggestion": string\}/)
	const ev = pe.postEventPrompt("event", "description", "write", "pcm")
	assert.match(ev, /creating an event/)
	assert.match(ev, /Never invent a venue, speakers/)
	assert.match(ev, /notify the police/)
	assert.match(ev, /Nigerian Pidgin/)
	assert.match(pe.postEventPrompt("event", "title", "shorten", "en"), /at most 100 characters/)
})

test("user message carries location, context and current text", () => {
	const v = pe.validatePostEvent({ mode: "post", action: "improve", text: "No light for 3 weeks", context: { category: "Social Policy" }, profile: { country: "Nigeria", city: "Benin City" } })
	const m = pe.postEventUserMessage(v)
	assert.match(m, /profile location: Benin City, Nigeria/)
	assert.match(m, /Category:\n<category>\nSocial Policy/)
	assert.match(m, /<current>\nNo light for 3 weeks\n<\/current>/)
	assert.match(m, /Task: improve/)
	const e = pe.postEventUserMessage(pe.validatePostEvent({ mode: "event", field: "description", action: "write", context: { title: "Know your rights clinic" } }))
	assert.match(e, /location is not known/)
	assert.match(e, /Event title:\n<title>\nKnow your rights clinic/)
	assert.match(e, /DESCRIPTION field:\n\(empty\)/)
})

test("parse and clean suggestions", () => {
	assert.equal(pe.parsePostEventSuggestion("title", '{"suggestion":"TOWN HALL ON ELEME ROAD REPAIRS."}'), "Town Hall On Eleme Road Repairs")
	assert.equal(pe.parsePostEventSuggestion("title", "Title: Line one\nline two"), "Line one line two")
	assert.equal(pe.parsePostEventSuggestion("post", '```json\n{"suggestion":"A\\n\\n\\n\\nB"}\n```'), "A\n\nB")
	assert.equal(pe.parsePostEventSuggestion("post", "{broken"), "")
	assert.ok(pe.parsePostEventSuggestion("title", JSON.stringify({ suggestion: "word ".repeat(60) })).length <= 100)
	assert.ok(pe.parsePostEventSuggestion("description", JSON.stringify({ suggestion: "word ".repeat(1000) })).length <= 3000)
})

// ---- route ---------------------------------------------------------------------------------------
test("POST mode=post returns a suggestion and uses the post prompt", async () => {
	calls = []
	nextReply = { suggestion: "On the Rumuokoro road, officers are alleged to collect money...\n\nWe ask the Commissioner of Police, Rivers State Command [to confirm], to investigate." }
	const r = await call({ mode: "post", action: "improve", text: "police dey collect 5k for checkpoint", lang: "pcm", context: { category: "Criminal Justice" }, profile: { country: "Nigeria", city: "Port Harcourt" } })
	assert.equal(r.status, 200)
	assert.match(r.body.suggestion, /Commissioner of Police/)
	assert.equal(calls.length, 1)
	assert.match(calls[0].system, /Make a Post/)
	assert.match(calls[0].system, /Nigerian Pidgin/)
	assert.match(calls[0].messages[0].content, /Port Harcourt, Nigeria/)
	assert.equal(calls[0].max_tokens, 1000)
})

test("POST mode=event title and description", async () => {
	calls = []
	nextReply = { suggestion: "Eleme Road Town Hall: Residents' Demands to the Ministry of Works" }
	const r = await call({ mode: "event", field: "title", action: "write", text: "", context: { description: "We go meet about the bad road", type: "offline" } })
	assert.equal(r.status, 200)
	assert.match(r.body.suggestion, /Town Hall/)
	assert.match(calls[0].system, /event TITLE/)
	assert.equal(calls[0].max_tokens, 300)
	nextReply = "plain text answer, not JSON"
	const d = await call({ mode: "event", field: "description", action: "improve", text: "meeting about road" })
	assert.equal(d.status, 200)
	assert.equal(d.body.suggestion, "plain text answer, not JSON")
})

test("validation errors and empty answers", async () => {
	assert.deepEqual((await call({ mode: "event", field: "aim", action: "write", text: "x" })).body, { error: "invalid_field" })
	assert.equal((await call({ mode: "post", action: "write", text: "" })).status, 400)
	nextReply = '{"suggestion": ""}'
	const r = await call({ mode: "post", action: "improve", text: "x" })
	assert.equal(r.status, 502)
	assert.deepEqual(r.body, { error: "assistant_error", code: "empty_suggestion" })
})

test("same rate limit scope as the petition helpers (20 per IP per 10 min)", async () => {
	nextReply = { suggestion: "ok" }
	const ip = "10.9.9.9"
	for (let i = 0; i < 20; i++) assert.equal((await call({ mode: "post", action: "improve", text: "x" }, { ip })).status, 200)
	const r = await call({ mode: "event", field: "title", action: "improve", text: "x" }, { ip })
	assert.equal(r.status, 429)
	assert.equal(r.body.error, "rate_limited")
	assert.ok(r.headers["retry-after"])
	// the petition field mode shares the same bucket
	assert.equal((await call({ mode: "field", field: "title", action: "improve", text: "x" }, { ip })).status, 429)
})

test("petition modes unchanged", async () => {
	calls = []
	nextReply = { suggestion: "Fix The Road" }
	const r = await call({ mode: "field", field: "title", action: "improve", text: "fix the road" })
	assert.equal(r.status, 200)
	assert.equal(r.body.suggestion, "Fix The Road")
	assert.match(calls[0].system, /ONE field of a petition form/)
	assert.deepEqual((await call({ mode: "nonsense" })).body, { error: "invalid_mode" })
	assert.deepEqual((await call({ mode: "field", field: "post", action: "improve", text: "x" })).body, { error: "invalid_field" })
})

test("no key: post/event modes are unavailable like the others", async () => {
	const saved = process.env.AI_API_KEY
	delete process.env.AI_API_KEY
	try {
		const r = await call({ mode: "post", action: "improve", text: "x" })
		assert.equal(r.status, 503)
		assert.deepEqual(r.body, { error: "assistant_unavailable" })
		const g = await call(undefined, { method: "GET" })
		assert.equal(g.body.enabled, false)
	} finally {
		process.env.AI_API_KEY = saved
	}
})

// ---- comments and inbox messages ---------------------------------------------------------------
test("validateReply: comment and message modes", () => {
	assert.equal(ra.isReplyMode({ mode: "comment" }), true)
	assert.equal(ra.isReplyMode({ mode: "message" }), true)
	assert.equal(ra.isReplyMode({ mode: "post" }), false)
	assert.equal(ra.validateReply({ mode: "comment", action: "suggest" }).error, "context_required")
	assert.equal(ra.validateReply({ mode: "comment", action: "improve", text: " " }).error, "text_required")
	assert.equal(ra.validateReply({ mode: "comment", action: "write", text: "x" }).error, "invalid_action")
	assert.equal(ra.validateReply({ mode: "comment", action: "suggest", context: { post: "x".repeat(1501) } }).error, "context_too_long")
	assert.equal(ra.validateReply({ mode: "comment", action: "suggest", context: { post: 5 } }).error, "invalid_context")
	const c = ra.validateReply({ mode: "comment", action: "suggest", context: { post: "Road is bad", postType: "Petition", replyTo: "Same here" } })
	assert.equal(c.ok, true)
	assert.equal(c.postType, "petition")
	assert.equal(ra.validateReply({ mode: "comment", action: "suggest", context: { post: "x", postType: "weird" } }).postType, "")
	assert.equal(ra.validateReply({ mode: "message", action: "suggest", context: { messages: [] } }).error, "context_required")
	assert.equal(ra.validateReply({ mode: "message", action: "suggest", context: { messages: new Array(7).fill({ me: false, text: "hi" }) } }).error, "invalid_context")
	assert.equal(ra.validateReply({ mode: "message", action: "suggest", context: { messages: [{ me: false, text: "x".repeat(801) }] } }).error, "context_too_long")
	assert.equal(ra.validateReply({ mode: "message", action: "suggest", context: { messages: [{ me: false }] } }).error, "invalid_context")
	const m = ra.validateReply({ mode: "message", action: "improve", text: "i need help", context: { messages: [{ me: "yes", text: "a" }, { me: true, text: "b" }] } })
	assert.deepEqual(m.messages, [{ me: false, text: "a" }, { me: true, text: "b" }])
})

test("reply prompts and user messages", () => {
	const p = ra.replyPrompt("comment", "suggest", "en")
	assert.match(p, /public COMMENT/)
	assert.match(p, /Works out what the post needs/)
	assert.match(p, /at most 60 words/)
	assert.match(p, /NEVER invent facts/)
	const mp = ra.replyPrompt("message", "improve", "pcm")
	assert.match(mp, /private MESSAGE/)
	assert.match(mp, /Never adds phone numbers/)
	assert.match(mp, /Do not just restate/)
	const u = ra.replyUserMessage(ra.validateReply({ mode: "comment", action: "suggest", context: { post: "No light", postType: "post", replyTo: "Call NEPA" }, profile: { country: "Nigeria", city: "Abuja" } }))
	assert.match(u, /Abuja, Nigeria/)
	assert.match(u, /<post>\nNo light\n<\/post>/)
	assert.match(u, /<comment>\nCall NEPA\n<\/comment>/)
	assert.match(u, /draft:\n\(empty\)/)
	const mu = ra.replyUserMessage(ra.validateReply({ mode: "message", action: "suggest", context: { messages: [{ me: true, text: "Hello" }, { me: false, text: "Where did it happen?" }] } }))
	assert.match(mu, /USER: <msg>Hello<\/msg>\nOTHER PERSON: <msg>Where did it happen\?<\/msg>/)
})

test("parseReplySuggestion", () => {
	assert.equal(ra.parseReplySuggestion("comment", JSON.stringify({ suggestion: "Line one\nline two" })), "Line one line two")
	assert.equal(ra.parseReplySuggestion("message", JSON.stringify({ suggestion: "A\n\n\n\nB" })), "A\n\nB")
	assert.equal(ra.parseReplySuggestion("comment", '"Quoted"'), "Quoted")
	assert.ok(ra.parseReplySuggestion("comment", JSON.stringify({ suggestion: "word ".repeat(300) })).length <= 600)
	assert.equal(ra.parseReplySuggestion("message", "{bad"), "")
})

test("client helpers send only what is needed", () => {
	assert.equal(compact.plainText("<p>Hello&nbsp;<b>world</b></p>", "", null, "**Fix** the road"), "Hello world\nFix the road")
	assert.ok(compact.plainText("x".repeat(5000)).length <= 1500)
	const lines = compact.lastLines(
		[
			{ from: "me1", text: "1" },
			{ from: "o", text: "2", file: "data:image/png;base64,AAA" },
			{ from: "o", file: "f.png" },
			{ from: "me1", text: "3" },
			{ from: "o", text: "4" },
			{ from: "o", text: "5" },
			{ from: "me1", text: "6" },
			{ from: "o", text: "7", _id: "x", to: "me1" },
		],
		"me1",
	)
	assert.equal(lines.length, 6)
	assert.deepEqual(lines[0], { me: false, text: "2" })
	assert.deepEqual(lines[5], { me: false, text: "7" })
	assert.deepEqual(Object.keys(lines[5]).sort(), ["me", "text"])
	assert.deepEqual(compact.lastLines(undefined, "x"), [])
})

test("route: comment and message modes", async () => {
	calls = []
	nextReply = { suggestion: "I am sorry this happened. Report it to the PCRRU and keep the receipts." }
	const r = await call({ mode: "comment", action: "suggest", context: { post: "Police collected 5k from me at a checkpoint", postType: "post" } })
	assert.equal(r.status, 200)
	assert.match(r.body.suggestion, /PCRRU/)
	assert.match(calls[0].system, /public COMMENT/)
	assert.equal(calls[0].max_tokens, 300)
	nextReply = { suggestion: "Good afternoon. It happened at [add detail: place]. Can you help me file a complaint?" }
	const m = await call({ mode: "message", action: "suggest", context: { messages: [{ me: false, text: "Where did it happen?" }] } })
	assert.equal(m.status, 200)
	assert.match(calls[1].system, /private MESSAGE/)
	assert.match(calls[1].messages[0].content, /OTHER PERSON: <msg>Where did it happen\?<\/msg>/)
	assert.equal(calls[1].max_tokens, 600)
	assert.deepEqual((await call({ mode: "message", action: "suggest", context: {} })).body, { error: "context_required" })
})
