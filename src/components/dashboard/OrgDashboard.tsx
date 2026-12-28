import React, { useEffect, useMemo, useState } from "react"
import { useQuery } from "@apollo/client"
import axios from "axios"
import router from "next/router"

import { apollo } from "apollo"
import { MY_PETITION, MY_SIGNED_PETITIONS } from "apollo/queries/petitionQuery"
import { MY_EVENT } from "apollo/queries/eventQuery"
import { GET_USER_POSTS } from "apollo/queries/postQuery"
import { MY_ADVERTS } from "apollo/queries/advertsQuery"
import { MY_VICTORIES } from "apollo/queries/victories"
import { ACTIVITIES, GET_ORGANIZATION } from "apollo/queries/orgQuery"
import { GET_TASKS } from "apollo/queries/taskQuery"
import NewTask from "components/modals/NewTask"
import CreatePost from "components/modals/CreatePost"
import CreateEvent from "components/modals/CreateEvent"
import { IUser } from "types/Applicant.types"

import DashboardHeader from "./DashboardHeader"
import DashboardTabs from "./DashboardTabs"
import StatCards, { Stat } from "./StatCards"
import PetitionSignatures from "./PetitionSignatures"
import SignedPetitions from "./SignedPetitions"
import ContentManager from "./ContentManager"
import TasksPanel from "./TasksPanel"
import { ActivityLog, AdvertsPanel, TeamPanel } from "./OrgPanels"
import { followersOf, newestFirst, totalSignatures } from "./dashboardUtils"

/**
 * Organisation dashboard: the organisation's petitions with signatures, content and adverts,
 * plus the organisation tools (team / admins, tasks, activity log, social connect).
 * `fallback` is the active-account record shown until the organisation has loaded.
 */
