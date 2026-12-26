/**
 * Unit tests for live replays (Agora Cloud Recording + S3). No network: fetch is mocked for Agora, S3 and the
 * People Power backend. Run from the repo root with Node 18+:
 *
 *   node tests/live/replays.test.js
 *
 * TypeScript sources are transpiled on the fly with the repo's own `typescript` package (no extra dependency).
 */
const path = require("path")
const fs = require("fs")
const Module = require("module")
const crypto = require("crypto")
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
// tsconfig baseUrl "./src": "utils/live/x" -> src/utils/live/x.ts
const origResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, ...rest) {
	if (/^(utils|components|pages)\//.test(request)) request = path.join(SRC, request)
	return origResolve.call(this, request, parent, ...rest)
}

const sig = require(path.join(SRC, "utils/live/awsSigV4.ts"))
const recMod = require(path.join(SRC, "utils/live/recording.ts"))
const recTicket = require(path.join(SRC, "utils/live/recTicket.ts"))
const ticketMod = require(path.join(SRC, "utils/live/ticket.ts"))
const channelMod = require(path.join(SRC, "utils/live/channel.ts"))
const replayClient = require(path.join(SRC, "utils/live/replayClient.ts"))

// ------------------------------------------------------------------ fixtures

const APP_ID = "970CA35de60c44645bbae8a215061b33"
const CERT = "5CFd2fd1755d40ecb72977518be15d3b"
const BUCKET = "experthub-live-replays-9658"
const S3HOST = `${BUCKET}.s3.eu-west-1.amazonaws.com`

const LIVE_ENV = {
	AGORA_APP_ID: APP_ID,
	AGORA_APP_CERTIFICATE: CERT,
	AGORA_CUSTOMER_ID: "cust-id-test",
	AGORA_CUSTOMER_SECRET: "cust-secret-test",
	LIVE_ADMIN_SECRET: "admin-secret-for-tests-only-0123456789",
}
const REC_ENV = {
	LIVE_REC_AWS_KEY_ID: "AKIDTESTONLY0000",
	LIVE_REC_AWS_SECRET: "test-only-secret-key/0000000000000000000",
	LIVE_REC_BUCKET: BUCKET,
	LIVE_REC_REGION: "eu-west-1",
}
const ALL_KEYS = [...Object.keys(LIVE_ENV), ...Object.keys(REC_ENV), "REPLAY_CDN_DOMAIN", "LIVE_CHAT_SECRET"]
function setEnv(vars) {
	for (const k of ALL_KEYS) delete process.env[k]
	Object.assign(process.env, vars)
}

/** Fake Agora + S3 + backend behind global fetch. */
function makeWorld() {
	const w = {
		objects: new Map(), // S3 key -> { body, contentType, lastModified }
		agora: [], // { url, method, body }
		authCalls: [], // Authorization headers sent to the backend /auth/me
		s3: [], // { method, url, headers }
		failAcquire: false,
		failStart: false,
		failPut: false,
		stopStatus: 200,
		stopFileList: null,
		user: { _id: "member123", name: "Ada Obi", emailVerified: true, isActive: true },
	}
	w.fetch = async (url, init = {}) => {
		const u = new URL(url)
		const method = (init.method || "GET").toUpperCase()
		const headers = init.headers || {}
		const json = (status, v) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } })
		if (u.hostname === "api.agora.io") {
			const body = init.body ? JSON.parse(init.body) : null
			w.agora.push({ url: u.pathname, method, body, auth: headers.authorization })
			if (u.pathname.endsWith("/acquire")) {
				if (w.acquireThrow) throw w.acquireThrow
				if (w.acquireReply) return json(w.acquireReply.status, w.acquireReply.body)
				return w.failAcquire ? json(500, { code: 2 }) : json(200, { cname: body.cname, uid: body.uid, resourceId: "RES-abc123" })
			}
			if (u.pathname.endsWith("/mode/mix/start")) return w.failStart ? json(400, { code: 2, reason: "bad" }) : json(200, { cname: body.cname, uid: body.uid, resourceId: "RES-abc123", sid: "SID789" })
			if (u.pathname.endsWith("/mode/mix/stop")) {
				if (w.stopStatus !== 200) return json(w.stopStatus, { code: 435 })
				return json(200, {
					resourceId: "RES-abc123",
					sid: "SID789",
					serverResponse: { fileListMode: "json", fileList: w.stopFileList || [], uploadingStatus: "uploaded" },
				})
			}
			if (u.pathname.endsWith("/mode/mix/query")) return json(404, {})
			return json(404, {})
		}
		if (u.hostname === S3HOST) {
			w.s3.push({ method, url, headers })
			assert.match(headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIDTESTONLY0000\/\d{8}\/eu-west-1\/s3\/aws4_request,SignedHeaders=[a-z0-9;-]+,Signature=[0-9a-f]{64}$/)
			const key = decodeURIComponent(u.pathname.slice(1))
			if (method === "PUT") {
				assert.equal(headers["x-amz-content-sha256"], sig.sha256Hex(init.body))
				if (w.failPut) return new Response("<Error/>", { status: 403 })
				w.objects.set(key, { body: init.body, lastModified: new Date().toISOString() })
				return new Response("", { status: 200 })
			}
			if (u.searchParams.get("list-type") === "2") {
				const prefix = u.searchParams.get("prefix") || ""
				const max = Number(u.searchParams.get("max-keys") || 1000)
				const keys = [...w.objects.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, max)
				const xml =
					`<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>${BUCKET}</Name><Prefix>${prefix}</Prefix><KeyCount>${keys.length}</KeyCount><IsTruncated>false</IsTruncated>` +
					keys.map((k) => `<Contents><Key>${k}</Key><LastModified>2026-12-26T10:00:00.000Z</LastModified><Size>${w.objects.get(k).body.length || 1}</Size></Contents>`).join("") +
					`</ListBucketResult>`
				return new Response(xml, { status: 200 })
			}
			if (w.getStatus) return new Response("<Error><Code>AccessDenied</Code></Error>", { status: w.getStatus })
			const o = w.objects.get(key)
			if (!o) return new Response("<Error><Code>NoSuchKey</Code></Error>", { status: 404 })
			return new Response(o.body, { status: 200 })
		}
		if (u.pathname.endsWith("/auth/me")) {
			const auth = String(headers.authorization || "")
			w.authCalls.push(auth)
			if (auth === "Bearer expired-token") return json(401, { message: "Unauthorized" })
			if (auth === "Bearer backend-down") return json(503, {})
			if (auth === "Bearer network-down") throw new Error("ECONNREFUSED")
			return json(200, w.user)
		}
		throw new Error("unexpected fetch " + url)
	}
	return w
}

