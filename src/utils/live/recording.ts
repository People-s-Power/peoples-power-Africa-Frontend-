/**
 * Live replays: Agora Cloud Recording (composite / "mix" mode) into our own AWS S3 bucket, plus the small
 * metadata file per recording (S3 meta/<id>.json). Server-side only. See docs/GO_LIVE.md, "Replays".
 *
 * Off unless every LIVE_REC_* variable is set (recConfig() returns null); live streaming never depends on it.
 *
 * Agora REST reference used for every request/response shape below (Cloud Recording RESTful API):
 *   https://docs.agora.io/en/api-reference/api-ref/cloud-recording  (markdown export:
 *   https://docs-md.agora.io/en/cloud-recording/reference/restful-api.md)
 *   acquire  POST /v1/apps/{appid}/cloud_recording/acquire                          -> { cname, uid, resourceId }
 *   start    POST /v1/apps/{appid}/cloud_recording/resourceid/{rid}/mode/mix/start   -> { cname, uid, resourceId, sid }
 *   query    GET  /v1/apps/{appid}/cloud_recording/resourceid/{rid}/sid/{sid}/mode/mix/query
 *            -> { resourceId, sid, serverResponse: { status, fileListMode, fileList, sliceStartTime } }
 *   stop     POST /v1/apps/{appid}/cloud_recording/resourceid/{rid}/sid/{sid}/mode/mix/stop
 *            -> { resourceId, sid, serverResponse: { fileListMode: "json", fileList: [{ fileName, trackType, uid,
 *                 mixedAllUser, isPlayable, sliceStartTime }], uploadingStatus: "uploaded"|"backuped"|"unknown" } }
 * Composite-mode file names: <sid>_<cname>.m3u8, <sid>_<cname>_<utc>.ts, <sid>_<cname>_<index>.mp4
 *   (https://docs-md.agora.io/en/cloud-recording/develop/manage-files.md), under fileNamePrefix directories.
 */
import crypto from "crypto"
import type { NextApiRequest, NextApiResponse } from "next"
import { fetchWithTimeout } from "./agoraRest"
import { backendToken, verifyBackendUser } from "./auth"
import { buildRtcToken } from "./agoraToken"
import { S3Config, s3GetJson, s3ListV2, s3PresignGet, s3PutJson, s3PutObject } from "./awsSigV4"
import { HOST_UID, LiveConfig, liveConfig, TOKEN_TTL_SEC } from "./config"

/**
 * Agora's numeric `storageConfig.region` codes for Amazon S3 (vendor = 1), from
 * "Third-party cloud storage regions": https://docs.agora.io/en/realtime-media/cloud-recording/reference/region-vendor
 * Our bucket is in eu-west-1 -> 4 (EU_WEST_1).
 */
export const AGORA_S3_REGION: Record<string, number> = {
	"us-east-1": 0,
	"us-east-2": 1,
	"us-west-1": 2,
	"us-west-2": 3,
	"eu-west-1": 4,
	"eu-west-2": 5,
	"eu-west-3": 6,
	"eu-central-1": 7,
	"ap-southeast-1": 8,
	"ap-southeast-2": 9,
	"ap-northeast-1": 10,
	"ap-northeast-2": 11,
	"sa-east-1": 12,
	"ca-central-1": 13,
	"ap-south-1": 14,
	"af-south-1": 18,
	"ap-east-1": 19,
	"ap-northeast-3": 20,
	"eu-north-1": 21,
	"me-south-1": 22,
	"ap-southeast-3": 24,
	"eu-south-1": 25,
}
export const AGORA_VENDOR_S3 = 1

/**
 * RTC uid of the recorder inside the stream channel. Must differ from every other uid in the channel:
 * the host is HOST_UID (1001) and viewers get random uids of 100000 and above (api/live/token.ts).
 */
export const RECORDER_UID = 1002

/** Replay links handed out by /api/live/replay are valid this long (presigned S3 URLs). */
export const REPLAY_URL_TTL_SEC = 6 * 60 * 60

export type RecConfig = S3Config & { cdnDomain: string; agoraRegion: number }

