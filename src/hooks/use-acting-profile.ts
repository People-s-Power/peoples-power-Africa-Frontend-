import { useQuery } from "@apollo/client"
import { apollo } from "apollo"
import { GET_ORGANIZATION, GET_ORGANIZATIONS } from "apollo/queries/orgQuery"
import { ActiveAccountAtom, ActiveOrgDataAtom } from "atoms/ActiveAccountAtom"
import { UserAtom } from "atoms/UserAtom"
import { useEffect, useMemo, useState } from "react"
import { useRecoilValue } from "recoil"
import { IOrg } from "types/Applicant.types"
import { InteractionActor } from "utils/interactions"

export interface ActingProfile extends InteractionActor {
	name: string
	image: string
	following: string[]
}

const DEFAULT_IMAGE = "/images/user.png"

/**
 * Who the signed-in member is acting as (the account chosen in the account switcher), and the
 * organisations they run. `actor` is null when signed out.
 *
 * Reads the shared account state only; loading and checking it stays in useActiveAccount, which
 * the header runs on every page. The server checks again on every request.
 */
export const useActingProfile = (): { actor: ActingProfile | null; orgs: IOrg[]; isMine: (id: any) => boolean } => {
	const user = useRecoilValue(UserAtom) as any
	const account = useRecoilValue(ActiveAccountAtom)
	const activeOrg = useRecoilValue(ActiveOrgDataAtom)
	const userId = String(user?.id || user?._id || "")
	const [operated, setOperated] = useState<IOrg[]>([])

	const { data } = useQuery(GET_ORGANIZATIONS, { variables: { ID: userId }, client: apollo, skip: !userId })

	// Organisations the member helps to run. Apollo keeps them, so many cards cost one request.
	const operating = (user?.orgOperating || []).map(String).join(",")
	useEffect(() => {
		if (!operating) {
			setOperated([])
			return
		}
		let alive = true
		Promise.all(
			operating.split(",").map((ID: string) =>
				apollo
					.query({ query: GET_ORGANIZATION, variables: { ID } })
					.then((result) => result.data?.getOrganzation)
					.catch(() => null)
			)
		).then((list) => alive && setOperated(list.filter(Boolean) as IOrg[]))
		return () => {
			alive = false
		}
	}, [operating])

	return useMemo(() => {
		const byId = new Map<string, IOrg>()
		if (userId) [...(data?.getUserOrganizations || []), ...operated].forEach((org: any) => org?._id && byId.set(String(org._id), org))
		const orgs = Array.from(byId.values())
		const isMine = (id: any) => Boolean(id && userId) && (String(id) === userId || byId.has(String(id)))
		if (!userId) return { actor: null, orgs, isMine }

		if (account?.type === "org" && (!account.ownerId || account.ownerId === userId)) {
			const org: any = String(activeOrg?._id || "") === account.id ? activeOrg : byId.get(account.id)
			return {
				actor: {
					id: account.id,
					type: "org" as const,
					name: org?.name || account.snapshot?.name || "",
					image: org?.image || account.snapshot?.image || DEFAULT_IMAGE,
					following: (org?.following || []).map(String),
				},
				orgs,
				isMine,
			}
		}
		return {
			actor: {
				id: userId,
				type: "user" as const,
				name: user?.name || "",
				image: user?.image || DEFAULT_IMAGE,
				following: (user?.following || []).map(String),
			},
			orgs,
			isMine,
		}
	}, [account, activeOrg, data, operated, user, userId])
}
