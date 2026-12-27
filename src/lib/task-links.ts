export function taskDetailHref(taskId: string): string {
	return `/mycamp/tasks/${encodeURIComponent(taskId)}`
}

export function taskLeadTimelineHref(opportunityId?: string, orgId?: string): string | null {
	if (!opportunityId || !orgId) return null
	const query = new URLSearchParams({ page: orgId, returnTab: "tasks", view: "activity" })
	return `/mycamp/leads/${encodeURIComponent(opportunityId)}?${query}#note-composer`
}
