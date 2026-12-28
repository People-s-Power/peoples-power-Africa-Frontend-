/**
 * The People Power AI control on every inbox (not only /messages): channel-aware auto-reply helpers, the message
 * adapters the workspace inboxes use for Suggested replies, email plain text, and a source check that each inbox
 * uses the ONE shared control (no forks, no ExpertHub MagicAIToggle).
 *
 *   node tests/messages/inboxAiChannels.test.js
 */
const path = require("path")
const fs = require("fs")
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
const A = require(path.join(SRC, "components/inbox/aiSettings.ts"))
const U = require(path.join(SRC, "components/inbox/inboxUtils.ts"))

test("channels: known list, labels, unknown values fall back to native", () => {
	assert.deepEqual(A.AI_CHANNELS, ["native", "whatsapp", "sms", "email", "telegram", "messenger", "instagram", "twitter"])
	assert.equal(A.toAiChannel("whatsapp"), "whatsapp")
	assert.equal(A.toAiChannel("fax"), "native")
	assert.equal(A.channelLabel("sms"), "SMS")
	assert.equal(A.channelLabel("twitter"), "X")
	// Same control kinds as the CRM's autoReplyControl and ExpertHub's panel
	assert.deepEqual(A.SWITCH_CHANNELS, ["native", "sms", "email"])
	assert.deepEqual(
		A.AI_CHANNELS.map((c) => A.autoReplyControl(c)),
		["switch", "per_conversation", "switch", "switch", "none", "none", "none", "none"],
	)
})

test("per-channel auto-reply rule: on only when that channel is switched on and AI is not off overall", () => {
	assert.equal(A.channelAutoReplyOn({ channels: { whatsapp: true } }, "whatsapp"), true)
	assert.equal(A.channelAutoReplyOn({ channels: { native: true } }, "whatsapp"), false)
	assert.equal(A.channelAutoReplyOn({}, "sms"), false) // unset = off, as ExpertHub's switch shows it
	assert.equal(A.channelAutoReplyOn({ enabled: false, channels: { email: true } }, "email"), false)
	assert.equal(A.channelAutoReplyOn(null, "email"), false)
	// native agrees with the existing Messages rule
	for (const cfg of [{}, { channels: { native: true } }, { enabled: false, channels: { native: true } }]) {
		assert.equal(A.channelAutoReplyOn(cfg, "native"), A.autoReplyOn(cfg))
	}
})

test("server answers: a per-channel server is used as is; anything else is not trusted for the channel", () => {
	// new CRM (?channel=): which channel answered and how it is controlled
	assert.deepEqual(A.channelStateFromServer({ channel: "sms", control: "switch", on: true, enabled: true, canManage: true, switchValue: true }, "sms"), {
		status: "ready",
		on: true,
		enabled: true,
		control: "switch",
		saving: false,
		error: "",
	})
	assert.equal(A.channelStateFromServer({ channel: "whatsapp", control: "per_conversation", on: true, switchValue: false }, "whatsapp").control, "per_conversation")
	assert.equal(A.channelStateFromServer({ channel: "telegram", control: "none", on: true }, "telegram").control, "none")
	// a server that echoes the channel without `control` gets the known kind
	assert.equal(A.channelStateFromServer({ channel: "whatsapp", on: true }, "whatsapp").control, "per_conversation")
	// today's server answers for native chat only (no `channel`): not the WhatsApp state
	assert.equal(A.channelStateFromServer({ orgId: "o1", on: true, native: true, enabled: true, canManage: true }, "whatsapp"), null)
	assert.equal(A.channelStateFromServer({ channel: "sms", on: true }, "whatsapp"), null)
	assert.equal(A.channelStateFromServer({ channel: "telegram", on: false, canManage: false }, "telegram").status, "hidden")
	// older server (native-only answer): WhatsApp/social shown as information for the owner/team; SMS/email read the config
	const nativeAns = { orgId: "o1", on: false, native: false, enabled: true, canManage: true }
	assert.deepEqual(A.infoStateFromNativeAnswer(nativeAns, "whatsapp"), { status: "ready", on: true, enabled: true, control: "per_conversation", saving: false, error: "" })
	assert.equal(A.infoStateFromNativeAnswer(nativeAns, "messenger").control, "none")
	assert.equal(A.infoStateFromNativeAnswer(nativeAns, "sms"), null)
	assert.equal(A.infoStateFromNativeAnswer({ ...nativeAns, canManage: false }, "whatsapp").status, "hidden")
	assert.equal(A.infoStateFromNativeAnswer(null, "whatsapp").status, "hidden")
	assert.equal(A.hideOnStatus(400), true) // unknown channel on the new server
	// the organisation's AI config → one channel's state (both answer shapes)
	assert.equal(A.stateFromConfig({ channels: { sms: true } }, "sms").on, true)
	assert.equal(A.stateFromConfig({ aiConfig: { channels: { sms: true } } }, "sms").on, true)
	assert.equal(A.stateFromConfig({ enabled: false, channels: { sms: true } }, "sms").enabled, false)
	assert.equal(A.stateFromConfig({}, "email").on, false)
	assert.equal(A.stateFromConfig({}, "email").control, "switch")
})

