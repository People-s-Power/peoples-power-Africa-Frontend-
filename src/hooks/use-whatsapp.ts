import { useQueryClient } from "@tanstack/react-query"
import { useApiQuery, useApiMutation, useCustomUrlApiMutation } from "./backend-api-query"
import type {
  Conversation,
  ConversationAiMode,
  ConversationAiStateResponse,
  Message,
  MessageTemplate,
  SendMessagePayload,
  SendTemplatePayload,
  CreateTemplatePayload,
  NewConversationPayload,
  WhatsAppStatus,
  Broadcast,
  SendBroadcastPayload,
} from "@/types/whatsapp"

export const whatsappKeys = {
  all: ["whatsapp"],
  status: (orgId: string) => ["whatsapp-status", orgId],
  conversations: (orgId: string, status?: string) => ["whatsapp-conversations", orgId, status || "all"],
  templates: (orgId: string) => ["whatsapp-templates", orgId],
  messages: (orgId: string, conversationId: string) => ["whatsapp-messages", orgId, conversationId],
  aiState: (orgId: string, conversationId: string) => ["whatsapp-ai-state", orgId, conversationId],
  ready: (orgId: string) => ["whatsapp-ready", orgId],
  broadcasts: (orgId: string) => ["whatsapp-broadcasts", orgId],
}

export function useWhatsAppConversations(orgId: string | undefined, status?: string) {
  const statusQuery = status ? `?status=${encodeURIComponent(status)}` : ""
  return useApiQuery<{ success: boolean; conversations: Conversation[] }>(
    whatsappKeys.conversations(orgId || "", status),
    `/whatsapp/conversations/${orgId}${statusQuery}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 60, // 1 minute
      refetchInterval: 1000 * 3, // poll every 3 seconds for new messages
            refetchIntervalInBackground: true, // keep polling even when tab is in background
    },
  )
}

export function useWhatsAppMessages(conversationId: string | undefined, orgId: string | undefined) {
    return useApiQuery<{ success: boolean; messages: Message[] }>(
        whatsappKeys.messages(orgId || "", conversationId || ""),
        `/whatsapp/conversations/${conversationId}/messages?orgId=${encodeURIComponent(orgId || "")}&limit=50&skip=0`,
        {
            enabled: !!conversationId && !!orgId,
            staleTime: 1000 * 10, // 10 seconds for active chat
            refetchInterval: 1000 * 3, // poll every 3 seconds for new messages
            refetchIntervalInBackground: true, // keep polling even when tab is in background
        },
    )
}

export function useConversationAiState(conversationId: string | undefined, orgId: string | undefined) {
  const orgQuery = orgId ? `?orgId=${encodeURIComponent(orgId)}` : ""
  return useApiQuery<ConversationAiStateResponse>(
    whatsappKeys.aiState(orgId || "", conversationId || ""),
    `/whatsapp/conversations/${conversationId}/ai-state${orgQuery}`,
    {
      enabled: !!conversationId && !!orgId,
      staleTime: 1000 * 30,
    },
  )
}

export function useWhatsAppTemplates(orgId: string | undefined) {
  return useApiQuery<{ success: boolean; templates: MessageTemplate[] }>(
    whatsappKeys.templates(orgId || ""),
    `/whatsapp/templates/${orgId}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 60 * 5, // 5 minutes
    },
  )
}

export function useWhatsAppStatus(orgId: string | undefined) {
  return useApiQuery<WhatsAppStatus>(
    whatsappKeys.status(orgId || ""),
    `/whatsapp/status/${orgId}`,
    {
      enabled: !!orgId,
      staleTime: 0,
      refetchOnMount: "always",
      refetchInterval: 1000 * 60, // Refetch every minute to keep status fresh
    },
  )
}

export function useSendWhatsAppMessage() {
  const queryClient = useQueryClient()

  return useApiMutation<any, SendMessagePayload>("POST", "/whatsapp/messages/send", {
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: whatsappKeys.messages(variables.orgId, variables.conversationId) })
      queryClient.invalidateQueries({ queryKey: whatsappKeys.conversations(variables.orgId) })
    },
  })
}

export function useSendWhatsAppTemplate() {
  const queryClient = useQueryClient()

  return useApiMutation<any, SendTemplatePayload>("POST", "/whatsapp/messages/template", {
    onSuccess: (_, variables) => {
      // We don't have conversationId here, so we invalidate all conversations for org
      queryClient.invalidateQueries({ queryKey: whatsappKeys.conversations(variables.orgId) })
    },
  })
}

export function useCreateWhatsAppTemplate() {
  const queryClient = useQueryClient()

  return useApiMutation<any, CreateTemplatePayload>("POST", "/whatsapp/templates", {
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: whatsappKeys.templates(variables.orgId) })
    },
  })
}

export function useStartNewConversation() {
  const queryClient = useQueryClient()

  return useApiMutation<any, NewConversationPayload>("POST", "/whatsapp/messages/template", {
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: whatsappKeys.conversations(variables.orgId) })
    },
  })
}

