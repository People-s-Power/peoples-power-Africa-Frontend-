import { useApiMutation, useApiQuery } from "@/hooks/backend-api-query"

export type PriorityTaskLevel = "LOW" | "MEDIUM" | "HIGH"

export type PriorityTaskSettings = {
  enabled: boolean
  level: PriorityTaskLevel
  lockByDefault: boolean
}

export function usePriorityTaskSettings(orgId?: string) {
  const resolvedOrgId = typeof orgId === "string" ? orgId : ""
  return useApiQuery<PriorityTaskSettings>(
    ["org", "priority-task-settings", resolvedOrgId],
    `/organization/priority-task-settings?orgId=${encodeURIComponent(resolvedOrgId)}`,
    { enabled: Boolean(resolvedOrgId) },
  )
}

export type SavePriorityTaskSettingsInput = PriorityTaskSettings & { orgId: string }

export function useSavePriorityTaskSettings() {
  return useApiMutation<PriorityTaskSettings, SavePriorityTaskSettingsInput>("PUT", `/organization/priority-task-settings`)
}

