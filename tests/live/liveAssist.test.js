/**
 * Unit tests for the Go Live AI modes of /api/petition-assistant (utils/liveAssist.ts): "live_title"
 * (studio "Suggest a title") and "live_comment" (live chat "suggest / improve my comment").
 * No network: fetch is mocked for the AI provider. Run from the repo root with Node 18+:
 *
 *   node tests/live/liveAssist.test.js
 */
const path = require("path")
const fs = require("fs")
const Module = require("module")
const test = require("node:test")
const assert = require("node:assert/strict")

const ROOT = path.resolve(__dirname, "../..")
const SRC = path.join(ROOT, "src")
const ts = require(path.join(ROOT, "node_modules/typescript"))
require.extensions[".ts"] = (m, file) => {
	const out = ts.transpileModule(fs.readFileSync(file, "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
		fileName: file,
	}).outputText
	m._compile(out, file)
}
const origResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, ...rest) {
	if (/^(utils|components|pages)\//.test(request)) request = path.join(SRC, request)
	return origResolve.call(this, request, parent, ...rest)
}

process.env.AI_API_KEY = "sk-ant-test-only"
process.env.AI_PROVIDER = "anthropic"
process.env.ANTHROPIC_BASE_URL = "https://ai.test"
const route = require(path.join(SRC, "pages/api/petition-assistant.ts"))
const la = require(path.join(SRC, "utils/liveAssist.ts"))

let calls = []
let reply = ""
global.fetch = async (url, init = {}) => {
	const u = new URL(url)
	assert.equal(u.hostname, "ai.test", "only the (mocked) AI provider is called")
	if (u.pathname === "/v1/models") return new Response("{}", { status: 200 })
	if (u.pathname === "/v1/messages") {
		calls.push(JSON.parse(init.body))
		if (reply instanceof Error) throw reply
		if (typeof reply === "number") return new Response(JSON.stringify({ error: { type: "overloaded_error" } }), { status: reply })
		return new Response(JSON.stringify({ content: [{ type: "text", text: reply }] }), { status: 200 })
	}
	throw new Error("unexpected fetch " + url)
}

let ipN = 0
function req(body, ip) {
	return { method: "POST", body, query: {}, headers: { "x-forwarded-for": ip || `10.9.${Math.floor(ipN / 200)}.${ipN++ % 200}` }, socket: {} }
}
function res() {
	const r = { statusCode: 200, headers: {}, body: undefined }
	r.setHeader = (k, v) => ((r.headers[k.toLowerCase()] = v), r)
	r.status = (c) => ((r.statusCode = c), r)
	r.json = (v) => ((r.body = v), r)
	return r
}
async function call(body, ip) {
	const r = res()
	await route.default(req(body, ip), r)
	return r
}
test.beforeEach(() => {
	calls = []
	reply = JSON.stringify({ suggestions: ["Live: Flooded road in Ward 5", "Happening now: our road is under water. What you can do", "Q&A: Ward 5 road flooding", "Ward 5 road flooding update"] })
})

test("live_title: validation (text or petition needed, sizes, types)", () => {
	assert.deepEqual(la.validateLiveTitle({ mode: "live_title" }), { ok: false, error: "context_required" })
	assert.deepEqual(la.validateLiveTitle({ text: "   ", petition: "" }), { ok: false, error: "context_required" })
	assert.deepEqual(la.validateLiveTitle({ text: 5 }), { ok: false, error: "invalid_text" })
	assert.deepEqual(la.validateLiveTitle({ petition: {} }), { ok: false, error: "invalid_petition" })
	assert.deepEqual(la.validateLiveTitle({ text: "x".repeat(6001) }), { ok: false, error: "text_too_long" })
	assert.deepEqual(la.validateLiveTitle({ petition: "x".repeat(301) }), { ok: false, error: "context_too_long" })
	assert.deepEqual(la.validateLiveTitle({ text: " road flood ", lang: "pcm" }), { ok: true, text: "road flood", petition: "", lang: "pcm" })
	assert.equal(la.validateLiveTitle({ petition: "https://peoplespower.live/campaigns/fix-ward-5-road" }).ok, true)
})

test("live_title: petition link -> words from its slug", () => {
	assert.equal(la.petitionWords("https://peoplespower.live/campaigns/fix-ward-5-road"), "fix ward 5 road")
	assert.equal(la.petitionWords("https://peoplespower.live/campaigns/stop-the-flooding?ref=x#top"), "stop the flooding")
	assert.equal(la.petitionWords("campaigns/Light%20for%20Obio_Akpor"), "Light for Obio Akpor")
	assert.equal(la.petitionWords("https://peoplespower.live/campaigns/<script>alert(1)</script>"), "script")
	assert.equal(la.petitionWords("https://peoplespower.live/campaigns/64f0c0ffee0000000000abcd"), "")
})

test("live_title: parser keeps up to 4 distinct, cleaned titles <= 100 characters", () => {
	assert.deepEqual(la.parseLiveTitles(JSON.stringify({ suggestions: ["\"LIVE: ROAD FLOODING IN WARD 5.\"", "#Flooding now 🌊 in Ward 5", "Live: road flooding in ward 5", "Q&A", "x".repeat(150), "Fifth one", "Sixth"] })), [
		"Live: Road Flooding In Ward 5",
		"Flooding now in Ward 5",
		"Q&A",
		"x".repeat(100),
	])
	assert.deepEqual(la.parseLiveTitles("1. First idea\n2) Second idea\n- Third idea"), ["First idea", "Second idea", "Third idea"])
	assert.deepEqual(la.parseLiveTitles('{"suggestion": "Only one"}'), ["Only one"])
	assert.deepEqual(la.parseLiveTitles('{"broken": '), [])
	assert.deepEqual(la.parseLiveTitles(""), [])
	for (const t of la.parseLiveTitles(JSON.stringify({ suggestions: ["a ".repeat(80)] }))) assert.ok(t.length <= la.LIVE_TITLE_MAX)
})

test("live_title route: same key check and rate limit as the other modes; prompt infers purpose, no invented facts", async () => {
	const r = await call({ mode: "live_title", text: "our road don flood for ward 5", petition: "https://peoplespower.live/campaigns/fix-ward-5-road" })
	assert.equal(r.statusCode, 200, JSON.stringify(r.body))
	assert.equal(r.body.suggestions.length, 4)
	assert.ok(r.body.suggestions.every((s) => typeof s === "string" && s.length <= 100))
	assert.equal(calls.length, 1)
	const sent = calls[0]
	assert.match(sent.system, /LIVE video stream/)
	assert.match(sent.system, /First work out what the stream is really for/)
	assert.match(sent.system, /Never invent places, dates, numbers, names/)
	assert.match(sent.system, /at most 100 characters/)
	assert.match(sent.messages[0].content, /<draft>\nour road don flood for ward 5\n<\/draft>/)
	assert.match(sent.messages[0].content, /<petition>fix ward 5 road<\/petition>/)
	assert.equal(r.headers["cache-control"], "no-store")
	// Bad input -> 400 without an AI call.
	calls = []
	assert.deepEqual((await call({ mode: "live_title" })).body, { error: "context_required" })
	assert.equal(calls.length, 0)
	// Empty / failed model answers.
	reply = '{"suggestions": []}'
	let bad = await call({ mode: "live_title", text: "x road" })
	assert.equal(bad.statusCode, 502)
	assert.deepEqual(bad.body, { error: "assistant_error", code: "empty_suggestion" })
	reply = 529
	bad = await call({ mode: "live_title", text: "x road" })
	assert.equal(bad.statusCode, 502)
	assert.equal(bad.body.code, "upstream_529:overloaded_error")
	// Rate limit: shared "assistant" scope (20 per IP per 10 minutes).
	reply = JSON.stringify({ suggestions: ["One title"] })
	const ip = "10.250.0.1"
	let last
	for (let i = 0; i < 21; i++) last = await call({ mode: "live_title", text: "road" }, ip)
	assert.equal(last.statusCode, 429)
	assert.equal(last.body.error, "rate_limited")
	// The field mode shares the same counter.
	assert.equal((await call({ mode: "field", field: "title", action: "write", text: "road" }, ip)).statusCode, 429)
})

test("live_title route: no AI key -> 503 assistant_unavailable (button hidden by GET enabled:false)", async () => {
	const keep = process.env.AI_API_KEY
	delete process.env.AI_API_KEY
	try {
		const r = await call({ mode: "live_title", text: "road" })
		assert.equal(r.statusCode, 503)
		assert.deepEqual(r.body, { error: "assistant_unavailable" })
		const g = res()
		await route.default({ method: "GET", headers: {}, socket: {} }, g)
		assert.equal(g.body.enabled, false)
	} finally {
		process.env.AI_API_KEY = keep
	}
	assert.deepEqual((await call({ mode: "nope" })).body, { error: "invalid_mode" })
	const keep2 = process.env.AI_API_KEY
	delete process.env.AI_API_KEY
	try {
		assert.equal((await call({ mode: "live_comment", action: "suggest", title: "x" })).statusCode, 503)
	} finally {
		process.env.AI_API_KEY = keep2
	}
})

test("live_comment: validation (action, sizes, improve needs text, suggest needs some context)", () => {
	assert.deepEqual(la.validateLiveComment({ action: "write" }), { ok: false, error: "invalid_action" })
	assert.deepEqual(la.validateLiveComment({ action: "improve", title: "Town hall" }), { ok: false, error: "text_required" })
	assert.deepEqual(la.validateLiveComment({ action: "suggest" }), { ok: false, error: "context_required" })
	assert.deepEqual(la.validateLiveComment({ action: "suggest", text: 3 }), { ok: false, error: "invalid_text" })
	assert.deepEqual(la.validateLiveComment({ action: "improve", text: "x".repeat(1001) }), { ok: false, error: "text_too_long" })
	assert.deepEqual(la.validateLiveComment({ action: "suggest", title: "t".repeat(201) }), { ok: false, error: "context_too_long" })
	assert.deepEqual(la.validateLiveComment({ action: "suggest", replyTo: "r".repeat(501) }), { ok: false, error: "context_too_long" })
	assert.deepEqual(la.validateLiveComment({ action: "suggest", title: " Town hall " }), { ok: true, action: "suggest", text: "", title: "Town hall", replyTo: "", lang: "en" })
})

test("live_comment: parser keeps one cleaned comment within the 500-character limit (emoji counted as one)", () => {
	assert.equal(la.parseLiveComment(JSON.stringify({ suggestion: '"Comment: Thank you for #organising this ✊"' })), "Thank you for organising this ✊")
	assert.equal(la.parseLiveComment("Where can we sign\nthe petition?"), "Where can we sign the petition?")
	assert.equal(la.parseLiveComment('{"broken": '), "")
	const long = la.parseLiveComment(JSON.stringify({ suggestion: "word ".repeat(200) + "✊".repeat(10) }))
	assert.ok(Array.from(long).length <= 500, String(Array.from(long).length))
	assert.equal(Array.from(la.parseLiveComment(JSON.stringify({ suggestion: "😀".repeat(600) }))).length, 500)
	assert.equal(la.LIVE_COMMENT_MAX, require(path.join(SRC, "utils/live/chatShared.ts")).COMMENT_MAX)
})

test("live_comment route: suggest / improve with the stream title as context; shared rate limit", async () => {
	reply = JSON.stringify({ suggestion: "Thank you for streaming this. Where can residents sign the petition?" })
	let r = await call({ mode: "live_comment", action: "suggest", title: "Road protest in Ward 5", replyTo: "Which junction is this?" })
	assert.equal(r.statusCode, 200, JSON.stringify(r.body))
	assert.deepEqual(r.body, { suggestion: "Thank you for streaming this. Where can residents sign the petition?" })
	const sent = calls[calls.length - 1]
	assert.match(sent.system, /live chat of a LIVE video stream/)
	assert.match(sent.system, /SUGGEST one comment/)
	assert.match(sent.system, /never claim to have seen something specific in the video/)
	assert.match(sent.system, /Never invent places, dates, numbers, names/)
	assert.match(sent.messages[0].content, /<title>Road protest in Ward 5<\/title>/)
	assert.match(sent.messages[0].content, /<reply_to>\nWhich junction is this\?\n<\/reply_to>/)
	reply = JSON.stringify({ suggestion: "We are with you, stay safe!" })
	r = await call({ mode: "live_comment", action: "improve", text: "we dey with u stay safe", title: "Road protest" })
	assert.equal(r.statusCode, 200)
	assert.match(calls[calls.length - 1].system, /IMPROVE the member's comment/)
	assert.match(calls[calls.length - 1].messages[0].content, /<draft>\nwe dey with u stay safe\n<\/draft>/)
	calls = []
	assert.deepEqual((await call({ mode: "live_comment", action: "improve" })).body, { error: "text_required" })
	assert.equal(calls.length, 0, "no AI call for bad input")
	reply = "{}"
	r = await call({ mode: "live_comment", action: "suggest", title: "x" })
	assert.deepEqual(r.body, { error: "assistant_error", code: "empty_suggestion" })
	reply = JSON.stringify({ suggestion: "ok" })
	const ip = "10.251.0.1"
	let last
	for (let i = 0; i < 21; i++) last = await call({ mode: "live_comment", action: "suggest", title: "x" }, ip)
	assert.equal(last.statusCode, 429)
	assert.equal((await call({ mode: "live_title", text: "road" }, ip)).statusCode, 429, "same assistant counter")
})
