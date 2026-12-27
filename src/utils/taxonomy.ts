/**
 * Single source of truth for interest / category taxonomy.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * This taxonomy previously lived in six independent hardcoded lists across the
 * frontend and backend, which drifted apart in both membership and casing.
 * Because the recommendation resolvers match with a case-sensitive Mongo
 * `$in`, that drift silently broke personalisation: a user picking
 * `criminal justice` never matched a post tagged `Criminal Justice`.
 *
 * Every picker, matcher and validator must import from here. Do not inline
 * category strings anywhere else.
 *
 * MODEL
 * -----
 * Interests are two orthogonal axes:
 *   - INDUSTRIES: what the business *is*      (segmentation, profile display)
 *   - NEEDS:      what the business *needs*   (marketplace intent, matching)
 *
 * LEGACY[] holds the civic/activism values from the platform's original
 * vertical. They are retained for READ paths only — existing content is still
 * tagged with them and must keep rendering — but are not offered in pickers.
 *
 * SLUG vs LABEL
 * -------------
 * `value` is a stable lowercase slug and is the ONLY thing persisted or
 * matched on. `label` is display text and may be changed freely without a
 * migration. Never persist a label.
 */

export type TaxonomyAxis = "industry" | "need" | "legacy" | "other"

export interface TaxonomyOption {
	/** Stable slug — persisted and matched on. Never change without a migration. */
	value: string
	/** Display text — safe to change at any time. */
	label: string
	axis: TaxonomyAxis
}

/** What the business *is*. Used for segmentation and profile display. */
export const INDUSTRIES: readonly TaxonomyOption[] = [
	{ value: "retail-ecommerce", label: "Retail & E-commerce", axis: "industry" },
	{ value: "hospitality-food", label: "Hospitality & Food", axis: "industry" },
	{ value: "professional-services", label: "Professional Services", axis: "industry" },
	{ value: "construction-trades", label: "Construction & Trades", axis: "industry" },
	{ value: "health-wellness", label: "Health & Wellness", axis: "industry" },
	{ value: "creative-media", label: "Creative & Media", axis: "industry" },
	{ value: "technology", label: "Technology", axis: "industry" },
	{ value: "education-training", label: "Education & Training", axis: "industry" },
	{ value: "logistics-transport", label: "Logistics & Transport", axis: "industry" },
	{ value: "manufacturing", label: "Manufacturing", axis: "industry" },
	{ value: "real-estate", label: "Real Estate", axis: "industry" },
	{ value: "finance-insurance", label: "Finance & Insurance", axis: "industry" },
	{ value: "agriculture", label: "Agriculture", axis: "industry" },
	{ value: "nonprofit-social", label: "Nonprofit & Social Impact", axis: "industry" },
] as const

/**
 * What the business *needs help with*. This is the commercially meaningful
 * axis — it is a qualified demand signal that routes into the hire/expert flow.
 */
export const NEEDS: readonly TaxonomyOption[] = [
	{ value: "accounting-tax", label: "Accounting & Tax", axis: "need" },
	{ value: "legal-compliance", label: "Legal & Compliance", axis: "need" },
	{ value: "marketing-growth", label: "Marketing & Growth", axis: "need" },
	{ value: "sales-bizdev", label: "Sales & Business Development", axis: "need" },
	{ value: "hiring-hr", label: "Hiring & HR", axis: "need" },
	{ value: "funding-investment", label: "Funding & Investment", axis: "need" },
	{ value: "operations", label: "Operations", axis: "need" },
	{ value: "technology-automation", label: "Technology & Automation", axis: "need" },
	{ value: "admin-support", label: "Admin Support", axis: "need" },
	{ value: "customer-support", label: "Customer Support", axis: "need" },
	{ value: "branding-design", label: "Branding & Design", axis: "need" },
	{ value: "training-coaching", label: "Training & Coaching", axis: "need" },
] as const

/**
 * Original civic vertical values. READ-ONLY: retained so pre-existing content
 * and profiles keep rendering and matching. Never surfaced in pickers.
 */
