/**
 * Unit tests for components/inbox/aiSettings.ts: the inbox AI switch helpers (suggested-replies preference per
 * account, the "AI reply" marker, the native auto-reply rule shared with the server).
 *
 *   node tests/messages/aiSettings.test.js
 */
const path = require("path")
const fs = require("fs")
const test = require("node:test")
const assert = require("node:assert/strict")

const ROOT = path.resolve(__dirname, "../..")
const ts = require(path.join(ROOT, "node_modules/typescript"))
require.extensions[".ts"] = (m, file) => {
	const out = ts.transpileModule(fs.readFileSync(file, "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
		fileName: file,
	}).outputText
	m._compile(out, file)
}
const A = require(path.join(ROOT, "src/components/inbox/aiSettings.ts"))

const memStore = () => {
	const data = {}
	return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)) }
}

test("suggested replies are on by default for every account", () => {
	const store = memStore()
	assert.equal(A.readSuggestPref(A.accountKey(false, "me1"), store), true)
	assert.equal(A.readSuggestPref(A.accountKey(true, "org1"), store), true)
	assert.equal(A.readSuggestPref("", store), true)
})

test("the preference is saved per account: personal and each organisation separately", () => {
	const store = memStore()
	const me = A.accountKey(false, "me1")
	const org = A.accountKey(true, "org1")
	const org2 = A.accountKey(true, "org2")
	assert.equal(me, "user:me1")
	assert.equal(org, "org:org1")
	A.writeSuggestPref(org, false, store)
	assert.equal(A.readSuggestPref(org, store), false)
	assert.equal(A.readSuggestPref(me, store), true)
	assert.equal(A.readSuggestPref(org2, store), true)
	A.writeSuggestPref(me, false, store)
	A.writeSuggestPref(org, true, store)
	assert.equal(A.readSuggestPref(org, store), true)
	assert.equal(A.readSuggestPref(me, store), false)
	assert.deepEqual(JSON.parse(store.data[A.SUGGEST_PREF_KEY]), { "user:me1": false })
})

test("a broken stored value or no storage never breaks the inbox (default on)", () => {
	const store = memStore()
	store.setItem(A.SUGGEST_PREF_KEY, "{not json")
	assert.equal(A.readSuggestPref("user:me1", store), true)
	store.setItem(A.SUGGEST_PREF_KEY, "[1,2]")
	assert.equal(A.readSuggestPref("user:me1", store), true)
	assert.equal(A.readSuggestPref("user:me1", null), true)
	assert.doesNotThrow(() => A.writeSuggestPref("user:me1", false, null))
	const full = { getItem: () => null, setItem: () => { throw new Error("QuotaExceeded") } }
	assert.doesNotThrow(() => A.writeSuggestPref("user:me1", false, full))
})

test("AI replies are recognised only by the server's marker", () => {
	assert.equal(A.isAiReply({ text: "x", metadata: { fromAI: true } }), true)
	assert.equal(A.isAiReply({ text: "x", fromAI: true }), true)
	assert.equal(A.isAiReply({ text: "x", metadata: { fromAI: "true" } }), false)
	assert.equal(A.isAiReply({ text: "x", metadata: { source: "find_experts" } }), false)
	assert.equal(A.isAiReply(null), false)
})

test("auto-reply rule matches the server and ExpertHub's switch: unset = off", () => {
	assert.equal(A.autoReplyOn(undefined), false)
	assert.equal(A.autoReplyOn({ enabled: true }), false)
	assert.equal(A.autoReplyOn({ channels: { native: false } }), false)
	assert.equal(A.autoReplyOn({ channels: { native: true } }), true)
	assert.equal(A.autoReplyOn({ enabled: false, channels: { native: true } }), false)
})

test("server answers map to switch state; refusals and old servers hide the switch", () => {
	assert.deepEqual(A.stateFromServer({ orgId: "o", on: true, native: true, enabled: true, canManage: true }), { status: "ready", on: true, enabled: true, control: "switch", saving: false, error: "" })
	assert.equal(A.stateFromServer({ on: false, enabled: false }).enabled, false)
	assert.equal(A.stateFromServer(null).status, "hidden")
	assert.equal(A.stateFromServer({ aiAssistant: {} }).status, "hidden")
	for (const code of [401, 403, 404]) assert.equal(A.hideOnStatus(code), true)
	assert.equal(A.hideOnStatus(500), false)
	assert.equal(A.hideOnStatus(undefined), false)
})

test("taking requests: server answer → state; unexpected answers hide the switch", () => {
	assert.deepEqual(A.requestsFromServer({ orgId: "o1", acceptingRequests: true, canManage: true }), { status: "ready", on: true, saving: false, error: "" })
	assert.deepEqual(A.requestsFromServer({ orgId: "o1", acceptingRequests: false, canManage: true }), { status: "ready", on: false, saving: false, error: "" })
	assert.equal(A.requestsFromServer(null).status, "hidden")
	assert.equal(A.requestsFromServer({ acceptingRequests: "no" }).status, "hidden")
	assert.equal(A.requestsFromServer({ acceptingRequests: true, canManage: false }).status, "hidden")
	assert.equal(A.REQUESTS_HIDDEN.status, "hidden")
})

test("taking requests: only an explicit false shows 'not taking requests' on the profile", () => {
	assert.equal(A.notTakingRequests({ acceptingRequests: false }), true)
	assert.equal(A.notTakingRequests({ acceptingRequests: true }), false)
	assert.equal(A.notTakingRequests({ acceptingRequests: null }), false)
	assert.equal(A.notTakingRequests({}), false)
	assert.equal(A.notTakingRequests(undefined), false)
})

test("taking requests: the line under the switch names the organisation", () => {
	assert.equal(A.requestsLine("EDF", true), "People can find EDF through Find NGO/Lawyer and send new requests.")
	assert.equal(A.requestsLine("EDF", false), "EDF won't get new Find NGO/Lawyer requests. Existing chats continue.")
	assert.match(A.requestsLine("", false), /^This organisation won't/)
})