const env = (k: string): string => (process.env[k] || "").trim()

/** The replay names checked by /api/live/status (names only; values are never returned). */
export const REC_ENV = ["LIVE_REC_AWS_KEY_ID", "LIVE_REC_AWS_SECRET", "LIVE_REC_BUCKET", "LIVE_REC_REGION"]

/** Replay config, or null when any LIVE_REC_* value is missing or not usable (replays then stay hidden). */
export function recConfig(): RecConfig | null {
	const accessKeyId = env("LIVE_REC_AWS_KEY_ID")
	const secretAccessKey = env("LIVE_REC_AWS_SECRET")
	const bucket = env("LIVE_REC_BUCKET")
	const region = env("LIVE_REC_REGION").toLowerCase()
	if (!accessKeyId || !secretAccessKey || !bucket || !region) return null
	if (!(region in AGORA_S3_REGION)) return null
	// Virtual-hosted-style S3 needs a DNS-compatible bucket name.
	if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) return null
	const cdn = env("REPLAY_CDN_DOMAIN").replace(/^https?:\/\//i, "").replace(/\/+$/, "")
	return {
		accessKeyId,
		secretAccessKey,
		bucket,
		region,
		host: env("LIVE_REC_S3_HOST") || undefined,
		cdnDomain: /^[a-z0-9.-]{3,253}$/i.test(cdn) ? cdn.toLowerCase() : "",
		agoraRegion: AGORA_S3_REGION[region],
	}
}

// ---------------------------------------------------------------- replay ids

/**
 * Replay id: "r" + (9999999999 - start unix seconds, 10 digits) + 8 chars from HMAC(channel).
 * Letters and digits only, as Agora requires for fileNamePrefix. The inverted time makes S3's ascending
 * key order (ListObjectsV2) newest first, and the same stream always gets the same id (no duplicates).
 */
export const REPLAY_ID_RE = /^r[0-9]{10}[a-z0-9]{8}$/

export function makeReplayId(cert: string, channel: string, startedSec: number): string {
	const inv = String(Math.max(0, 9999999999 - Math.floor(startedSec))).padStart(10, "0")
	const h = crypto.createHmac("sha256", cert).update(`pp-live-replay-id|${channel}`).digest()
	const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
	const tail = Array.from(h.subarray(0, 8), (b) => alphabet[b % 36]).join("")
	return `r${inv}${tail}`
}

export const metaKey = (id: string) => `meta/${id}.json`
export const filePrefix = (id: string) => `pp/${id}/`

// ---------------------------------------------------------------- Agora Cloud Recording REST

export type Layout = "portrait" | "landscape"
export const parseLayout = (v: unknown): Layout => (v === "landscape" ? "landscape" : "portrait")

const agoraAuth = (c: LiveConfig) => "Basic " + Buffer.from(`${c.customerId}:${c.customerSecret}`).toString("base64")
const recBase = (c: LiveConfig) => `${c.agoraApiBase}/v1/apps/${c.appId}/cloud_recording`

/** Agora's acquire `region` geofence matching the bucket's continent (must agree with storageConfig.region). */
export function agoraAreaFor(awsRegion: string): string | undefined {
	if (awsRegion.startsWith("eu-")) return "EU"
	if (/^(us|ca|sa)-/.test(awsRegion)) return "NA"
	if (awsRegion.startsWith("ap-")) return "AP"
	return undefined
}

export function acquireBody(channel: string, rc: Pick<RecConfig, "region">) {
	const area = agoraAreaFor(rc.region)
	return {
		cname: channel,
		uid: String(RECORDER_UID),
		clientRequest: { scene: 0, resourceExpiredHour: 24, ...(area ? { region: area } : {}) },
	}
}

/** Canvas for the composite recording: 720p at 15 fps / 1130 Kbps (Agora's recommended bitrate for 1280x720 @ 15 fps). */
export function canvasFor(layout: Layout) {
	return layout === "landscape" ? { width: 1280, height: 720 } : { width: 720, height: 1280 }
}