export const LEGACY: readonly TaxonomyOption[] = [
	{ value: "human right awareness", label: "Human Rights Awareness", axis: "legacy" },
	{ value: "human right action", label: "Human Rights Action", axis: "legacy" },
	{ value: "social policy", label: "Social Policy", axis: "legacy" },
	{ value: "criminal justice", label: "Criminal Justice", axis: "legacy" },
	{ value: "environment", label: "Environment", axis: "legacy" },
	{ value: "health", label: "Health", axis: "legacy" },
	{ value: "politics", label: "Politics", axis: "legacy" },
	{ value: "discrimination", label: "Discrimination", axis: "legacy" },
	{ value: "development", label: "Development", axis: "legacy" },
	{ value: "disability", label: "Disability", axis: "legacy" },
	{ value: "equality", label: "Equality", axis: "legacy" },
] as const

/** Catch-all option for content that does not fit an existing Area of Interest. */
export const OTHER: TaxonomyOption = { value: "others", label: "Others", axis: "other" }

/** Everything the system understands, including read-only legacy values. */
export const ALL_TAXONOMY: readonly TaxonomyOption[] = [...INDUSTRIES, ...NEEDS, ...LEGACY, OTHER]

/** Only what users may newly select. */
export const SELECTABLE_TAXONOMY: readonly TaxonomyOption[] = [...INDUSTRIES, ...NEEDS, OTHER]

/**
 * Maximum hashtags a single piece of content may carry.
 *
 * Enforced on both sides: the picker stops offering new selections, and the
 * server truncates after canonicalising, because any client can post any array.
 * Keep this in step with the backend mirror.
 */
export const MAX_CONTENT_HASHTAGS = 3

/**
 * Aliases for historical spellings that were never valid slugs.
 *
 * Keys MUST be pre-normalised (lowercase, collapsed whitespace) — see
 * `normalizeToken`. This is what makes the old case-sensitive mismatches
 * (`Criminal Justice` vs `criminal justice`, `environment justice` vs
 * `environment`) resolve to one canonical value at match time, without
 * requiring a data migration to land first.
 */
const ALIASES: Readonly<Record<string, string>> = {
	// Casing/spelling drift across the old hardcoded lists
	"human right": "human right awareness",
	"human rights": "human right awareness",
	"human rights awareness": "human right awareness",
	"human rights action": "human right action",
	"environment justice": "environment",
	"environmental justice": "environment",
	// Professional bloc from the old backend enum → new NEEDS axis
	accounting: "accounting-tax",
	law: "legal-compliance",
	legal: "legal-compliance",
	marketing: "marketing-growth",
	design: "branding-design",
	"information technology": "technology-automation",
	"coaching and mentoring": "training-coaching",
	education: "education-training",
	"admin/office assistant": "admin-support",
	"administrative support": "admin-support",
	// VA list that previously existed only in the org flow
	"digital marketing": "marketing-growth",
	"social media management": "marketing-growth",
	"content creation": "branding-design",
	"customer support": "customer-support",
	"data entry": "admin-support",
	"project management": "operations",
	"technical support": "technology-automation",
	"e-commerce": "retail-ecommerce",
}