function mockReq({ method = "GET", body, query = {}, headers = {}, cookies = {}, ip = "10.0.0." + Math.floor(Math.random() * 250) } = {}) {
	return { method, body, query, headers: { "x-forwarded-for": ip, ...headers }, cookies, socket: {} }
}
/** A signed-in member (the mocked backend /auth/me accepts any other Bearer token). */
const MEMBER = { authorization: "Bearer member-token" }
function mockRes() {
	const r = { statusCode: 200, headers: {}, body: undefined }
	r.setHeader = (k, v) => ((r.headers[k.toLowerCase()] = v), r)
	r.status = (c) => ((r.statusCode = c), r)
	r.json = (v) => ((r.body = v), r)
	return r
}
/** The replays list route with REPLAY_LIST_PUBLIC forced either way. */
async function callList(listPublic, reqOpts) {
	const handler = require(path.join(SRC, "pages/api/live/replays.ts")).createReplaysHandler(listPublic)
	const res = mockRes()
	await handler(mockReq(reqOpts), res)
	return res
}
async function call(route, reqOpts) {
	const handler = require(path.join(SRC, "pages/api/live", route + ".ts")).default
	const res = mockRes()
	await handler(mockReq(reqOpts), res)
	return res
}
const quiet = async (fn) => {
	const l = console.log
	const e = console.error
	const logs = []
	console.log = (...a) => logs.push(a.join(" "))
	console.error = (...a) => logs.push(a.join(" "))
	try {
		return { value: await fn(), logs }
	} finally {
		console.log = l
		console.error = e
	}
}

function liveSession(world, title = "Road protest in Ward 5") {
	const channel = channelMod.makeChannelName(title, world.user.name)
	const s = Math.floor(Date.now() / 1000)
	const ticket = ticketMod.signTicket(CERT, { c: channel, t: title, h: world.user.name, p: "fix-ward-5-road", s })
	const hostKey = recTicket.signHostKey(CERT, channel, world.user._id)
	return { channel, ticket, hostKey, s }
}

const realFetch = global.fetch
let world
test.beforeEach(() => {
	world = makeWorld()
	global.fetch = world.fetch
	recMod.replayListCache.clear()
	setEnv({ ...LIVE_ENV, ...REC_ENV })
})
test.after(() => {
	global.fetch = realFetch
})

// ------------------------------------------------------------------ SigV4 (AWS published examples)

