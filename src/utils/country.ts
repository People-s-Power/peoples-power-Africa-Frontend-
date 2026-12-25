/** Stored placeholders for "no country": "----" (schema default), "", null, undefined. */
export function hasCountry(value: unknown): boolean {
	if (typeof value !== "string") return false
	const v = value.trim()
	return v.length > 0 && !/^[-_\s]+$/.test(v)
}

/** Where members set their country (Settings > Profile). */
export const PROFILE_EDIT_PATH = "/mycamp/profile?tab=profile"
