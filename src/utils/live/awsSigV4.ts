/**
 * Minimal AWS Signature Version 4 signing for Amazon S3 (server-side only; node crypto, no AWS SDK).
 * Used by the live replays (utils/live/recording.ts): presigned GET URLs for the MP4 files, and signed
 * PUT / GET / ListObjectsV2 calls for the small metadata JSON files.
 *
 * Follows the AWS documentation "Authenticating Requests (AWS Signature Version 4)" for S3:
 *   - header auth:  https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html
 *   - presigned URL: https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
 * and is checked against the example signatures on those pages (see tests/live/replays.test.js).
 *
 * Never import this file from browser code: it handles the secret access key.
 */
import crypto from "crypto"

export type AwsCreds = { accessKeyId: string; secretAccessKey: string; region: string; sessionToken?: string }

export type S3Config = AwsCreds & { bucket: string; /** Override host (tests only). Default <bucket>.s3.<region>.amazonaws.com */ host?: string }

export const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
export const UNSIGNED_PAYLOAD = "UNSIGNED-PAYLOAD"

export const sha256Hex = (data: string | Buffer): string => crypto.createHash("sha256").update(data).digest("hex")
const hmac = (key: Buffer | string, msg: string): Buffer => crypto.createHmac("sha256", key).update(msg, "utf8").digest()

/** RFC 3986 encoding as SigV4 wants it: everything except A-Z a-z 0-9 - _ . ~ (and "/" when encodeSlash is false). */
export function uriEncode(s: string, encodeSlash = true): string {
	let out = ""
	for (const ch of Array.from(s)) {
		if (/[A-Za-z0-9\-_.~]/.test(ch) || (ch === "/" && !encodeSlash)) out += ch
		else out += Array.from(Buffer.from(ch, "utf8"), (b) => "%" + b.toString(16).toUpperCase().padStart(2, "0")).join("")
	}
	return out
}

/** "20130524T000000Z" and "20130524". */
export function amzDates(now: Date): { amzDate: string; day: string } {
	const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")
	return { amzDate, day: amzDate.slice(0, 8) }
}

export function signingKey(secret: string, day: string, region: string, service: string): Buffer {
	const kDate = hmac("AWS4" + secret, day)
	const kRegion = hmac(kDate, region)
	const kService = hmac(kRegion, service)
	return hmac(kService, "aws4_request")
}

const canonicalQuery = (query: Record<string, string>): string =>
	Object.keys(query)
		.map((k) => [uriEncode(k), uriEncode(query[k] ?? "")] as [string, string])
		.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
		.map(([k, v]) => `${k}=${v}`)
		.join("&")

/** Object key -> canonical URI path ("/" + key with each segment encoded, slashes kept). */
export const keyPath = (key: string): string => "/" + uriEncode(key, false)

export type SignInput = {
	method: string
	host: string
	/** Already-encoded canonical path, e.g. keyPath("a b.txt") = "/a%20b.txt". */
	path: string
	query?: Record<string, string>
	/** Extra headers to sign (names in any case). host, x-amz-date and x-amz-content-sha256 are added. */
	headers?: Record<string, string>
	payloadHash?: string
	creds: AwsCreds
	service?: string
	now?: Date
}

/** Signs a request with the Authorization header. Returns every header to send (lower-case names). */
export function signHeaders(i: SignInput): Record<string, string> {
	const service = i.service || "s3"
	const { amzDate, day } = amzDates(i.now || new Date())
	const payloadHash = i.payloadHash || EMPTY_SHA256
	const headers: Record<string, string> = {}
	for (const [k, v] of Object.entries(i.headers || {})) headers[k.toLowerCase()] = String(v)
	headers.host = i.host
	headers["x-amz-date"] = amzDate
	headers["x-amz-content-sha256"] = payloadHash
	if (i.creds.sessionToken) headers["x-amz-security-token"] = i.creds.sessionToken
	const names = Object.keys(headers).sort()
	const canonicalHeaders = names.map((n) => `${n}:${headers[n].trim().replace(/\s+/g, " ")}\n`).join("")
	const signedHeaders = names.join(";")
	const canonicalRequest = [i.method.toUpperCase(), i.path, canonicalQuery(i.query || {}), canonicalHeaders, signedHeaders, payloadHash].join("\n")
	const scope = `${day}/${i.creds.region}/${service}/aws4_request`
	const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n")
	const signature = crypto.createHmac("sha256", signingKey(i.creds.secretAccessKey, day, i.creds.region, service)).update(stringToSign).digest("hex")
	headers.authorization = `AWS4-HMAC-SHA256 Credential=${i.creds.accessKeyId}/${scope},SignedHeaders=${signedHeaders},Signature=${signature}`
	return headers
}