const OrgDashboard = ({
	orgId,
	fallback,
	embedded,
}: {
	orgId: string
	fallback?: any
	/** Shown as the Summary item of the organisation workspace menu: no tabs (the menu has them). */
	embedded?: boolean
}): JSX.Element => {
	const [active, setActive] = useState("summary")
	const [openTask, setOpenTask] = useState(false)
	const [openPost, setOpenPost] = useState(false)
	const [openEvent, setOpenEvent] = useState(false)
	const [users, setUsers] = useState<IUser[]>([])

	useEffect(() => setActive("summary"), [orgId])

	const opts = { client: apollo, variables: { authorId: orgId }, skip: !orgId }
	const orgQ = useQuery(GET_ORGANIZATION, { client: apollo, variables: { ID: orgId }, skip: !orgId })
	const petitionQ = useQuery(MY_PETITION, opts)
	const postQ = useQuery(GET_USER_POSTS, opts)
	const eventQ = useQuery(MY_EVENT, opts)
	const advertQ = useQuery(MY_ADVERTS, opts)
	const victoryQ = useQuery(MY_VICTORIES, opts)
	// Petitions the organisation has signed (orgId selects it as the acting account on the server).
	const signedQ = useQuery(MY_SIGNED_PETITIONS, { client: apollo, variables: { orgId }, skip: !orgId, fetchPolicy: "cache-and-network" })
	const tasksQ = useQuery(GET_TASKS, { client: apollo, variables: { orgId, page: 1, limit: 100 }, skip: !orgId })
	const activityQ = useQuery(ACTIVITIES, { client: apollo, variables: { page: 1, limit: 100, orgId }, skip: !orgId })

	// Members list, used to show the organisation's operators (names, pictures) and to assign tasks.
	useEffect(() => {
		if (!orgId) return
		axios
			.get(`/user`)
			.then((response) => setUsers(Array.isArray(response.data) ? response.data : []))
			.catch(() => setUsers([]))
	}, [orgId])

	const org: any = orgQ.data?.getOrganzation || fallback || { name: "Organisation" }
	const roles: any[] = orgQ.data?.getOrganzation?.operators || []
	const petition: any[] = petitionQ.data?.myPetition || []
	const post: any[] = postQ.data?.myPosts || []
	const events: any[] = eventQ.data?.authorEvents || []
	const adverts: any[] = advertQ.data?.myAdverts || []
	const victories: any[] = victoryQ.data?.myVictories || []
	const signed: any[] = signedQ.data?.mySignedPetitions || []
	const tasks: any[] = tasksQ.data?.tasks?.tasks || []
	const activities: any[] = activityQ.data?.getOrgActivities?.activities || []
	const loading = !!orgId && petitionQ.loading

	const operators = useMemo(
		() =>
			roles.flatMap((single: any) =>
				users.filter((u: any) => u.id === single.userId).map((u: any) => ({ ...u, role: single.role }))
			),
		[roles, users]
	)
	const all = useMemo(
		() => newestFirst([...petition, ...post, ...adverts, ...events, ...victories]),
		[petition, post, adverts, events, victories]
	)
	const petitionsNewest = useMemo(() => newestFirst(petition), [petition])

	const stats: Stat[] = [
		{ label: "Petitions", value: petition.length, icon: "fas fa-bullhorn" },
		{
			label: "Signatures",
			value: totalSignatures(petition),
			icon: "fas fa-signature",
			highlight: true,
			hint: petition.length ? "Endorsements on its petitions" : undefined,
		},
		{
			label: "Petitions signed",
			value: signedQ.error && !signedQ.data ? null : signed.length,
			icon: "fas fa-check",
			hint: signed.length ? "Signed as this organisation" : undefined,
		},
		{ label: "Posts", value: post.length, icon: "fas fa-pen" },
		{ label: "Events", value: events.length, icon: "fas fa-calendar" },
		{ label: "Adverts", value: adverts.length, icon: "fas fa-ad" },
		{ label: "Victories", value: victories.length, icon: "fas fa-trophy" },
		{ label: "Followers", value: followersOf(orgQ.data?.getOrganzation), icon: "fas fa-users" },
		{ label: "Admins", value: roles.length || null, icon: "fas fa-user-shield" },
	]

	const goToWorkspaceTab = (tab: string) => router.push(`/mycamp?page=${orgId}&tab=${tab}`, undefined, { shallow: true })

	const onTab = (key: string) => {
		if (key === "user") router.push(`/addadmin?page=${orgId}`)
		else setActive(key)
	}

	return (
		<>
			<DashboardHeader
				account={org}
				isOrg
				onPost={() => setOpenPost(true)}
				onEvent={() => setOpenEvent(true)}
				extra={[["Organisation page", `/org?page=${orgId}`, "fas fa-building"]]}
			/>
			{embedded ? null : (
			<DashboardTabs
				tabs={[
					{ key: "summary", label: "Summary" },
					{ key: "content", label: "Manage content" },
					{ key: "tasks", label: "Tasks" },
					{ key: "social", label: "Social connect" },
					{ key: "user", label: "Team", external: true },
				]}
				active={active}
				onChange={onTab}
			/>
			)}
			<div className="mt-4 md:mt-5">
				{active === "summary" ? (
					<div className="space-y-4 md:space-y-5">
						<StatCards stats={stats} loading={loading} />
						<div className="grid gap-4 md:gap-5 lg:grid-cols-3">
							<div className="space-y-4 md:space-y-5 lg:col-span-2">
								<PetitionSignatures petitions={petitionsNewest} loading={loading} isOrg />
								<SignedPetitions items={signed} loading={!!orgId && signedQ.loading && !signedQ.data} unavailable={!!signedQ.error && !signedQ.data} isOrg />
								<ActivityLog activities={activities} />
							</div>
							<div className="space-y-4 md:space-y-5">
								<TasksPanel tasks={tasks} operators={operators} compact onSeeAll={() => (embedded ? goToWorkspaceTab("tasks") : setActive("tasks"))} />
								<TeamPanel operators={operators} roles={roles} orgId={orgId} />
								<AdvertsPanel adverts={newestFirst(adverts)} onSeeAll={() => (embedded ? goToWorkspaceTab("calendar") : setActive("content"))} />
							</div>
						</div>
					</div>
				) : null}

				{active === "content" ? (
					<ContentManager
						loading={loading}
						options={[
							{ key: "all", label: "All", items: all },
							{ key: "petition", label: "Petitions", items: petitionsNewest },
							{ key: "post", label: "Posts", items: newestFirst(post) },
							{ key: "events", label: "Events", items: newestFirst(events) },
							{ key: "adverts", label: "Adverts", items: newestFirst(adverts) },
							{ key: "victories", label: "Victories", items: newestFirst(victories) },
						]}
					/>
				) : null}

				{active === "tasks" ? (
					<TasksPanel
						tasks={tasks}
						operators={operators}
						onCreate={() => setOpenTask(true)}
						onChanged={() => tasksQ.refetch().catch(() => null)}
					/>
				) : null}

				{active === "social" ? (
					<section className="rounded-2xl border border-gray-200 bg-white p-8 text-center">
						<p className="mb-1 font-semibold text-[#00401C]">Social connect</p>
						<p className="mb-0 text-sm text-gray-500">Coming soon.</p>
					</section>
				) : null}
			</div>
			<NewTask open={openTask} handelClick={() => setOpenTask(false)} task={null} operators={operators} />
			<CreatePost
				open={openPost}
				handelClick={() => setOpenPost(false)}
				orgs={orgQ.data?.getOrganzation ? [orgQ.data.getOrganzation] : []}
				handelPetition={() => router.push("/startcamp")}
				post={null}
			/>
			<CreateEvent
				open={openEvent}
				handelClick={() => setOpenEvent(false)}
				event={null}
				orgs={orgQ.data?.getOrganzation ? [orgQ.data.getOrganzation] : []}
			/>
		</>
	)
}

export default OrgDashboard
