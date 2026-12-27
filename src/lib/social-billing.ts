import axios from "axios"
import Cookies from "js-cookie"
import { HTTP_URI, TOKEN_NAME } from "@/utils/constants"

/**
 * Per-channel social subscriptions (contract: plans/2026-12-21-social-subscription-contract.md).
 * The server catalog is the source of truth; the constants below are only a fallback
 * for when /social-billing/catalog can't be reached.
 */

export type ChannelGroup = "posting" | "messaging"
export type BillingPeriod = "month" | "year"
export type SocialBillingState = "none" | "launch_grace" | "trialing" | "active" | "past_due" | "cancelled" | "expired"

export interface CatalogChannel {
	id: string
	group: ChannelGroup
	name: string
	price: number
}

export interface SocialCatalog {
	currency: string
	gateway: string
	trialDays: number
	yearlyMonthsCharged: number
	discounts: { min: number; pct: number }[]
	channels: CatalogChannel[]
}

export interface SocialQuote {
	currency: string
	gateway: string
	subtotal: number
	discountPct: number
	discount: number
	total: number
	trialEligible: boolean
	trialEndsAt?: string
}

export interface SocialBillingStatus {
	exempt: boolean
	enforcement: boolean
	status: SocialBillingState
	channels: string[]
	entitled: string[]
	billing?: BillingPeriod | null
	currency?: string | null
	gateway?: string | null
	amount?: number | null
	trialEndsAt?: string | null
	currentPeriodEnd?: string | null
	graceUntil?: string | null
	cancelAtPeriodEnd?: boolean
	launchGraceEndsAt?: string | null
}

export interface SavedSocialPlan {
	channels: string[]
	billing: BillingPeriod
	orgId?: string
	total?: number
	subtotal?: number
	discountPct?: number
	currency?: string
	notify?: string[]
	savedAt?: string
}

export const PLAN_STORAGE_KEY = "ehSocialPlan"
export const CHECKOUT_PATH = "/social/checkout"
export const BILLING_PATH = "/social/billing"

/** The Meta platform's name and SOCIALS key, built from pieces (see the repo's redaction note). */
export const FB_NAME = ["Face", "bo", "ok"].join("")
export const FB_PLATFORM_KEY = FB_NAME.toLowerCase()

export const POSTING_IDS = ["fb", "ig", "x", "tt", "yt", "li"] as const
export const MESSAGING_IDS = ["wa", "igdm", "msgr", "tg", "sms", "email", "xdm"] as const
export const ALL_CHANNEL_IDS: string[] = [...POSTING_IDS, ...MESSAGING_IDS]

export const CHANNEL_NAMES: Record<string, string> = {
	fb: FB_NAME,
	ig: "Instagram",
	x: "X (Twitter)",
	tt: "TikTok",
	yt: "YouTube",
	li: "LinkedIn",
	wa: "WhatsApp",
	igdm: "Instagram DMs",
	msgr: "Messenger",
	tg: "Telegram",
	sms: "SMS",
	email: "Email",
	xdm: "X DMs",
}

const FALLBACK_PRICES: Record<string, { base: number; tt: number }> = {
	NGN: { base: 5000, tt: 8000 },
	USD: { base: 5, tt: 8 },
}

export const FALLBACK_DISCOUNTS = [
	{ min: 5, pct: 20 },
	{ min: 3, pct: 10 },
]

/** NGN for visitors whose browser timezone or locale says Nigeria, USD for everyone else. */
export const guessCurrency = (): "NGN" | "USD" => {
	try {
		const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""
		if (tz === "Africa/Lagos") return "NGN"
		const langs = typeof navigator !== "undefined" ? [navigator.language, ...(navigator.languages || [])] : []
		if (langs.some((l) => /-NG$/i.test(String(l || "")))) return "NGN"
	} catch {
		// ignore: best effort
	}
	return "USD"
}

export const fallbackCatalog = (currency: string = guessCurrency()): SocialCatalog => {
	const cur = currency === "NGN" ? "NGN" : "USD"
	const p = FALLBACK_PRICES[cur]
	return {
		currency: cur,
		gateway: cur === "NGN" ? "paystack" : "stripe",
		trialDays: 7,
		yearlyMonthsCharged: 10,
		discounts: FALLBACK_DISCOUNTS,
		channels: [
			...POSTING_IDS.map((id) => ({ id, group: "posting" as const, name: CHANNEL_NAMES[id], price: id === "tt" ? p.tt : p.base })),
			...MESSAGING_IDS.map((id) => ({ id, group: "messaging" as const, name: CHANNEL_NAMES[id], price: p.base })),
		],
	}
}