/** Presigned URL (query-string auth, only the host header signed, UNSIGNED-PAYLOAD). */
export function presignUrl(i: { method?: string; host: string; path: string; query?: Record<string, string>; creds: AwsCreds; expiresSec: number; now?: Date; service?: string }): string {
	const service = i.service || "s3"
	const method = (i.method || "GET").toUpperCase()
	const { amzDate, day } = amzDates(i.now || new Date())
	const scope = `${day}/${i.creds.region}/${service}/aws4_request`
	const expires = Math.max(1, Math.min(604800, Math.floor(i.expiresSec)))
	const query: Record<string, string> = {
		...(i.query || {}),
		"X-Amz-Algorithm": "AWS4-HMAC-SHA256",
		"X-Amz-Credential": `${i.creds.accessKeyId}/${scope}`,
		"X-Amz-Date": amzDate,
		"X-Amz-Expires": String(expires),
		"X-Amz-SignedHeaders": "host",
	}
	if (i.creds.sessionToken) query["X-Amz-Security-Token"] = i.creds.sessionToken
	const qs = canonicalQuery(query)
	const canonicalRequest = [method, i.path, qs, `host:${i.host}\n`, "host", UNSIGNED_PAYLOAD].join("\n")
	const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n")
	const signature = crypto.createHmac("sha256", signingKey(i.creds.secretAccessKey, day, i.creds.region, service)).update(stringToSign).digest("hex")
	return `https://${i.host}${i.path}?${qs}&X-Amz-Signature=${signature}`
}

// ---------------------------------------------------------------- S3 helpers

export const s3Host = (c: S3Config): string => c.host || `${c.bucket}.s3.${c.region}.amazonaws.com`

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>

/** Presigned GET URL for one object (virtual-hosted style). */
export function s3PresignGet(c: S3Config, key: string, expiresSec: number, now?: Date): string {
	return presignUrl({ host: s3Host(c), path: keyPath(key), creds: c, expiresSec, now })
}

/** PUT a small object (bytes or text) with its Content-Type. Throws Error("s3_put_<status>") on failure. */
export async function s3PutObject(c: S3Config, key: string, body: Buffer | string, contentType: string, fetchFn: FetchFn, cacheControl = "no-store"): Promise<void> {
	const headers = signHeaders({
		method: "PUT",
		host: s3Host(c),
		path: keyPath(key),
		headers: { "content-type": contentType, "cache-control": cacheControl },
		payloadHash: sha256Hex(body),
		creds: c,
	})
	const r = await fetchFn(`https://${s3Host(c)}${keyPath(key)}`, { method: "PUT", headers: stripHost(headers), body })
	if (!r.ok) throw new Error(`s3_put_${r.status}`)
}

/** PUT a small JSON object. Throws Error("s3_put_<status>") on failure. */
export async function s3PutJson(c: S3Config, key: string, value: unknown, fetchFn: FetchFn): Promise<void> {
	return s3PutObject(c, key, JSON.stringify(value), "application/json", fetchFn)
}

/** GET a JSON object. Returns null when it does not exist (404/403 NoSuchKey without ListBucket). */
export async function s3GetJson<T = any>(c: S3Config, key: string, fetchFn: FetchFn): Promise<T | null> {
	const headers = signHeaders({ method: "GET", host: s3Host(c), path: keyPath(key), creds: c })
	const r = await fetchFn(`https://${s3Host(c)}${keyPath(key)}`, { headers: stripHost(headers) })
	if (r.status === 404) return null
	if (!r.ok) throw new Error(`s3_get_${r.status}`)
	const text = await r.text()
	try {
		return JSON.parse(text) as T
	} catch {
		throw new Error("s3_get_bad_json")
	}
}

export type S3Object = { key: string; size: number; lastModified: string }
export type S3ListPage = { objects: S3Object[]; truncated: boolean; nextToken: string | null }

const xmlDecode = (s: string) =>
	s
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(Number(d)))
		.replace(/&amp;/g, "&")
const tag = (xml: string, name: string): string | null => {
	const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml)
	return m ? xmlDecode(m[1]) : null
}

/** Parses a ListObjectsV2 XML answer (only the fields we use). */
export function parseListV2(xml: string): S3ListPage {
	const objects: S3Object[] = []
	const re = /<Contents>([\s\S]*?)<\/Contents>/g
	let m: RegExpExecArray | null
	while ((m = re.exec(xml))) {
		const key = tag(m[1], "Key")
		if (key === null) continue
		objects.push({ key, size: Number(tag(m[1], "Size") || 0), lastModified: tag(m[1], "LastModified") || "" })
	}
	return { objects, truncated: tag(xml, "IsTruncated") === "true", nextToken: tag(xml, "NextContinuationToken") }
}

/** ListObjectsV2 (one page, keys in ascending UTF-8 order). Throws Error("s3_list_<status>"). */
export async function s3ListV2(
	c: S3Config,
	opts: { prefix: string; maxKeys?: number; continuationToken?: string; startAfter?: string },
	fetchFn: FetchFn,
): Promise<S3ListPage> {
	const query: Record<string, string> = { "list-type": "2", prefix: opts.prefix, "max-keys": String(opts.maxKeys || 1000) }
	if (opts.continuationToken) query["continuation-token"] = opts.continuationToken
	if (opts.startAfter) query["start-after"] = opts.startAfter
	const headers = signHeaders({ method: "GET", host: s3Host(c), path: "/", query, creds: c })
	const r = await fetchFn(`https://${s3Host(c)}/?${canonicalQuery(query)}`, { headers: stripHost(headers) })
	if (!r.ok) throw new Error(`s3_list_${r.status}`)
	return parseListV2(await r.text())
}

/** fetch() sets Host itself (and refuses to let us set it in some runtimes). The signed value is the same. */
function stripHost(h: Record<string, string>): Record<string, string> {
	const out = { ...h }
	delete out.host
	return out
}

export const __test = { canonicalQuery }
