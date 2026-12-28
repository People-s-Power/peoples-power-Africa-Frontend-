/**
 * Client for /api/v5/promotions (petition promotion). The server decides the currency (NGN for
 * payers in Nigeria, USD elsewhere), the price and the payment gateway (Paystack for NGN, Stripe
 * for USD); this file never sends an amount. `orgId` makes the acting organisation the payer.
 */
import axios from "axios"
import { HTTP_URI } from "utils/constants"

export type PromotionKind = "views" | "endorsements"
export type PayMethod = "wallet" | "card"

export interface Targeting {
	countries: string[]
	states: string[]
	categories: string[]
	subcategories: string[]
}
export const EMPTY_TARGETING: Targeting = { countries: [], states: [], categories: [], subcategories: [] }
export const isEveryone = (t: Targeting) => !t.countries.length && !t.states.length && !t.categories.length && !t.subcategories.length

export interface AudienceOptions {
	countries: { code: string; name: string; members: number }[]
	categories: { value: string; label: string; subcategories: { value: string; label: string; group?: string }[] }[]
}
export interface Estimate {
	members: number
	organisations: number
	total: number
}
export interface PackageQuote {
	kind: PromotionKind
	quantity: number
	currency: "NGN" | "USD"
	unitMinor: number
	amountMinor: number
}
export interface Quote {
	kind: PromotionKind
	currency: "NGN" | "USD"
	currencySource: "profile" | "ip" | "default"
	country: string
	packages: PackageQuote[]
	unitMinor: number
	min: number
	max: number
	cardGateway: "paystack" | "stripe"
	cardAvailable: boolean
	wallet: { balanceMinor: number; currency: string; payerType: "user" | "org" }
}
export interface PromotionView {
	_id: string
	petitionSlug?: string
	petitionTitle?: string
	kind: PromotionKind
	quantity: number
	remaining: number
	currency: string
	amountMinor: number
	method: "wallet" | "paystack" | "stripe"
	status: string
	reference?: string | null
	everyone?: boolean
	estimatedReach?: number
	paidAt?: string | null
}
export interface Promoter {
	id: string
	name: string
	image: string
	kind: PromotionKind
	label: string
	petitionTitle?: string
	petitionSlug?: string
	at: string
}

const api = axios.create({ baseURL: `${HTTP_URI}/promotions`, timeout: 30000 })
api.interceptors.request.use((cfg) => {
	const auth = axios.defaults.headers.common?.["Authorization"]
	if (auth && cfg.headers) (cfg.headers as any)["Authorization"] = auth
	return cfg
})
const withOrg = (orgId?: string) => (orgId ? { orgId } : {})

export const getRecentPromoters = async (petition?: string): Promise<Promoter[]> =>
	(await api.get("/recent", { params: { ...(petition ? { petition } : {}), limit: 12 } })).data?.items || []
export const getAudienceOptions = async (): Promise<AudienceOptions> => (await api.get("/options")).data
export const getStates = async (country: string): Promise<{ value: string; label: string; members: number }[]> =>
	(await api.get("/states", { params: { country } })).data?.states || []
export const estimateReach = async (targeting: Targeting): Promise<Estimate> => (await api.post("/estimate", { targeting })).data
export const getQuote = async (kind: PromotionKind, orgId?: string): Promise<Quote> => (await api.get("/quote", { params: { kind, ...withOrg(orgId) } })).data
export const createPromotion = async (body: {
	petition: string
	kind: PromotionKind
	quantity: number
	targeting: Targeting
	method: PayMethod
	clientKey: string
	orgId?: string
}): Promise<{ status: string; promotion?: PromotionView; authorization_url?: string; checkout_url?: string; reference?: string; gateway?: string }> =>
	(
		await api.post("", {
			...body,
			...withOrg(body.orgId),
			callbackUrl: `${typeof window !== "undefined" && /peoplespower\.live$/.test(window.location.hostname) ? window.location.origin : "https://peoplespower.live"}/promote/callback`,
		})
	).data
export const verifyPromotion = async (q: { reference?: string; session_id?: string }) => (await api.get("/verify", { params: q })).data as { status: "paid" | "pending" | "failed"; promotion: PromotionView }

export const newClientKey = () => `pk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`

export function money(minor?: number | null, currency = "NGN"): string {
	if (typeof minor !== "number" || !isFinite(minor)) return ""
	const cur = String(currency || "NGN").toUpperCase()
	const major = minor / 100
	try {
		return new Intl.NumberFormat(cur === "NGN" ? "en-NG" : "en-US", {
			style: "currency",
			currency: cur,
			currencyDisplay: "narrowSymbol",
			minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
			maximumFractionDigits: 2,
		}).format(major)
	} catch {
		return `${cur} ${major.toFixed(2)}`
	}
}
export const count = (n?: number | null) => (typeof n === "number" ? n.toLocaleString("en") : "")
export const kindLabel = (k: PromotionKind, plural = true) => (k === "views" ? (plural ? "views" : "view") : plural ? "signatures" : "signature")

export function apiMessage(e: any, fallback: string): string {
	const m = e?.response?.data?.message
	if (Array.isArray(m)) return m.join(". ")
	if (typeof m === "string" && m.length < 300) return m
	if (e?.message === "Network Error") return "You seem to be offline. Check your connection and try again."
	return fallback
}

/** "3 years ago", "5 minutes ago", "just now". */
export function timeAgo(at?: string | Date | null, now: number = Date.now()): string {
	if (!at) return ""
	const t = new Date(at).getTime()
	if (!isFinite(t)) return ""
	const s = Math.max(0, Math.round((now - t) / 1000))
	if (s < 45) return "just now"
	const units: [number, string][] = [
		[60 * 60 * 24 * 365, "year"],
		[60 * 60 * 24 * 30, "month"],
		[60 * 60 * 24 * 7, "week"],
		[60 * 60 * 24, "day"],
		[60 * 60, "hour"],
		[60, "minute"],
	]
	for (const [size, name] of units) {
		const n = Math.floor(s / size)
		if (n >= 1) return `${n} ${name}${n > 1 ? "s" : ""} ago`
	}
	return "just now"
}
