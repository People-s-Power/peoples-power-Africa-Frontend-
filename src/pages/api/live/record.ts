/**
 * Replay recording for the host (see docs/GO_LIVE.md, "Replays"). Only works when replays are configured.
 *
 *   POST /api/live/record { action: "start", channel, ticket, hostKey, layout: "portrait" | "landscape" }
 *     -> { replay: { id, rec } }      rec = signed recording ticket the studio keeps for stop/remove
 *   POST /api/live/record { action: "stop", rec }    -> { ok: true, id, files }
 *   POST /api/live/record { action: "remove", rec }  -> { ok: true, id }
 *
 * start: called by the studio right after it has published, so the recorder (uid 1002) finds the host at once.
 *        hostKey (from /api/live/start) proves this member started this channel; ticket gives the full title,
 *        host name, petition and start time. The replay id is derived from the channel, so a repeated call
 *        cannot create a second recording. Agora acquire + start (composite mode, host only), then the
 *        metadata file meta/<id>.json is written. If anything fails, nothing is shown to anyone and the
 *        live stream is not affected.
 * stop:  Agora stop (synchronous, waits for the upload), then endedAt and the file list are saved. Also accepts
 *        a navigator.sendBeacon body when the host closes the page.
 * remove: marks the replay removed (the files are kept, never deleted).
 *
 * Errors: 400 invalid_request | invalid_ticket, 401 invalid_host_key | invalid_rec, 404 not_found,
 *         405, 409 already_recording, 429, 502 record_failed, 503 live_unavailable | replays_unavailable.
 * Failed starts also carry `reason` (a safe code the studio shows the host, also logged with console.error as
 * live_record_start_failed) and sometimes `detail` (Agora's short error text): see recordFailReason in
 * utils/live/recording.ts, e.g. not_configured, invalid_host_key, invalid_ticket, agora_acquire_400_code_62,
 * agora_start_401, agora_acquire_timeout, s3_meta_read_403, s3_meta_403. Each failed start is also written to S3
 * as diag/<ISO time>-<replay id>.json { at, id, step: acquire|start|meta|auth|config, httpStatus, agoraCode,
 * reason, code, agoraReason?, channel? } (best effort, never throws; at most 10 per IP and 100 per server
 * instance an hour; nothing when S3 itself is not configured).
 */
import type { NextApiRequest, NextApiResponse } from "next"
import { allowMethods, configOr503, errCode, petitionSlugFrom, tooMany } from "utils/live/api"
import { ipKey, limitHit } from "utils/live/auth"
import { parseChannelName } from "utils/live/channel"
import {
	acquireRecording,
	buildDiag,
	DiagStep,
	diagStepFor,
	filesFromAgora,
	RecordStage,
	recordFailDetail,
	recordFailReason,
	makeReplayId,
	mergeFiles,
	parseLayout,
	readMeta,
	recConfig,
	replayListCache,
	writeDiag,
	ReplayMeta,
	startRecording,
	stopRecording,
	writeMeta,
} from "utils/live/recording"
import { signRecTicket, verifyHostKey, verifyRecTicket } from "utils/live/recTicket"
import { verifyTicket } from "utils/live/ticket"
import { SITE_URL } from "utils/siteConfig"

export const config = { api: { bodyParser: { sizeLimit: "16kb" } }, maxDuration: 30 }

const HOUR = 60 * 60 * 1000