export function startBody(o: { channel: string; token: string; layout: Layout; id: string; rc: RecConfig }) {
	const host = String(HOST_UID)
	return {
		cname: o.channel,
		uid: String(RECORDER_UID),
		clientRequest: {
			token: o.token,
			recordingConfig: {
				channelType: 1, // live broadcast, as the studio and viewers use (mode: "live")
				streamTypes: 2, // audio and video
				maxIdleTime: 60, // leave (and save) 60 s after the host is gone, e.g. when the host's phone dies
				audioProfile: 1, // 48 kHz, mono, ~128 Kbps
				videoStreamType: 0,
				subscribeAudioUids: [host], // record only the host
				subscribeVideoUids: [host],
				transcodingConfig: {
					...canvasFor(o.layout),
					fps: 15,
					bitrate: 1130,
					mixedVideoLayout: 3, // custom: the host fills the canvas, letterboxed (render_mode 1) if they rotate
					backgroundColor: "#000000",
					layoutConfig: [{ uid: host, x_axis: 0, y_axis: 0, width: 1, height: 1, alpha: 1, render_mode: 1 }],
				},
			},
			recordingFileConfig: { avFileType: ["hls", "mp4"] },
			storageConfig: {
				vendor: AGORA_VENDOR_S3,
				region: o.rc.agoraRegion,
				bucket: o.rc.bucket,
				accessKey: o.rc.accessKeyId,
				secretKey: o.rc.secretAccessKey,
				fileNamePrefix: ["pp", o.id], // letters and digits only (Agora rule) -> pp/<id>/...
			},
		},
	}
}

export function stopBody(channel: string) {
	// Synchronous stop: Agora answers after the files are uploaded (it expects <= 20 s), with the file list.
	return { cname: channel, uid: String(RECORDER_UID), clientRequest: { async_stop: false } }
}

/** Recorder token: valid one hour longer than the host's (Agora cannot renew a recorder token). Never sent to browsers. */
export function recorderToken(c: LiveConfig, channel: string): string {
	return buildRtcToken(c.appId, c.appCertificate, channel, RECORDER_UID, "publisher", TOKEN_TTL_SEC + 3600)
}

/** Agora's short error text (its `reason` or `message` field, e.g. "Invalid authentication credentials"), letters/digits/space/._- only, max 200. */
export function agoraShortReason(j: any): string {
	const raw = typeof j?.reason === "string" ? j.reason : typeof j?.message === "string" ? j.message : ""
	return raw.replace(/[^A-Za-z0-9 ._-]/g, "").replace(/\s+/g, " ").trim().slice(0, 200)
}

/**
 * Errors: Error("agora_rec_<step>_<http status>[_code_<agora code>]"), "agora_rec_<step>_timeout" or
 * "agora_rec_<step>_network". `detail` carries Agora's short reason text when it sent one. Never the body.
 */
async function agoraJson(c: LiveConfig, step: string, url: string, init: RequestInit, ms: number): Promise<any> {
	let r: Response
	try {
		r = await fetchWithTimeout(url, { ...init, headers: { authorization: agoraAuth(c), "content-type": "application/json", ...(init.headers || {}) } }, ms)
	} catch (e: any) {
		throw new Error(`agora_rec_${step}_${e?.name === "AbortError" ? "timeout" : "network"}`)
	}
	const j: any = await r.json().catch(() => ({}))
	if (!r.ok) {
		const code = j && j.code !== undefined && j.code !== null && Number.isFinite(Number(j.code)) ? `_code_${Number(j.code)}` : ""
		const err: Error & { detail?: string } = new Error(`agora_rec_${step}_${r.status}${code}`)
		const detail = agoraShortReason(j)
		if (detail) err.detail = detail
		throw err
	}
	return j
}

export async function acquireRecording(c: LiveConfig, rc: RecConfig, channel: string): Promise<string> {
	const j = await agoraJson(c, "acquire", `${recBase(c)}/acquire`, { method: "POST", body: JSON.stringify(acquireBody(channel, rc)) }, 8000)
	if (typeof j?.resourceId !== "string" || !j.resourceId) throw new Error("agora_rec_acquire_no_resource")
	return j.resourceId
}