const AWS_EX = { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1" }
const EX_NOW = new Date("2013-05-24T00:00:00Z")
const EX_HOST = "examplebucket.s3.amazonaws.com"
const sigOf = (h) => /Signature=([0-9a-f]{64})$/.exec(h.authorization)[1]

test("sigv4: presigned URL example (S3 docs, query-string auth)", () => {
	const url = sig.presignUrl({ host: EX_HOST, path: "/test.txt", creds: AWS_EX, expiresSec: 86400, now: EX_NOW })
	assert.equal(
		url,
		"https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
	)
})

test("sigv4: GET Object example (Range header)", () => {
	const h = sig.signHeaders({ method: "GET", host: EX_HOST, path: "/test.txt", headers: { Range: "bytes=0-9" }, creds: AWS_EX, now: EX_NOW })
	assert.equal(
		h.authorization,
		"AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
	)
	assert.equal(h["x-amz-content-sha256"], sig.EMPTY_SHA256)
	assert.equal(h["x-amz-date"], "20130524T000000Z")
})

test("sigv4: PUT Object example (test$file.text, storage class, payload hash)", () => {
	const h = sig.signHeaders({
		method: "PUT",
		host: EX_HOST,
		path: sig.keyPath("test$file.text"),
		headers: { Date: "Fri, 24 May 2013 00:00:00 GMT", "x-amz-storage-class": "REDUCED_REDUNDANCY" },
		payloadHash: sig.sha256Hex("Welcome to Amazon S3."),
		creds: AWS_EX,
		now: EX_NOW,
	})
	assert.equal(sig.keyPath("test$file.text"), "/test%24file.text")
	assert.equal(sigOf(h), "98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd")
})

test("sigv4: GET Bucket lifecycle example (empty query value)", () => {
	const h = sig.signHeaders({ method: "GET", host: EX_HOST, path: "/", query: { lifecycle: "" }, creds: AWS_EX, now: EX_NOW })
	assert.equal(sigOf(h), "fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543")
})

test("sigv4: Get Bucket (List Objects) example (sorted query)", () => {
	const h = sig.signHeaders({ method: "GET", host: EX_HOST, path: "/", query: { prefix: "J", "max-keys": "2" }, creds: AWS_EX, now: EX_NOW })
	assert.equal(sigOf(h), "34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7")
})

test("sigv4: uriEncode and ListObjectsV2 XML parsing", () => {
	assert.equal(sig.uriEncode("meta/a b+c~é"), "meta%2Fa%20b%2Bc~%C3%A9")
	assert.equal(sig.uriEncode("pp/r1/x_y-z.mp4", false), "pp/r1/x_y-z.mp4")
	const p = sig.parseListV2(
		"<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>tok&amp;1</NextContinuationToken><Contents><Key>meta/a&amp;b.json</Key><LastModified>2026-12-26T10:00:00.000Z</LastModified><Size>12</Size></Contents><Contents><Key>meta/c.json</Key><Size>3</Size></Contents></ListBucketResult>",
	)
	assert.deepEqual(p.objects.map((o) => o.key), ["meta/a&b.json", "meta/c.json"])
	assert.equal(p.objects[0].size, 12)
	assert.equal(p.truncated, true)
	assert.equal(p.nextToken, "tok&1")
})

test("sigv4: S3 helpers send signed PUT/GET/List and map 404 to null", async () => {
	const c = { ...AWS_EX, region: "eu-west-1", accessKeyId: "AKIDTESTONLY0000", bucket: BUCKET }
	await sig.s3PutJson(c, "meta/x.json", { a: 1 }, world.fetch)
	assert.deepEqual(await sig.s3GetJson(c, "meta/x.json", world.fetch), { a: 1 })
	assert.equal(await sig.s3GetJson(c, "meta/missing.json", world.fetch), null)
	const page = await sig.s3ListV2(c, { prefix: "meta/", maxKeys: 5 }, world.fetch)
	assert.deepEqual(page.objects.map((o) => o.key), ["meta/x.json"])
	const listCall = world.s3.find((x) => x.url.includes("list-type=2"))
	assert.match(listCall.url, /^https:\/\/experthub-live-replays-9658\.s3\.eu-west-1\.amazonaws\.com\/\?list-type=2&max-keys=5&prefix=meta%2F$/)
	assert.equal(world.s3[0].headers["content-type"], "application/json")
	assert.ok(!("host" in world.s3[0].headers))
})

// ------------------------------------------------------------------ recording config and Agora bodies

test("agora region code for AWS eu-west-1 is 4 (EU_WEST_1); config needs every LIVE_REC_* var", () => {
	assert.equal(recMod.AGORA_S3_REGION["eu-west-1"], 4)
	assert.equal(recMod.AGORA_VENDOR_S3, 1)
	assert.ok(recMod.recConfig())
	assert.equal(recMod.recConfig().agoraRegion, 4)
	for (const k of Object.keys(REC_ENV)) {
		setEnv({ ...LIVE_ENV, ...REC_ENV, [k]: "" })
		assert.equal(recMod.recConfig(), null, k)
	}
	setEnv({ ...LIVE_ENV, ...REC_ENV, LIVE_REC_REGION: "mars-north-1" })
	assert.equal(recMod.recConfig(), null)
	setEnv({ ...LIVE_ENV, ...REC_ENV, REPLAY_CDN_DOMAIN: "https://d123.cloudfront.net/" })
	assert.equal(recMod.recConfig().cdnDomain, "d123.cloudfront.net")
})

test("recorder uid cannot collide with the host (1001) or viewers (>= 100000)", () => {
	assert.notEqual(recMod.RECORDER_UID, 1001)
	assert.ok(recMod.RECORDER_UID > 0 && recMod.RECORDER_UID < 100000)
})

test("replay ids: letters/digits only, deterministic per channel, newest sorts first", () => {
	const a = recMod.makeReplayId(CERT, "pp1abcdefXYZ", 1766700000)
	const b = recMod.makeReplayId(CERT, "pp1abcdefXYZ", 1766700000)
	const newer = recMod.makeReplayId(CERT, "pp1zzzzzzXYZ", 1766703600)
	assert.equal(a, b)
	assert.match(a, recMod.REPLAY_ID_RE)
	assert.match(a, /^[A-Za-z0-9]+$/)
	assert.ok([a, newer].sort()[0] === newer)
})

test("acquire / start / stop request bodies match the Agora reference", () => {
	const rc = recMod.recConfig()
	assert.deepEqual(recMod.acquireBody("pp1chan", rc), { cname: "pp1chan", uid: "1002", clientRequest: { scene: 0, resourceExpiredHour: 24, region: "EU" } })
	const sb = recMod.startBody({ channel: "pp1chan", token: "007tok", layout: "portrait", id: "r8233300000abcdefgh", rc })
	assert.deepEqual(sb, {
		cname: "pp1chan",
		uid: "1002",
		clientRequest: {
			token: "007tok",
			recordingConfig: {
				channelType: 1,
				streamTypes: 2,
				maxIdleTime: 60,
				audioProfile: 1,
				videoStreamType: 0,
				subscribeAudioUids: ["1001"],
				subscribeVideoUids: ["1001"],
				transcodingConfig: {
					width: 720,
					height: 1280,
					fps: 15,
					bitrate: 1130,
					mixedVideoLayout: 3,
					backgroundColor: "#000000",
					layoutConfig: [{ uid: "1001", x_axis: 0, y_axis: 0, width: 1, height: 1, alpha: 1, render_mode: 1 }],
				},
			},
			recordingFileConfig: { avFileType: ["hls", "mp4"] },
			storageConfig: {
				vendor: 1,
				region: 4,
				bucket: BUCKET,
				accessKey: REC_ENV.LIVE_REC_AWS_KEY_ID,
				secretKey: REC_ENV.LIVE_REC_AWS_SECRET,
				fileNamePrefix: ["pp", "r8233300000abcdefgh"],
			},
		},
	})
	for (const seg of sb.clientRequest.storageConfig.fileNamePrefix) assert.match(seg, /^[A-Za-z0-9]+$/)
	const land = recMod.startBody({ channel: "c", token: "t", layout: "landscape", id: "r1", rc }).clientRequest.recordingConfig.transcodingConfig
	assert.equal(land.width, 1280)
	assert.equal(land.height, 720)
	assert.deepEqual(recMod.stopBody("pp1chan"), { cname: "pp1chan", uid: "1002", clientRequest: { async_stop: false } })
})

test("file lists: Agora names -> S3 keys, MP4 parts in order, playback URLs", () => {
	const id = "r8233300000abcdefgh"
	const files = recMod.filesFromAgora(id, [
		{ fileName: "SID_pp1chan.m3u8" },
		{ fileName: `pp/${id}/SID_pp1chan_1.mp4` },
		{ fileName: "SID_pp1chan_0.mp4" },
		{ fileName: "../evil.mp4" },
	])
	assert.deepEqual(files.map((f) => f.key), [`pp/${id}/SID_pp1chan.m3u8`, `pp/${id}/SID_pp1chan_1.mp4`, `pp/${id}/SID_pp1chan_0.mp4`])
	assert.deepEqual(recMod.mp4Keys({ files }), [`pp/${id}/SID_pp1chan_0.mp4`, `pp/${id}/SID_pp1chan_1.mp4`])
	assert.deepEqual(recMod.agoraFileList({ fileList: "x.m3u8" }), [{ fileName: "x.m3u8" }])
	const rc = recMod.recConfig()
	const url = recMod.replayUrl(rc, `pp/${id}/SID_pp1chan_0.mp4`, new Date("2026-12-26T12:00:00Z"))
	assert.match(url, new RegExp(`^https://${S3HOST.replace(/\./g, "\\.")}/pp/${id}/SID_pp1chan_0\\.mp4\\?X-Amz-Algorithm=AWS4-HMAC-SHA256&`))
	assert.match(url, /X-Amz-Expires=21600&/)
	assert.ok(!url.includes(REC_ENV.LIVE_REC_AWS_SECRET))
	setEnv({ ...LIVE_ENV, ...REC_ENV, REPLAY_CDN_DOMAIN: "replays.example.net" })
	assert.equal(recMod.replayUrl(recMod.recConfig(), `pp/${id}/a_0.mp4`), `https://replays.example.net/pp/${id}/a_0.mp4`)
	assert.equal(recMod.durationSec({ startedAt: "2026-12-26T10:00:00Z", endedAt: "2026-12-26T10:12:05Z" }), 725)
	assert.equal(recMod.durationSec({ startedAt: "2026-12-26T10:00:00Z", endedAt: null }), null)
})

test("host key and recording ticket: valid, tamper-proof, expire, bound to the channel", () => {
	const hk = recTicket.signHostKey(CERT, "pp1chan", "member123")
	assert.deepEqual(recTicket.verifyHostKey(CERT, hk, "pp1chan").u, "member123")
	assert.equal(recTicket.verifyHostKey(CERT, hk, "pp1other"), null)
	assert.equal(recTicket.verifyHostKey("0".repeat(32), hk, "pp1chan"), null)
	assert.equal(recTicket.verifyHostKey(CERT, hk, "pp1chan", Math.floor(Date.now() / 1000) + 3600), null)
	const rec = recTicket.signRecTicket(CERT, { i: "r1", c: "pp1chan", r: "RES", s: "SID", u: "member123" })
	assert.equal(recTicket.verifyRecTicket(CERT, rec).s, "SID")
	const [p, m] = rec.split(".")
	const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, "base64url")), u: "someoneelse" })).toString("base64url") + "." + m
	assert.equal(recTicket.verifyRecTicket(CERT, forged), null)
	assert.equal(recTicket.verifyRecTicket(CERT, hk), null, "a host key is not a recording ticket")
})

// ------------------------------------------------------------------ routes

test("status: replays true only when every LIVE_REC_* is set; values never returned", async () => {
	let r = await call("status", {})
	assert.equal(r.body.enabled, true)
	assert.equal(r.body.replays, true)
	assert.ok(!JSON.stringify(r.body).includes(REC_ENV.LIVE_REC_AWS_SECRET))
	assert.ok(!JSON.stringify(r.body).includes(BUCKET))
	setEnv({ ...LIVE_ENV, LIVE_REC_AWS_KEY_ID: "x", LIVE_REC_BUCKET: BUCKET, LIVE_REC_REGION: "eu-west-1" })
	r = await call("status", {})
	assert.equal(r.body.enabled, true)
	assert.equal(r.body.replays, false)
	setEnv({ ...REC_ENV })
	r = await call("status", {})
	assert.equal(r.body.enabled, false)
	assert.equal(r.body.replays, false)
})

