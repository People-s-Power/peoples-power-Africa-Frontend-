/**
 * People Power services (Professional Petition Review, Legal Letters Sent on Your Behalf, SMS Updates).
 * Client for the CRM API module /api/v5/pp-services (contract: experthub-admin/plans/pp-services-api.md).
 * Uses the site's axios instance (baseURL = HTTP_URI) and sends the sign-in token from the __ed_KEY cookie on
 * every call, so a log-in made after the page loaded is picked up. Browser-safe; no secrets.
 */
import axios from "axios"
import Cookies from "js-cookie"
import { print } from "graphql"
import { gql } from "@apollo/client"
import { HTTP_URI, SERVER_URL, TOKEN_NAME } from "utils/constants"
import { isNigeria } from "utils/countries"

export const CONSENT_VERSION = "pp-services-consent-v1"
export const CONSENT_TEXT =
	"I agree to the People Power Terms of Use and Privacy Policy. I understand that People Power is not a law firm and that reviews and letters are not legal advice."
export const LETTER_AUTH_TEXT = "I authorise People Power to send this letter in my name after I approve the final text."
export const DISCLAIMER =
	"People Power is not a law firm. Reviews and letters are not legal advice, and letters are not sent by a lawyer unless stated. Letters are sent at your request, in your name, and only after you approve them."
export const PAY_CALLBACK_URL = "https://peoplespower.live/services/pay/callback"
export const SMS_SETTINGS_HREF = "/mycamp/profile?tab=sms"

