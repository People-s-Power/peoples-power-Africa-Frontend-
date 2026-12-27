import axios from "axios"
import { print } from "graphql"
import React, { useState } from "react"
import { toast } from "react-toastify"
import NewTask from "components/modals/NewTask"
import { REMOVE_TASK } from "apollo/queries/taskQuery"
import { SERVER_URL } from "utils/constants"

const day = (d?: string) => (d ? String(d).substring(0, 10) : "")

const StatusPill = ({ status }: { status?: string }) => {
	const done = /complete|done/i.test(status || "")
	return (
		<span
			className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
				done ? "bg-[#ebffeb] text-[#0B6E4F]" : "bg-amber-50 text-amber-700"
			}`}
		>
			{status || "Pending"}
		</span>
	)
}

/** Edit / delete buttons for one task (same behaviour as before: edit opens NewTask, delete calls removeTask). */
export const TaskActions = ({ task, operators, onChanged }: { task: any; operators: any; onChanged?(): void }): JSX.Element => {
	const [open, setOpen] = useState(false)
	const deleteTask = async () => {
		try {
			await axios.post(SERVER_URL + "/graphql", {
				query: print(REMOVE_TASK),
				variables: { id: task._id },
			})
			toast.success("Task deleted successfully")
			onChanged && onChanged()
		} catch (error: any) {
			toast.error(error?.response?.data?.message || "Could not delete the task")
		}
	}
	return (
		<div className="flex items-center gap-3">
			<button type="button" onClick={() => setOpen(true)} className="bg-transparent p-1" aria-label={`Edit ${task.name}`}>
				<img className="h-4 w-4" src="/images/pencil-fill.svg" alt="" />
			</button>
			<button type="button" onClick={() => deleteTask()} className="bg-transparent p-1" aria-label={`Delete ${task.name}`}>
				<img className="h-4 w-4" src="/images/trash-fill.svg" alt="" />
			</button>
			<NewTask open={open} handelClick={() => setOpen(false)} task={task} operators={operators} />
		</div>
	)
}

/** Organisation tasks: cards on phones, a table on wider screens. */
const TasksPanel = ({
	tasks,
	operators,
	onCreate,
	onChanged,
	compact,
	onSeeAll,
}: {
	tasks: any[]
	operators: any[]
	onCreate?(): void
	onChanged?(): void
	compact?: boolean
	onSeeAll?(): void
}): JSX.Element => {
	const shown = compact ? tasks.slice(0, 3) : tasks
	return (
		<section className="rounded-2xl border border-gray-200 bg-white">
			<div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 md:px-5">
				<h2 className="mb-0 text-base font-bold text-[#00401C]">Tasks</h2>
				{compact ? (
					<button type="button" onClick={onSeeAll} className="bg-transparent text-xs font-semibold text-[#0B6E4F] hover:underline">
						View all
					</button>
				) : (
					<button
						type="button"
						onClick={onCreate}
						className="rounded-full bg-[#0B6E4F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#095a41]"
					>
						+ Create task
					</button>
				)}
			</div>

			{shown.length === 0 ? (
				<p className="mb-0 px-4 py-6 text-center text-sm text-gray-500 md:px-5">No tasks yet.</p>
			) : compact ? (
				<ul className="m-0 list-none p-0">
					{shown.map((t) => (
						<li key={t._id} className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 last:border-0 md:px-5">
							<div className="min-w-0">
								<p className="mb-0 truncate text-sm font-semibold text-gray-800">{t.name}</p>
								<p className="mb-0 text-xs text-gray-500">Due {day(t.dueDate)}</p>
							</div>
							<StatusPill status={t.status} />
						</li>
					))}
				</ul>
			) : (
				<>
					{/* Phones: one card per task */}
					<ul className="m-0 list-none p-0 md:hidden">
						{shown.map((t) => (
							<li key={t._id} className="border-b border-gray-100 px-4 py-3 last:border-0">
								<div className="flex items-start justify-between gap-3">
									<p className="mb-0 font-semibold text-gray-800">{t.name}</p>
									<StatusPill status={t.status} />
								</div>
								<p className="mb-0 mt-1 text-xs text-gray-500">
									By {t.author?.name || "—"} · Created {day(t.createdAt)} · Due {day(t.dueDate)}
								</p>
								<div className="mt-2">
									<TaskActions task={t} operators={operators} onChanged={onChanged} />
								</div>
							</li>
						))}
					</ul>
					{/* Wider screens: table */}
					<div className="hidden overflow-x-auto md:block">
						<table className="w-full table-auto text-sm">
							<thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
								<tr>
									<th className="px-5 py-3 text-xs font-semibold uppercase">Date</th>
									<th className="px-5 py-3 text-xs font-semibold uppercase">Name</th>
									<th className="px-5 py-3 text-xs font-semibold uppercase">Author</th>
									<th className="px-5 py-3 text-xs font-semibold uppercase">Status</th>
									<th className="px-5 py-3 text-xs font-semibold uppercase">Due date</th>
									<th className="px-5 py-3 text-xs font-semibold uppercase">Action</th>
								</tr>
							</thead>
							<tbody>
								{shown.map((t) => (
									<tr key={t._id} className="border-t border-gray-100">
										<td className="px-5 py-3 text-sm text-gray-600">{day(t.createdAt)}</td>
										<td className="px-5 py-3 text-sm font-medium text-gray-800">{t.name}</td>
										<td className="px-5 py-3 text-sm text-gray-600">{t.author?.name}</td>
										<td className="px-5 py-3 text-sm">
											<StatusPill status={t.status} />
										</td>
										<td className="px-5 py-3 text-sm text-gray-600">{day(t.dueDate)}</td>
										<td className="px-5 py-3 text-sm">
											<TaskActions task={t} operators={operators} onChanged={onChanged} />
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</>
			)}
		</section>
	)
}

export default TasksPanel