test("start: hostKey only when replays are configured (live streaming otherwise unchanged)", async () => {
	const body = { title: "Road protest", acceptedRules: true }
	let r = await call("start", { method: "POST", body, headers: { authorization: "Bearer tok" } })
	assert.equal(r.statusCode, 200)
	assert.ok(recTicket.verifyHostKey(CERT, r.body.hostKey, r.body.channel))
	setEnv({ ...LIVE_ENV })
	r = await call("start", { method: "POST", body, headers: { authorization: "Bearer tok" } })
	assert.equal(r.statusCode, 200)
	assert.equal(r.body.hostKey, undefined)
	assert.ok(r.body.token && r.body.channel && r.body.ticket)
	assert.equal(world.agora.length, 0, "going live never calls Cloud Recording")
})

test("record start: acquire + start with the documented bodies, meta written, retry is idempotent", async () => {
	const s = liveSession(world)
	const { value: r, logs } = await quiet(() => call("record", { method: "POST", body: { action: "start", channel: s.channel, ticket: s.ticket, hostKey: s.hostKey, layout: "landscape" } }))
	assert.equal(r.statusCode, 200, JSON.stringify(r.body))
	const id = r.body.replay.id
	assert.equal(id, recMod.makeReplayId(CERT, s.channel, s.s))
	assert.ok(recTicket.verifyRecTicket(CERT, r.body.replay.rec))
	assert.deepEqual(world.agora.map((a) => a.url), [`/v1/apps/${APP_ID}/cloud_recording/acquire`, `/v1/apps/${APP_ID}/cloud_recording/resourceid/RES-abc123/mode/mix/start`])
	assert.equal(world.agora[0].auth, "Basic " + Buffer.from("cust-id-test:cust-secret-test").toString("base64"))
	const start = world.agora[1].body
	assert.equal(start.cname, s.channel)
	assert.equal(start.uid, "1002")
	assert.ok(start.clientRequest.token.startsWith("007"))
	assert.equal(start.clientRequest.recordingConfig.transcodingConfig.width, 1280)
	assert.deepEqual(start.clientRequest.storageConfig.fileNamePrefix, ["pp", id])
	const meta = JSON.parse(world.objects.get(`meta/${id}.json`).body)
	assert.equal(meta.title, "Road protest in Ward 5")
	assert.equal(meta.hostName, "Ada")
	assert.equal(meta.hostId, "member123")
	assert.equal(meta.petitionSlug, "fix-ward-5-road")
	assert.equal(meta.petitionLink, "https://peoplespower.live/campaigns/fix-ward-5-road")
	assert.equal(meta.channel, s.channel)
	assert.equal(meta.resourceId, "RES-abc123")
	assert.equal(meta.sid, "SID789")
	assert.equal(meta.endedAt, null)
	assert.equal(meta.removed, false)
	assert.deepEqual(meta.files, [])
	assert.ok(!logs.join(" ").includes(REC_ENV.LIVE_REC_AWS_SECRET))
	// The same host retrying gets the same recording, no second Agora start.
	const again = await call("record", { method: "POST", body: { action: "start", channel: s.channel, ticket: s.ticket, hostKey: s.hostKey } })
	assert.equal(again.statusCode, 200)
	assert.equal(again.body.replay.id, id)
	assert.equal(world.agora.length, 2)
})

test("record start: rejects bad host keys; Agora failure -> 502 and no meta; meta failure stops the recording", async () => {
	const s = liveSession(world)
	let r = (await quiet(() => call("record", { method: "POST", body: { action: "start", channel: s.channel, ticket: s.ticket, hostKey: "nope.nope" } }))).value
	assert.equal(r.statusCode, 401)
	assert.equal(r.body.reason, "invalid_host_key")
	const other = liveSession(world, "Another stream")
	r = (await quiet(() => call("record", { method: "POST", body: { action: "start", channel: s.channel, ticket: s.ticket, hostKey: other.hostKey } }))).value
	assert.equal(r.statusCode, 401)
	world.failStart = true
	r = (await quiet(() => call("record", { method: "POST", body: { action: "start", channel: s.channel, ticket: s.ticket, hostKey: s.hostKey } }))).value
	assert.equal(r.statusCode, 502)
	assert.equal(r.body.error, "record_failed")
	assert.equal(r.body.reason, "agora_start_400_code_2")
	assert.equal(r.body.detail, "bad")
	assert.equal([...world.objects.keys()].filter((k) => k.startsWith("meta/")).length, 0, "no metadata for a failed start")
	world.failStart = false
	world.failPut = true
	world.agora = []
	r = (await quiet(() => call("record", { method: "POST", body: { action: "start", channel: s.channel, ticket: s.ticket, hostKey: s.hostKey } }))).value
	assert.equal(r.statusCode, 502)
	assert.ok(world.agora.some((a) => a.url.endsWith("/mode/mix/stop")), "recording is stopped when its metadata cannot be saved")
	assert.equal(r.body.reason, "s3_meta_403")
})

test("record start failure reasons: safe codes for the studio note, logged with console.error, no secrets", async () => {
	const s = liveSession(world)
	const start = () => quiet(() => call("record", { method: "POST", body: { action: "start", channel: s.channel, ticket: s.ticket, hostKey: s.hostKey } }))
	const SECRETS = [REC_ENV.LIVE_REC_AWS_SECRET, REC_ENV.LIVE_REC_AWS_KEY_ID, LIVE_ENV.AGORA_CUSTOMER_SECRET, LIVE_ENV.AGORA_APP_CERTIFICATE, "Basic "]
	const check = (out, status, reason, detail) => {
		assert.equal(out.value.statusCode, status, reason)
		assert.equal(out.value.body.reason, reason)
		assert.equal(out.value.body.detail, detail)
		const line = out.logs.find((l) => l.startsWith("live_record_start_failed "))
		assert.ok(line, "logged")
		assert.equal(JSON.parse(line.slice("live_record_start_failed ".length)).code, reason)
		const all = JSON.stringify(out.value.body) + out.logs.join("\n")
		for (const x of SECRETS) assert.ok(!all.includes(x), "leaked " + x.slice(0, 4))
		assert.match(reason, /^[a-z0-9_]+$/)
	}
	// Cloud Recording not enabled on the project (Agora code 62 on acquire).
	world.acquireReply = { status: 400, body: { code: 62, reason: "cloud recording not enabled <script>" } }
	check(await start(), 502, "agora_acquire_400_code_62", "cloud recording not enabled script")
	// Wrong Customer ID / Secret (Agora answers 401 with a message, no code).
	world.acquireReply = { status: 401, body: { message: "Invalid authentication credentials" } }
	check(await start(), 502, "agora_acquire_401", "Invalid authentication credentials")
	world.acquireReply = { status: 500, body: { code: 2 } }
	check(await start(), 502, "agora_acquire_500_code_2", undefined)
	world.acquireReply = { status: 200, body: { cname: s.channel } }
	check(await start(), 502, "agora_acquire_no_resource", undefined)
	world.acquireReply = null
	// Timeout / network on acquire.
	world.acquireThrow = Object.assign(new Error("aborted"), { name: "AbortError" })
	check(await start(), 502, "agora_acquire_timeout", undefined)
	world.acquireThrow = new TypeError("fetch failed")
	check(await start(), 502, "agora_acquire_network", undefined)
	world.acquireThrow = null
	// S3 refuses the metadata read (e.g. missing s3:ListBucket makes a missing key a 403): Agora is never called.
	world.agora = []
	world.getStatus = 403
	check(await start(), 502, "s3_meta_read_403", undefined)
	assert.equal(world.agora.length, 0)
	world.getStatus = 0
	// Bad ticket / not configured.
	const bad = await quiet(() => call("record", { method: "POST", body: { action: "start", channel: s.channel, ticket: "x.y", hostKey: s.hostKey } }))
	check(bad, 400, "invalid_ticket", undefined)
	setEnv({ ...LIVE_ENV })
	check(await start(), 503, "not_configured", undefined)
	setEnv({ ...LIVE_ENV, ...REC_ENV })
	// It works again afterwards.
	const ok = await start()
	assert.equal(ok.value.statusCode, 200)
})

