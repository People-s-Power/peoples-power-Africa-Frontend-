/**
 * Unit tests for components/inbox/presence.ts (shared presence store): an online dot only when the
 * server answered `presence_query` / sent `presence`; an old server that never answers shows nobody online.
 *
 *   node tests/messages/presence.test.js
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
const P = require(path.join(ROOT, "src/components/inbox/presence.ts"))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const fakeSocket = () => {
	const handlers = {}
	const sent = []
	return {
		sent,
		handlers,
		on: (e, fn) => ((handlers[e] = handlers[e] || []).push(fn)),
		off: (e, fn) => (handlers[e] = (handlers[e] || []).filter((h) => h !== fn)),
		emit: (event, payload, ack) => sent.push({ event, payload, ack }),
		fire: (e, ...a) => (handlers[e] || []).forEach((h) => h(...a)),
	}
}

test("batched presence_query; answer sets online; presence events update; disconnect clears", async () => {
	P.__resetPresence()
	const s = fakeSocket()
	P.initPresence(s)
	const stop = P.watchPresence(["u1", "u2", "u1"])
	P.watchPresence(["u3"])
	await wait(100)
	const q = s.sent.filter((x) => x.event === "presence_query")
	assert.equal(q.length, 1, "one batched query")
	assert.deepEqual(q[0].payload.ids.sort(), ["u1", "u2", "u3"])
	q[0].ack({ u1: { online: true }, u2: { online: false, lastSeen: "2026-12-28T08:00:00.000Z" } })
	assert.equal(P.getPresenceMap().u1.online, true)
	assert.equal(P.getPresenceMap().u2.online, false)
	assert.equal(P.presenceSupported(), true)
	s.fire("presence", { id: "u1", type: "user", online: false, lastSeen: "2026-12-28T09:00:00.000Z" })
	assert.equal(P.getPresenceMap().u1.online, false)
	s.fire("disconnect")
	assert.deepEqual(P.getPresenceMap(), {})
	s.fire("connect")
	await wait(100)
	const again = s.sent.filter((x) => x.event === "presence_query")
	assert.equal(again.length, 2, "re-asked after reconnect")
	stop()
})

test("old server (no answer, or a bare boolean): nobody is shown online", async () => {
	P.__resetPresence()
	const s = fakeSocket()
	P.initPresence(s)
	P.watchPresence(["u9"])
	await wait(100)
	const q = s.sent.filter((x) => x.event === "presence_query")
	q[q.length - 1].ack(true)
	assert.equal(P.getPresenceMap().u9, undefined)
	assert.equal(P.presenceSupported(), false)
})
