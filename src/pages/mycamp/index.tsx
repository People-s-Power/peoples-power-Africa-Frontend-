import React from "react"
import { NextPage } from "next"
import Head from "next/head"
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

/**
 * Dashboard (/mycamp). Two separate dashboards:
 *  - Organisation: `/mycamp?page=<orgId>` (Dashboard link on the organisation page), or the organisation the
 *    member has switched to with the account switcher (useActiveAccount).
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
