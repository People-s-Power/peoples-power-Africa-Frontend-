import { useApiMutation, useApiQuery } from "@/hooks/backend-api-query"

export type TaskActionSettings = {
  customActions: string[]
}

export function useTaskActionSettings(orgId?: string) {
  const resolvedOrgId = typeof orgId === "string" ? orgId : ""
  return useApiQuery<TaskActionSettings>(
    ["org", "task-action-settings", resolvedOrgId],
    `/organization/task-action-settings?orgId=${encodeURIComponent(resolvedOrgId)}`,
    { enabled: Boolean(resolvedOrgId) },
  )
}

export type SaveTaskActionSettingsInput = TaskActionSettings & { orgId: string }

export function useSaveTaskActionSettings() {
  return useApiMutation<TaskActionSettings, SaveTaskActionSettingsInput>("PUT", `/organization/task-action-settings`)
}

