import { useCallback, useEffect, useState } from "react"
import { CatalogItem, getCatalog, ServiceType, Tier } from "utils/ppServices"

/** Loads GET /pp-services/catalog once. `failed` = show "Price shown at checkout" instead of prices. */
export default function useCatalog(): {
	items: CatalogItem[]
	loading: boolean
	failed: boolean
	find: (type: ServiceType, tier: Tier) => CatalogItem | undefined
	reload: () => void
} {
	const [items, setItems] = useState<CatalogItem[]>([])
	const [loading, setLoading] = useState(true)
	const [failed, setFailed] = useState(false)
	const load = useCallback(() => {
		setLoading(true)
		setFailed(false)
		getCatalog()
			.then((list) => {
				const ok = Array.isArray(list) ? list.filter((i) => i && typeof i.priceKobo === "number") : []
				setItems(ok)
				setFailed(ok.length === 0)
			})
			.catch(() => setFailed(true))
			.finally(() => setLoading(false))
	}, [])
	useEffect(() => {
		load()
	}, [load])
	const find = useCallback((type: ServiceType, tier: Tier) => items.find((i) => i.type === type && i.tier === tier), [items])
	return { items, loading, failed, find, reload: load }
}
