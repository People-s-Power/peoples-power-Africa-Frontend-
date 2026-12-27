import React, { useEffect } from "react"
import router from "next/router"
import useActiveAccount from "hooks/useActiveAccount"
import { avatarSrc } from "utils/profileImages"

const idOf = (x: any): string => String(x?._id || x?.id || "")

/** Open the dashboard of the chosen account: personal (/mycamp) or an organisation (/mycamp?page=<id>). */
export const dashboardHref = (orgId?: string): string => (orgId ? `/mycamp?page=${orgId}` : "/mycamp")

/**
 * "Switch dashboard" row on the personal dashboard: the member's own account plus every organisation
 * they run. Choosing one switches the active account (header picture, Settings, Wallet) and opens that dashboard.
 */
const DashboardSwitcher = (): JSX.Element | null => {
	const { user, isOrg, orgId, myOrgs, loadMyOrgs, switchTo } = useActiveAccount()
	const uid = idOf(user)
	useEffect(() => {
		if (uid && myOrgs === null) loadMyOrgs()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [uid])
	const orgs = myOrgs || []
	if (!uid || orgs.length === 0) return null

	const go = (target: any) => {
		switchTo(target)
		router.push(dashboardHref(target ? idOf(target) : ""))
	}
	const chip = (active: boolean) =>
		`flex flex-shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors ${
			active ? "border-[#0B6E4F] bg-[#0B6E4F] text-white" : "border-gray-200 bg-white text-[#00401C] hover:border-[#0B6E4F]"
		}`

	return (
		<nav aria-label="Switch dashboard" className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
			<span className="flex-shrink-0 text-xs font-semibold uppercase tracking-wide text-gray-500">Switch dashboard</span>
			<button type="button" className={chip(!isOrg)} onClick={() => go(null)} aria-current={!isOrg ? "page" : undefined}>
				<img src={avatarSrc((user as any)?.image, "user")} alt="" className="h-6 w-6 rounded-full object-cover" />
				Personal
			</button>
			{orgs.map((o: any) => {
				const active = isOrg && orgId === idOf(o)
				return (
					<button key={idOf(o)} type="button" className={chip(active)} onClick={() => go(o)} aria-current={active ? "page" : undefined}>
						<img src={avatarSrc(o?.image, "org")} alt="" className="h-6 w-6 rounded-full object-cover" />
						<span className="max-w-[12rem] truncate">{o?.name}</span>
					</button>
				)
			})}
		</nav>
	)
}

export default DashboardSwitcher