export const MAX_FILES = 3
export const MAX_FILE_BYTES = 3 * 1024 * 1024
export const ACCEPT_FILES = ".pdf,.jpg,.jpeg,.png,.webp,.docx,application/pdf,image/jpeg,image/png,image/webp,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
const OK_MIME = /^(application\/pdf|image\/(jpeg|png|webp)|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/
const OK_EXT = /\.(pdf|jpe?g|png|webp|docx)$/i

export type ServiceType = "review" | "letter"
export type Tier = "standard" | "urgent"
export type RequestStatus =
	| "awaiting_payment"
	| "paid"
	| "assigned"
	| "in_progress"
	| "needs_info"
	| "draft_ready"
	| "sent"
	| "delivered"
	| "closed"
	| "refunded"
	| "cancelled"

/** Prices are shown in NGN to members in Nigeria and in USD to everyone else (and to signed-out visitors). */
export type Currency = "NGN" | "USD"
export type PayMethod = "paystack" | "wallet" | "stripe"

export interface CatalogItem {
	code: string
	type: ServiceType
	tier: Tier
	name: string
	description?: string
	/** Minor units (kobo / cents) in `currency`. Older API answers only have priceKobo (NGN). */
	price?: number
	priceKobo?: number
	currency?: string
	prices?: Partial<Record<Currency, number>>
	turnaroundHours: number
}

export interface Attachment {
	name: string
	url?: string
	publicId?: string
	bytes?: number
	mime?: string
}

export interface ServiceRequest {
	_id: string
	ref: string
	type: ServiceType
	tier: Tier
	petitionId?: string
	intake?: {
		note?: string
		recipientName?: string
		recipientEmail?: string
		recipientAddress?: string
		demand?: string
		facts?: string
		deadline?: string
	}
	attachments?: Attachment[]
	consent?: { acceptedAt?: string; textVersion?: string; letterAuthorisation?: boolean }
	priceKobo?: number
	/** Minor units in `currency` (newer API); priceKobo is kept for NGN requests. */
	priceMinor?: number
	currency?: string
	payment?: { method?: PayMethod; reference?: string; sessionId?: string; paidAt?: string; status?: "pending" | "paid" | "refunded" }
	status: RequestStatus
	assignee?: { adminId?: string; name?: string }
	dueAt?: string
	deliverable?: {
		checklist?: { item: string; ok: boolean; note?: string }[]
		notes?: string
		suggestedEdits?: { title?: string; aim?: string; body?: string }
		deliveredAt?: string
		letter?: { subject?: string; body?: string; recipientEmail?: string; approvedAt?: string; sentAt?: string; sentTo?: string; messageId?: string }
	}
	memberResponse?: { action: string; note?: string; at: string }
	revisionsUsed?: number
	messages?: { from: "member" | "staff"; text: string; at: string; attachments?: Attachment[] }[]
	timeline?: { at: string; status: RequestStatus | string; by: "member" | "staff" | "system"; note?: string }[]
	createdAt?: string
	updatedAt?: string
}

export interface SmsPrefs {
	phone?: string
	verified: boolean
	optIn: boolean
	prefs: { requests: boolean; letters: boolean; petitionUpdates: boolean; victories: boolean }
}

export const token = (): string => Cookies.get(TOKEN_NAME) || ""
export const signedIn = (): boolean => !!token()
const auth = () => (token() ? { Authorization: "Bearer " + token() } : {})
const api = (path: string) => `${HTTP_URI}/pp-services${path}`

/** The server's message for a failed call, in plain words. */
export function apiError(e: any, fallback = "Something went wrong. Please try again."): string {
	const status = e?.response?.status
	const msg = e?.response?.data?.message
	if (status === 401) return "Your sign-in has expired. Please log in again."
	if (status === 404 && !msg) return "This service isn't available yet. Please try again later."
	if (Array.isArray(msg)) return msg.join(". ")
	if (typeof msg === "string" && msg) return msg
	if (e?.message === "Network Error") return "We couldn't reach People Power. Check your connection and try again."
	return fallback
}

/** Catalog in the viewer's currency. The token (if any) lets the API pick the currency from the profile too. */
export const getCatalog = async (currency?: Currency): Promise<CatalogItem[]> =>
	(await axios.get(api("/catalog"), { params: currency ? { currency } : undefined, headers: auth() })).data?.items || []
export const createRequest = async (body: {
	type: ServiceType
	tier: Tier
	petitionId?: string
	intake: ServiceRequest["intake"]
	consent: { accepted: true; textVersion: string; letterAuthorisation?: boolean }
}): Promise<ServiceRequest> => (await axios.post(api("/requests"), body, { headers: auth() })).data?.request
export const listRequests = async (): Promise<ServiceRequest[]> => (await axios.get(api("/requests"), { headers: auth() })).data?.requests || []
export const getRequest = async (id: string): Promise<ServiceRequest> =>
	(await axios.get(api(`/requests/${encodeURIComponent(id)}`), { headers: auth() })).data?.request
export const uploadAttachments = async (id: string, files: { name: string; dataUrl: string }[]): Promise<ServiceRequest> =>
	(await axios.post(api(`/requests/${encodeURIComponent(id)}/attachments`), { files }, { headers: auth() })).data?.request
export const payRequest = async (
	id: string,
	method: PayMethod,
): Promise<{ authorization_url?: string; reference?: string; checkout_url?: string; sessionId?: string; request?: ServiceRequest }> =>
	(await axios.post(api(`/requests/${encodeURIComponent(id)}/pay`), { method, callbackUrl: PAY_CALLBACK_URL }, { headers: auth() })).data
/** Paystack returns with ?reference=, Stripe Checkout with ?session_id=. */
export const verifyPayment = async (
	ref: string | { reference?: string; session_id?: string },
): Promise<{ status: "paid" | "pending" | "failed"; request?: ServiceRequest }> =>
	(await axios.get(api(`/payments/verify`), { params: typeof ref === "string" ? { reference: ref } : ref, headers: auth() })).data
export type RespondAction = "accept_edits" | "request_revision" | "approve_letter" | "request_letter_changes" | "cancel"
export const respond = async (id: string, action: RespondAction, note?: string): Promise<ServiceRequest> =>
	(await axios.post(api(`/requests/${encodeURIComponent(id)}/respond`), note ? { action, note } : { action }, { headers: auth() })).data?.request
export const sendMessage = async (id: string, text: string): Promise<ServiceRequest> =>
	(await axios.post(api(`/requests/${encodeURIComponent(id)}/messages`), { text }, { headers: auth() })).data?.request

export const smsStart = async (phone: string): Promise<{ sent: boolean }> => (await axios.post(api("/sms/phone/start"), { phone }, { headers: auth() })).data
export const smsVerify = async (phone: string, code: string): Promise<{ verified: boolean }> =>
	(await axios.post(api("/sms/phone/verify"), { phone, code }, { headers: auth() })).data
export const smsGetPrefs = async (): Promise<SmsPrefs> => (await axios.get(api("/sms/prefs"), { headers: auth() })).data
export const smsSavePrefs = async (optIn: boolean, prefs: SmsPrefs["prefs"]): Promise<SmsPrefs> =>
	(await axios.put(api("/sms/prefs"), { optIn, prefs }, { headers: auth() })).data

/* ---------- existing GraphQL reads (shapes checked against the live API) ---------- */

const MY_PETITIONS_LITE = gql`
	query myPetition($authorId: ID!) {
		myPetition(authorId: $authorId) {
			_id
			title
			target
			slug
			aim
			body
		}
	}
`
const PETITION_BY_ID_LITE = gql`
	query getPetitionByID($id: ID!) {
		getPetitionByID(id: $id) {
			_id
			title
			aim
			body
			target
			slug
			author {
				_id
			}
		}
	}
`
const WALLET = gql`
	query wallet($id: String!) {
		wallet(id: $id) {
			balance
		}
	}
`
export interface PetitionLite {
	_id: string
	title: string
	target?: string
	slug?: string
	aim?: string
	body?: string
	author?: { _id: string }
}
const gqlPost = async (query: any, variables: any) => {
	const { data } = await axios.post(SERVER_URL + "/graphql", { query: print(query), variables }, { headers: auth() })
	if (data?.errors?.length) throw new Error(data.errors[0].message)
	return data?.data
}
export const getMyPetitions = async (authorId: string): Promise<PetitionLite[]> => (await gqlPost(MY_PETITIONS_LITE, { authorId }))?.myPetition || []
export const getPetitionById = async (id: string): Promise<PetitionLite | null> => (await gqlPost(PETITION_BY_ID_LITE, { id }))?.getPetitionByID || null
/** Wallet balance in kobo. The wallet stores naira (the wallet page shows "N <balance>" and tops up amount*100 kobo). */
export const getWalletKobo = async (userId: string): Promise<number> => Math.round(Number((await gqlPost(WALLET, { id: userId }))?.wallet?.balance || 0) * 100)

/* ---------- display helpers ---------- */

/** NGN for members whose profile country is Nigeria; USD for every other country and for signed-out visitors. */
export const currencyFor = (country?: string | null): Currency => (isNigeria(country) ? "NGN" : "USD")

const LOCALE: Record<string, string> = { NGN: "en-NG", USD: "en-US" }
/** Formats minor units (kobo, cents) as money with Intl.NumberFormat: ₦5,000 / $5 / $12.50. */
export function money(minor?: number | null, currency: string = "NGN"): string {
	if (typeof minor !== "number" || !isFinite(minor)) return ""
	const cur = String(currency || "NGN").toUpperCase()
	const major = minor / 100
	try {
		return new Intl.NumberFormat(LOCALE[cur] || "en", {
			style: "currency",
			currency: cur,
			currencyDisplay: "narrowSymbol",
			minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
			maximumFractionDigits: 2,
		}).format(major)
	} catch {
		return `${cur} ${major.toLocaleString("en", { maximumFractionDigits: 2 })}`
	}
}
/** Old helper kept for existing callers: NGN amounts in kobo. */
export const naira = (kobo?: number | null): string => money(kobo, "NGN")

/**
 * The price to show for a catalog item in the wanted currency. Newer API: `prices[wanted]`, else `price` + `currency`.
 * Older API (NGN only, no `price`): priceKobo in NGN, i.e. what the page showed before.
 */
export function itemPrice(it: CatalogItem | undefined, wanted?: Currency): { minor: number; currency: string } | null {
	if (!it) return null
	if (wanted && typeof it.prices?.[wanted] === "number") return { minor: it.prices[wanted] as number, currency: wanted }
	if (typeof it.price === "number" && it.currency) return { minor: it.price, currency: String(it.currency).toUpperCase() }
	if (typeof it.priceKobo === "number") return { minor: it.priceKobo, currency: "NGN" }
	return null
}
/** The amount a request costs, in its own currency (set by the server when the request was made). */
export function requestPrice(r?: ServiceRequest | null): { minor: number; currency: string } | null {
	if (!r) return null
	const cur = String(r.currency || "NGN").toUpperCase()
	if (typeof r.priceMinor === "number") return { minor: r.priceMinor, currency: cur }
	if (typeof r.priceKobo === "number") return { minor: r.priceKobo, currency: cur === "NGN" ? "NGN" : cur }
	return null
}
export const requestMoney = (r?: ServiceRequest | null): string => {
	const p = requestPrice(r)
	return p ? money(p.minor, p.currency) : ""
}

export function turnaround(hours?: number | null): string {
	if (!hours || !isFinite(hours)) return ""
	if (hours <= 48) return `within ${hours} hours`
	const days = Math.round(hours / 24)
	return `within ${days} day${days === 1 ? "" : "s"}`
}

export const TYPE_LABEL: Record<ServiceType, string> = {
	review: "Professional Petition Review",
	letter: "Legal Letter Sent on Your Behalf",
}
export const TYPE_SHORT: Record<ServiceType, string> = { review: "Petition review", letter: "Letter" }
export const TIER_LABEL: Record<Tier, string> = { standard: "Standard", urgent: "Urgent" }

export type ChipTone = "action" | "progress" | "done" | "muted"
export function statusInfo(status: string, type?: ServiceType): { label: string; tone: ChipTone; hint: string } {
	switch (status) {
		case "awaiting_payment":
			return { label: "Awaiting payment", tone: "action", hint: "Pay to send your request to our team." }
		case "paid":
			return { label: "Paid, in the queue", tone: "progress", hint: "We have your request and will assign it shortly." }
		case "assigned":
			return { label: "Assigned", tone: "progress", hint: "A member of our team is working on it." }
		case "in_progress":
			return { label: "In progress", tone: "progress", hint: "Our team is working on it." }
		case "needs_info":
			return { label: "We need more information", tone: "action", hint: "Please answer our question below." }
		case "draft_ready":
			return type === "letter"
				? { label: "Letter ready to approve", tone: "action", hint: "Read the letter and approve it, or ask for changes." }
				: { label: "Review ready", tone: "action", hint: "Read the review and accept the edits, or ask for a revision." }
		case "sent":
			return { label: "Letter sent", tone: "done", hint: "Your letter has been sent. You were copied in." }
		case "delivered":
			return { label: "Delivered", tone: "done", hint: "Delivered." }
		case "closed":
			return { label: "Completed", tone: "done", hint: "This request is complete." }
		case "refunded":
			return { label: "Refunded", tone: "muted", hint: "This request was refunded." }
		case "cancelled":
			return { label: "Cancelled", tone: "muted", hint: "This request was cancelled." }
		default:
			return { label: String(status || "Unknown").replace(/_/g, " "), tone: "muted", hint: "" }
	}
}

export function fmtDate(iso?: string | null, withTime = false): string {
	if (!iso) return ""
	const d = new Date(iso)
	if (isNaN(d.getTime())) return ""
	// No timeZone option: the viewer's own (device) time zone; times also name the zone ("14:05 GMT+1").
	return d.toLocaleString(
		"en-GB",
		withTime ? { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" } : { day: "numeric", month: "short", year: "numeric" },
	)
}

/** Checks a picked file against the contract (pdf/jpg/png/webp/docx, <= 3 MB). Returns an error or "". */
export function fileProblem(f: File): string {
	if (!(OK_MIME.test(f.type) || OK_EXT.test(f.name))) return `${f.name}: only PDF, JPG, PNG, WEBP or DOCX files.`
	if (f.size > MAX_FILE_BYTES) return `${f.name} is larger than 3 MB.`
	return ""
}

export const readDataUrl = (f: File): Promise<string> =>
	new Promise((resolve, reject) => {
		const r = new FileReader()
		r.onload = () => resolve(String(r.result || ""))
		r.onerror = () => reject(r.error)
		r.readAsDataURL(f)
	})

export const loginHref = (path: string): string => `/login?mode=login&next=${encodeURIComponent(path)}`