export async function startRecording(c: LiveConfig, rc: RecConfig, o: { channel: string; resourceId: string; layout: Layout; id: string }): Promise<string> {
	const token = recorderToken(c, o.channel)
	if (!token) throw new Error("recorder_token_failed")
	const body = startBody({ channel: o.channel, token, layout: o.layout, id: o.id, rc })
	const url = `${recBase(c)}/resourceid/${encodeURIComponent(o.resourceId)}/mode/mix/start`
	const j = await agoraJson(c, "start", url, { method: "POST", body: JSON.stringify(body) }, 10000)
	if (typeof j?.sid !== "string" || !j.sid) throw new Error("agora_rec_start_no_sid")
	return j.sid
}

export type AgoraFile = { fileName: string; trackType?: string; isPlayable?: boolean; sliceStartTime?: number }
export type StopResult = { files: AgoraFile[]; uploadingStatus: string | null }

/** Normalises fileList ("json" array or "string" single m3u8 name). */
export function agoraFileList(serverResponse: any): AgoraFile[] {
	const fl = serverResponse?.fileList
	if (typeof fl === "string" && fl) return [{ fileName: fl }]
	if (!Array.isArray(fl)) return []
	return fl
		.filter((f: any) => f && typeof f.fileName === "string" && f.fileName)
		.map((f: any) => ({ fileName: f.fileName, trackType: f.trackType, isPlayable: f.isPlayable, sliceStartTime: Number(f.sliceStartTime) || undefined }))
}

export async function stopRecording(c: LiveConfig, o: { channel: string; resourceId: string; sid: string }): Promise<StopResult> {
	const url = `${recBase(c)}/resourceid/${encodeURIComponent(o.resourceId)}/sid/${encodeURIComponent(o.sid)}/mode/mix/stop`
	const j = await agoraJson(c, "stop", url, { method: "POST", body: JSON.stringify(stopBody(o.channel)) }, 22000)
	const sr = j?.serverResponse || {}
	return { files: agoraFileList(sr), uploadingStatus: typeof sr.uploadingStatus === "string" ? sr.uploadingStatus : null }
}

/** Status of a running recording (404 once it has ended). Returns null when it is not running any more. */
export async function queryRecording(c: LiveConfig, o: { resourceId: string; sid: string }): Promise<{ status: number; files: AgoraFile[] } | null> {
	const url = `${recBase(c)}/resourceid/${encodeURIComponent(o.resourceId)}/sid/${encodeURIComponent(o.sid)}/mode/mix/query`
	try {
		const j = await agoraJson(c, "query", url, { method: "GET" }, 8000)
		const sr = j?.serverResponse || {}
		return { status: Number(sr.status) || 0, files: agoraFileList(sr) }
	} catch (e: any) {
		if (/^agora_rec_query_404/.test(String(e?.message))) return null
		throw e
	}
}

// ---------------------------------------------------------------- metadata (S3 meta/<id>.json)

export type ReplayFile = { key: string; type: "mp4" | "m3u8" | "other" }