test("panel wording names the channel and the organisation; Find NGO/Lawyer note only on People Power chat", () => {
	const ready = { status: "ready", on: true, enabled: true }
	assert.equal(A.autoReplyLine("Haki Housing", "sms", ready), "On: AI answers new SMS messages to Haki Housing straight away, as Haki Housing.")
	// ExpertHub's exact wording for the channels without a switch
	assert.equal(A.autoReplyLine("Haki", "whatsapp", { ...ready, control: "per_conversation" }), "Set per chat: each WhatsApp chat's AI mode decides whether the assistant answers.")
	assert.equal(A.autoReplyLine("Haki", "whatsapp", { ...ready, on: false }), "Set per chat: each WhatsApp chat's AI mode decides whether the assistant answers.")
	assert.equal(A.autoReplyLine("Haki", "twitter", { ...ready, control: "none" }), "X (Twitter) has no automatic replies. Use the suggestions below the chat.")
	assert.equal(A.autoReplyLine("Haki", "telegram", ready), "Telegram has no automatic replies. Use the suggestions below the chat.")
	assert.equal(A.autoReplyLine("Haki Housing", "native", ready), "On: AI answers new messages to Haki Housing straight away, as Haki Housing.")
	assert.equal(A.autoReplyLine("Haki Housing", "sms", { ...ready, on: false }), "Off: only your team replies.")
	assert.equal(A.autoReplyLine("Haki", "email", { ...ready, enabled: false }), "AI is switched off for Haki in its AI settings, so nothing is sent automatically.")
	assert.equal(A.autoReplyLine("Haki", "email", { status: "loading", on: false, enabled: true }), "Checking…")
	assert.match(A.aiFootLine("Haki", "native", true), /except Find NGO\/Lawyer requests/)
	assert.match(A.aiFootLine("Haki", "sms", true), /the SMS conversations of Haki/)
	assert.doesNotMatch(A.aiFootLine("Haki", "sms", true), /Find NGO/)
	assert.equal(A.aiFootLine("Haki", "telegram", false), "Saved for this account on this device.")
	assert.equal(A.aiFootLine("Haki", "whatsapp", true), "Suggested replies are saved for this account on this device.")
})

test("AI reply label: native metadata, channel messages and the unified timeline", () => {
	assert.equal(A.isAiReply({ metadata: { fromAI: true } }), true)
	assert.equal(A.isAiReply({ fromAI: true }), true)
	assert.equal(A.isAiReply({ content: { text: "x", metadata: { fromAI: true } } }), true)
	assert.equal(A.isAiReply({ content: { text: "x", metadata: { fromAI: "yes" } } }), false)
	assert.equal(A.isAiReply({ direction: "outbound", body: "hi" }), false)
})

test("the Suggested replies switch tells every AI button of that account (window event)", () => {
	const store = { d: {}, getItem(k) { return k in this.d ? this.d[k] : null }, setItem(k, v) { this.d[k] = String(v) } }
	const seen = []
	global.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init && init.detail } }
	global.window = { dispatchEvent: (e) => seen.push(e) }
	try {
		A.writeSuggestPref("org:o1", false, store)
		assert.equal(seen.length, 1)
		assert.equal(seen[0].type, A.SUGGEST_PREF_EVENT)
		assert.deepEqual(seen[0].detail, { key: "org:o1", on: false })
		assert.equal(A.readSuggestPref("org:o1", store), false)
	} finally {
		delete global.window
		delete global.CustomEvent
	}
	// no window (SSR/tests): still saves, never throws
	A.writeSuggestPref("org:o1", true, store)
	assert.equal(A.readSuggestPref("org:o1", store), true)
})

