/**
 * Central site configuration for People Power.
 *
 * The bracketed values below are PLACEHOLDERS taken from the launch pack's
 * legal drafts. Fill them in here once and they update everywhere
 * (Privacy Policy, Terms of Use, Petition Rules, footer, About page).
 */

/** Show the "Draft – under legal review" notice on the legal pages. */
export const LEGAL_DRAFT = true

export const SITE_NAME = "People Power"
export const SITE_URL = "https://peoplespower.live"
export const ORG_NAME = "People Power Africa"

export const DEFAULT_TITLE = "People Power – Speak. File. Be Heard."
export const DEFAULT_DESCRIPTION =
	"Your rights were violated, so put it on record. People Power helps you write your petition in minutes, share it widely, and gather the support you need to be heard by those in power."
export const OG_IMAGE = `${SITE_URL}/og-image.png`

/** Legal entity operating the platform (Privacy Policy section 1). */
export const ENTITY_NAME = "[People Power Africa / legal entity name]"
export const ADDRESS = "[address]"
export const DPO_NAME = "[name]"
export const DPO_EMAIL = "[dpo@peoplespower.live]"
export const PRIVACY_EMAIL = "[privacy@peoplespower.live]"
export const COMPLAINTS_EMAIL = "[complaints@peoplespower.live]"
export const PHONE = "[phone]"
/** Years complaint records are kept after a case is closed. */
export const RETENTION_YEARS = "[X]"
/** Working days to act on right-of-reply / takedown requests. */
export const TAKEDOWN_DAYS = "[5]"
export const PAYMENT_PROVIDER = "[Paystack/Flutterwave]"
/** AI service used by the optional petition assistant (set to match the AI_PROVIDER env var). */
export const AI_PROVIDER_NAME = "OpenAI"
export const BILLING_PERIOD = "[monthly/annually]"
export const REFUND_POLICY = "[Refund policy.]"
export const GOVERNING_VENUE = "[Rivers State / Federal Capital Territory]"
export const LAST_UPDATED = "[date]"

/** Where the About page "Join our team" / "Apply Now" buttons point. */
export const JOIN_TEAM_URL = "/contact?subject=join-team"
/** Where "Talk to us" (organisations) points. */
export const CONTACT_URL = "/contact"
export const ORGANISATIONS_CONTACT_URL = "/contact?subject=organisations"

/** Route used to start a new petition for a logged-in user. */
export const CREATE_PETITION_ROUTE = "/startcamp"
export const SIGNUP_ROUTE = "/login?mode=signup"
export const LOGIN_ROUTE = "/login?mode=login"
/** Where members enter (or ask again for) their email verification code. */
export const VERIFY_EMAIL_ROUTE = "/login?mode=verify%20token"
/**
 * Show "Continue with Google" on log-in and sign-up. The backend's /auth/google-facebook
 * currently answers 410 Gone (retired until it verifies Google tokens), so the button would
 * always fail. Turn this on again once the backend accepts verified Google sign-ins.
 */
export const GOOGLE_SIGN_IN_ENABLED = false

/** Emergency number shown in the go-live notice. */
export const EMERGENCY_NUMBER = "112"
