import React from "react"
import { NextPage } from "next"
import Head from "next/head"
import dynamic from "next/dynamic"
import { useRouter } from "next/router"
import { useRecoilValue } from "recoil"
import { ToastContainer } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"

import { UserAtom } from "atoms/UserAtom"
import { ActiveAccountAtom } from "atoms/ActiveAccountAtom"
import authGuard from "hooks/authGuard"
import useActiveAccount from "hooks/useActiveAccount"
import FrontLayout from "layout/FrontLayout"
import PersonalDashboard from "components/dashboard/PersonalDashboard"
import OrgDashboard from "components/dashboard/OrgDashboard"

// Organisation dashboard: left menu with the experthubllc.com organisation workspace (client only).
const OrgWorkspace = dynamic(() => import("workspace/OrgWorkspace"), {
	ssr: false,
	loading: () => <div className="m-4 h-40 animate-pulse rounded-2xl bg-[#0B6E4F]/20" aria-label="Loading dashboard" />,
})

/**
 * Dashboard (/mycamp). Two separate dashboards:
 *  - Organisation: `/mycamp?page=<orgId>` (Dashboard link on the organisation page), or the organisation the
 *    member has switched to with the account switcher (useActiveAccount). Shown in the organisation
 *    workspace (workspace/OrgWorkspace): left menu as on experthubllc.com, with this organisation
 *    overview (OrgDashboard) as its Summary item.
 *  - Personal: everyone else; the member's own petitions, signatures and content only.
 * Signatures are petition endorsements: `Petition.endorsements.length`.
 */
const MyCamp: NextPage = (props: any): JSX.Element => {
	const user = useRecoilValue(UserAtom) || props?.user
	const { query } = useRouter()
	const { account, isOrg, orgId } = useActiveAccount()
	// null until the saved account choice has been read, so the wrong dashboard never loads first.
	const accountRef = useRecoilValue(ActiveAccountAtom)

	const pageOrg = typeof query.page === "string" ? query.page : ""
	const dashOrgId = pageOrg || (isOrg ? orgId : "")

	if (dashOrgId) {
		const fallback = isOrg && orgId === dashOrgId ? account : null
		return (
			<>
				<OrgWorkspace
					key={dashOrgId}
					orgId={dashOrgId}
					org={fallback}
					overview={<OrgDashboard key={dashOrgId} orgId={dashOrgId} fallback={fallback} embedded />}
				/>
				<ToastContainer />
			</>
		)
	}

	return (
		<FrontLayout showFooter={false}>
			<>
				<Head>
					<title>{`Dashboard | People Power`}</title>
				</Head>
				<div className="min-h-screen bg-[#f6f8f7] pb-12">
					<div className="mx-auto w-full max-w-6xl px-3 pt-4 md:px-6 md:pt-6">
						{!dashOrgId && accountRef === null ? (
							<div className="h-40 animate-pulse rounded-2xl bg-[#0B6E4F]/20" aria-label="Loading dashboard" />
						) : dashOrgId ? (
							<OrgDashboard key={dashOrgId} orgId={dashOrgId} fallback={isOrg && orgId === dashOrgId ? account : null} />
						) : (
							<PersonalDashboard user={user} />
						)}
					</div>
				</div>
				<ToastContainer />
			</>
		</FrontLayout>
	)
}

export default authGuard(MyCamp)
