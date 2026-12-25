import { atom } from "recoil"

/**
 * Which account the member is currently acting as: their personal account or an organisation they run.
 * Written by the account switchers (feeds side panel, profile-picture menu) and read by the header
 * picture, the profile menu, Settings and Wallet so they all follow the switch straight away.
 * Kept in localStorage under ACTIVE_ACCOUNT_KEY so the choice survives a page reload.
 */
export type ActiveAccountRef =
	| { type: "user" }
	| {
			type: "org"
			id: string
			/** Personal account that switched; a different member signing in on this browser starts personal. */
			ownerId: string
			/** Last known name / picture so the header shows the organisation before it has reloaded. */
			snapshot?: { name?: string; image?: string; email?: string }
	  }

export const ACTIVE_ACCOUNT_KEY = "pp_active_account"

/** null = not read from localStorage yet. */
export const ActiveAccountAtom = atom<ActiveAccountRef | null>({
	key: "ActiveAccountAtom",
	default: null,
})

/** Full organisation record for the active organisation (null when personal is active). */
export const ActiveOrgDataAtom = atom<any>({
	key: "ActiveOrgDataAtom",
	default: null,
})

/** Organisations the signed-in member runs (for the switch list in the profile-picture menu). */
export const MyOrgsAtom = atom<any[] | null>({
	key: "MyOrgsAtom",
	default: null,
})
