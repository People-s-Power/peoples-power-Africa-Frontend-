/**
 * People Power category -> subcategory taxonomy.
 *
 * SOURCE OF TRUTH: the backend database, managed by admins in the admin console
 * (Settings -> Categories), read from GET /api/v5/categories?site=peoplespower. The lists
 * below are only the FALLBACK used until that answer arrives or if the API fails; they equal
 * the server's seed (people-powApi-v5 src/categories/category-values.ts).
 * `loadCategories()` / `useCategories()` replace the active taxonomy with the API's.
 *
 * Used by:
 *  - sign-up / onboarding ("Why are you creating an account?" + your subcategories)
 *  - personal settings (edit the same)
 *  - organisation create / update / settings (NGO or Law + many subcategories)
 *  - Find NGO/Lawyer and the Messages composer (who should receive a message), and the
 *    inbox (tags on a conversation, filter by category)
 *
 * VALUES ARE STORED. `value` strings are what the database already holds (organisation
 * `category: ["NGO"|"law"]`, `subCategory: ["human right awareness", ...]`, user
 * `interests`), so nothing has to be migrated. Labels can change freely.
 */

export type PpGroup = string

export interface PpSubcategory {
	value: string
	label: string
	group: PpGroup
}

export interface PpCategory {
	value: string
	/** Dropdown text. */
	label: string
	/** Short name for tags / badges. */
	short: string
	/** Line under the option in the dropdown. */
	hint: string
	/** Organisations may register under it (People Power only shows NGO and Law organisations). */
	forOrgs: boolean
	/** Messages can be addressed to this kind of recipient. */
	recipient: boolean
	subcategories: string[]
}

/** Every subcategory once, grouped. */
const FALLBACK_SUBCATEGORIES: PpSubcategory[] = [
	// Owner (Evans): under NGO, group the human rights subcategories together.
	{ value: "human right awareness", label: "Human rights awareness", group: "Human rights" },
	{ value: "criminal justice", label: "Criminal justice", group: "Human rights" },
	{ value: "human right action", label: "Human rights action", group: "Human rights" },
	{ value: "social policy", label: "Social policy", group: "Social causes" },
	{ value: "environment", label: "Environment", group: "Social causes" },
	{ value: "health", label: "Health", group: "Social causes" },
	{ value: "disability", label: "Disability", group: "Social causes" },
	{ value: "equality", label: "Equality", group: "Social causes" },
	{ value: "discrimination", label: "Discrimination", group: "Social causes" },
	{ value: "development", label: "Development", group: "Social causes" },
	{ value: "politics", label: "Politics", group: "Social causes" },
	{ value: "coaching and mentoring", label: "Coaching and mentoring", group: "Skills and services" },
	{ value: "leadership development", label: "Leadership development", group: "Skills and services" },
	{ value: "information technology", label: "Information technology", group: "Skills and services" },
	{ value: "others", label: "Others", group: "Social causes" },
]

const HUMAN_RIGHTS = ["human right awareness", "criminal justice", "human right action"]
const NGO_CAUSES = ["social policy", "environment", "health", "disability", "equality"]
const ALL_CAUSES = ["social policy", "environment", "health", "disability", "equality", "discrimination", "development", "politics"]
const SKILLS = ["coaching and mentoring", "leadership development", "information technology"]

const FALLBACK_CATEGORIES: PpCategory[] = [
	{
		value: "NGO",
		label: "NGO (non-governmental organisation)",
		short: "NGO",
		hint: "I run or work for an NGO",
		forOrgs: true,
		recipient: true,
		subcategories: [...HUMAN_RIGHTS, ...NGO_CAUSES, "others"],
	},
	{
		value: "law",
		label: "Lawyer / law organisation",
		short: "Lawyer",
		hint: "I am a lawyer or run a law organisation",
		forOrgs: true,
		recipient: true,
		subcategories: [...HUMAN_RIGHTS, ...NGO_CAUSES, "others"],
	},
	{
		value: "expert",
		label: "Expert / professional",
		short: "Expert",
		hint: "I can help people with my skills or experience",
		forOrgs: false,
		recipient: true,
		subcategories: [...HUMAN_RIGHTS, ...ALL_CAUSES, ...SKILLS, "others"],
	},
	{
		value: "candidate",
		label: "Candidate / representative",
		short: "Candidate",
		hint: "I am standing for, or hold, public office",
		forOrgs: false,
		recipient: true,
		subcategories: [...HUMAN_RIGHTS, ...ALL_CAUSES, "others"],
	},
	{
		value: "citizen",
		label: "Citizen / campaigner",
		short: "Campaigner",
		hint: "I want to speak up, start petitions and get help",
		forOrgs: false,
		recipient: false,
		subcategories: [...HUMAN_RIGHTS, ...ALL_CAUSES, "others"],
	},
]

