import { useQueryClient } from "@tanstack/react-query"
import { useApiQuery, useApiMutation, useCustomUrlApiMutation } from "./backend-api-query"
import type {
  EmailList,
  EmailCampaign,
  CreateListPayload,
  AddContactsPayload,
  RemoveContactsPayload,
  SendCampaignPayload,
} from "@/types/email-campaign"

export const campaignKeys = {
  lists: (orgId: string) => ["email-lists", orgId],
  list: (orgId: string, listId: string) => ["email-list", orgId, listId],
  campaigns: (orgId: string) => ["email-campaigns", orgId],
  campaign: (orgId: string, campaignId: string) => ["email-campaign", orgId, campaignId],
}

export function useEmailLists(orgId: string | undefined) {
  return useApiQuery<{ success: boolean; lists: EmailList[] }>(
    campaignKeys.lists(orgId || ""),
    `/email-campaigns/lists?orgId=${encodeURIComponent(orgId || "")}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 30,
    },
  )
}

export function useEmailList(orgId: string | undefined, listId: string | undefined) {
  return useApiQuery<{ success: boolean; list: EmailList }>(
    campaignKeys.list(orgId || "", listId || ""),
    `/email-campaigns/lists/${listId}?orgId=${encodeURIComponent(orgId || "")}`,
    {
      enabled: !!orgId && !!listId,
      staleTime: 1000 * 30,
    },
  )
}

export function useCreateEmailList() {
  const queryClient = useQueryClient()

  return useApiMutation<{ success: boolean; list: EmailList }, CreateListPayload>(
    "POST",
    "/email-campaigns/lists",
    {
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: campaignKeys.lists(variables.orgId) })
      },
    },
  )
}

export function useUpdateEmailList() {
  const queryClient = useQueryClient()

  return useCustomUrlApiMutation<{ success: boolean; list: EmailList }>("PATCH", {
    onSuccess: (_, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string; listId?: string }
      const urlParts = String((variables as any)?.url || "").split("/")
      const listId = urlParts[urlParts.length - 1]
      if (payloadData.orgId) {
        queryClient.invalidateQueries({ queryKey: campaignKeys.lists(payloadData.orgId) })
        if (listId) {
          queryClient.invalidateQueries({ queryKey: campaignKeys.list(payloadData.orgId, listId) })
        }
      }
    },
  })
}

export function useDeleteEmailList() {
  const queryClient = useQueryClient()

  return useCustomUrlApiMutation<{ success: boolean }>("DELETE", {
    onSuccess: (_, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string }
      if (payloadData.orgId) {
        queryClient.invalidateQueries({ queryKey: campaignKeys.lists(payloadData.orgId) })
      }
    },
  })
}

export function useAddContacts() {
  const queryClient = useQueryClient()

  return useCustomUrlApiMutation<{ success: boolean; list: EmailList }>("POST", {
    onSuccess: (_, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string }
      const urlParts = String((variables as any)?.url || "").split("/")
      const listId = urlParts[urlParts.length - 2]
      if (payloadData.orgId) {
        queryClient.invalidateQueries({ queryKey: campaignKeys.lists(payloadData.orgId) })
        if (listId) {
          queryClient.invalidateQueries({ queryKey: campaignKeys.list(payloadData.orgId, listId) })
        }
      }
    },
  })
}

export function useRemoveContacts() {
  const queryClient = useQueryClient()

  return useCustomUrlApiMutation<{ success: boolean; list: EmailList }>("DELETE", {
    onSuccess: (_, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string }
      const urlParts = String((variables as any)?.url || "").split("/")
      const listId = urlParts[urlParts.length - 2]
      if (payloadData.orgId) {
        queryClient.invalidateQueries({ queryKey: campaignKeys.lists(payloadData.orgId) })
        if (listId) {
          queryClient.invalidateQueries({ queryKey: campaignKeys.list(payloadData.orgId, listId) })
        }
      }
    },
  })
}

export function useSendCampaign() {
  const queryClient = useQueryClient()

  return useApiMutation<
    { success: boolean; campaignId: string },
    SendCampaignPayload
  >("POST", "/email-campaigns/send", {
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: campaignKeys.campaigns(variables.orgId) })
    },
  })
}

export function useEmailCampaigns(orgId: string | undefined) {
  return useApiQuery<{ success: boolean; campaigns: EmailCampaign[] }>(
    campaignKeys.campaigns(orgId || ""),
    `/email-campaigns?orgId=${encodeURIComponent(orgId || "")}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 30,
      refetchInterval: 1000 * 10,
    },
  )
}

export function useEmailCampaign(orgId: string | undefined, campaignId: string | undefined) {
  return useApiQuery<{ success: boolean; campaign: EmailCampaign }>(
    campaignKeys.campaign(orgId || "", campaignId || ""),
    `/email-campaigns/${campaignId}?orgId=${encodeURIComponent(orgId || "")}`,
    {
      enabled: !!orgId && !!campaignId,
      refetchInterval: (query) => {
        const data = query.state.data as { success: boolean; campaign: EmailCampaign } | undefined
        return data?.campaign?.status === "in_progress" ? 3000 : false
      },
    },
  )
}
