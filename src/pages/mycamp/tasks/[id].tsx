import withWorkspaceProviders from "@/workspace/withWorkspaceProviders"
import React from "react"
import { useQuery } from "@tanstack/react-query"
import axios from "axios"
import Link from "next/link"
import { useRouter } from "next/router"
import ViewTaskModal from "@/components/modals/ViewTaskModal"
import authGuard from "@/hooks/authGuard"
import { HTTP_URI } from "@/utils/constants"
import FrontLayout from "layout/FrontLayout"

function TaskPage() {
	const router = useRouter()
	const taskId = typeof router.query.id === "string" ? router.query.id : ""
	const { data: task, isPending, isError } = useQuery({
		queryKey: ["crm", "task-detail", taskId],
		queryFn: async () => (await axios.get(`${HTTP_URI}/tasks/${encodeURIComponent(taskId)}`)).data,
		enabled: router.isReady && Boolean(taskId),
		retry: false,
	})
	const backHref = task?.organizationId
		? `/mycamp?${new URLSearchParams({ page: task.organizationId, tab: "tasks" })}`
		: "/mycamp"

	return (
		<FrontLayout showFooter={false}><>
			<div className="mx-auto max-w-3xl px-4 py-8">
				<Link href={backHref} className="font-medium text-[#00401C] hover:underline">Back to workspace</Link>
				{isPending && <p role="status" className="mt-4">Loading task...</p>}
				{isError && <p role="alert" className="mt-4">This task was removed or you do not have access to it.</p>}
			</div>
			{task && <ViewTaskModal key={taskId} open task={task} onClose={() => void router.push(backHref)} />}
		</></FrontLayout>
	)
}

export default withWorkspaceProviders(authGuard(TaskPage), { realtime: true })