/** Strip display-only hash prefixes, lowercase, and collapse whitespace. */
const normalizeToken = (raw: string): string =>
	String(raw ?? "")
		.trim()
		.replace(/^#+\s*/, "")
		.toLowerCase()
		.replace(/\s+/g, " ")

const VALUE_SET: ReadonlySet<string> = new Set(ALL_TAXONOMY.map((o) => o.value))

/** Label lookup keyed by normalised label, so `Criminal Justice` resolves too. */
const LABEL_TO_VALUE: ReadonlyMap<string, string> = new Map(
	ALL_TAXONOMY.map((o) => [normalizeToken(o.label), o.value])
)

/**
 * Resolve any historical spelling to its canonical slug.
 *
 * Resolution order: exact slug → alias → label match. Returns null when the
 * token is unrecognised, so callers can drop unknown values rather than
 * persisting garbage.
 */
export const canonicalize = (raw: string): string | null => {
	const token = normalizeToken(raw)
	if (!token) return null
	if (VALUE_SET.has(token)) return token
	if (ALIASES[token]) return ALIASES[token]
	const byLabel = LABEL_TO_VALUE.get(token)
	if (byLabel) return byLabel
	return null
}

/**
 * Canonicalise a list, dropping unrecognised values and de-duplicating while
 * preserving the user's original ordering.
 */
export const canonicalizeList = (raw: readonly string[] | null | undefined): string[] => {
	if (!Array.isArray(raw)) return []
	const seen = new Set<string>()
	const out: string[] = []
	for (const item of raw) {
		const value = canonicalize(item)
		if (value && !seen.has(value)) {
			seen.add(value)
			out.push(value)
		}
	}
	return out
}

const VALUE_TO_LABEL: ReadonlyMap<string, string> = new Map(ALL_TAXONOMY.map((o) => [o.value, o.label]))

/**
 * Display text for a stored value. Falls back to the raw string so unknown
 * legacy data still renders something readable rather than disappearing.
 */
export const labelFor = (value: string): string => {
	const canonical = canonicalize(value)
	if (canonical && VALUE_TO_LABEL.has(canonical)) return VALUE_TO_LABEL.get(canonical) as string
	return String(value ?? "")
}

/**
 * Display text as a hashtag token: `health-wellness` → `HealthWellness`.
 *
 * Labels carry spaces and ampersands — "Retail & E-commerce" — which read as
 * broken the moment a `#` is prefixed. Every surface that renders a stored
 * value as a hashtag uses `#{hashtagFor(value)}` and keeps `labelFor(value)` as
 * the title attribute, so the full wording stays one hover away.
 *
 * Intra-word punctuation is joined rather than split, so "E-commerce" becomes
 * "Ecommerce" and not "ECommerce". Only the first letter of each word is forced
 * upper — the remainder keeps its own casing, which preserves initialisms like
 * the "HR" in "Hiring & HR". Unrecognised values fall through `labelFor` and
 * still render something readable rather than vanishing.
 */
export const hashtagFor = (value: string): string => {
	const token = labelFor(value)
		.replace(/['’\-]/g, "")
		.split(/[^a-zA-Z0-9]+/)
		.filter(Boolean)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join("")
	return token || String(value ?? "")
}

/**
 * The chip list a picker should render for a given selection.
 *
 * `SELECTABLE_TAXONOMY` deliberately withholds legacy values from new picks, but
 * content tagged before the taxonomy landed still carries them. Rendering only
 * the selectable set would leave such a tag invisible while still counting
 * against `MAX_CONTENT_HASHTAGS` — the counter would read "2 of 3" beside one lit
 * chip, and the hidden tag could not be removed. Appending the already-selected
 * strays keeps every tag on a piece of content visible and de-selectable, while
 * still never offering a legacy value to content that does not already use it.
 */
export const optionsForPicker = (selected: readonly string[] | null | undefined): TaxonomyOption[] => {
	const known = new Set(SELECTABLE_TAXONOMY.map((o) => o.value))
	const strays = canonicalizeList(selected)
		.filter((value) => !known.has(value))
		.map(
			(value) =>
				ALL_TAXONOMY.find((o) => o.value === value) ?? {
					value,
					label: labelFor(value),
					axis: "legacy" as TaxonomyAxis,
				}
		)
	return [...SELECTABLE_TAXONOMY, ...strays]
}

/**
 * True when a piece of content matches any of the user's interests.
 * Both sides are canonicalised, which is what makes matching survive the
 * historical casing drift.
 */
export const matchesInterests = (
	contentCategories: readonly string[] | string | null | undefined,
	userInterests: readonly string[] | null | undefined
): boolean => {
	if (!userInterests?.length) return false
	const wanted = new Set(canonicalizeList(userInterests as string[]))
	if (!wanted.size) return false
	const raw = Array.isArray(contentCategories)
		? contentCategories
		: contentCategories
			? [contentCategories]
			: []
	return canonicalizeList(raw as string[]).some((c) => wanted.has(c))
}
