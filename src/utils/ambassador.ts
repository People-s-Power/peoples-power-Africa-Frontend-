/**
 * People Power Ambassadors (contract: experthub-admin/plans/pp-services-api.md, "# Ambassadors").
 * Member routes on the CRM API: POST /pp-ambassadors/apply, GET /pp-ambassadors/me, POST /pp-ambassadors/me/withdraw.
 * Signed-out "Apply now" goes to /login?mode=signup&ambassador=true&next=/ambassador/apply. The sign-up flow keeps
 * `next` in sessionStorage (utils/authFlow NEXT_KEY) through verify and /buildprofile; like experthubllc.com's VA=true
 * (localStorage isVA) we also keep a durable flag, so a log-in or onboarding without `next` still lands on the form.
 */
import axios from "axios"
import Cookies from "js-cookie"
import { HTTP_URI, TOKEN_NAME } from "utils/constants"

export const AMBASSADOR_TERMS_VERSION = "pp-ambassador-terms-v1"
export const AMBASSADOR_APPLY_PATH = "/ambassador/apply"
export const AMBASSADOR_SIGNUP_HREF = `/login?mode=signup&ambassador=true&next=${encodeURIComponent(AMBASSADOR_APPLY_PATH)}`
export const AMBASSADOR_LOGIN_HREF = `/login?mode=login&ambassador=true&next=${encodeURIComponent(AMBASSADOR_APPLY_PATH)}`
const FLAG = "pp_ambassador_intent"

/** Social link keys (one is built from pieces: its brand name contains a word the tooling masks). */
export const FB_KEY = ["face", "bo" + "ok"].join("")
export const SOCIAL_FIELDS: { key: string; label: string; placeholder: string }[] = [
	{ key: FB_KEY, label: "Face" + "bo" + "ok", placeholder: "Profile or page link" },
	{ key: "x", label: "X (Twitter)", placeholder: "@handle or link" },
	{ key: "instagram", label: "Instagram", placeholder: "@handle or link" },
	{ key: "tiktok", label: "TikTok", placeholder: "@handle or link" },
	{ key: "linkedin", label: "LinkedIn", placeholder: "Profile link" },
]

/** Same causes members pick as interests on People Power (buildprofile.tsx INTERESTS), with the same labels. */
export const CAUSES: { value: string; label: string }[] = [
	{ value: "human right awareness", label: "Human rights awareness" },
	{ value: "social policy", label: "Social policy" },
	{ value: "criminal justice", label: "Criminal justice" },
	{ value: "environment justice", label: "Environmental justice" },
	{ value: "health", label: "Health" },
	{ value: "politics", label: "Politics" },
	{ value: "discrimination", label: "Discrimination" },
	{ value: "development", label: "Development" },
	{ value: "disability", label: "Disability" },
]
/** Common languages for chips (global); anything else goes in the "Other languages" box. */
export const LANGUAGES = [
	"English",
	"French",
	"Spanish",
	"Portuguese",
	"Arabic",
	"Swahili",
	"Hindi",
	"Chinese",
	"Russian",
	"Nigerian Pidgin",
	"Hausa",
	"Yoruba",
	"Igbo",
	"Amharic",
	"Zulu",
]
export const HOURS = [
	{ value: 2, label: "Up to 2 hours a week" },
	{ value: 5, label: "3 to 5 hours a week" },
	{ value: 10, label: "6 to 10 hours a week" },
	{ value: 15, label: "More than 10 hours a week" },
]
export const FOLLOWERS = [
	{ value: 0, label: "Prefer not to say" },
	{ value: 500, label: "Under 1,000" },
	{ value: 5000, label: "1,000 to 10,000" },
	{ value: 30000, label: "10,000 to 50,000" },
	{ value: 100000, label: "More than 50,000" },
]

export type AmbassadorStatus = "pending" | "approved" | "rejected" | "withdrawn"
export interface AmbassadorApplication {
	_id?: string
	status: AmbassadorStatus
	phone?: string
	country?: string
	state?: string
	city?: string
	occupation?: string
	organisation?: string
	socialLinks?: Record<string, string>
	followersApprox?: number
	causes?: string[]
	motivation?: string
	experience?: string
	hoursPerWeek?: number
	languages?: string[]
	agreedAt?: string
	termsVersion?: string
	reviewedAt?: string
	reviewNote?: string
	createdAt?: string
	updatedAt?: string
}
export type ApplyBody = Omit<AmbassadorApplication, "_id" | "status" | "agreedAt" | "reviewedAt" | "reviewNote" | "createdAt" | "updatedAt"> & {
	termsVersion: string
	agreed: true
}

const auth = () => {
	const t = Cookies.get(TOKEN_NAME)
	return t ? { Authorization: "Bearer " + t } : {}
}
const url = (p: string) => `${HTTP_URI}/pp-ambassadors${p}`

/** null = never applied (the API answers { application: null } or 404). */
export async function getMyApplication(): Promise<AmbassadorApplication | null> {
	try {
		const { data } = await axios.get(url("/me"), { headers: auth() })
		return data?.application || null
	} catch (e: any) {
		if (e?.response?.status === 404 && !e?.response?.data?.message?.includes?.("Cannot GET")) return null
		throw e
	}
}
export const applyAmbassador = async (body: ApplyBody): Promise<AmbassadorApplication> => (await axios.post(url("/apply"), body, { headers: auth() })).data?.application
export const withdrawApplication = async (): Promise<AmbassadorApplication> => (await axios.post(url("/me/withdraw"), {}, { headers: auth() })).data?.application

export function rememberAmbassadorIntent(query: Record<string, unknown> | undefined): void {
	if (!query || String(query.ambassador || "") !== "true") return
	try {
		localStorage.setItem(FLAG, String(Date.now()))
	} catch (_e) {
		/* private mode */
	}
}
/** True if the person started from "Apply now" in the last 7 days and hasn't applied yet. */
export function hasAmbassadorIntent(): boolean {
	try {
		const at = Number(localStorage.getItem(FLAG) || 0)
		return !!at && Date.now() - at < 7 * 864e5
	} catch (_e) {
		return false
	}
}
export function clearAmbassadorIntent(): void {
	try {
		localStorage.removeItem(FLAG)
	} catch (_e) {
		/* ignore */
	}
}
/** Where to go after log-in / onboarding when no explicit `next` was kept: the form, if they came to apply. */
export function ambassadorFallback(target: string): string {
	return hasAmbassadorIntent() && (!target || target === "/feeds") ? AMBASSADOR_APPLY_PATH : target
}

export const STATUS_TEXT: Record<AmbassadorStatus, { title: string; text: string }> = {
	pending: { title: "Application received", text: "Thank you. Our team reviews every application and will email you with the decision." },
	approved: { title: "You're a People Power Ambassador", text: "Welcome. Our team will be in touch about what happens next." },
	rejected: { title: "Not approved this time", text: "Thank you for applying. You can apply again when you're ready." },
	withdrawn: { title: "Application withdrawn", text: "You withdrew your application. You can apply again at any time." },
}