test("record start failures are written to S3 as diag/<ISO time>-<id>.json; no secrets; best effort; capped", async () => {
	const s = liveSession(world)
	const id = recMod.makeReplayId(CERT, s.channel, s.s)
	let ipN = 0
	const start = (extra = {}, ip) =>
		quiet(() => call("record", { method: "POST", ip: ip || `10.9.${Math.floor(ipN / 200)}.${ipN++ % 200}`, body: { action: "start", channel: s.channel, ticket: s.ticket, hostKey: s.hostKey, ...extra } }))
	const diagKeys = () => [...world.objects.keys()].filter((k) => k.startsWith("diag/"))
	const clearDiag = () => diagKeys().forEach((k) => world.objects.delete(k))
	const only = () => {
		const keys = diagKeys()
		assert.equal(keys.length, 1, keys.join(","))
		assert.match(keys[0], new RegExp(`^diag/\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z-(${id}|unknown)\\.json$`))
		const d = JSON.parse(world.objects.get(keys[0]).body)
		assert.equal(keys[0], `diag/${d.at}-${d.id}.json`)
		const text = JSON.stringify(d)
		for (const x of [REC_ENV.LIVE_REC_AWS_SECRET, REC_ENV.LIVE_REC_AWS_KEY_ID, LIVE_ENV.AGORA_CUSTOMER_SECRET, LIVE_ENV.AGORA_APP_CERTIFICATE, "SHOULD-NOT-APPEAR", "007e", s.hostKey, s.ticket, "Basic"]) assert.ok(!text.includes(x), "leaked " + String(x).slice(0, 6))
		clearDiag()
		return d
	}
	clearDiag()
	// acquire: Cloud Recording not enabled (code 62). Other fields of Agora's body are never copied.
	world.acquireReply = { status: 400, body: { code: 62, reason: "cloud recording not enabled", token: "SHOULD-NOT-APPEAR", extra: { a: "SHOULD-NOT-APPEAR" } } }
	let r = await start()
	assert.equal(r.value.statusCode, 502)
	let d = only()
	assert.deepEqual(Object.keys(d).sort(), ["agoraCode", "agoraReason", "at", "channel", "code", "httpStatus", "id", "reason", "step"])
	assert.equal(d.id, id)
	assert.equal(d.step, "acquire")
	assert.equal(d.httpStatus, 400)
	assert.equal(d.agoraCode, 62)
	assert.equal(d.code, "agora_acquire_400_code_62")
	assert.equal(d.reason, "agora_acquire_400_code_62: cloud recording not enabled")
	assert.equal(d.agoraReason, "cloud recording not enabled")
	assert.equal(d.channel, s.channel)
	assert.ok(!Number.isNaN(Date.parse(d.at)))
	// acquire: 401 with Agora's message, no code.
	world.acquireReply = { status: 401, body: { message: "Invalid authentication credentials" } }
	await start()
	d = only()
	assert.deepEqual([d.step, d.httpStatus, d.agoraCode, d.agoraReason], ["acquire", 401, null, "Invalid authentication credentials"])
	// Long Agora text: capped at 200 characters.
	world.acquireReply = { status: 400, body: { code: 2, message: "x".repeat(500) } }
	await start()
	d = only()
	assert.equal(d.agoraReason.length, 200)
	assert.ok(d.reason.length <= 200)
	world.acquireReply = null
	// timeout
	world.acquireThrow = Object.assign(new Error("aborted"), { name: "AbortError" })
	await start()
	d = only()
	assert.deepEqual([d.step, d.httpStatus, d.agoraCode, d.code], ["acquire", null, null, "agora_acquire_timeout"])
	world.acquireThrow = null
	// start
	world.failStart = true
	await start()
	d = only()
	assert.deepEqual([d.step, d.httpStatus, d.agoraCode, d.agoraReason, d.code], ["start", 400, 2, "bad", "agora_start_400_code_2"])
	world.failStart = false
	// meta (S3 refuses the read before Agora is called)
	world.getStatus = 403
	await start()
	d = only()
	assert.deepEqual([d.step, d.httpStatus, d.agoraCode, d.code], ["meta", 403, null, "s3_meta_read_403"])
	assert.equal(d.agoraReason, undefined)
	world.getStatus = 0
	// auth: bad host key (replay id still known from the valid ticket); bad channel (id unknown)
	await start({ hostKey: "nope.nope" })
	d = only()
	assert.deepEqual([d.step, d.id, d.code, d.httpStatus], ["auth", id, "invalid_host_key", null])
	await start({ channel: "not a channel", ticket: "x" })
	d = only()
	assert.deepEqual([d.step, d.id, d.code], ["auth", "unknown", "invalid_channel"])
	assert.equal(d.channel, undefined)
	// Best effort: when S3 refuses the diag write too, the answer is unchanged and nothing throws.
	world.failStart = true
	world.failPut = true
	r = await start()
	assert.equal(r.value.statusCode, 502)
	assert.equal(r.value.body.reason, "agora_start_400_code_2")
	assert.equal(diagKeys().length, 0)
	world.failStart = false
	world.failPut = false
	// Not configured: nowhere to write (no S3 config), still answered.
	setEnv({ ...LIVE_ENV })
	r = await start()
	assert.equal(r.value.statusCode, 503)
	assert.equal(diagKeys().length, 0)
	setEnv({ ...LIVE_ENV, ...REC_ENV })
	// Capped: at most 10 diag files per IP an hour, so bad requests cannot fill the bucket.
	world.acquireReply = { status: 500, body: { code: 2 } }
	const seen = new Set()
	for (let i = 0; i < 14; i++) {
		await start({}, "10.250.0.1")
		diagKeys().forEach((k) => seen.add(k))
		await new Promise((res) => setTimeout(res, 2))
	}
	assert.ok(seen.size >= 1 && seen.size <= 10, String(seen.size))
	world.acquireReply = null
	// Success writes no diag file.
	clearDiag()
	r = await start()
	assert.equal(r.value.statusCode, 200)
	assert.equal(diagKeys().length, 0)
})