export type ReplayMeta = {
	v: 1
	id: string
	title: string
	/** Host's first name (what the site shows). */
	hostName: string
	/** Host's People Power member id. Private: never returned by the public routes. */
	hostId: string
	petitionSlug: string | null
	petitionLink: string | null
	channel: string
	layout: Layout
	startedAt: string
	endedAt: string | null
	resourceId: string
	sid: string
	files: ReplayFile[]
	uploadingStatus?: string | null
	/** A poster picture (a frame from the host's camera) is at poster/<id>.jpg. */
	poster?: boolean
	/** Poster version, +1 on every upload (the host may change the cover); busts caches in posterUrl. */
	posterV?: number
	/** The live comments/reactions transcript is at chat/<id>.json (replay chat). */
	chat?: boolean
	/** The host's timeline post for this replay (People Power feed post id), created once by the studio. */
	postId?: string
	removed: boolean
	removedBy?: "host" | "moderator"
	removedAt?: string
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>
const s3Fetch: FetchFn = (url, init) => fetchWithTimeout(url, init || {}, 8000)

export const readMeta = (rc: RecConfig, id: string): Promise<ReplayMeta | null> => s3GetJson<ReplayMeta>(rc, metaKey(id), s3Fetch)
export const writeMeta = (rc: RecConfig, m: ReplayMeta): Promise<void> => s3PutJson(rc, metaKey(m.id), m, s3Fetch)

const fileType = (k: string): ReplayFile["type"] => (/\.mp4$/i.test(k) ? "mp4" : /\.m3u8$/i.test(k) ? "m3u8" : "other")

/** Agora file names -> full S3 keys under pp/<id>/ (Agora may or may not include the prefix in fileName). */
export function filesFromAgora(id: string, list: AgoraFile[]): ReplayFile[] {
	const prefix = filePrefix(id)
	return list
		.map((f) => String(f.fileName).replace(/^\/+/, ""))
		.filter((n) => n && !n.includes(".."))
		.map((n) => (n.startsWith(prefix) ? n : prefix + n.split("/").pop()))
		.map((key) => ({ key, type: fileType(key) }))
}

export function mergeFiles(a: ReplayFile[], b: ReplayFile[]): ReplayFile[] {
	const seen = new Set<string>()
	return [...a, ...b].filter((f) => (seen.has(f.key) ? false : (seen.add(f.key), true)))
}

/** MP4 parts in play order (index _0, _1, ...; "bak<n>" high-availability copies after the originals). */
export function mp4Keys(m: Pick<ReplayMeta, "files">): string[] {
	const idx = (k: string) => {
		const x = /_(\d+)\.mp4$/i.exec(k)
		return (x ? Number(x[1]) : 0) + (/\/bak\d*[^/]*$/i.test(k) ? 1000 : 0)
	}
	return m.files.filter((f) => f.type === "mp4").map((f) => f.key).sort((a, b) => idx(a) - idx(b) || (a < b ? -1 : 1))
}

/** Looks in S3 for the MP4 files Agora has uploaded for this recording (they arrive some time after stop). */
export async function discoverFiles(rc: RecConfig, id: string): Promise<ReplayFile[]> {
	const page = await s3ListV2(rc, { prefix: filePrefix(id), maxKeys: 1000 }, s3Fetch)
	return page.objects.filter((o) => /\.(mp4|m3u8)$/i.test(o.key) && o.size > 0).map((o) => ({ key: o.key, type: fileType(o.key) }))
}

/** Public playback URL: CloudFront (REPLAY_CDN_DOMAIN) when set, else a presigned S3 URL valid for 6 hours. */
export function replayUrl(rc: RecConfig, key: string, now?: Date): string {
	if (rc.cdnDomain) return `https://${rc.cdnDomain}/${key.split("/").map(encodeURIComponent).join("/")}`
	return s3PresignGet(rc, key, REPLAY_URL_TTL_SEC, now)
}

/** Only look in S3 for missing MP4s of recordings started in the last 2 days (older ones never got one). */
const DISCOVER_WINDOW_MS = 2 * 24 * 60 * 60 * 1000

/** Fills in the MP4 files of a recent replay from S3 when they have arrived (best effort). */
export async function withFiles(rc: RecConfig, m: ReplayMeta, force = false): Promise<ReplayMeta> {
	if (mp4Keys(m).length) return m
	if (!force && Date.now() - Date.parse(m.startedAt) > DISCOVER_WINDOW_MS) return m
	try {
		const found = await discoverFiles(rc, m.id)
		if (!found.some((f) => f.type === "mp4")) return m
		// Re-read just before writing so a removal made meanwhile is kept.
		const latest = (await readMeta(rc, m.id)) || m
		const updated: ReplayMeta = { ...latest, files: mergeFiles(latest.files || [], found) }
		await writeMeta(rc, updated).catch(() => undefined)
		return updated
	} catch {
		return m
	}
}

export const listMetaPage = (rc: RecConfig, maxKeys: number) => s3ListV2(rc, { prefix: "meta/", maxKeys }, s3Fetch)

/** Length in whole seconds from start to end, or null when the end is unknown. */
export function durationSec(m: Pick<ReplayMeta, "startedAt" | "endedAt">): number | null {
	if (!m.endedAt) return null
	const d = Math.round((Date.parse(m.endedAt) - Date.parse(m.startedAt)) / 1000)
	return Number.isFinite(d) && d > 0 ? d : null
}

/** What the public routes return about a replay (no member id, no Agora ids). */
export function publicReplay(m: ReplayMeta) {
	return {
		id: m.id,
		title: m.title,
		hostName: m.hostName,
		petitionSlug: m.petitionSlug,
		startedAt: m.startedAt,
		endedAt: m.endedAt,
		durationSec: durationSec(m),
		layout: m.layout,
	}
}

/** Per-instance cache of the replays list, cleared when this instance changes a meta file. */
const g = globalThis as unknown as { __ppReplayList?: { at: number; items: any[] } | null }
export const replayListCache = {
	get: (ttlMs: number) => (g.__ppReplayList && Date.now() - g.__ppReplayList.at < ttlMs ? g.__ppReplayList.items : null),
	set: (items: any[]) => {
		g.__ppReplayList = { at: Date.now(), items }
	},
	clear: () => {
		g.__ppReplayList = null
	},
}

// ---------------------------------------------------------------- watching replays needs a signed-in member

/**
 * Common start of the replay viewing routes (GET /api/live/replays and /api/live/replay): no-store,
 * live + replay config (503 replays_unavailable), allowed method (405). Returns both configs or null (answered).
 */
export function replayConfigs(req: NextApiRequest, res: NextApiResponse): { c: LiveConfig; rc: RecConfig } | null {
	res.setHeader("Cache-Control", "private, no-store")
	const c = liveConfig()
	const rc = c ? recConfig() : null
	if (!c || !rc) {
		res.status(503).json({ error: "replays_unavailable" })
		return null
	}
	if (req.method !== "GET") {
		res.setHeader("Allow", "GET")
		res.status(405).json({ error: "method_not_allowed" })
		return null
	}
	return { c, rc }
}

export { REPLAY_LIST_PUBLIC } from "./replayAccess"

export type MemberCheck = "member" | "signed_out" | "auth_unavailable"

/**
 * Is the caller a signed-in People Power member? Checks the sign-in token (Authorization: Bearer or the
 * __ed_KEY cookie) with the backend's /auth/me. Only the backend's answer is trusted.
 */
export async function memberCheck(req: NextApiRequest, c: LiveConfig): Promise<MemberCheck> {
	const a = await verifyBackendUser(c, backendToken(req))
	if (a.ok === true) return "member"
	return (a as { status: number }).status === 401 ? "signed_out" : "auth_unavailable"
}

/**
 * Replays list for signed-in members only (unless REPLAY_LIST_PUBLIC). Must run before the list cache and
 * before any S3 call. Answers 401 login_required / 502 auth_unavailable and returns false.
 */
export async function requireMember(req: NextApiRequest, res: NextApiResponse, c: LiveConfig): Promise<boolean> {
	const m = await memberCheck(req, c)
	if (m === "member") return true
	res.status(m === "signed_out" ? 401 : 502).json({ error: m === "signed_out" ? "login_required" : "auth_unavailable" })
	return false
}

// ---------------------------------------------------------------- why a recording did not start

export type RecordStage = "s3_meta_read" | "agora_acquire" | "agora_start" | "s3_meta"

/**
 * Safe reason code for a failed recording start, shown to the host and logged (no secrets, no bodies):
 *   agora_acquire_<http>[_code_<n>] | agora_start_<http>[_code_<n>] | agora_<step>_timeout | agora_<step>_network |
 *   agora_acquire_no_resource | agora_start_no_sid | recorder_token_failed |
 *   s3_meta_read_<http> | s3_meta_read_bad_json | s3_meta_<http> (writing meta) | <stage>_timeout | <stage>_failed
 */
export function recordFailReason(stage: RecordStage, e: any): string {
	const msg = String(e?.message || "")
	let reason: string
	if (/^agora_rec_/.test(msg)) reason = msg.replace(/^agora_rec_/, "agora_")
	else if (/^s3_get_/.test(msg)) reason = msg.replace(/^s3_get_/, "s3_meta_read_")
	else if (/^s3_put_/.test(msg)) reason = msg.replace(/^s3_put_/, "s3_meta_")
	else if (msg === "recorder_token_failed") reason = msg
	else if (e?.name === "AbortError") reason = `${stage}_timeout`
	else reason = `${stage}_failed`
	return reason.replace(/[^a-z0-9_]/gi, "").slice(0, 60)
}

/** Agora's short reason text attached by agoraJson, if any (already sanitised). */
export const recordFailDetail = (e: any): string | undefined => (typeof e?.detail === "string" && e.detail ? e.detail : undefined)

// ---------------------------------------------------------------- failure diagnostics in S3 (diag/<ISO time>-<id>.json)

export type DiagStep = "acquire" | "start" | "meta" | "auth" | "config"

/**
 * One failed recording start, written to S3 so failures can be read from the bucket without server logs.
 * No secrets, tokens or response bodies: only codes, Agora's numeric code and its short reason/message text.
 */
export type RecordDiag = {
	at: string
	id: string
	step: DiagStep
	httpStatus: number | null
	agoraCode: number | null
	/** "<safe code>[: <Agora's short reason/message>]", max 200 characters. */
	reason: string
	/** The safe code alone (the same one the studio shows the host). */
	code: string
	agoraReason?: string
	channel?: string
}

export function diagStepFor(stage: RecordStage): DiagStep {
	return stage === "agora_acquire" ? "acquire" : stage === "agora_start" ? "start" : "meta"
}

/** Builds the diagnostic object from the safe code (see recordFailReason) and Agora's short text. */
export function buildDiag(o: { id?: string; step: DiagStep; code: string; detail?: string; channel?: string; now?: Date }): RecordDiag {
	const code = String(o.code || "unknown").replace(/[^a-z0-9_]/gi, "").slice(0, 60) || "unknown"
	const http = /_(\d{3})(?:_code_\d+)?$/.exec(code)
	const agora = /_code_(\d+)$/.exec(code)
	const agoraReason = typeof o.detail === "string" ? o.detail.replace(/[^A-Za-z0-9 ._-]/g, "").trim().slice(0, 200) : ""
	const d: RecordDiag = {
		at: (o.now || new Date()).toISOString(),
		id: o.id && /^[a-z0-9]{1,40}$/.test(o.id) ? o.id : "unknown",
		step: o.step,
		httpStatus: http ? Number(http[1]) : null,
		agoraCode: agora ? Number(agora[1]) : null,
		reason: (agoraReason ? `${code}: ${agoraReason}` : code).slice(0, 200),
		code,
	}
	if (agoraReason) d.agoraReason = agoraReason
	if (o.channel && /^[A-Za-z0-9_-]{1,64}$/.test(o.channel)) d.channel = o.channel
	return d
}

export const diagKey = (d: RecordDiag): string => `diag/${d.at}-${d.id}.json`

/** Best effort: writes the diagnostic object to S3 (3 s timeout). Never throws; false when not written. */
export async function writeDiag(rc: RecConfig | null, d: RecordDiag): Promise<boolean> {
	if (!rc) return false
	try {
		await s3PutJson(rc, diagKey(d), d, (url, init) => fetchWithTimeout(url, init || {}, 3000))
		return true
	} catch {
		return false
	}
}

// ---------------------------------------------------------------- poster pictures (poster/<id>.jpg)

/** S3 key of a replay's poster picture (a JPEG frame from the host's camera, or backfilled with ffmpeg). */
export const posterKey = (id: string) => `poster/${id}.jpg`
/** Largest poster accepted (decoded bytes). The studio aims for < 120 KB. */
export const POSTER_MAX_BYTES = 200 * 1024
const POSTER_PREFIX = "data:image/jpeg;base64,"

export type PosterCheck = { ok: true; bytes: Buffer } | { ok: false; error: "invalid_image" | "not_jpeg" | "too_large" }

/** Checks a "data:image/jpeg;base64,..." upload: real base64, JPEG magic bytes FF D8 FF, at most POSTER_MAX_BYTES. */
export function decodePoster(v: unknown): PosterCheck {
	if (typeof v !== "string" || !v.startsWith(POSTER_PREFIX)) return { ok: false, error: "invalid_image" }
	const b64 = v.slice(POSTER_PREFIX.length)
	if (b64.length > Math.ceil((POSTER_MAX_BYTES * 4) / 3) + 4) return { ok: false, error: "too_large" }
	if (b64.length < 16 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { ok: false, error: "invalid_image" }
	const bytes = Buffer.from(b64, "base64")
	if (bytes.length > POSTER_MAX_BYTES) return { ok: false, error: "too_large" }
	if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { ok: false, error: "not_jpeg" }
	return { ok: true, bytes }
}

export const writePoster = (rc: RecConfig, id: string, bytes: Buffer): Promise<void> =>
	s3PutObject(rc, posterKey(id), bytes, "image/jpeg", s3Fetch, "public, max-age=86400")

/**
 * Poster link. CDN (REPLAY_CDN_DOMAIN): https://<cdn>/poster/<id>.jpg?v=<posterV>. Otherwise a presigned GET
 * signed at the start of the hour minus <posterV> seconds: the link stays the same for an hour (browsers can
 * cache the picture) but changes whenever the host picks another cover; valid for about 5-6 hours.
 */
export function posterUrlFor(rc: RecConfig, id: string, version = 0, now = new Date()): string {
	const v = Math.max(0, Math.floor(Number(version) || 0))
	if (rc.cdnDomain) return `${replayUrl(rc, posterKey(id))}${v ? `?v=${v}` : ""}`
	const signAt = new Date(Math.floor(now.getTime() / 3600000) * 3600000 - (v % 600) * 1000)
	return replayUrl(rc, posterKey(id), signAt)
}

/** Most poster uploads per replay per hour (the host may change the cover a few times). */
export const POSTER_UPLOADS_PER_HOUR = 20

/** Replay ids that have a poster/<id>.jpg (one ListObjectsV2 page; keys sort newest first like the ids). */
export async function listPosterIds(rc: RecConfig): Promise<Set<string>> {
	const page = await s3ListV2(rc, { prefix: "poster/", maxKeys: 1000 }, s3Fetch)
	const ids = new Set<string>()
	for (const o of page.objects) {
		const m = /^poster\/([a-z0-9]+)\.jpg$/.exec(o.key)
		if (m && o.size > 0) ids.add(m[1])
	}
	return ids
}

/** Does this one replay have a poster? Trusts meta.poster; otherwise one ListObjectsV2 call for its key. */
export async function hasPoster(rc: RecConfig, m: Pick<ReplayMeta, "id" | "poster">): Promise<boolean> {
	if (m.poster) return true
	try {
		const page = await s3ListV2(rc, { prefix: posterKey(m.id), maxKeys: 1 }, s3Fetch)
		return page.objects.some((o) => o.key === posterKey(m.id) && o.size > 0)
	} catch {
		return false
	}
}

// ---------------------------------------------------------------- replay chat (chat/<id>.json) and the timeline post

export const chatKey = (id: string) => `chat/${id}.json`
/** Most chat uploads per replay per hour (the studio sends one about every 30 s while live). */
export const CHAT_UPLOADS_PER_HOUR = 150

export const readChat = (rc: RecConfig, id: string): Promise<unknown | null> => s3GetJson(rc, chatKey(id), s3Fetch)
export const writeChat = (rc: RecConfig, id: string, chat: unknown): Promise<void> => s3PutJson(rc, chatKey(id), chat, s3Fetch)

/** A People Power feed post id (MongoDB ObjectId: 24 hex characters). */
export const POST_ID_RE = /^[a-f0-9]{24}$/i

