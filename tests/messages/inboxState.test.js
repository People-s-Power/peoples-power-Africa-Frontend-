/**
 * Unit tests for components/inbox/inboxState.ts: newest-first ordering, live merging of incoming
 * messages, optimistic sending (replace / fail / retry), typing state and presence.
 * No network, no React. Run from the repo root with Node 18+:
 *
 *   node tests/messages/inboxState.test.js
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
const S = require(path.join(ROOT, "src/components/inbox/inboxState.ts"))

const ME = "me000000000000000000000a"
const ORG = "org00000000000000000000b"
const ANA = "ana00000000000000000000c" // Ana Souza, Brazil
const KOFI = "kofi0000000000000000000d" // Kofi Mensah, Ghana
const at = (h, m = 0) => new Date(Date.UTC(2026, 11, 28, h, m)).toISOString()
const msg = (id, from, to, text, createdAt, extra = {}) => ({ _id: id, from, to, text, type: "text", createdAt, delivered: true, received: true, ...extra })
const dm = (id, me, other, messages, extra = {}) => ({
	id,
	participants: [other.id, me],
	users: [{ _id: other.id, name: other.name }, { _id: me, name: "Me" }],
	type: "consumer-to-consumer",
	messages,
	updatedAt: messages.length ? messages[messages.length - 1].createdAt : at(0),
	...extra,
})
const ana = { id: ANA, name: "Ana Souza" }
const kofi = { id: KOFI, name: "Kofi Mensah" }
const ids = (list) => list.map((c) => S.dmIdOf(c))

// ------------------------------------------------------------------ ordering

test("conversations sort newest first by lastMessageAt, then latest message, then updatedAt", () => {
	const a = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])
	const b = dm("b", ME, kofi, [msg("2", KOFI, ME, "hello", at(11))])
	const c = { id: "c", participants: [ME, "x"], messages: [], updatedAt: at(10) } // no messages: updatedAt
	const d = { id: "d", participants: [ME, "y"], messages: [msg("3", "y", ME, "old", at(1))], lastMessageAt: at(12) }
	assert.deepEqual(ids(S.sortConversations([a, b, c, d])), ["d", "b", "c", "a"])
	// a read receipt bumps updatedAt on the server, but must not reorder: the message time wins
	const a2 = { ...a, updatedAt: at(23) }
	assert.deepEqual(ids(S.sortConversations([a2, b])), ["b", "a"])
})

test("server order is ignored: an oldest-first answer still shows newest on top", () => {
	const old = dm("old", ME, ana, [msg("1", ANA, ME, "x", at(1))])
	const mid = dm("mid", ME, kofi, [msg("2", KOFI, ME, "y", at(5))])
	const list = S.mergeConversationList(null, [old, mid], ME)
	assert.deepEqual(ids(list), ["mid", "old"])
})

test("messages inside a conversation are oldest -> newest, untimed ones stay in place", () => {
	const m = [msg("3", ANA, ME, "c", at(12)), msg("1", ANA, ME, "a", at(9)), { _id: "x", text: "no time" }, msg("2", ME, ANA, "b", at(10))]
	assert.deepEqual(S.sortMessages(m).map((x) => x._id), ["1", "2", "3", "x"])
	const already = [msg("1", ANA, ME, "a", at(9)), msg("2", ANA, ME, "b", at(10))]
	assert.deepEqual(S.sortMessages(already).map((x) => x._id), ["1", "2"])
	assert.deepEqual(S.sortMessages(null), [])
})

// ------------------------------------------------------------------ incoming dm

test("an incoming message moves its conversation to the top and counts as unread", () => {
	const a = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])
	const b = dm("b", ME, kofi, [msg("2", KOFI, ME, "hello", at(11))])
	let list = S.sortConversations([a, b])
	assert.deepEqual(ids(list), ["b", "a"])
	const incoming = dm("a", ME, ana, [...a.messages, msg("3", ANA, ME, "are you there?", at(12), { received: false })])
	list = S.applyIncomingDm(list, incoming, { activeId: ME, openId: null })
	assert.deepEqual(ids(list), ["a", "b"])
	assert.equal(S.unreadOf(list[0], ME), 1)
	assert.equal(S.totalUnread(list, ME), 1)
	assert.equal(list[1], b, "untouched rows keep their identity (memoised rows don't re-render)")
})

test("incoming message for the open conversation is shown read; duplicates are not added twice", () => {
	const a = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])
	const incoming = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9)), msg("2", ANA, ME, "new", at(10), { received: false })])
	let list = S.applyIncomingDm([a], incoming, { activeId: ME, openId: "a" })
	list = S.applyIncomingDm(list, incoming, { activeId: ME, openId: "a" })
	assert.equal(list.length, 1)
	assert.equal(list[0].messages.length, 2)
	assert.equal(S.unreadOf(list[0], ME), 0)
})

test("a brand-new conversation (person-to-person) is added, not filtered out", () => {
	const fresh = dm("n", ME, kofi, [msg("9", KOFI, ME, "Hello from Accra", at(13), { received: false })])
	const list = S.applyIncomingDm([], fresh, { activeId: ME })
	assert.deepEqual(ids(list), ["n"])
	assert.equal(S.otherIdOf(list[0], ME), KOFI)
})

test("events for another of the member's accounts are ignored", () => {
	const orgDm = dm("o", ORG, ana, [msg("1", ANA, ORG, "to the organisation", at(9))])
	assert.deepEqual(S.applyIncomingDm([], orgDm, { activeId: ME }), [])
	// and the organisation inbox takes it (organisation <-> person)
	const list = S.applyIncomingDm([], orgDm, { activeId: ORG })
	assert.equal(list.length, 1)
	assert.equal(S.otherUserOf(list[0], ORG).name, "Ana Souza")
})

test("organisation-to-organisation: the other side is found whatever order participants are stored in", () => {
	const OTHER = "org2000000000000000000ee"
	const d = { id: "oo", participants: [ORG, OTHER], users: [{ _id: ORG, name: "Haki" }, { _id: OTHER, name: "Lex Aid Ghana", accoutType: "org" }], messages: [msg("1", OTHER, ORG, "Hello", at(9), { received: false })] }
	assert.equal(S.otherIdOf(d, ORG), OTHER)
	assert.equal(S.otherUserOf(d, ORG).name, "Lex Aid Ghana")
	assert.equal(S.isOrgUser(S.otherUserOf(d, ORG)), true)
	assert.equal(S.unreadOf(d, ORG), 1)
	assert.equal(S.unreadOf(d, OTHER), 0, "the sender never sees its own message as unread")
})

test("a {dm, message} event without the full message list appends the message", () => {
	const a = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])
	const list = S.applyIncomingDm([a], { dm: { id: "a", participants: [ANA, ME] }, message: msg("2", ANA, ME, "second", at(10), { received: false }) }, { activeId: ME })
	assert.deepEqual(list[0].messages.map((m) => m._id), ["1", "2"])
})

test("per-viewer unread from the server wins; shared old flag only counts when the last message is theirs", () => {
	assert.equal(S.unreadOf({ unread: 3, messages: [] }, ME), 3)
	const mineLast = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9)), msg("2", ME, ANA, "ok", at(10))], { unread: true })
	assert.equal(S.unreadOf(mineLast, ME), 0)
	const read = S.markReadLocal(dm("b", ME, ana, [msg("1", ANA, ME, "hi", at(9), { received: false })]), ME)
	assert.equal(S.unreadOf(read, ME), 0)
	const unr = S.markUnreadLocal(read, ME)
	assert.equal(S.unreadOf(unr, ME), 1)
})

// ------------------------------------------------------------------ optimistic sending

test("optimistic send shows at once on top with a clock, then the server message replaces it (old server: whole dm)", () => {
	const a = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])
	const b = dm("b", ME, kofi, [msg("2", KOFI, ME, "hello", at(11))])
	let list = S.sortConversations([a, b])
	const r = S.addOptimistic(list, { convId: "a", activeId: ME, to: ANA, tempId: "t1", text: "On my way", now: Date.parse(at(12)) })
	list = r.list
	assert.equal(r.convId, "a")
	assert.deepEqual(ids(list), ["a", "b"])
	const pending = list[0].messages[list[0].messages.length - 1]
	assert.equal(pending.pending, true)
	assert.equal(pending.tempId, "t1")
	// old server answers with the conversation (no tempId echo)
	const server = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9)), msg("s1", ME, ANA, "On my way", at(12), { received: false })])
	const res = S.confirmSend(list, "t1", server, { activeId: ME, openId: "a" })
	assert.equal(res.ok, true)
	assert.deepEqual(res.list[0].messages.map((m) => m._id), ["1", "s1"])
	assert.ok(!res.list[0].messages.some((m) => m.pending))
})

test("new server ack {ok, dm, message, tempId} and a 'dm' echo that arrives first: no duplicate", () => {
	const a = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])
	let list = S.addOptimistic([a], { convId: "a", activeId: ME, to: ANA, tempId: "t2", text: "Thanks", now: Date.parse(at(12)) }).list
	const serverMsg = msg("s2", ME, ANA, "Thanks", at(12), { received: false, tempId: "t2" })
	const serverDm = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9)), serverMsg])
	list = S.applyIncomingDm(list, serverDm, { activeId: ME, openId: "a" }) // echo to the sender's other tabs / this tab
	assert.deepEqual(list[0].messages.map((m) => m._id), ["1", "s2"])
	const res = S.confirmSend(list, "t2", { ok: true, dm: serverDm, message: serverMsg, tempId: "t2" }, { activeId: ME, openId: "a" })
	assert.deepEqual(res.list[0].messages.map((m) => m._id), ["1", "s2"])
})

test("ack with only the message swaps the bubble in place", () => {
	const a = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])
	const list = S.addOptimistic([a], { convId: "a", activeId: ME, to: ANA, tempId: "t3", text: "Yes" }).list
	const res = S.confirmSend(list, "t3", { ok: true, message: msg("s3", ME, ANA, "Yes", at(12)), tempId: "t3" }, { activeId: ME })
	const last = res.list[0].messages[res.list[0].messages.length - 1]
	assert.equal(last._id, "s3")
	assert.equal(last.pending, false)
})

test("first message to someone new: placeholder conversation becomes the real one", () => {
	const r = S.addOptimistic([], { activeId: ME, to: KOFI, tempId: "t4", text: "Hello Kofi", peer: { name: "Kofi Mensah" }, now: Date.parse(at(12)) })
	assert.equal(r.convId, "pending:" + KOFI)
	assert.equal(S.otherUserOf(r.list[0], ME).name, "Kofi Mensah")
	const server = dm("real", ME, kofi, [msg("s4", ME, KOFI, "Hello Kofi", at(12), { received: false })])
	const res = S.confirmSend(r.list, "t4", server, { activeId: ME, openId: r.convId })
	assert.deepEqual(ids(res.list), ["real"])
	assert.equal(res.convId, "real")
})

test("refusal or timeout marks the bubble failed; retry removes it", () => {
	const a = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])
	let list = S.addOptimistic([a], { convId: "a", activeId: ME, to: ANA, tempId: "t5", text: "x" }).list
	const res = S.confirmSend(list, "t5", "User Blocked", { activeId: ME })
	assert.equal(res.ok, false)
	assert.equal(res.error, "User Blocked")
	const failed = res.list[0].messages.find((m) => m.tempId === "t5")
	assert.equal(failed.failed, true)
	assert.equal(failed.pending, false)
	list = S.failSend(S.addOptimistic([a], { convId: "a", activeId: ME, to: ANA, tempId: "t6", text: "y" }).list, "t6", "No answer")
	assert.equal(list[0].messages.find((m) => m.tempId === "t6").failed, true)
	assert.equal(S.removeTemp(list, "t6")[0].messages.length, 1)
	assert.deepEqual(S.parseSendAck({ ok: false, error: "nope" }), { ok: false, error: "nope" })
	assert.equal(S.parseSendAck(undefined).ok, false)
})

test("a failed send that actually reached the server is not shown twice after the next read", () => {
	const a = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])
	let list = S.failSend(S.addOptimistic([a], { convId: "a", activeId: ME, to: ANA, tempId: "t7", text: "late", now: Date.parse(at(12)) }).list, "t7")
	list = S.mergeConversationList(list, [dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9)), msg("s7", ME, ANA, "late", at(12, 1))])], ME)
	assert.deepEqual(list[0].messages.map((m) => m._id), ["1", "s7"])
})

test("an older identical message does not swallow a new pending one", () => {
	const a = dm("a", ME, ana, [msg("1", ME, ANA, "ok", at(9))])
	let list = S.addOptimistic([a], { convId: "a", activeId: ME, to: ANA, tempId: "t8", text: "ok", now: Date.parse(at(12)) }).list
	list = S.applyIncomingDm(list, dm("a", ME, ana, [msg("1", ME, ANA, "ok", at(9)), msg("2", ANA, ME, "?", at(12))]), { activeId: ME })
	assert.equal(list[0].messages.filter((m) => m.pending).length, 1)
})

test("a refetch keeps pending bubbles and placeholders", () => {
	const r = S.addOptimistic([], { activeId: ME, to: KOFI, tempId: "t9", text: "Hi" })
	const list = S.mergeConversationList(r.list, [dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])], ME)
	assert.ok(ids(list).includes("pending:" + KOFI))
})

test("contract 'dm' event: top-level tempId echo replaces the bubble even when the content differs (server trimmed it)", () => {
	const a = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])
	let list = S.addOptimistic([a], { convId: "a", activeId: ME, to: ANA, tempId: "tE", text: "  spaced  ", now: Date.parse(at(12)) }).list
	const m2 = msg("s9", ME, ANA, "spaced!", at(12), { received: false })
	const ev = { ...dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9)), m2]), message: m2, tempId: "tE" }
	list = S.applyIncomingDm(list, ev, { activeId: ME })
	assert.deepEqual(list[0].messages.map((m) => m._id), ["1", "s9"])
})

test("per-viewer unread: trusted from get_dms, ignored on live events (they go to both sides)", () => {
	const fromList = S.mergeConversationList(null, [{ ...dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9), { received: false })]), unread: 1 }], ME)
	assert.equal(S.unreadOf(fromList[0], ME), 1)
	// my other tab gets the event of MY message, with the recipient's unread number in it
	const ev = { ...dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9), { received: true }), msg("2", ME, ANA, "reply", at(10), { received: false })]), unread: 1 }
	const list = S.applyIncomingDm(fromList, ev, { activeId: ME })
	assert.equal(S.unreadOf(list[0], ME), 0)
})

test("older messages load in front without duplicates", () => {
	const a = { ...dm("a", ME, ana, [msg("3", ANA, ME, "c", at(12))]), hasMore: true }
	const list = S.prependMessages([a], "a", [msg("2", ME, ANA, "b", at(11)), msg("1", ANA, ME, "a", at(10)), msg("3", ANA, ME, "c", at(12))], false)
	assert.deepEqual(list[0].messages.map((m) => m._id), ["1", "2", "3"])
	assert.equal(list[0].hasMore, false)
})

// ------------------------------------------------------------------ typing

test("typing reducer: set, refresh, stop and expire after 5 s", () => {
	let s = {}
	s = S.typingReducer(s, { type: "set", key: "a", name: "Ana Souza", typing: true, now: 1000 })
	assert.equal(s.a.until, 1000 + S.TYPING_TTL_MS)
	assert.equal(S.typingReducer(s, { type: "expire", now: 5999 }), s, "nothing expired: same object")
	s = S.typingReducer(s, { type: "set", key: "a", typing: true, now: 4000 })
	assert.equal(s.a.name, "Ana Souza")
	assert.deepEqual(S.typingReducer(s, { type: "expire", now: 9001 }), {})
	assert.deepEqual(S.typingReducer(s, { type: "set", key: "a", typing: false, now: 4100 }), {})
	assert.deepEqual(S.typingReducer(s, { type: "clear", key: "a" }), {})
})

test("typing payloads: new contract by dmId/from, old text by the other person's name, own echo ignored", () => {
	const a = dm("a", ME, ana, [msg("1", ANA, ME, "hi", at(9))])
	const b = dm("b", ME, kofi, [msg("2", KOFI, ME, "hello", at(11))])
	const list = [a, b]
	assert.equal(S.typingTarget(list, S.parseTyping({ dmId: "b", from: KOFI, fromType: "user", typing: true }), ME), "b")
	assert.equal(S.typingTarget(list, S.parseTyping({ from: ANA, typing: true }), ME), "a")
	assert.equal(S.typingTarget(list, S.parseTyping({ dmId: "a", from: ME, typing: true }), ME), "")
	assert.equal(S.typingTarget(list, S.parseTyping({ dmId: "a", from: KOFI, typing: true }), ME), "", "wrong sender for that conversation")
	const legacy = S.parseTyping("Kofi Mensah is typing...")
	assert.equal(legacy.legacy, true)
	assert.equal(S.typingTarget(list, legacy, ME), "b")
	assert.equal(S.typingTarget(list, S.parseTyping("undefined is typing..."), ME), "")
	assert.equal(S.parseTyping({ dmId: "a", typing: false }).typing, false)
})

test("typing emitter: throttled true, false after idle or stop", () => {
	const sent = []
	let now = 0
	let pendingTimer = null
	const em = S.createTypingEmitter((t) => sent.push(t), {
		now: () => now,
		setTimer: (fn) => (pendingTimer = fn),
		clearTimer: () => (pendingTimer = null),
	})
	em.input()
	now = 500
	em.input()
	now = 1500
	em.input()
	assert.deepEqual(sent, [true], "one event within 2 s")
	now = 2100
	em.input()
	assert.deepEqual(sent, [true, true])
	pendingTimer() // 3 s idle
	assert.deepEqual(sent, [true, true, false])
	em.stop()
	assert.deepEqual(sent, [true, true, false], "stop when idle sends nothing")
	em.input()
	em.stop()
	assert.deepEqual(sent, [true, true, false, true, false])
	// old servers: no typing:false (they would show "is typing" again)
	const sent2 = []
	const em2 = S.createTypingEmitter((t) => sent2.push(t), { sendStop: () => false, setTimer: () => 0, clearTimer: () => {} })
	em2.input()
	em2.stop()
	assert.deepEqual(sent2, [true])
})

// ------------------------------------------------------------------ presence

test("presence: online only when the server says so; unknown is never online", () => {
	let m = {}
	assert.equal(S.isOnline(m, ANA), false)
	m = S.applyPresenceQuery(m, { [ANA]: { online: true }, [KOFI]: { online: false, lastSeen: at(8) } }, 1)
	assert.equal(S.isOnline(m, ANA), true)
	assert.equal(S.isOnline(m, KOFI), false)
	assert.equal(m[KOFI].lastSeen, at(8))
	m = S.applyPresenceEvent(m, { id: ANA, type: "user", online: false, lastSeen: at(12) }, 2)
	assert.equal(S.isOnline(m, ANA), false)
	assert.equal(S.applyPresenceEvent(m, { id: ANA, online: false, lastSeen: at(12) }, 3), m, "no change: same object")
	assert.equal(S.applyPresenceQuery(m, true, 4), m, "an old server's bare true/false is ignored")
	assert.equal(S.applyPresenceQuery(m, undefined, 4), m)
	assert.equal(S.isPresenceAnswer(true), false)
	assert.equal(S.isPresenceAnswer({ [ANA]: { online: true } }), true)
	assert.equal(S.isOnline(S.applyPresenceQuery({}, { presence: { [ANA]: { online: true } } }, 1), ANA), true)
	assert.equal(S.isOnline(S.applyPresenceEvent({}, { id: ANA, online: "yes" }, 1), ANA), false, "only a real true counts")
})

test("last seen label", () => {
	const now = Date.parse(at(12))
	assert.equal(S.lastSeenLabel(at(12), now), "Last seen just now")
	assert.equal(S.lastSeenLabel(new Date(now - 5 * 60000).toISOString(), now), "Last seen 5 min ago")
	assert.match(S.lastSeenLabel(at(8), now), /^Last seen today at /)
	assert.match(S.lastSeenLabel(new Date(now - 26 * 3600000).toISOString(), now), /^Last seen (yesterday at |\d)/)
	assert.equal(S.lastSeenLabel(undefined, now), "")
})
