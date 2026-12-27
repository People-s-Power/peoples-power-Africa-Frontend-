import React, { useState } from "react"
import axios from "axios"
import { toast } from "react-toastify"
import { HTTP_URI } from "@/utils/constants"
import { taskDetailHref } from "@/lib/task-links"

const destinations = { calendar: "Google Calendar", tasks: "Google Tasks" } as const
type Destination = keyof typeof destinations

export function TaskGoogleActions({ taskId }: { taskId: string }): JSX.Element {
	const [pending, setPending] = useState<Destination | null>(null)
	const [exports, setExports] = useState<Partial<Record<Destination, string>>>({})

	const addTask = async (target: Destination) => {
		setPending(target)
		try {
			const { data } = await axios.post(`${HTTP_URI}/tasks/${encodeURIComponent(taskId)}/google/${target}`)
			const url = new URL(data?.url || (target === "calendar" ? "https://calendar.google.com/" : "https://tasks.google.com/"))
			if (url.protocol !== "https:" || !["calendar.google.com", "www.google.com", "tasks.google.com"].includes(url.hostname)) {
				throw new Error("Invalid Google link")
			}
			setExports((current) => ({ ...current, [target]: url.href }))
			toast.success(`Task added to ${destinations[target]}`)
		} catch (error) {
			if (axios.isAxiosError(error) && error.response?.data?.code === "GOOGLE_TASK_EXPORT_AUTH_REQUIRED") {
				try {
					const { data } = await axios.get(`${HTTP_URI}/integrations/google-calendar/authorize`, {
						params: { target, returnTo: taskDetailHref(taskId) },
					})
					const url = new URL(data?.data)
					if (url.origin !== "https://accounts.google.com") throw new Error("Invalid Google authorization URL")
					window.location.assign(url.href)
					return
				} catch (connectError) {
					const message = axios.isAxiosError(connectError) ? connectError.response?.data?.message : null
					toast.error(typeof message === "string" ? message : `Could not connect ${destinations[target]}`)
				}
			} else {
				const message = axios.isAxiosError(error) ? error.response?.data?.message : null
				toast.error(typeof message === "string" ? message : `Could not add task to ${destinations[target]}`)
			}
		} finally {
			setPending(null)
		}
	}

	const actionClass = "rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-[#00401C] hover:bg-gray-50 disabled:opacity-50"
	return (
		<>
			{(Object.keys(destinations) as Destination[]).map((target) => exports[target] ? (
				<a key={target} href={exports[target]} target="_blank" rel="noreferrer" className={actionClass}>
					Open {destinations[target]}
				</a>
			) : (
				<button key={target} type="button" className={actionClass} disabled={pending !== null} onClick={() => void addTask(target)}>
					{pending === target ? "Working..." : `Add to ${destinations[target]}`}
				</button>
			))}
		</>
	)
}