const norm = (v: unknown) =>
	String(v ?? "")
		.trim()
		.toLowerCase()
		.replace(/[_-]+/g, " ")
		.replace(/\s+/g, " ")

/** Old spellings seen in stored data -> stored value. */
const SUB_ALIASES: Record<string, string> = {
	"human rights awareness": "human right awareness",
	"human rights": "human right awareness",
	"human right": "human right awareness",
	"human rights action": "human right action",
	"environment justice": "environment",
	"environmental justice": "environment",
	"other": "others",
}
const CAT_ALIASES: Record<string, string> = {
	ngo: "NGO",
	ngos: "NGO",
	"non governmental organization": "NGO",
	"non governmental organisation": "NGO",
	law: "law",
	legal: "law",
	lawyer: "law",
	"human rights lawyer": "law",
	expert: "expert",
	professional: "expert",
	candidate: "candidate",
	representative: "candidate",
	citizen: "citizen",
	campaigner: "citizen",
	activist: "citizen",
}

// ---- Active taxonomy (fallback until the API answers) ----
let CATEGORIES: PpCategory[] = FALLBACK_CATEGORIES
let SUB_BY_VALUE = new Map<string, PpSubcategory>()
let CAT_BY_VALUE = new Map<string, PpCategory>()
/** norm(value) -> stored value, for categories (stored values keep their case, e.g. 'NGO'). */
let CAT_BY_NORM = new Map<string, string>()
let SUB_BY_NORM = new Map<string, string>()
let version = 0
let source: "fallback" | "api" = "fallback"
const listeners = new Set<() => void>()

function index(categories: PpCategory[], subs: PpSubcategory[]) {
	CATEGORIES = categories
	// Fallback subcategories stay known so old stored values keep their labels.
	const all = new Map<string, PpSubcategory>(FALLBACK_SUBCATEGORIES.map((s) => [s.value, s]))
	subs.forEach((s) => all.set(s.value, s))
	SUB_BY_VALUE = all
	CAT_BY_VALUE = new Map(categories.map((c) => [c.value, c]))
	FALLBACK_CATEGORIES.forEach((c) => !CAT_BY_VALUE.has(c.value) && CAT_BY_VALUE.set(c.value, c))
	CAT_BY_NORM = new Map([...CAT_BY_VALUE.keys()].map((v) => [norm(v), v]))
	SUB_BY_NORM = new Map([...SUB_BY_VALUE.keys()].map((v) => [norm(v), v]))
}
index(FALLBACK_CATEGORIES, FALLBACK_SUBCATEGORIES)

/** Active categories (deactivated ones are not returned by the API, so not offered). */
export const ppCategories = (): readonly PpCategory[] => CATEGORIES
export const ORG_CATEGORIES = (): PpCategory[] => CATEGORIES.filter((c) => c.forOrgs)
export const RECIPIENT_CATEGORIES = (): PpCategory[] => CATEGORIES.filter((c) => c.recipient)
export const taxonomyVersion = () => version
export const taxonomySource = () => source

/** API shape (GET /api/v5/categories) -> the active taxonomy. Ignores an empty answer. */
export function setTaxonomy(apiCategories: any[]): boolean {
	if (!Array.isArray(apiCategories) || !apiCategories.length) return false
	const subs: PpSubcategory[] = []
	const cats: PpCategory[] = apiCategories
		.filter((c) => c && (c.value || c.slug) && c.active !== false)
		.map((c) => {
			const list = (Array.isArray(c.subcategories) ? c.subcategories : []).filter((x: any) => x && (x.value || x.slug) && x.active !== false)
			list.forEach((x: any) => {
				const value = String(x.value || x.slug)
				if (!subs.some((s) => s.value === value)) subs.push({ value, label: String(x.label || x.name || value), group: String(x.group || "") })
			})
			const value = String(c.value || c.slug)
			return {
				value,
				label: String(c.label || c.name || value),
				short: String(c.short || c.label || c.name || value),
				hint: String(c.hint || ""),
				forOrgs: c.forOrgs !== false,
				recipient: c.recipient !== false,
				subcategories: list.map((x: any) => String(x.value || x.slug)),
			}
		})
	if (!cats.length) return false
	index(cats, subs)
	version++
	source = "api"
	listeners.forEach((fn) => fn())
	return true
}

export function subscribeTaxonomy(fn: () => void): () => void {
	listeners.add(fn)
	return () => listeners.delete(fn)
}

const CACHE_KEY = "pp_categories_v1"
let loading: Promise<boolean> | null = null

/**
 * Load the admin-managed taxonomy once per page load (sessionStorage keeps it across
 * navigations for 10 minutes). On failure the fallback stays active.
 */
