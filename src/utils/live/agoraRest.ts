/**
 * Agora RESTful calls used by the live feature (server-side only). HTTP Basic auth with the
 * Customer ID / Customer Secret. Errors are thrown as Error("agora_<step>_<status>"), never with bodies.
 *
 * - Channel list: which stream channels exist (for "Live now").
 * - Channel user list: is the host there, and how many people are watching.
 * - Kicking rule: moderators can end a live stream.
 */
import { HOST_UID, LiveConfig, MODERATOR_BAN_MINUTES } from "./config"

const TIMEOUT_MS = 8000

export async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = TIMEOUT_MS): Promise<Response> {
	const ctrl = new AbortController()
	const t = setTimeout(() => ctrl.abort(), ms)
	try {
		return await fetch(url, { ...init, signal: ctrl.signal })
	} finally {
		clearTimeout(t)
	}
}

const auth = (c: LiveConfig) => "Basic " + Buffer.from(`${c.customerId}:${c.customerSecret}`).toString("base64")

export type ChannelUsers = { exists: boolean; hostPresent: boolean; audience: number }

/** Who is in one channel (live-broadcast profile): broadcasters and audience count. */
export async function channelUsers(c: LiveConfig, channel: string): Promise<ChannelUsers> {
	const r = await fetchWithTimeout(`${c.agoraApiBase}/dev/v1/channel/user/${c.appId}/${encodeURIComponent(channel)}`, {
		headers: { authorization: auth(c) },
	})
	if (!r.ok) throw new Error(`agora_channel_${r.status}`)
	const j: any = await r.json().catch(() => ({}))
	const d = j?.data || {}
	if (!j?.success || !d.channel_exist) return { exists: false, hostPresent: false, audience: 0 }
	const broadcasters: number[] = Array.isArray(d.broadcasters) ? d.broadcasters.map(Number) : []
	const audienceList: unknown[] = Array.isArray(d.audience) ? d.audience : []
	const total = Number.isFinite(Number(d.audience_total)) ? Number(d.audience_total) : audienceList.length
	return { exists: true, hostPresent: broadcasters.includes(HOST_UID), audience: Math.max(0, total) }
}

/** Names of the channels that currently exist in the project (first `pages` pages of 500). */
export async function listChannels(c: LiveConfig, pages = 2): Promise<string[]> {
	const names: string[] = []
	for (let page = 0; page < pages; page++) {
		const r = await fetchWithTimeout(`${c.agoraApiBase}/dev/v1/channel/${c.appId}?page_no=${page}&page_size=500`, {
			headers: { authorization: auth(c) },
		})
		if (!r.ok) throw new Error(`agora_channels_${r.status}`)
		const j: any = await r.json().catch(() => ({}))
		const list = Array.isArray(j?.data?.channels) ? j.data.channels : []
		for (const ch of list) if (ch && typeof ch.channel_name === "string") names.push(ch.channel_name)
		const total = Number(j?.data?.total_size) || 0
		if (list.length < 500 || names.length >= total) break
	}
	return names
}

/** Block everyone from joining the channel for a while (moderator "end stream"); people in it are removed. */
export async function kickChannel(c: LiveConfig, channel: string, minutes = MODERATOR_BAN_MINUTES): Promise<void> {
	const r = await fetchWithTimeout(`${c.agoraApiBase}/dev/v1/kicking-rule`, {
		method: "POST",
		headers: { authorization: auth(c), "content-type": "application/json" },
		body: JSON.stringify({ appid: c.appId, cname: channel, time: minutes, privileges: ["join_channel"] }),
	})
	if (!r.ok) throw new Error(`agora_kick_${r.status}`)
}