test("studio note text: reason + Agora short text, cleaned; falls back to error / http status", () => {
	const { replayFailText } = require(path.join(SRC, "utils/live/recordFail.ts"))
	assert.equal(replayFailText({ error: "record_failed", reason: "agora_acquire_400_code_62", detail: "cloud recording not enabled" }, 502), "agora_acquire_400_code_62: cloud recording not enabled")
	assert.equal(replayFailText({ error: "record_failed", reason: "s3_meta_read_403" }, 502), "s3_meta_read_403")
	assert.equal(replayFailText({ error: "rate_limited" }, 429), "rate_limited")
	assert.equal(replayFailText(null, 504), "http_504")
	assert.equal(replayFailText({ reason: "<b>x</b>" }, 502), "bxb")
	assert.equal(replayFailText({ reason: "agora_acquire_400", detail: "y".repeat(300) }, 502).length, "agora_acquire_400: ".length + 80)
})

test("record stop: Agora stop (sync) then endedAt + files saved; works even if Agora already stopped", async () => {
	const s = liveSession(world)
	const start = (await quiet(() => call("record", { method: "POST", body: { action: "start", channel: s.channel, ticket: s.ticket, hostKey: s.hostKey } }))).value
	const id = start.body.replay.id
	world.stopFileList = [
		{ fileName: `SID789_${s.channel}.m3u8`, trackType: "audio_and_video", uid: "0", mixedAllUser: true, isPlayable: true, sliceStartTime: 1 },
		{ fileName: `SID789_${s.channel}_0.mp4`, trackType: "audio_and_video", uid: "0", mixedAllUser: true, isPlayable: true, sliceStartTime: 1 },
	]
	const r = await call("record", { method: "POST", body: { action: "stop", rec: start.body.replay.rec } })
	assert.equal(r.statusCode, 200)
	const stopCall = world.agora.find((a) => a.url.endsWith("/stop"))
	assert.equal(stopCall.url, `/v1/apps/${APP_ID}/cloud_recording/resourceid/RES-abc123/sid/SID789/mode/mix/stop`)
	assert.deepEqual(stopCall.body, { cname: s.channel, uid: "1002", clientRequest: { async_stop: false } })
	const meta = JSON.parse(world.objects.get(`meta/${id}.json`).body)
	assert.ok(meta.endedAt)
	assert.deepEqual(recMod.mp4Keys(meta), [`pp/${id}/SID789_${s.channel}_0.mp4`])
	assert.equal(meta.uploadingStatus, "uploaded")

	// Second stream: Agora says 404 (it already left after maxIdleTime) -> still marked ended.
	const s2 = liveSession(world, "Second")
	const st2 = (await quiet(() => call("record", { method: "POST", body: { action: "start", channel: s2.channel, ticket: s2.ticket, hostKey: s2.hostKey } }))).value
	world.stopStatus = 404
	const r2 = (await quiet(() => call("record", { method: "POST", body: { action: "stop", rec: st2.body.replay.rec } }))).value
	assert.equal(r2.statusCode, 200)
	assert.ok(JSON.parse(world.objects.get(`meta/${st2.body.replay.id}.json`).body).endedAt)
	// Invalid ticket
	const bad = await call("record", { method: "POST", body: { action: "stop", rec: "x.y" } })
	assert.equal(bad.statusCode, 401)
})

function putMeta(id, over = {}) {
	const m = {
		v: 1,
		id,
		title: "T " + id,
		hostName: "Ada",
		hostId: "member123",
		petitionSlug: null,
		petitionLink: null,
		channel: "pp1abcdefQUJD",
		layout: "portrait",
		startedAt: new Date(Date.now() - 3600e3).toISOString(),
		endedAt: new Date(Date.now() - 3000e3).toISOString(),
		resourceId: "RES",
		sid: "SID",
		files: [{ key: `pp/${id}/SID_c_0.mp4`, type: "mp4" }],
		removed: false,
		...over,
	}
	world.objects.set(`meta/${id}.json`, { body: JSON.stringify(m) })
	return m
}
const rid = (startSec, tail) => recMod.makeReplayId(CERT, tail, startSec)

test("replays list: newest first, skips removed and no-MP4, finds late MP4s in S3, max 50, no private fields", async () => {
	const now = Math.floor(Date.now() / 1000)
	const older = rid(now - 7200, "a")
	const newer = rid(now - 60, "b")
	const removed = rid(now - 30, "c")
	const pending = rid(now - 10, "d")
	const late = rid(now - 20, "e")
	putMeta(older)
	putMeta(newer)
	putMeta(removed, { removed: true })
	putMeta(pending, { files: [], endedAt: null })
	putMeta(late, { files: [] })
	world.objects.set(`pp/${late}/SID_c_0.mp4`, { body: "mp4data" })
	const r = await call("replays", { headers: MEMBER })
	assert.equal(r.statusCode, 200)
	assert.deepEqual(r.body.replays.map((x) => x.id), [late, newer, older])
	assert.deepEqual(Object.keys(r.body.replays[0]).sort(), ["durationSec", "endedAt", "hostName", "id", "layout", "petitionSlug", "startedAt", "title"])
	assert.ok(!JSON.stringify(r.body).includes("member123"))
	// The late MP4 was written back into its metadata.
	assert.equal(recMod.mp4Keys(JSON.parse(world.objects.get(`meta/${late}.json`).body)).length, 1)
	// 60 replays -> 50
	recMod.replayListCache.clear()
	for (let i = 0; i < 60; i++) putMeta(rid(now - 100000 - i * 60, "x" + i))
	const r2 = await call("replays", { headers: MEMBER })
	assert.equal(r2.body.replays.length, 50)
	assert.equal(r2.body.replays[0].id, late)
})

test("replay: presigned MP4 (6 h) or CDN URL; ready false while saving; removed -> 404", async () => {
	const now = Math.floor(Date.now() / 1000)
	const id = rid(now - 600, "one")
	putMeta(id, { petitionSlug: "fix-road" })
	let r = await call("replay", { query: { id }, headers: MEMBER })
	assert.equal(r.statusCode, 200)
	assert.equal(r.body.replay.ready, true)
	assert.match(r.body.replay.url, /X-Amz-Expires=21600/)
	assert.equal(r.body.replay.parts.length, 1)
	assert.equal(r.body.replay.channel, "pp1abcdefQUJD")
	assert.equal(r.body.replay.hostId, undefined)
	assert.equal(r.body.replay.resourceId, undefined)
	setEnv({ ...LIVE_ENV, ...REC_ENV, REPLAY_CDN_DOMAIN: "replays.example.net" })
	r = await call("replay", { query: { id }, headers: MEMBER })
	assert.equal(r.body.replay.url, `https://replays.example.net/pp/${id}/SID_c_0.mp4`)
	const saving = rid(now - 30, "two")
	putMeta(saving, { files: [] })
	r = await call("replay", { query: { id: saving }, headers: MEMBER })
	assert.equal(r.body.replay.ready, false)
	assert.equal(r.body.replay.url, null)
	putMeta(id, { removed: true })
	r = await call("replay", { query: { id }, headers: MEMBER })
	assert.equal(r.statusCode, 404)
	r = await call("replay", { query: { id: "../../etc" }, headers: MEMBER })
	assert.equal(r.statusCode, 400)
})