export function loadCategories(baseUrl: string): Promise<boolean> {
	if (source === "api") return Promise.resolve(true)
	if (loading) return loading
	if (typeof window !== "undefined") {
		try {
			const cached = JSON.parse(window.sessionStorage.getItem(CACHE_KEY) || "null")
			if (cached && Date.now() - cached.at < 10 * 60 * 1000 && setTaxonomy(cached.categories)) return Promise.resolve(true)
		} catch {
			/* ignore */
		}
	}
	loading = fetch(`${baseUrl}/categories?site=peoplespower`, { headers: { Accept: "application/json", "x-site": "peoplespower" } })
		.then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
		.then((data) => {
			const ok = setTaxonomy(data?.categories)
			if (ok && typeof window !== "undefined") {
				try {
					window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), categories: data.categories }))
				} catch {
					/* ignore */
				}
			}
			return ok
		})
		.catch(() => false)
		.finally(() => {
			loading = null
		})
	return loading
}

export function canonicalCategory(raw: unknown): string {
	const n = norm(raw)
	if (!n) return ""
	return CAT_BY_NORM.get(n) || CAT_ALIASES[n] || ""
}

export function canonicalSubcategory(raw: unknown): string {
	const n = norm(raw)
	if (!n) return ""
	return SUB_BY_NORM.get(n) || SUB_ALIASES[n] || ""
}

/** Known subcategories, deduped, order kept. With `category`, only those allowed under it. */
export function canonicalSubcategories(list: unknown, category?: string): string[] {
	const arr = Array.isArray(list) ? list : list ? [list] : []
	const allowed = category ? new Set(categoryFor(category)?.subcategories || []) : null
	const out: string[] = []
	for (const item of arr) {
		const v = canonicalSubcategory(item)
		if (v && !out.includes(v) && (!allowed || allowed.has(v))) out.push(v)
	}
	return out
}

export function categoryFor(value: unknown): PpCategory | undefined {
	return CAT_BY_VALUE.get(canonicalCategory(value))
}

export function categoryLabel(value: unknown, short = false): string {
	const c = categoryFor(value)
	return c ? (short ? c.short : c.label) : String(value ?? "")
}

export function subcategoryLabel(value: unknown): string {
	const v = canonicalSubcategory(value)
	return SUB_BY_VALUE.get(v)?.label || String(value ?? "")
}


/** Grouped options (react-select shape) for one category. */
export function subcategoryOptions(category: unknown): { label: string; options: { value: string; label: string }[] }[] {
	const c = categoryFor(category)
	if (!c) return []
	const groups: { label: string; options: { value: string; label: string }[] }[] = []
	for (const v of c.subcategories) {
		const s = SUB_BY_VALUE.get(v)
		if (!s) continue
		const label = s.group || "Subcategories"
		let g = groups.find((x) => x.label === label)
		if (!g) groups.push((g = { label, options: [] }))
		g.options.push({ value: s.value, label: s.label })
	}
	return groups
}

/**
 * Read an organisation's saved selection (category[] + subCategory[]), whatever spelling it
 * was saved in. The first known category wins; subcategories are kept if they are known.
 */
export function readOrgSelection(org: any): { category: string; subcategories: string[] } {
	const cats: unknown[] = Array.isArray(org?.category) ? org.category : org?.category ? [org.category] : []
	const category = cats.map(canonicalCategory).find((c) => c && categoryFor(c)?.forOrgs) || cats.map(canonicalCategory).find(Boolean) || ""
	return { category, subcategories: canonicalSubcategories(org?.subCategory) }
}

/** Read a member's saved selection (ppCategory + ppSubcategories, falling back to interests). */
export function readUserSelection(user: any): { category: string; subcategories: string[] } {
	const category = canonicalCategory(user?.ppCategory)
	const subs = canonicalSubcategories(Array.isArray(user?.ppSubcategories) && user.ppSubcategories.length ? user.ppSubcategories : user?.interests)
	return { category, subcategories: subs }
}

/** Tags carried by a message (`metadata.ppTags` or a Find NGO/Lawyer request), if any. */
export function messageTags(msg: any): { category: string; subcategories: string[] } | null {
	const m = msg?.metadata || {}
	const src = m.ppTags || m.findExperts
	if (!src) return null
	const category = canonicalCategory(src.category)
	const subcategories = canonicalSubcategories(Array.isArray(src.subCategories) && src.subCategories.length ? src.subCategories : src.subCategory)
	if (!category && !subcategories.length) return null
	return { category, subcategories }
}

/** The latest tags in a conversation. */
export function conversationTags(dm: any): { category: string; subcategories: string[] } | null {
	const list: any[] = Array.isArray(dm?.messages) ? dm.messages : []
	for (let i = list.length - 1; i >= 0; i--) {
		const t = messageTags(list[i])
		if (t) return t
	}
	return null
}
