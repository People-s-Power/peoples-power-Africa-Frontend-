import React, { useEffect, useMemo, useState } from "react"
import { useQuery } from "@apollo/client"
import router from "next/router"
import Link from "next/link"

import { apollo } from "apollo"
import { MY_PETITION, MY_SIGNED_PETITIONS } from "apollo/queries/petitionQuery"
import { MY_EVENT } from "apollo/queries/eventQuery"
import { GET_USER_POSTS } from "apollo/queries/postQuery"
import { MY_VICTORIES } from "apollo/queries/victories"
import { GET_ORGANIZATIONS } from "apollo/queries/orgQuery"
import CreatePost from "components/modals/CreatePost"
import CreateEvent from "components/modals/CreateEvent"

import DashboardHeader from "./DashboardHeader"
import DashboardSwitcher from "./DashboardSwitcher"
import DashboardTabs from "./DashboardTabs"
import StatCards, { Stat } from "./StatCards"
import PetitionSignatures from "./PetitionSignatures"
import EndorseCTA from "./EndorseCTA"
import SignedPetitions from "./SignedPetitions"
import RecentActivity from "./RecentActivity"
import ContentManager from "./ContentManager"
import { followersOf, followingOf, newestFirst, totalSignatures } from "./dashboardUtils"

/**
 * Individual (personal) dashboard. Only the member's own content: petitions with signatures, posts,
 * events and victories. No organisation tools (team, tasks, adverts, activity log).
 */
const PersonalDashboard = ({ user }: { user: any }): JSX.Element => {
	const uid = String(user?.id || user?._id || "")
	const [active, setActive] = useState("summary")
	const [openPost, setOpenPost] = useState(false)
	const [openEvent, setOpenEvent] = useState(false)

	useEffect(() => setActive("summary"), [uid])

	const opts = { client: apollo, variables: { authorId: uid }, skip: !uid }
	const petitionQ = useQuery(MY_PETITION, opts)
	const postQ = useQuery(GET_USER_POSTS, opts)
	const eventQ = useQuery(MY_EVENT, opts)
	const victoryQ = useQuery(MY_VICTORIES, opts)
	// Petitions this member has signed (personal account: no orgId).
	const signedQ = useQuery(MY_SIGNED_PETITIONS, { client: apollo, skip: !uid, fetchPolicy: "cache-and-network" })
	// Only for the "post / create event as" picker in the existing modals.
	const orgsQ = useQuery(GET_ORGANIZATIONS, { client: apollo, variables: { ID: uid }, skip: !uid })

	const petition: any[] = petitionQ.data?.myPetition || []
	const post: any[] = postQ.data?.myPosts || []
	const events: any[] = eventQ.data?.authorEvents || []
	const victories: any[] = victoryQ.data?.myVictories || []
	const signed: any[] = signedQ.data?.mySignedPetitions || []
	const myOrgs: any[] = orgsQ.data?.getUserOrganizations || []
	const loading = !!uid && petitionQ.loading

	const all = useMemo(() => newestFirst([...petition, ...post, ...events, ...victories]), [petition, post, events, victories])
	const petitionsNewest = useMemo(() => newestFirst(petition), [petition])

	const stats: Stat[] = [
		{ label: "My petitions", value: petition.length, icon: "fas fa-bullhorn" },
		{
			label: "Signatures",
			value: totalSignatures(petition),
			icon: "fas fa-signature",
			highlight: true,
			hint: petition.length ? "Endorsements on your petitions" : undefined,
		},
		{
			label: "Petitions I signed",
			// Hidden (null) if the list can't be loaded, rather than showing a wrong 0.
			value: signedQ.error && !signedQ.data ? null : signed.length,
			icon: "fas fa-check",
			hint: signed.length ? "Your signatures" : undefined,
		},
		{ label: "Posts", value: post.length, icon: "fas fa-pen" },
		{ label: "Events", value: events.length, icon: "fas fa-calendar" },
		{ label: "Victories", value: victories.length, icon: "fas fa-trophy" },
		{ label: "Followers", value: followersOf(user), icon: "fas fa-users", hint: followingOf(user) !== null ? `Following ${followingOf(user)}` : undefined },
	]

	return (
		<>
			<DashboardHeader account={user} isOrg={false} onPost={() => setOpenPost(true)} onEvent={() => setOpenEvent(true)} />
			<DashboardSwitcher />
			<DashboardTabs
				tabs={[
					{ key: "summary", label: "Summary" },
					{ key: "content", label: "Manage content" },
					{ key: "messages", label: "Messages" },
				]}
				active={active}
				onChange={(key) => (key === "messages" ? router.push("/messages") : setActive(key))}
			/>
			<div className="mt-4 md:mt-5">
				{active === "summary" ? (
					<div className="space-y-4 md:space-y-5">
						<StatCards stats={stats} loading={loading} />
						<div className="grid gap-4 md:gap-5 lg:grid-cols-3">
							<div className="space-y-4 md:space-y-5 lg:col-span-2">
								<PetitionSignatures petitions={petitionsNewest} loading={loading} />
								<SignedPetitions items={signed} loading={!!uid && signedQ.loading && !signedQ.data} unavailable={!!signedQ.error && !signedQ.data} />
							</div>
							<div className="space-y-4 md:space-y-5">
								<EndorseCTA />
								{/* Owner's services link (PR #76): petition reviews and letters sent on the member's behalf. */}
								<Link href="/services/requests">
									<a className="flex items-center justify-between gap-3 rounded-2xl border border-[#8FE3A2] bg-[#EBFFEB] p-4 no-underline hover:bg-[#dcf9e0]">
										<span className="min-w-0">
											<span className="block text-base font-bold text-[#00401c]">My requests</span>
											<span className="block text-sm text-gray-700">Petition reviews and letters sent on your behalf</span>
										</span>
										<span className="shrink-0 rounded-full bg-[#18C73E] px-4 py-2 text-sm font-bold text-gray-900">Open</span>
									</a>
								</Link>
								<RecentActivity items={all} onSeeAll={() => setActive("content")} />
							</div>
						</div>
					</div>
				) : (
					<ContentManager
						loading={loading}
						options={[
							{ key: "all", label: "All", items: all },
							{ key: "petition", label: "Petitions", items: petitionsNewest },
							{ key: "post", label: "Posts", items: newestFirst(post) },
							{ key: "events", label: "Events", items: newestFirst(events) },
							{ key: "victories", label: "Victories", items: newestFirst(victories) },
						]}
					/>
				)}
			</div>
			<CreatePost open={openPost} handelClick={() => setOpenPost(false)} orgs={myOrgs} handelPetition={() => router.push("/startcamp")} post={null} />
			<CreateEvent open={openEvent} handelClick={() => setOpenEvent(false)} event={null} orgs={myOrgs} />
		</>
	)
}

export default PersonalDashboard