test("remove: host with recording ticket, moderator with LIVE_ADMIN_SECRET; files never deleted", async () => {
	const s = liveSession(world)
	const start = (await quiet(() => call("record", { method: "POST", body: { action: "start", channel: s.channel, ticket: s.ticket, hostKey: s.hostKey } }))).value
	const id = start.body.replay.id
	world.objects.set(`pp/${id}/SID789_x_0.mp4`, { body: "mp4" })
	const r = (await quiet(() => call("record", { method: "POST", body: { action: "remove", rec: start.body.replay.rec } }))).value
	assert.equal(r.statusCode, 200)
	let meta = JSON.parse(world.objects.get(`meta/${id}.json`).body)
	assert.equal(meta.removed, true)
	assert.equal(meta.removedBy, "host")
	assert.ok(world.objects.has(`pp/${id}/SID789_x_0.mp4`))
	assert.equal(world.s3.filter((x) => x.method === "DELETE").length, 0)

	const other = rid(Math.floor(Date.now() / 1000) - 99, "mod")
	putMeta(other)
	let a = await call("admin", { method: "POST", body: { replay: other } })
	assert.equal(a.statusCode, 401)
	a = (await quiet(() => call("admin", { method: "POST", body: { replay: other }, headers: { "x-live-admin-secret": LIVE_ENV.LIVE_ADMIN_SECRET } }))).value
	assert.equal(a.statusCode, 200)
	assert.deepEqual(a.body, { ok: true, removed: other })
	meta = JSON.parse(world.objects.get(`meta/${other}.json`).body)
	assert.equal(meta.removedBy, "moderator")
	a = await call("admin", { method: "POST", body: { replay: "bad" }, headers: { "x-live-admin-secret": LIVE_ENV.LIVE_ADMIN_SECRET } })
	assert.equal(a.statusCode, 400)
})

test("report: a replay id is logged for moderators", async () => {
	const s = liveSession(world)
	const id = rid(1766700000, "rep")
	const { value: r, logs } = await quiet(() => call("report", { method: "POST", body: { channel: s.channel, reason: "privacy", replay: id } }))
	assert.equal(r.statusCode, 200)
	const line = logs.find((l) => l.startsWith("live_report "))
	assert.equal(JSON.parse(line.slice(12)).replay, id)
})

test("private replays list (REPLAY_LIST_PUBLIC false): signed out -> 401 login_required before cache and S3; cookie or Bearer both work", async () => {
	const now = Math.floor(Date.now() / 1000)
	putMeta(rid(now - 60, "auth1"))
	// No token at all: refused without asking the backend or S3.
	let r = await callList(false, {})
	assert.equal(r.statusCode, 401)
	assert.deepEqual(r.body, { error: "login_required" })
	assert.equal(world.s3.length, 0)
	assert.equal(world.authCalls.length, 0)
	// Signed in: list built and cached.
	r = await callList(false, { headers: MEMBER })
	assert.equal(r.statusCode, 200)
	assert.equal(r.body.replays.length, 1)
	assert.deepEqual(world.authCalls, ["Bearer member-token"])
	const s3Before = world.s3.length
	// The cached list is never served to signed-out or expired callers.
	r = await callList(false, {})
	assert.equal(r.statusCode, 401)
	r = await callList(false, { headers: { authorization: "Bearer expired-token" } })
	assert.equal(r.statusCode, 401)
	assert.deepEqual(r.body, { error: "login_required" })
	// Signed in via the __ed_KEY cookie: served from the cache (no new S3 calls).
	r = await callList(false, { cookies: { __ed_KEY: "cookie-token" } })
	assert.equal(r.statusCode, 200)
	assert.equal(r.body.replays.length, 1)
	assert.equal(world.s3.length, s3Before)
	assert.equal(world.authCalls[world.authCalls.length - 1], "Bearer cookie-token")
	// Backend down -> 502 auth_unavailable (cache still not served).
	r = await callList(false, { headers: { authorization: "Bearer backend-down" } })
	assert.equal(r.statusCode, 502)
	assert.deepEqual(r.body, { error: "auth_unavailable" })
	r = await callList(false, { headers: { authorization: "Bearer network-down" } })
	assert.equal(r.statusCode, 502)
	assert.equal(r.body.error, "auth_unavailable")
	assert.equal(r.headers["cache-control"], "private, no-store")
})

test("replay: signed out / expired / backend down -> 200 locked public metadata, no URL, hostId or channel", async () => {
	const id = rid(Math.floor(Date.now() / 1000) - 600, "auth2")
	putMeta(id, { petitionSlug: "fix-road" })
	const PUBLIC_KEYS = ["durationSec", "endedAt", "hostName", "id", "layout", "locked", "parts", "petitionSlug", "startedAt", "title", "url"]
	for (const headers of [{}, { authorization: "Bearer expired-token" }, { authorization: "Bearer undefined" }, { authorization: "Bearer backend-down" }, { authorization: "Bearer network-down" }]) {
		world.s3 = []
		const r = await call("replay", { query: { id }, headers })
		assert.equal(r.statusCode, 200, JSON.stringify(headers))
		const rep = r.body.replay
		assert.deepEqual(Object.keys(rep).sort(), PUBLIC_KEYS)
		assert.equal(rep.locked, true)
		assert.equal(rep.url, null)
		assert.deepEqual(rep.parts, [])
		assert.equal(rep.id, id)
		assert.equal(rep.title, "T " + id)
		assert.equal(rep.hostName, "Ada")
		assert.equal(rep.petitionSlug, "fix-road")
		assert.equal(rep.durationSec, 600)
		const text = JSON.stringify(r.body)
		for (const secret of ["X-Amz", "amazonaws", ".mp4", "member123", "pp1abcdefQUJD", "RES", "SID"]) assert.ok(!text.includes(secret), secret)
		// Only the metadata file is read: no file listing, no writes.
		assert.deepEqual(world.s3.map((x) => [x.method, new URL(x.url).pathname]), [["GET", `/meta/${id}.json`]])
	}
	// Signed out and removed or unknown -> 404 as before.
	putMeta(id, { removed: true })
	let r = await call("replay", { query: { id } })
	assert.equal(r.statusCode, 404)
	r = await call("replay", { query: { id: rid(1766700000, "nope") } })
	assert.equal(r.statusCode, 404)
	r = await call("replay", { query: { id: "../../etc" } })
	assert.equal(r.statusCode, 400)
	// Signed in (cookie): unchanged, presigned URL.
	putMeta(id)
	r = await call("replay", { query: { id }, cookies: { __ed_KEY: "cookie-token" } })
	assert.equal(r.statusCode, 200)
	assert.equal(r.body.replay.locked, false)
	assert.match(r.body.replay.url, /X-Amz-Signature=/)
	assert.equal(r.body.replay.channel, "pp1abcdefQUJD")
})

