import { UserAtom } from "atoms/UserAtom"
import { useCallback, useEffect, useState } from "react"
import { useRecoilValue } from "recoil"
import { CatalogItem, Currency, currencyFor, getCatalog, itemPrice, ServiceType, signedIn, Tier } from "utils/ppServices"

/**
 * The viewer's currency: NGN for members whose profile country is Nigeria, USD for every other country and for
 * signed-out visitors. `null` while a signed-in member's profile is still loading (gives up after 3 s and lets
 * the API decide from the sign-in token, `undefined`).
 */
export function useViewerCurrency(): Currency | null | undefined {
	const user = useRecoilValue(UserAtom) as any
	const [isIn, setIsIn] = useState<boolean | null>(null)
	const [gaveUp, setGaveUp] = useState(false)
	useEffect(() => setIsIn(signedIn()), [])
	useEffect(() => {
		if (!isIn || user) return
		const t = setTimeout(() => setGaveUp(true), 3000)
		return () => clearTimeout(t)
	}, [isIn, user])
	if (isIn === null) return null
	if (!isIn) return "USD"
	if (user) return currencyFor(user.country)
	return gaveUp ? undefined : null
}

/** Loads GET /pp-services/catalog in the viewer's currency. `failed` = show "Price shown at checkout" instead of prices. */
export default function useCatalog(): {
	items: CatalogItem[]
	loading: boolean
	failed: boolean
	currency: Currency | null | undefined
	find: (type: ServiceType, tier: Tier) => CatalogItem | undefined
	/** Price of an item in the viewer's currency (older API answers have only the NGN price, which is shown as before). */
	priceOf: (it?: CatalogItem) => { minor: number; currency: string } | null
	reload: () => void
} {
	const currency = useViewerCurrency()
	const [items, setItems] = useState<CatalogItem[]>([])
	const [loading, setLoading] = useState(true)
	const [failed, setFailed] = useState(false)
	const load = useCallback(() => {
		if (currency === null) return
		setLoading(true)
		setFailed(false)
		getCatalog(currency)
			.then((list) => {
				const ok = Array.isArray(list) ? list.filter((i) => i && !!itemPrice(i, currency)) : []
				setItems(ok)
				setFailed(ok.length === 0)
			})
			.catch(() => setFailed(true))
			.finally(() => setLoading(false))
	}, [currency])
	useEffect(() => {
		load()
	}, [load])
	const find = useCallback((type: ServiceType, tier: Tier) => items.find((i) => i.type === type && i.tier === tier), [items])
	const priceOf = useCallback((it?: CatalogItem) => itemPrice(it, currency || undefined), [currency])
	return { items, loading, failed, currency, find, priceOf, reload: load }
}
