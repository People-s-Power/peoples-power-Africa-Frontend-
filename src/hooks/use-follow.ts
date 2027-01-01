import { FOLLOW, UNFOLLOW } from "apollo/queries/generalQuery"
import { ActiveOrgDataAtom } from "atoms/ActiveAccountAtom"
import { UserAtom } from "atoms/UserAtom"
import { useState } from "react"
import { toast } from "react-toastify"
import { useSetRecoilState } from "recoil"
import { interactionMessage, LOGIN_MESSAGE, runInteraction } from "utils/interactions"
import { useActingProfile } from "./use-acting-profile"

/** Follow and unfollow as the acting profile. Both resolve to whether the server saved it. */
export const useFollow = () => {
	const { actor } = useActingProfile()
	const setUser = useSetRecoilState(UserAtom)
	const setActiveOrg = useSetRecoilState(ActiveOrgDataAtom)
	const [pendingId, setPendingId] = useState<string | null>(null)

	const isFollowing = (id: any) => Boolean(id && actor?.following.includes(String(id)))

	// Keeps every other Follow button on the page in step.
	const remember = (id: string, following: boolean) => {
		const update = (profile: any) => {
			if (!profile) return profile
			const others = (profile.following || []).map(String).filter((entry: string) => entry !== id)
			return { ...profile, following: following ? [...others, id] : others }
		}
		if (actor?.type === "org") setActiveOrg(update)
		else setUser(update)
	}

	const change = async (targetId: any, following: boolean): Promise<boolean> => {
		const id = String(targetId || "")
		if (!id || pendingId) return false
		if (!actor) {
			toast.warn(LOGIN_MESSAGE, { toastId: "interaction-login" })
			return false
		}
		const fallback = `We couldn't ${following ? "follow" : "unfollow"} this profile. Please try again.`
		setPendingId(id)
		try {
			if (following) await runInteraction(FOLLOW, "follow", { followerId: actor.id, followId: id }, actor, fallback)
			else await runInteraction(UNFOLLOW, "unfollow", { followerId: actor.id, unfollowId: id }, actor, fallback)
			remember(id, following)
			return true
		} catch (error) {
			toast.error(interactionMessage(error, fallback), { toastId: "interaction-follow" })
			return false
		} finally {
			setPendingId(null)
		}
	}

	return {
		actor,
		pendingId,
		isFollowing,
		follow: (id: any) => change(id, true),
		unfollow: (id: any) => change(id, false),
	}
}
