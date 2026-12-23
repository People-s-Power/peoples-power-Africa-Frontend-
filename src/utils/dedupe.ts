/**
 * Remove duplicate petitions before rendering.
 *
 * The /graphql `getPetitions` query returns several distinct records for the
 * same petition (e.g. "End the darkness…" exists as 9 records with different
 * _id values but the same slug, created seconds apart by repeated submits).
 * Petition pages are resolved by slug (/campaigns/[slug]), so records sharing a
 * slug are the same public petition. We keep the first occurrence (the API
 * returns newest first) and drop later ones with the same _id/id or slug.
 */
export function dedupePetitions<T = any>(items: T[] | null | undefined): T[] {
	if (!Array.isArray(items)) return []
	const seen = new Set<string>()
	const out: T[] = []
	for (const item of items) {
		if (!item) continue
		const anyItem = item as any
		const keys: string[] = []
		const id = anyItem._id || anyItem.id
		if (id) keys.push(`id:${id}`)
		const slug = typeof anyItem.slug === "string" ? anyItem.slug.trim().toLowerCase() : ""
		if (slug) keys.push(`slug:${slug}`)
		if (!slug && typeof anyItem.title === "string" && anyItem.title.trim()) {
			keys.push(`title:${anyItem.title.trim().toLowerCase()}`)
		}
		if (keys.some((k) => seen.has(k))) continue
		keys.forEach((k) => seen.add(k))
		out.push(item)
	}
	return out
}