test("channel messages → chat items → when to ask and what is sent", () => {
	const wa = [
		{ id: "w1", direction: "inbound", body: "Hello, I need help with my land case in Kampala." },
		{ id: "w2", direction: "outbound", body: "Hello, how can we help?" },
		{ id: "w3", direction: "inbound", body: "The council demolished my house. What can I do?" },
	]
	const items = U.toChatItems(wa, { id: (m) => m.id, text: (m) => m.body, mine: (m) => m.direction === "outbound" })
	assert.deepEqual(items[1], { _id: "w2", text: "Hello, how can we help?", mine: true, type: undefined })
	const plan = U.suggestPlan(items, "whatsapp:org1:conv9")
	assert.equal(plan.key, "whatsapp:org1:conv9:w3")
	assert.deepEqual(plan.lines.map((l) => l.role), ["theirs", "mine", "theirs"])
	// own last message, acknowledgements, media without text, no open conversation → no request
	assert.equal(U.suggestPlan(items.slice(0, 2), "c").key, null)
	assert.equal(U.suggestPlan([...items, { _id: "w4", text: "Thanks!", mine: false }], "c").key, null)
	assert.equal(U.suggestPlan([...items, { _id: "w5", text: "", mine: false }], "c").key, null)
	assert.equal(U.suggestPlan(items, null).key, null)
	assert.deepEqual(U.suggestPlan(items, null).lines, [])
	// unified timeline: internal notes are never answered or sent to the AI
	const tl = U.toChatItems(
		[
			{ id: "t1", direction: "inbound", channel: "sms", content: { text: "Can you call me back?" } },
			{ id: "t2", direction: "internal", channel: "internal_note", content: { text: "VIP, answer today" } },
		],
		{ id: (e) => e.id, text: (e) => e.content.text, mine: (e) => e.direction !== "inbound", type: (e) => (e.channel === "internal_note" ? "system" : undefined) },
	)
	assert.equal(U.suggestPlan(tl, "contact1").key, null) // last item is a note
	assert.deepEqual(U.suggestPlan(tl.slice(0, 1), "contact1").lines, [{ role: "theirs", text: "Can you call me back?" }])
	assert.deepEqual(U.suggestLines(tl, U.isMineItem), [{ role: "theirs", text: "Can you call me back?" }])
	// junk in, nothing breaks
	assert.deepEqual(U.toChatItems(undefined, { text: () => "", mine: () => false }), [])
	assert.equal(U.toChatItems([null, { body: 5 }], { text: (m) => m.body, mine: () => false })[0].text, "")
})

test("email HTML → the plain text the AI sees (no tags, no quoted history)", () => {
	const html =
		'<html><head><style>p{color:red}</style></head><body><div dir="ltr">Good morning,<br>My employer has not paid me for 3 months &amp; now says I&#39;m fired.<br>What are my rights?</div>' +
		'<br><div class="gmail_quote">On Mon, 21 Dec 2026 at 10:00, Team &lt;team@example.org&gt; wrote:<br><blockquote>Old text</blockquote></div></body></html>'
	const t = U.emailPlainText(html)
	assert.equal(t, "Good morning,\nMy employer has not paid me for 3 months & now says I'm fired.\nWhat are my rights?")
	assert.equal(U.emailPlainText("<p>Hello</p>\n> quoted line\n<p>Is the office open?</p>"), "Hello\nIs the office open?")
	assert.equal(U.emailPlainText(null), "")
	assert.equal(U.emailPlainText("x".repeat(2000)).length, 800)
})

test("every workspace inbox uses the one shared AI control (no forks, no ExpertHub toggle)", () => {
	const surfaces = [
		"components/MessagesComponent.tsx",
		"components/whatsapp/whatsapp-chat-view.tsx",
		"components/phone/sms-chat-view.tsx",
		"components/telegram/telegram-chat-view.tsx",
		"components/messenger/messenger-chat-view.tsx",
		"components/twitter-dm/twitter-dm-chat-view.tsx",
		"components/omnichannel/StandaloneOmnichannelInbox.tsx",
		"components/emailComponent.tsx",
		"components/emails/email-viewer.tsx",
		"components/emails/email-composer.tsx",
		"pages/services/requests/[id].tsx",
	]
	for (const rel of surfaces) {
		const s = fs.readFileSync(path.join(SRC, rel), "utf8")
		assert.match(s, /components\/inbox\/InboxAi"/, rel)
		assert.doesNotMatch(s, /MagicAIToggle/, rel)
		assert.doesNotMatch(s, /role="switch"/, `${rel} must not build its own AI switch`)
	}
	const chatViews = surfaces.slice(0, 7)
	for (const rel of chatViews) {
		const s = fs.readFileSync(path.join(SRC, rel), "utf8")
		assert.match(s, /<InboxAiButton ai=\{/, rel)
		assert.match(s, /<InboxSuggestions ai=\{/, rel)
		assert.match(s, /<AiReplyTag msg=\{/, rel)
	}
	// The panel only writes switch channels; WhatsApp shows "Set per chat" and never PUTs channels.whatsapp
	const ctl = fs.readFileSync(path.join(SRC, "components/inbox/AiControl.tsx"), "utf8")
	assert.match(ctl, /state\.control !== "switch"\) return/)
	assert.match(ctl, /\{autoSwitch && <Switch/)
	// Taking requests only where Find NGO/Lawyer requests land (People Power chat)
	const takers = surfaces.filter((rel) => /takingRequests: true/.test(fs.readFileSync(path.join(SRC, rel), "utf8")))
	assert.deepEqual(takers, ["components/MessagesComponent.tsx"])
})
