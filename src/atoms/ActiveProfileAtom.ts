import { atom } from "recoil"

export type ActiveProfileType = "user" | "org"

export interface ActiveProfile {
	id: string
	type: ActiveProfileType
	name?: string
	image?: string
}

const ACTIVE_PROFILE_STORAGE_KEY = "active_profile"

export const ActiveProfileAtom = atom<ActiveProfile | null>({
	key: "ActiveProfileAtom",
	default: null,
	effects_UNSTABLE: [
		({ setSelf, onSet }) => {
			if (typeof window !== "undefined") {
				const savedProfile = localStorage.getItem(ACTIVE_PROFILE_STORAGE_KEY)
				if (savedProfile) {
					try {
						setSelf(JSON.parse(savedProfile))
					} catch {
						// Ignore bad storage data and continue with defaults.
					}
				}
			}

			onSet((nextProfile) => {
				if (typeof window === "undefined") return
				if (!nextProfile) {
					localStorage.removeItem(ACTIVE_PROFILE_STORAGE_KEY)
					return
				}
				localStorage.setItem(ACTIVE_PROFILE_STORAGE_KEY, JSON.stringify(nextProfile))
			})
		},
	],
})