export function useUpdateConversationName() {
    const queryClient = useQueryClient()

    const mutation = useCustomUrlApiMutation<any>("POST", {
        onSuccess: (_, variables) => {
            const payloadData = (variables?.data ?? {}) as { orgId?: string; newName?: string }
            const conversationId = String((variables as any)?.url || "").split("/").slice(-2, -1)[0]
            const normalizedName = String(payloadData.newName || "").trim()
            if (payloadData.orgId) {
                if (conversationId && normalizedName) {
                    queryClient.setQueriesData(
                        { queryKey: ["whatsapp-conversations", payloadData.orgId] },
                        (current: { success?: boolean; conversations?: Conversation[] } | undefined) => {
                            if (!current || !Array.isArray(current.conversations)) return current
                            return {
                                ...current,
                                conversations: current.conversations.map((conversation) =>
                                    conversation.id === conversationId
                                        ? { ...conversation, customerName: normalizedName }
                                        : conversation,
                                ),
                            }
                        },
                    )
                }
                queryClient.invalidateQueries({ queryKey: ["whatsapp-conversations", payloadData.orgId] })
                queryClient.invalidateQueries({ queryKey: ["crm"] })
            }
        },
    })

    const updateConversationName = (vars: { orgId: string; conversationId: string; newName: string }) =>
        mutation.mutateAsync({
            url: `/whatsapp/conversations/${vars.conversationId}/name`,
            data: { orgId: vars.orgId, newName: vars.newName },
        })

    return { ...mutation, updateConversationName }
}

export function useClearUnreadCount() {
    const queryClient = useQueryClient()

    const mutation = useCustomUrlApiMutation<any>("POST", {
        onSuccess: (_, variables) => {
            const payloadData = (variables?.data ?? {}) as { orgId?: string }
            if (payloadData.orgId) {
                queryClient.invalidateQueries({ queryKey: whatsappKeys.conversations(payloadData.orgId) })
            }
        },
    })

    const clearUnreadCount = (vars: { orgId: string; conversationId: string }) =>
        mutation.mutateAsync({
            url: `/whatsapp/conversations/${vars.conversationId}/clear-unread`,
            data: { orgId: vars.orgId },
        })

    return { ...mutation, clearUnreadCount }
}

export function useDisconnectWhatsApp() {
    const queryClient = useQueryClient()

    const mutation = useCustomUrlApiMutation<{ success: boolean; message: string }>("DELETE", {
        onSuccess: (_, variables) => {
            const payloadData = (variables?.data ?? {}) as { orgId?: string }
            if (payloadData.orgId) {
                queryClient.invalidateQueries({ queryKey: whatsappKeys.status(payloadData.orgId) })
                queryClient.invalidateQueries({ queryKey: whatsappKeys.conversations(payloadData.orgId) })
                queryClient.invalidateQueries({ queryKey: whatsappKeys.templates(payloadData.orgId) })
            }
        },
    })

    const disconnectWhatsApp = (vars: { orgId: string }) =>
        mutation.mutateAsync({
            url: `/whatsapp/disconnect/${vars.orgId}`,
            data: { orgId: vars.orgId },
        })

    return { ...mutation, disconnectWhatsApp }
}

export function useToggleConversationAiMode() {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<any>("PATCH", {
    onSuccess: (_, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string; conversationId?: string }
      if (payloadData.orgId) {
        queryClient.invalidateQueries({ queryKey: whatsappKeys.conversations(payloadData.orgId) })
      }
      if (payloadData.conversationId && payloadData.orgId) {
        queryClient.invalidateQueries({ queryKey: whatsappKeys.messages(payloadData.orgId, payloadData.conversationId) })
        queryClient.invalidateQueries({ queryKey: whatsappKeys.aiState(payloadData.orgId, payloadData.conversationId) })
      }
    },
  })

  const toggleConversationAiMode = (vars: {
    orgId: string
    conversationId: string
    mode: ConversationAiMode
  }) =>
    mutation.mutateAsync({
      url: `/whatsapp/conversations/${vars.conversationId}/ai-mode`,
      data: {
        orgId: vars.orgId,
        conversationId: vars.conversationId,
        mode: vars.mode,
      },
    })

  return { ...mutation, toggleConversationAiMode }
}

export function useWhatsAppReady(orgId: string | undefined) {
  return useApiQuery<{ success: boolean; ready: boolean }>(
    whatsappKeys.ready(orgId || ""),
    `/whatsapp/ready/${orgId}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 30,
    },
  )
}

export function useConfigureWhatsAppAddress() {
  const mutation = useCustomUrlApiMutation<any>("POST")

  const configureWhatsAppAddress = (vars: { orgId: string; data?: Record<string, unknown> }) =>
    mutation.mutateAsync({
      url: `/whatsapp/configure-address/${vars.orgId}`,
      data: vars.data || {},
    })

  return { ...mutation, configureWhatsAppAddress }
}

export function useSendBroadcast() {
  const queryClient = useQueryClient()

  return useApiMutation<
    { success: boolean; broadcastId: string; totalSent: number; totalFailed: number; status: string },
    SendBroadcastPayload
  >("POST", "/whatsapp/broadcast", {
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: whatsappKeys.broadcasts(variables.orgId) })
      queryClient.invalidateQueries({ queryKey: whatsappKeys.conversations(variables.orgId) })
    },
  })
}

export function useGetBroadcasts(orgId: string | undefined) {
  return useApiQuery<{ success: boolean; broadcasts: Broadcast[] }>(
    whatsappKeys.broadcasts(orgId || ""),
    `/whatsapp/broadcast/${orgId}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 30,
    },
  )
}