function bodyOf(req: NextApiRequest): any {
	// sendBeacon posts a Blob; Next parses application/json bodies, but be lenient with text bodies too.
	if (req.body && typeof req.body === "object") return req.body
	if (typeof req.body === "string" && req.body.length < 16000) {
		try {
			const v = JSON.parse(req.body)
			return v && typeof v === "object" ? v : {}
		} catch {
			return {}
		}
	}
	return {}
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
	const c = configOr503(res)
	if (!c) return
	if (!allowMethods(req, res, ["POST"])) return
	const rc = recConfig()
	const body = bodyOf(req)
	// Known as soon as the channel / ticket verify, for the diagnostic object.
	let diagId: string | undefined
	let diagChannel: string | undefined
	/**
	 * A start that did not happen: logged, written to S3 as diag/<ISO time>-<id>.json (best effort, capped so
	 * anonymous bad requests cannot fill the bucket) and answered with a safe reason code for the studio's note.
	 */
	const startFailed = async (status: number, error: string, reason: string, step: DiagStep, detail?: string) => {
		const diag = buildDiag({ id: diagId, step, code: reason, detail, channel: diagChannel })
		console.error("live_record_start_failed " + JSON.stringify(diag))
		const capped = limitHit(ipKey(req, "live-record-diag"), 10, HOUR) || limitHit("live-record-diag:all", 100, HOUR)
		if (!capped) await writeDiag(rc, diag)
		return res.status(status).json({ error, reason, ...(detail ? { detail } : {}) })
	}
	if (!rc) {
		if (body.action === "start") return startFailed(503, "replays_unavailable", "not_configured", "config")
		return res.status(503).json({ error: "replays_unavailable" })
	}

	if (body.action === "start") {
		const ipWait = limitHit(ipKey(req, "live-record-start"), 20, HOUR)
		if (ipWait) {
			console.error("live_record_start_failed " + JSON.stringify({ reason: "rate_limited" }))
			return tooMany(res, ipWait)
		}
		const info = parseChannelName(body.channel)
		if (!info) return startFailed(400, "invalid_request", "invalid_channel", "auth")
		diagChannel = info.channel
		const t = verifyTicket(c.appCertificate, body.ticket, info.channel)
		if (t && t.s) diagId = makeReplayId(c.appCertificate, info.channel, t.s)
		const hk = verifyHostKey(c.appCertificate, body.hostKey, info.channel)
		if (!hk) return startFailed(401, "invalid_host_key", "invalid_host_key", "auth")
		if (!t || !t.s) return startFailed(400, "invalid_ticket", "invalid_ticket", "auth")
		const layout = parseLayout(body.layout)
		const id = makeReplayId(c.appCertificate, info.channel, t.s)
		let stage: RecordStage = "s3_meta_read"
		try {
			const existing = await readMeta(rc, id)
			if (existing) {
				// Same host retrying (for example a flaky connection): hand back the same recording.
				if (existing.hostId === hk.u && !existing.endedAt && !existing.removed) {
					const rec = signRecTicket(c.appCertificate, { i: id, c: info.channel, r: existing.resourceId, s: existing.sid, u: hk.u })
					return res.status(200).json({ replay: { id, rec } })
				}
				return startFailed(409, "already_recording", "already_recording", "meta")
			}
			stage = "agora_acquire"
			const resourceId = await acquireRecording(c, rc, info.channel)
			stage = "agora_start"
			const sid = await startRecording(c, rc, { channel: info.channel, resourceId, layout, id })
			const slug = t.p ? petitionSlugFrom(t.p) || null : null
			const meta: ReplayMeta = {
				v: 1,
				id,
				title: t.t,
				hostName: (t.h.split(" ")[0] || "Host").slice(0, 40),
				hostId: hk.u,
				petitionSlug: slug,
				petitionLink: slug ? `${SITE_URL}/campaigns/${encodeURIComponent(slug)}` : null,
				channel: info.channel,
				layout,
				startedAt: new Date(t.s * 1000).toISOString(),
				endedAt: null,
				resourceId,
				sid,
				files: [],
				removed: false,
			}
			stage = "s3_meta"
			try {
				await writeMeta(rc, meta)
			} catch (e) {
				// Without its metadata the replay could never be listed or removed: stop the recording again.
				await stopRecording(c, { channel: info.channel, resourceId, sid }).catch(() => undefined)
				throw e
			}
			console.log("live_record_start " + JSON.stringify({ id, channel: info.channel, at: new Date().toISOString() }))
			const rec = signRecTicket(c.appCertificate, { i: id, c: info.channel, r: resourceId, s: sid, u: hk.u })
			return res.status(200).json({ replay: { id, rec } })
		} catch (e) {
			return startFailed(502, "record_failed", recordFailReason(stage, e), diagStepFor(stage), recordFailDetail(e))
		}
	}

	if (body.action === "stop" || body.action === "remove") {
		const ipWait = limitHit(ipKey(req, "live-record-" + body.action), 60, HOUR)
		if (ipWait) return tooMany(res, ipWait)
		const rec = verifyRecTicket(c.appCertificate, body.rec)
		if (!rec) return res.status(401).json({ error: "invalid_rec" })

		if (body.action === "stop") {
			let files: ReplayMeta["files"] = []
			let uploadingStatus: string | null = null
			try {
				const r = await stopRecording(c, { channel: rec.c, resourceId: rec.r, sid: rec.s })
				files = filesFromAgora(rec.i, r.files)
				uploadingStatus = r.uploadingStatus
			} catch (e) {
				// 404: already stopped (for example after 60 s without the host). The files are still uploaded by
				// Agora and are found in S3 later by the replay routes.
				console.error("live record stop:", errCode(e))
			}
			try {
				// Re-read just before writing so a removal made meanwhile is kept.
				const m = await readMeta(rc, rec.i)
				if (!m) return res.status(404).json({ error: "not_found" })
				await writeMeta(rc, {
					...m,
					endedAt: m.endedAt || new Date().toISOString(),
					files: mergeFiles(m.files || [], files),
					uploadingStatus: uploadingStatus ?? m.uploadingStatus ?? null,
				})
				replayListCache.clear()
				return res.status(200).json({ ok: true, id: rec.i, files: files.length })
			} catch (e) {
				console.error("live record stop meta:", errCode(e))
				return res.status(502).json({ error: "record_failed" })
			}
		}

		try {
			const m = await readMeta(rc, rec.i)
			if (!m || m.hostId !== rec.u) return res.status(404).json({ error: "not_found" })
			if (!m.removed) await writeMeta(rc, { ...m, removed: true, removedBy: "host", removedAt: new Date().toISOString() })
			replayListCache.clear()
			console.log("live_replay_removed " + JSON.stringify({ id: rec.i, by: "host", at: new Date().toISOString() }))
			return res.status(200).json({ ok: true, id: rec.i })
		} catch (e) {
			console.error("live record remove:", errCode(e))
			return res.status(502).json({ error: "record_failed" })
		}
	}

	return res.status(400).json({ error: "invalid_request" })
}