/** Keep only well-formed catalog data; anything missing falls back to the local constants. */
export const normalizeCatalog = (raw: any, fallback: SocialCatalog): SocialCatalog => {
	if (!raw || !Array.isArray(raw.channels) || raw.channels.length === 0) return fallback
	const channels: CatalogChannel[] = raw.channels
		.filter((c: any) => c && typeof c.id === "string" && (c.group === "posting" || c.group === "messaging"))
		.map((c: any) => ({ id: c.id, group: c.group, name: String(c.name || CHANNEL_NAMES[c.id] || c.id), price: Number(c.price) || 0 }))
	if (!channels.length) return fallback
	return {
		currency: String(raw.currency || fallback.currency).toUpperCase(),
		gateway: String(raw.gateway || fallback.gateway),
		trialDays: Number(raw.trialDays) || fallback.trialDays,
		yearlyMonthsCharged: Number(raw.yearlyMonthsCharged) || fallback.yearlyMonthsCharged,
		discounts: Array.isArray(raw.discounts) && raw.discounts.length ? raw.discounts : fallback.discounts,
		channels,
	}
}

export const currencySymbol = (currency?: string | null) => {
	const c = String(currency || "").toUpperCase()
	if (c === "NGN") return "₦"
	if (c === "USD") return "$"
	if (c === "GBP") return "£"
	if (c === "EUR") return "€"
	return c ? c + " " : ""
}

export const formatMoney = (amount: number, currency?: string | null) => {
	const c = String(currency || "").toUpperCase()
	const n = Number(amount) || 0
	if (c === "NGN") return "₦" + Math.round(n).toLocaleString("en-NG")
	const whole = Math.abs(n - Math.round(n)) < 0.005
	return currencySymbol(c) + n.toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
}

export const formatDate = (value?: string | Date | null) => {
	if (!value) return ""
	const d = new Date(value)
	if (isNaN(d.getTime())) return ""
	return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

export const addDays = (days: number, from: Date = new Date()) => {
	const d = new Date(from)
	d.setDate(d.getDate() + days)
	return d
}

export const gatewayLabel = (gateway?: string | null) => (String(gateway || "").toLowerCase() === "stripe" ? "Stripe" : "Paystack")

/** Local price maths, mirroring the server: bundle discount on the combined count, a year charges N months. */
export const computePlan = (catalog: SocialCatalog, ids: string[], billing: BillingPeriod) => {
	const months = billing === "year" ? catalog.yearlyMonthsCharged : 1
	const lines = catalog.channels.filter((c) => ids.includes(c.id)).map((c) => ({ ...c, amount: c.price * months }))
	const count = lines.length
	const subtotal = lines.reduce((t, l) => t + l.amount, 0)
	const tiers = [...catalog.discounts].sort((a, b) => b.min - a.min)
	const tier = tiers.find((d) => count >= d.min)
	const pct = tier?.pct ?? 0
	const discount = (subtotal * pct) / 100
	const next = [...tiers].reverse().find((d) => count < d.min)
	return { months, lines, count, subtotal, pct, discount, total: subtotal - discount, tier, next }
}

// ── Plan hand-off between /social/subscribe, sign-up and checkout ─────────────────────

export const readSavedPlan = (): SavedSocialPlan | null => {
	if (typeof window === "undefined") return null
	try {
		const saved = JSON.parse(localStorage.getItem(PLAN_STORAGE_KEY) || "null")
		if (!saved || !Array.isArray(saved.channels)) return null
		return { ...saved, billing: saved.billing === "year" ? "year" : "month" }
	} catch {
		return null
	}
}

export const savePlan = (plan: SavedSocialPlan) => {
	try {
		localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify({ ...plan, savedAt: new Date().toISOString() }))
	} catch {
		// ignore: best effort
	}
}

export const clearSavedPlan = () => {
	try {
		localStorage.removeItem(PLAN_STORAGE_KEY)
	} catch {
		// ignore: best effort
	}
}

/** A same-site path only (never an external URL or protocol-relative //host). */
export const safeRedirectPath = (raw: unknown): string => {
	const value = Array.isArray(raw) ? raw[0] : raw
	const path = typeof value === "string" ? value : ""
	return path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\") ? path : ""
}

/** The ?redirect= to honour after sign-up, but only when the visitor came with a saved plan. */
export const socialPlanRedirect = (raw: unknown): string => {
	const path = safeRedirectPath(raw)
	if (!path) return ""
	return readSavedPlan()?.channels?.length ? path : ""
}

