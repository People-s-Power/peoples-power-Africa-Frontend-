/**
 * Unit tests for utils/socketAck.ts (Find NGO/Lawyer Send button and inbox Send never spin forever).
 * No network: a fake socket stands in for socket.io. Run from the repo root with Node 18+:
 *
 *   node tests/messages/socketAck.test.js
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
const { emitWithAck, idOf } = require(path.join(ROOT, "src/utils/socketAck.ts"))

const fakeSocket = () => {
	const sent = []
	return { sent, emit: (event, payload, ack) => sent.push({ event, payload, ack }) }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

test("passes the payload through and calls onAck once with the answer", async () => {
	const s = fakeSocket()
	const got = []
	emitWithAck(s, "find_experts", { actingAsType: "org", actingAsId: "o1" }, { timeoutMs: 50, onAck: (r) => got.push(r), onTimeout: () => got.push("TIMEOUT") })
	assert.equal(s.sent[0].event, "find_experts")
	assert.deepEqual(s.sent[0].payload, { actingAsType: "org", actingAsId: "o1" })
	s.sent[0].ack("Your message was sent to 2 organisations.")
	s.sent[0].ack("again")
	await wait(80)
	assert.deepEqual(got, ["Your message was sent to 2 organisations."])
})

test("no answer: onTimeout runs once and a late answer is ignored", async () => {
	const s = fakeSocket()
	const got = []
	emitWithAck(s, "send_dm", {}, { timeoutMs: 20, onAck: (r) => got.push(r), onTimeout: () => got.push("TIMEOUT") })
	await wait(50)
	s.sent[0].ack({ id: "late" })
	assert.deepEqual(got, ["TIMEOUT"])
})

test("cancel stops both callbacks", async () => {
	const s = fakeSocket()
	const got = []
	const cancel = emitWithAck(s, "send_dm", {}, { timeoutMs: 20, onAck: (r) => got.push(r), onTimeout: () => got.push("TIMEOUT") })
	cancel()
	s.sent[0].ack("x")
	await wait(50)
	assert.deepEqual(got, [])
})

test("idOf reads users (id) and organisations (_id)", () => {
	assert.equal(idOf({ id: "u1" }), "u1")
	assert.equal(idOf({ _id: "o1" }), "o1")
	assert.equal(idOf(null), "")
})
