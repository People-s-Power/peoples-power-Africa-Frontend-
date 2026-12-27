/**
 * Shared helpers for the sign-up / log-in / onboarding flow
 * (/login?mode=..., /buildprofile). No network calls here: the components keep
 * the existing endpoints and payloads.
 */

/** The backend emails 5-digit codes (10000-99999) for sign-up and password reset. */
export const OTP_LENGTH = 5
/** Seconds before "Send a new code" can be pressed again. */
export const RESEND_SECONDS = 60
/** Minimum length we ask for on new passwords (the backend accepts any). */
export const MIN_PASSWORD = 8

/** The onboarding steps shown in the progress bar, in order. */
export const ONBOARDING_STEPS = ["Account", "Verify", "Profile", "Location", "Why you joined", "Follow"] as const
export type OnboardingStep = typeof ONBOARDING_STEPS[number]

/** Where the email typed at sign-up is kept for the verify step (this tab only). */
export const PENDING_EMAIL_KEY = "pp_signup_email"
/** Where a safe "next" destination is kept across the onboarding pages (this tab only). */
export const NEXT_KEY = "pp_onboarding_next"

/** The schema default and other "no country" values saved on accounts. */
export function hasCountry(country?: string | null): boolean {
	const c = (country || "").trim()
	return !!c && c !== "----" && c.toLowerCase() !== "null" && c.toLowerCase() !== "undefined"
}

/**
 * Only same-site paths are allowed as a redirect after log-in ("/feeds", "/startcamp?x=1").
 * Absolute URLs, protocol-relative "//evil.com" and "/\\evil.com" are refused.
 */
export function safeNext(next: unknown, fallback = "/feeds"): string {
	const raw = Array.isArray(next) ? next[0] : next
	if (typeof raw !== "string") return fallback
	let value = raw.trim()
	try {
		value = decodeURIComponent(value)
	} catch (_e) {
		return fallback
	}
	if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback
	if (/^\/login(\/|\?|$)/i.test(value)) return fallback
	if (/[\u0000-\u001f]/.test(value)) return fallback
	return value
}

export function isValidEmail(email: string): boolean {
	return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((email || "").trim())
}

/** Masks an email for display: "evans@gmail.com" -> "ev***@gmail.com". */
export function maskEmail(email: string): string {
	const [user, domain] = (email || "").split("@")
	if (!user || !domain) return email || ""
	const keep = user.length <= 2 ? user.slice(0, 1) : user.slice(0, 2)
	return `${keep}${"*".repeat(Math.max(1, Math.min(5, user.length - keep.length)))}@${domain}`
}

export type Strength = { score: 0 | 1 | 2 | 3 | 4; label: string; hint: string }

/** A simple, friendly strength hint (not a policy; the only hard rule is MIN_PASSWORD). */
export function passwordStrength(pw: string): Strength {
	if (!pw) return { score: 0, label: "", hint: `Use at least ${MIN_PASSWORD} characters.` }
	let score = 0
	if (pw.length >= MIN_PASSWORD) score++
	if (pw.length >= 12) score++
	if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++
	if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++
	if (pw.length < MIN_PASSWORD) score = Math.min(score, 1)
	const s = Math.max(1, Math.min(4, score)) as 1 | 2 | 3 | 4
	const labels = { 1: pw.length < MIN_PASSWORD ? "Too short" : "Weak", 2: "Okay", 3: "Good", 4: "Strong" }
	const hint =
		pw.length < MIN_PASSWORD
			? `Add ${MIN_PASSWORD - pw.length} more character${MIN_PASSWORD - pw.length === 1 ? "" : "s"}.`
			: s < 3
			? "Mix upper and lower case, numbers and a symbol to make it stronger."
			: s < 4
			? "Nice. A symbol or a few more characters makes it even stronger."
			: "Great password."
	return { score: s, label: labels[s], hint }
}

/** Turns an axios error into one friendly sentence. */
export function friendlyError(error: any, fallback = "Something went wrong. Please try again."): string {
	const status = error?.response?.status
	const raw = error?.response?.data?.message
	const msg = Array.isArray(raw) ? raw.join(", ") : typeof raw === "string" ? raw : ""
	if (!error?.response) return "We couldn't reach People Power. Check your internet connection and try again."
	if (/already exist/i.test(msg)) return "An account with this email already exists. Log in instead, or reset your password."
	if (/not registered/i.test(msg)) return "We couldn't find an account with that email. Check it, or create a free account."
	if (/email or password not correct|invalid password/i.test(msg)) return "That email and password don't match. Try again or reset your password."
	if (/not active/i.test(msg)) return "This account is switched off. Contact us if you think this is a mistake."
	if (/invalid token|no verification code/i.test(msg)) return "That code isn't right or has expired. Check the latest email, or send a new code."
	if (status === 410) return "Google sign-in isn't available right now. Please use your email and password."
	if (status === 429) return "Too many attempts. Please wait a minute and try again."
	if (status >= 500) return "Our server had a problem. Please try again in a moment."
	return msg || fallback
}

export function readSession(key: string): string {
	try {
		return (typeof window !== "undefined" && window.sessionStorage.getItem(key)) || ""
	} catch (_e) {
		return ""
	}
}

export function writeSession(key: string, value: string | null): void {
	try {
		if (typeof window === "undefined") return
		if (value === null) window.sessionStorage.removeItem(key)
		else window.sessionStorage.setItem(key, value)
	} catch (_e) {
		// private mode: the flow still works, it just can't remember between pages
	}
}

/**
 * Centre-crops an image file to a square and scales it down (default 512px) as a JPEG
 * data URL, so the profile picture is small to upload and fills the round frame.
 */
export function squareImageDataUrl(file: File, size = 512): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader()
		reader.onerror = () => reject(new Error("read_failed"))
		reader.onload = () => {
			const src = String(reader.result || "")
			const img = new Image()
			img.onerror = () => reject(new Error("not_an_image"))
			img.onload = () => {
				try {
					const side = Math.min(img.naturalWidth, img.naturalHeight)
					const out = Math.min(size, side)
					const canvas = document.createElement("canvas")
					canvas.width = out
					canvas.height = out
					const ctx = canvas.getContext("2d")
					if (!ctx) return resolve(src)
					ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out)
					resolve(canvas.toDataURL("image/jpeg", 0.88))
				} catch (_e) {
					resolve(src)
				}
			}
			img.src = src
		}
		reader.readAsDataURL(file)
	})
}
