import { ActiveProfileAtom, ActiveProfileType } from "@/atoms/ActiveProfileAtom"
import { useRecoilState } from "recoil"

type ProfileEntity = {
	id?: string
	_id?: string
	name?: string
	image?: string
	author?: string
}

const resolveId = (entity: ProfileEntity | null | undefined) => entity?._id || entity?.id || ""

const inferType = (entity: ProfileEntity | null | undefined, forcedType?: ActiveProfileType): ActiveProfileType => {
	if (forcedType) return forcedType
	// In this codebase, orgs are mostly identified by _id while user model is keyed by id.
	return entity?._id ? "org" : "user"
}

export const useActiveProfile = () => {
	const [activeProfile, setActiveProfile] = useRecoilState(ActiveProfileAtom)

	const setActiveProfileEntity = (entity: ProfileEntity | null | undefined, forcedType?: ActiveProfileType) => {
		const id = resolveId(entity)
		if (!id) return
		const type = inferType(entity, forcedType)

		setActiveProfile({
			id,
			type,
			name: entity?.name,
			image: entity?.image,
		})

		if (typeof window !== "undefined") {
			// Keep backward compatibility for existing pages that still rely on "page".
			localStorage.setItem("page", id)
		}
	}

	const resolveEntityFromState = <TUser extends ProfileEntity, TOrg extends ProfileEntity>(
		user: TUser | null | undefined,
		orgs: TOrg[] | null | undefined,
		queryId?: string | null
	) => {
		const byQuery = queryId || null
		const byState = activeProfile?.id || null
		const byStorage = typeof window !== "undefined" ? localStorage.getItem("page") : null
		const preferredId = byQuery || byState || byStorage

		const foundOrg = orgs?.find((org) => resolveId(org) === preferredId)
		if (foundOrg) return foundOrg

		return user || null
	}

	return {
		activeProfile,
		setActiveProfileEntity,
		resolveEntityFromState,
	}
}