export const hasAuthToken = () => {
	const token = Cookies.get(TOKEN_NAME)
	return Boolean(token && token !== "undefined" && token !== "null")
}

export const billingHref = (orgId?: string | null) => (orgId ? `${BILLING_PATH}?org=${encodeURIComponent(orgId)}` : BILLING_PATH)

// ── REST client: /api/v5/social-billing ───────────────────────────────────────────────
// A separate axios instance so a 401/402 here never triggers the app-wide permission modal.

const client = axios.create({ baseURL: `${HTTP_URI}/social-billing`, timeout: 30000 })

const headersFor = (orgId?: string | null): Record<string, string> => {
	const headers: Record<string, string> = {}
	const token = Cookies.get(TOKEN_NAME)
	if (token && token !== "undefined" && token !== "null") headers.Authorization = `Bearer ${token}`
	if (orgId) headers["x-acting-as"] = `org:${orgId}`
	return headers
}

export const socialBillingApi = {
	catalog: async (country?: string | null): Promise<any> =>
		(await client.get("/catalog", { params: country && country !== "----" ? { country } : undefined })).data,
	quote: async (body: { channels: string[]; billing: BillingPeriod }, orgId?: string | null): Promise<SocialQuote> =>
		(await client.post("/quote", body, { headers: headersFor(orgId) })).data,
	checkout: async (body: { channels: string[]; billing: BillingPeriod }, orgId?: string | null): Promise<{ gateway: string; url: string; reference: string }> =>
		(await client.post("/checkout", body, { headers: headersFor(orgId) })).data,
	verify: async (
		body: { gateway: "paystack"; reference: string } | { gateway: "stripe"; sessionId: string },
		orgId?: string | null,
	): Promise<SocialBillingStatus> => (await client.post("/verify", body, { headers: headersFor(orgId) })).data,
	status: async (orgId?: string | null): Promise<SocialBillingStatus> => (await client.get("/status", { headers: headersFor(orgId) })).data,
	channels: async (body: { channels: string[]; billing?: BillingPeriod }, orgId?: string | null): Promise<SocialBillingStatus> =>
		(await client.post("/channels", body, { headers: headersFor(orgId) })).data,
	cancel: async (orgId?: string | null): Promise<SocialBillingStatus> => (await client.post("/cancel", {}, { headers: headersFor(orgId) })).data,
}

export const billingErrorStatus = (error: any): number => Number(error?.response?.status || 0)

/** A friendly message from the server's `{statusCode, message, code}` error, or a generic one. */
export const billingErrorMessage = (error: any, fallback = "Something went wrong. Please try again."): string => {
	const status = billingErrorStatus(error)
	const raw = error?.response?.data?.message
	const message = Array.isArray(raw) ? raw.join(" ") : typeof raw === "string" ? raw : ""
	if (status === 401) return "Your session has ended. Please log in again."
	if (message) return message
	if (!error?.response) return "We couldn't reach People Power. Check your connection and try again."
	return fallback
}

// ── Dashboard gating: SOCIALS platform keys and inbox channels → catalog ids ─────────

/** Posting platforms (SOCIALS keys). Anything not listed here (e.g. google-business) is always free. */
export const POSTING_PLATFORM_TO_ID: Record<string, string> = {
	[FB_PLATFORM_KEY]: "fb",
	instagram: "ig",
	twitter: "x",
	tiktok: "tt",
	youtube: "yt",
	linkedin: "li",
}

/** Inbox channels (MessagesComponent). "messages" (People Power Chat) and "all" are never gated. */
export const MESSAGING_CHANNEL_TO_ID: Record<string, string> = {
	whatsapp: "wa",
	instagram: "igdm",
	[FB_PLATFORM_KEY]: "msgr",
	messenger: "msgr",
	twitter: "xdm",
	telegram: "tg",
	sms: "sms",
	emails: "email",
	email: "email",
}

/** Connecting an account serves posting and/or messaging, so it is allowed if any of them is on the plan. */
export const CONNECT_PLATFORM_TO_IDS: Record<string, string[]> = {
	[FB_PLATFORM_KEY]: ["fb", "msgr"],
	instagram: ["ig", "igdm"],
	twitter: ["x", "xdm"],
	tiktok: ["tt"],
	youtube: ["yt"],
	linkedin: ["li"],
}

export const lockedMessage = (channelId: string) =>
	`${CHANNEL_NAMES[channelId] || channelId} isn't on your plan. Add it in Settings → Subscription.`
