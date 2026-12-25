import { useCallback, useEffect, useMemo } from "react"
import { useRecoilState, useRecoilValue } from "recoil"
import { apollo } from "apollo"
import { UserAtom } from "atoms/UserAtom"
import { ACTIVE_ACCOUNT_KEY, ActiveAccountAtom, ActiveAccountRef, ActiveOrgDataAtom, MyOrgsAtom } from "atoms/ActiveAccountAtom"
import { GET_ORGANIZATION, GET_ORGANIZATIONS } from "apollo/queries/orgQuery"

const idOf = (x: any): string => String(x?._id || x?.id || "")

const readStored = (): ActiveAccountRef | null => {
	if (typeof window === "undefined") return null
	try {
		const v = JSON.parse(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY) || "null")
		if (v?.type === "org" && v.id) return v
		if (v?.type === "user") return v
	} catch (e) {
		/* ignore a broken value */
	}
	return null
}

const writeStored = (v: ActiveAccountRef) => {
	if (typeof window === "undefined") return
	try {
		window.localStorage.setItem(ACTIVE_ACCOUNT_KEY, JSON.stringify(v))
	} catch (e) {
		/* storage full / disabled: the switch still works for this visit */
	}
}

/** The member runs this organisation (author, operator, or listed in orgOperating). */
export const operatesOrg = (user: any, org: any): boolean => {
	const uid = idOf(user)
	const oid = idOf(org)
	if (!uid || !oid) return false
	if (String(org?.author || "") === uid) return true
	if ((org?.operators || []).some((o: any) => String(o?.userId || "") === uid)) return true
	return (user?.orgOperating || []).map(String).includes(oid)
}

// One request per organisation even when several components mount the hook at once.
const inflight: Record<string, Promise<any>> = {}
const loadOrg = (id: string) => {
	if (!inflight[id]) {
		inflight[id] = apollo
			.query({ query: GET_ORGANIZATION, variables: { ID: id }, fetchPolicy: "network-only" })
			.then(({ data }) => data?.getOrganzation || null)
			.finally(() => setTimeout(() => delete inflight[id], 0))
	}
	return inflight[id]
}
let orgsLoading: Promise<any[]> | null = null

/**
 * Current account (personal or organisation) for the header picture, profile menu, Settings and Wallet.
 *  - `account` is the UserAtom object when personal is active, otherwise the organisation record
 *    (with `id` set to the organisation's _id), so `account.image` / `account.name` are always right.
 *  - `switchTo(x)` switches to organisation `x`, or back to personal when `x` is the member (or empty).
 */
export function useActiveAccount() {
	const user = useRecoilValue(UserAtom)
	const [ref, setRef] = useRecoilState(ActiveAccountAtom)
	const [org, setOrg] = useRecoilState(ActiveOrgDataAtom)
	const [myOrgs, setMyOrgs] = useRecoilState(MyOrgsAtom)
	const uid = idOf(user)

	// First mount: restore the last choice.
	useEffect(() => {
		if (ref) return
		const stored = readStored()
		if (stored) setRef(stored)
		else if (uid) setRef({ type: "user" })
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [uid])

	// A different member signed in on this browser: start on their personal account.
	useEffect(() => {
		if (ref?.type === "org" && uid && ref.ownerId && ref.ownerId !== uid) {
			setRef({ type: "user" })
			setOrg(null)
			writeStored({ type: "user" })
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [uid, ref])

	// Load (or refresh after a reload) the active organisation's record.
	useEffect(() => {
		if (ref?.type !== "org") return
		if (org && idOf(org) === ref.id) return
		let alive = true
		loadOrg(ref.id)
			.then((o) => {
				if (!alive) return
				if (o) setOrg(o)
				else {
					setRef({ type: "user" })
					writeStored({ type: "user" })
				}
			})
			.catch(() => {
				/* network error: keep the snapshot, try again on the next page */
			})
		return () => {
			alive = false
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ref?.type === "org" ? ref.id : ""])

	// The member no longer runs this organisation: go back to personal.
	useEffect(() => {
		// Only judge full records (a partial list entry may not carry author / operators).
		const full = org && org.author !== undefined
		if (ref?.type === "org" && uid && full && idOf(org) === ref.id && !operatesOrg(user, org)) {
			setRef({ type: "user" })
			setOrg(null)
			writeStored({ type: "user" })
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [uid, org])

	const switchTo = useCallback(
		(target?: any) => {
			const tid = idOf(target)
			if (!tid || tid === uid) {
				const next: ActiveAccountRef = { type: "user" }
				setRef(next)
				setOrg(null)
				writeStored(next)
				return
			}
			const next: ActiveAccountRef = {
				type: "org",
				id: tid,
				ownerId: uid,
				snapshot: { name: target?.name, image: target?.image, email: target?.email },
			}
			setRef(next)
			// Show the organisation's picture and name straight away; the full record loads in the background.
			setOrg(target?.name ? { ...target, _id: tid } : null)
			writeStored(next)
		},
		[uid, setRef, setOrg]
	)

	/** Merge saved changes (new picture, name...) into the active organisation everywhere. */
	const updateActiveOrg = useCallback(
		(patch: any) => {
			if (ref?.type !== "org") return
			const merged = { ...(org || {}), ...patch, _id: ref.id }
			setOrg(merged)
			const next: ActiveAccountRef = { ...ref, snapshot: { name: merged.name, image: merged.image, email: merged.email } }
			setRef(next)
			writeStored(next)
			setMyOrgs((list) => (list ? list.map((o) => (idOf(o) === ref.id ? { ...o, ...patch } : o)) : list))
		},
		[ref, org, setOrg, setRef, setMyOrgs]
	)

	/** Load the organisations this member runs (shared by every switch list). */
	const loadMyOrgs = useCallback(async () => {
		if (!uid) return []
		if (!orgsLoading) {
			orgsLoading = (async () => {
				const out: any[] = []
				try {
					const { data } = await apollo.query({ query: GET_ORGANIZATIONS, variables: { ID: uid } })
					out.push(...(data?.getUserOrganizations || []))
				} catch (e) {
					/* fall through to orgOperating */
				}
				const extra = ((user as any)?.orgOperating || []).map(String).filter((id: string) => !out.some((o) => idOf(o) === id))
				const more = await Promise.all(extra.map((id: string) => loadOrg(id).catch(() => null)))
				more.forEach((o) => o && out.push(o))
				return out
			})().finally(() => setTimeout(() => (orgsLoading = null), 0))
		}
		const list = await orgsLoading
		setMyOrgs(list)
		return list
	}, [uid, user, setMyOrgs])

	const isOrg = ref?.type === "org"
	const account = useMemo(() => {
		if (ref?.type !== "org") return user as any
		const base = org && idOf(org) === ref.id ? org : { ...(ref.snapshot || {}) }
		return { ...base, _id: ref.id, id: ref.id }
	}, [ref, org, user])

	return {
		/** Personal user object, or the active organisation record. */
		account,
		/** True while an organisation is active. */
		isOrg,
		/** Active organisation id ("" when personal). */
		orgId: ref?.type === "org" ? ref.id : "",
		/** The signed-in member (personal account), whatever is active. */
		user,
		myOrgs,
		loadMyOrgs,
		switchTo,
		switchToPersonal: () => switchTo(null),
		updateActiveOrg,
		/** Forget the choice (log out). */
		reset: () => {
			setRef(null)
			setOrg(null)
			setMyOrgs(null)
		},
	}
}

export default useActiveAccount
