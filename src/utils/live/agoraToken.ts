/**
 * Agora RTC token builder (AccessToken2, "007" tokens), server-side only.
 *
 * A TypeScript port of Agora's open-source reference implementation
 * (github.com/AgoraIO/Tools, DynamicKey/AgoraDynamicKey/nodejs/src/AccessToken2.js and RtcTokenBuilder2.js).
 * Only the RTC service is implemented. Uses node crypto + zlib; no extra packages.
 */
import crypto from "crypto"
import zlib from "zlib"

const VERSION = "007"
const SERVICE_RTC = 1

export const PRIVILEGE_JOIN_CHANNEL = 1
export const PRIVILEGE_PUBLISH_AUDIO = 2
export const PRIVILEGE_PUBLISH_VIDEO = 3
export const PRIVILEGE_PUBLISH_DATA = 4

export type RtcRole = "publisher" | "subscriber"

class ByteBuf {
	private parts: Buffer[] = []
	putUint16(v: number): this {
		const b = Buffer.alloc(2)
		b.writeUInt16LE(v)
		this.parts.push(b)
		return this
	}
	putUint32(v: number): this {
		const b = Buffer.alloc(4)
		b.writeUInt32LE(v >>> 0)
		this.parts.push(b)
		return this
	}
	putBytes(bytes: Buffer): this {
		this.putUint16(bytes.length)
		this.parts.push(bytes)
		return this
	}
	putString(s: string | Buffer): this {
		return this.putBytes(Buffer.isBuffer(s) ? s : Buffer.from(s))
	}
	/** Map<uint16, uint32>, written in ascending key order (as JS objects with integer keys iterate). */
	putTreeMapUInt32(map: Record<number, number>): this {
		const keys = Object.keys(map)
			.map(Number)
			.sort((a, b) => a - b)
		this.putUint16(keys.length)
		for (const k of keys) {
			this.putUint16(k)
			this.putUint32(map[k])
		}
		return this
	}
	pack(): Buffer {
		return Buffer.concat(this.parts)
	}
}

const hmac = (key: Buffer | string, msg: Buffer): Buffer => crypto.createHmac("sha256", key).update(msg).digest()

const isUuid = (v: string): boolean => /^[0-9a-fA-F]{32}$/.test(v || "")

export type BuildOptions = {
	/** Seconds since epoch. Defaults to now. */
	issueTs?: number
	/** 1..99999999. Defaults to random. */
	salt?: number
}

/**
 * Low-level builder: one RTC service with the given privileges.
 * `expire` and every privilege value are seconds relative to issueTs (as in AccessToken2).
 */
export function buildAccessToken2(
	appId: string,
	appCertificate: string,
	channelName: string,
	uid: number | string,
	tokenExpire: number,
	privileges: Record<number, number>,
	opts: BuildOptions = {},
): string {
	if (!isUuid(appId) || !isUuid(appCertificate)) return ""
	const issueTs = Math.floor(opts.issueTs ?? Date.now() / 1000)
	const salt = opts.salt ?? crypto.randomInt(1, 99999999)
	const uidStr = uid === 0 || uid === "0" ? "" : String(uid)

	// As in Agora's reference: hmac(key = packed issueTs, message = certificate), then hmac(key = packed salt, message = previous).
	let signing = hmac(new ByteBuf().putUint32(issueTs).pack(), Buffer.from(appCertificate))
	signing = hmac(new ByteBuf().putUint32(salt).pack(), signing)

	const service = Buffer.concat([
		new ByteBuf().putUint16(SERVICE_RTC).putTreeMapUInt32(privileges).pack(),
		new ByteBuf().putString(channelName).putString(uidStr).pack(),
	])
	const signingInfo = Buffer.concat([
		new ByteBuf().putString(appId).putUint32(issueTs).putUint32(tokenExpire).putUint32(salt).putUint16(1).pack(),
		service,
	])
	const signature = hmac(signing, signingInfo)
	const content = Buffer.concat([new ByteBuf().putString(signature).pack(), signingInfo])
	return VERSION + zlib.deflateSync(content).toString("base64")
}

/** Same behaviour as Agora's RtcTokenBuilder2.buildTokenWithUid. */
export function buildRtcToken(
	appId: string,
	appCertificate: string,
	channelName: string,
	uid: number | string,
	role: RtcRole,
	tokenExpire: number,
	privilegeExpire: number = tokenExpire,
	opts: BuildOptions = {},
): string {
	const privileges: Record<number, number> = { [PRIVILEGE_JOIN_CHANNEL]: privilegeExpire }
	if (role === "publisher") {
		privileges[PRIVILEGE_PUBLISH_AUDIO] = privilegeExpire
		privileges[PRIVILEGE_PUBLISH_VIDEO] = privilegeExpire
		privileges[PRIVILEGE_PUBLISH_DATA] = privilegeExpire
	}
	return buildAccessToken2(appId, appCertificate, channelName, uid, tokenExpire, privileges, opts)
}
