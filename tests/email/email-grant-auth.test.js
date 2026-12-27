/**
 * Unit tests for the /api/email/* Nylas proxy guard. No network: fetch (backend
 * grant check) and the Nylas client are mocked. Run from the repo root with Node 18+:
 *
 *   node tests/email/email-grant-auth.test.js
 *
 * TypeScript sources are transpiled on the fly with the repo's own `typescript` package.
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

// Nylas stub: records every call so tests can prove nothing reached Nylas when denied.
const nylasCalls = []
const record = (name) => async (args) => {
	nylasCalls.push({ name, args })
	return { data: [{ id: "f1", name: "inbox" }], nextCursor: null }
}
const nylasStub = {
	folders: { list: record("folders.list") },
	threads: { list: record("threads.list") },
	messages: {
		list: record("messages.list"),
		find: record("messages.find"),
		update: record("messages.update"),
		destroy: record("messages.destroy"),
		send: record("messages.send"),
	},
}
const NYLAS_PATH = path.join(SRC, "lib/nylas.ts")
require.cache[NYLAS_PATH] = { id: NYLAS_PATH, filename: NYLAS_PATH, loaded: true, exports: { __esModule: true, default: nylasStub, nylas: nylasStub } }

const origResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, ...rest) {
	if (request.startsWith("@/")) request = path.join(SRC, request.slice(2))
	return origResolve.call(this, request, parent, ...rest)
}

const { HTTP_URI } = require(path.join(SRC, "utils/constants.ts"))
const guard = require(path.join(SRC, "lib/email-grant-auth.ts"))
const folders = require(path.join(SRC, "pages/api/email/folders.ts")).default
const send = require(path.join(SRC, "pages/api/email/send.ts")).default
const bulk = require(path.join(SRC, "pages/api/email/messages/bulk.ts")).default
const messageById = require(path.join(SRC, "pages/api/email/messages/[id].ts")).default
const accounts = require(path.join(SRC, "pages/api/email/accounts.ts")).default

function mockRes() {
	const res = { statusCode: 200, body: undefined }
	res.status = (code) => ((res.statusCode = code), res)
	res.json = (body) => ((res.body = body), res)
	return res
}

let backendCalls = []
function mockBackend(statusByToken) {
	backendCalls = []
	global.fetch = async (url, init = {}) => {
		const auth = String((init.headers || {}).Authorization || "")
		backendCalls.push({ url: String(url), auth })
		const token = auth.replace(/^Bearer\s+/, "")
		const status = statusByToken[token] ?? 403
		return { status, ok: status < 300, json: async () => ({ emailAccounts: [{ grantId: "g-org" }] }) }
	}
}

test.beforeEach(() => {
	nylasCalls.length = 0
	guard.__clearEmailGrantCache()
})

test("rejects requests without a session token before calling the backend or Nylas", async () => {
	mockBackend({})
	const res = mockRes()
	await folders({ method: "GET", query: { grantId: "g-org" }, headers: {}, cookies: {} }, res)
	assert.equal(res.statusCode, 401)
	assert.equal(backendCalls.length, 0)
	assert.equal(nylasCalls.length, 0)
})

test("asks the backend about the grant with the caller's Bearer token", async () => {
	mockBackend({ good: 200 })
	const res = mockRes()
	await folders({ method: "GET", query: { grantId: "g-org" }, headers: { authorization: "Bearer good" }, cookies: {} }, res)
	assert.equal(res.statusCode, 200)
	assert.equal(backendCalls.length, 1)
	assert.equal(backendCalls[0].url, `${HTTP_URI}/email/grant-access?grantId=g-org`)
	assert.equal(backendCalls[0].auth, "Bearer good")
	assert.deepEqual(nylasCalls.map((c) => c.name), ["folders.list"])
})

test("accepts the __ed_KEY cookie when there is no Authorization header", async () => {
	mockBackend({ cookietoken: 200 })
	const res = mockRes()
	await folders({ method: "GET", query: { grantId: "g-org" }, headers: {}, cookies: { __ed_KEY: "cookietoken" } }, res)
	assert.equal(res.statusCode, 200)
	assert.equal(backendCalls[0].auth, "Bearer cookietoken")
})

test("returns 403 and never calls Nylas when the backend says the grant is not the caller's", async () => {
	mockBackend({ stranger: 403 })
	for (const [handler, req] of [
		[folders, { method: "GET", query: { grantId: "g-victim" } }],
		[send, { method: "POST", query: { grantId: "g-victim" }, body: { to: [{ email: "a@b.c" }], subject: "s", body: "b" } }],
		[bulk, { method: "POST", query: { grantId: "g-victim" }, body: { messageIds: ["m1"], action: "markRead" } }],
		[messageById, { method: "DELETE", query: { grantId: "g-victim", id: "m1" } }],
	]) {
		const res = mockRes()
		await handler({ ...req, headers: { authorization: "Bearer stranger" }, cookies: {} }, res)
		assert.equal(res.statusCode, 403)
	}
	assert.equal(nylasCalls.length, 0)
})

test("relays an invalid/expired token as 401", async () => {
	mockBackend({ expired: 401 })
	const res = mockRes()
	await folders({ method: "GET", query: { grantId: "g-org" }, headers: { authorization: "Bearer expired" }, cookies: {} }, res)
	assert.equal(res.statusCode, 401)
	assert.equal(nylasCalls.length, 0)
})

test("fails closed (502) when the backend is down", async () => {
	global.fetch = async () => {
		throw new Error("ECONNRESET")
	}
	const res = mockRes()
	await folders({ method: "GET", query: { grantId: "g-org" }, headers: { authorization: "Bearer good" }, cookies: {} }, res)
	assert.equal(res.statusCode, 502)
	assert.equal(nylasCalls.length, 0)
})

test("caches an allowed check briefly per token and grant", async () => {
	mockBackend({ good: 200 })
	for (let i = 0; i < 3; i += 1) {
		const res = mockRes()
		await folders({ method: "GET", query: { grantId: "g-org" }, headers: { authorization: "Bearer good" }, cookies: {} }, res)
		assert.equal(res.statusCode, 200)
	}
	assert.equal(backendCalls.length, 1)
})

test("send still works for an allowed caller and validates recipients", async () => {
	mockBackend({ good: 200 })
	const bad = mockRes()
	await send({ method: "POST", query: { grantId: "g-org" }, headers: { authorization: "Bearer good" }, cookies: {}, body: { subject: "x" } }, bad)
	assert.equal(bad.statusCode, 400)
	const ok = mockRes()
	await send({ method: "POST", query: { grantId: "g-org" }, headers: { authorization: "Bearer good" }, cookies: {}, body: { to: [{ email: "a@b.c" }], subject: "s", body: "b" } }, ok)
	assert.equal(ok.statusCode, 200)
	assert.equal(nylasCalls.at(-1).name, "messages.send")
})

test("accounts forwards the caller's token to the backend and requires one", async () => {
	mockBackend({ good: 200 })
	const none = mockRes()
	await accounts({ method: "GET", query: { orgId: "o1" }, headers: {}, cookies: {} }, none)
	assert.equal(none.statusCode, 401)
	assert.equal(backendCalls.length, 0)
	const res = mockRes()
	await accounts({ method: "GET", query: { orgId: "o1" }, headers: { authorization: "Bearer good" }, cookies: {} }, res)
	assert.equal(res.statusCode, 200)
	assert.equal(backendCalls[0].url, `${HTTP_URI}/organization/details/with-credentials?orgId=o1`)
	assert.equal(backendCalls[0].auth, "Bearer good")
})