test("replays list is public (owner: show replay list): signed-out callers get metadata only; false still needs login", async () => {
	const access = require(path.join(SRC, "utils/live/replayAccess.ts"))
	assert.equal(access.REPLAY_LIST_PUBLIC, true)
	assert.equal(recMod.REPLAY_LIST_PUBLIC, true)
	const id = rid(Math.floor(Date.now() / 1000) - 60, "pub1")
	putMeta(id, { petitionSlug: "fix-road" })
	world.objects.set(`pp/${id}/SID_c_0.mp4`, { body: "mp4" })
	// Default route (follows the constant): signed out -> 200, without asking the backend.
	for (const opts of [{}, { headers: { authorization: "Bearer expired-token" } }]) {
		recMod.replayListCache.clear()
		const r = await call("replays", opts)
		assert.equal(r.statusCode, 200)
		assert.equal(r.body.replays.length, 1)
		assert.deepEqual(Object.keys(r.body.replays[0]).sort(), ["durationSec", "endedAt", "hostName", "id", "layout", "petitionSlug", "startedAt", "title"])
		const text = JSON.stringify(r.body)
		for (const secret of ["X-Amz", "amazonaws", ".mp4", "http", "member123", "hostId", "pp1abcdefQUJD", "channel", "RES", "SID", "url"]) assert.ok(!text.includes(secret), secret)
	}
	assert.equal(world.authCalls.length, 0)
	// Served from the cache to the next signed-out visitor too (same public metadata).
	const s3Before = world.s3.length
	let r = await call("replays", {})
	assert.equal(r.statusCode, 200)
	assert.equal(world.s3.length, s3Before)
	// Switch back to private: signed out -> 401 (even with a cached list).
	r = await callList(false, {})
	assert.equal(r.statusCode, 401)
	assert.deepEqual(r.body, { error: "login_required" })
	// Client side: how the /live Replays section loads.
	assert.equal(replayClient.replayListMode("", false), "login")
	assert.equal(replayClient.replayListMode("", true), "public")
	assert.equal(replayClient.replayListMode("tok", false), "member")
	assert.equal(replayClient.replayListMode("tok", true), "member")
})

test("watch page log-in pop-up helpers: who is signed out, return link keeps the ?t= ticket", () => {
	const links = require(path.join(SRC, "utils/live/authLinks.ts"))
	const { safeNext } = require(path.join(SRC, "utils/authFlow.ts"))
	assert.equal(links.viewerSignedOut("ready", false, true), true, "expired sign-in: comments say no member")
	assert.equal(links.viewerSignedOut("ready", true, true), false)
	assert.equal(links.viewerSignedOut("unavailable", false, false), true)
	assert.equal(links.viewerSignedOut("unavailable", false, true), false)
	assert.equal(links.viewerSignedOut("connecting", false, false), null)
	const here = links.currentPath({ pathname: "/live/pp1abcdefQUJD", search: "?t=eyJjIjoi.abc_-123" })
	assert.equal(here, "/live/pp1abcdefQUJD?t=eyJjIjoi.abc_-123")
	assert.equal(links.currentPath(undefined), "/live")
	for (const href of [links.loginHrefFor(here), links.signupHrefFor(here)]) {
		const u = new URL("http://x" + href)
		assert.equal(u.pathname, "/login")
		assert.equal(safeNext(u.searchParams.get("next")), here)
	}
	assert.equal(links.loginHrefFor(here), "/login?mode=login&next=%2Flive%2Fpp1abcdefQUJD%3Ft%3DeyJjIjoi.abc_-123")
	assert.equal(links.signupHrefFor(here), "/login?mode=signup&next=%2Flive%2Fpp1abcdefQUJD%3Ft%3DeyJjIjoi.abc_-123")
	// The replay links reuse the same helpers.
	assert.equal(replayClient.replayLoginHref("/live"), links.loginHrefFor("/live"))
	assert.equal(replayClient.replaySignupHref("/live"), links.signupHrefFor("/live"))
})

test("replay routes: no live config -> 503 replays_unavailable; non-GET -> 405", async () => {
	setEnv({ ...REC_ENV })
	for (const route of ["replays", "replay"]) {
		const r = await call(route, { headers: MEMBER, query: { id: rid(1766700000, "z") } })
		assert.equal(r.statusCode, 503, route)
		assert.deepEqual(r.body, { error: "replays_unavailable" })
	}
	setEnv({ ...LIVE_ENV, ...REC_ENV })
	const r = await call("replays", { method: "POST", headers: MEMBER })
	assert.equal(r.statusCode, 405)
	assert.equal(world.authCalls.length + world.s3.length, 0)
})

test("replayClient: login and sign-up links return to the page; Bearer header only with a token", () => {
	assert.equal(replayClient.replayLoginHref("/live"), "/login?mode=login&next=%2Flive")
	assert.equal(replayClient.replayLoginHref("/live/replay/r8233300000abcdefgh"), "/login?mode=login&next=%2Flive%2Freplay%2Fr8233300000abcdefgh")
	assert.equal(replayClient.replaySignupHref("/live/replay/r8233300000abcdefgh"), "/login?mode=signup&next=%2Flive%2Freplay%2Fr8233300000abcdefgh")
	// The login / sign-up pages (utils/authFlow safeNext) accept these return paths, so the member comes back.
	const { safeNext } = require(path.join(SRC, "utils/authFlow.ts"))
	for (const p of ["/live", "/live/replay/r8233300000abcdefgh"]) {
		for (const href of [replayClient.replayLoginHref(p), replayClient.replaySignupHref(p)]) {
			const u = new URL("http://x" + href)
			assert.equal(u.pathname, "/login")
			assert.ok(["login", "signup"].includes(u.searchParams.get("mode")))
			assert.equal(safeNext(u.searchParams.get("next")), p)
		}
	}
	assert.deepEqual(replayClient.replayHeaders("tok"), { accept: "application/json", authorization: "Bearer tok" })
	assert.deepEqual(replayClient.replayHeaders(""), { accept: "application/json" })
})

test("degrades quietly without LIVE_REC_*: replay routes 503, no Agora/S3 calls", async () => {
	setEnv({ ...LIVE_ENV })
	for (const [route, opts] of [
		["replays", {}],
		["replay", { query: { id: rid(1766700000, "z") } }],
		["record", { method: "POST", body: { action: "start" } }],
	]) {
		const r = await call(route, opts)
		assert.equal(r.statusCode, 503, route)
		assert.equal(r.body.error, "replays_unavailable")
	}
	const a = await call("admin", { method: "POST", body: { replay: rid(1766700000, "z") }, headers: { "x-live-admin-secret": LIVE_ENV.LIVE_ADMIN_SECRET } })
	assert.equal(a.statusCode, 503)
	assert.equal(world.agora.length + world.s3.length, 0)
})

// ------------------------------------------------------------------ browser helpers

test("replayClient: list cleaning, labels, layout hint, remembered tickets", () => {
	const ok = rid(1766700000, "ok")
	const list = replayClient.cleanReplayList({ replays: [{ id: ok, title: "A", hostName: "Ada", startedAt: "2026-12-26T10:00:00Z", durationSec: 725.4 }, { id: "../x", startedAt: "2026-12-26" }, null] })
	assert.equal(list.length, 1)
	assert.equal(list[0].durationSec, 725)
	assert.equal(replayClient.formatLength(725), "12:05")
	assert.equal(replayClient.formatLength(3729), "1:02:09")
	assert.equal(replayClient.formatLength(null), "")
	assert.equal(replayClient.layoutHint({ getSettings: () => ({ width: 720, height: 1280 }) }), "portrait")
	assert.equal(replayClient.layoutHint({ getSettings: () => ({ width: 1280, height: 720 }) }), "landscape")
	assert.equal(replayClient.layoutHint(null, { innerWidth: 390, innerHeight: 844 }), "portrait")
	const store = new Map()
	const fake = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) }
	replayClient.rememberRec(ok, "rec-ticket", fake)
	assert.equal(replayClient.recFor(ok, fake), "rec-ticket")
	replayClient.forgetRec(ok, fake)
	assert.equal(replayClient.recFor(ok, fake), null)
})
