import { useApiMutation, useApiQuery, useCustomUrlApiMutation } from "@/hooks/backend-api-query"
import { useQueryClient } from "@tanstack/react-query"

export type OrgAiConfig = {
  enabled?: boolean
  channels?: {
    whatsapp?: boolean
    native?: boolean
    sms?: boolean
    email?: boolean
    [key: string]: boolean | undefined
  }
  // Other fields exist but are omitted here since the UI only needs channels and basic fields
}

export function useOrgAiConfig(orgId?: string) {
  const resolvedOrgId = typeof orgId === "string" ? orgId : ""
  return useApiQuery<{ aiConfig: OrgAiConfig } | OrgAiConfig>(
    ["org", "ai-config", resolvedOrgId],
    `/organization/ai-config?orgId=${encodeURIComponent(resolvedOrgId)}`,
    { enabled: Boolean(resolvedOrgId) },
  )
}

export type SaveOrgAiConfigInput = Partial<OrgAiConfig> & { orgId: string; userId?: string }

export function useSaveOrgAiConfig() {
  const queryClient = useQueryClient()
  const mutation = useCustomUrlApiMutation<OrgAiConfig>("PUT", {
    onSuccess: (data, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string }
      if (payloadData.orgId) {
        queryClient.setQueryData(["org", "ai-config", payloadData.orgId], data)
        queryClient.invalidateQueries({ queryKey: ["org", "ai-config", payloadData.orgId] })
      }
    },
  })

  const saveConfig = (input: SaveOrgAiConfigInput) => {
    const url = input.userId
      ? `/organization/ai-config?userId=${encodeURIComponent(input.userId)}`
      : `/organization/ai-config`

    return mutation.mutateAsync({
      url,
      data: input,
    })
  }

  return { ...mutation, saveConfig }
}
