import { useQueryClient } from "@tanstack/react-query"
import { useApiQuery, useApiMutation, useCustomUrlApiMutation } from "./backend-api-query"

export interface TelegramConversation {
  id: string
  orgId: string
  customerTelegramId: string
  customerUsername?: string
  customerName?: string
  customerProfilePicUrl?: string | null
  lastMessageText: string
  lastMessageAt: string
  unreadCount: number
  status: string
  assignedOperatorId?: string | null
  assignedOperatorName?: string | null
}

export interface TelegramMessage {
  id: string
  conversationId: string
  direction: "inbound" | "outbound"
  body: string
  mediaUrls: string[]
  status: string
  timestamp: string
  isAi: boolean
}

export interface TelegramStatus {
  status: "pending" | "connected" | "disconnected" | "error"
  botUsername?: string | null
}

export const telegramKeys = {
  all: ["telegram"],
  status: (orgId: string) => ["telegram-status", orgId],
  conversations: (orgId: string, status?: string) => ["telegram-conversations", orgId, status || "all"],
  messages: (orgId: string, conversationId: string) => ["telegram-messages", orgId, conversationId],
}

export function useTelegramStatus(orgId: string | undefined) {
  return useApiQuery<TelegramStatus>(telegramKeys.status(orgId || ""), `/telegram/status/${orgId}`, {
    enabled: !!orgId,
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: 1000 * 60,
  })
}

export function useTelegramConversations(orgId: string | undefined, status?: string) {
  const statusQuery = status ? `?status=${encodeURIComponent(status)}` : ""
  return useApiQuery<TelegramConversation[]>(
    telegramKeys.conversations(orgId || "", status),
    `/telegram/conversations/${orgId}${statusQuery}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 60,
      refetchInterval: 1000 * 5,
      refetchIntervalInBackground: true,
    },
  )
}

export function useTelegramMessages(conversationId: string | undefined, orgId: string | undefined) {
  return useApiQuery<TelegramMessage[]>(
    telegramKeys.messages(orgId || "", conversationId || ""),
    `/telegram/conversations/${conversationId}/messages?orgId=${encodeURIComponent(orgId || "")}&limit=50&skip=0`,
    {
      enabled: !!conversationId && !!orgId,
      staleTime: 1000 * 10,
      refetchInterval: 1000 * 5,
      refetchIntervalInBackground: true,
    },
  )
}

export function useConnectTelegramBot() {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<{ success: boolean; status: string; botUsername: string }>("POST", {
    onSuccess: (_, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string }
      if (payloadData.orgId) {
        queryClient.invalidateQueries({ queryKey: telegramKeys.status(payloadData.orgId) })
      }
    },
  })

  const connectTelegramBot = (vars: { orgId: string; botToken: string }) =>
    mutation.mutateAsync({
      url: `/telegram/connect/${vars.orgId}`,
      data: { botToken: vars.botToken },
    })

  return { ...mutation, connectTelegramBot }
}

export function useDisconnectTelegram() {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<{ success: boolean }>("DELETE", {
    onSuccess: (_, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string }
      if (payloadData.orgId) {
        queryClient.invalidateQueries({ queryKey: telegramKeys.status(payloadData.orgId) })
        queryClient.invalidateQueries({ queryKey: telegramKeys.conversations(payloadData.orgId) })
      }
    },
  })

  const disconnectTelegram = (vars: { orgId: string }) =>
    mutation.mutateAsync({
      url: `/telegram/disconnect/${vars.orgId}`,
      data: { orgId: vars.orgId },
    })

  return { ...mutation, disconnectTelegram }
}

export function useSendTelegramMessage() {
  const queryClient = useQueryClient()

  return useApiMutation<any, { orgId: string; conversationId: string; text: string; mediaUrls?: string[] }>(
    "POST",
    "/telegram/messages/send",
    {
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: telegramKeys.messages(variables.orgId, variables.conversationId) })
        queryClient.invalidateQueries({ queryKey: telegramKeys.conversations(variables.orgId) })
      },
    },
  )
}

export function useClearTelegramUnreadCount() {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<any>("POST", {
    onSuccess: (_, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string }
      if (payloadData.orgId) {
        queryClient.invalidateQueries({ queryKey: telegramKeys.conversations(payloadData.orgId) })
      }
    },
  })

  const clearUnreadCount = (vars: { orgId: string; conversationId: string }) =>
    mutation.mutateAsync({
      url: `/telegram/conversations/${vars.conversationId}/clear-unread?orgId=${encodeURIComponent(vars.orgId)}`,
      data: { orgId: vars.orgId },
    })

  return { ...mutation, clearUnreadCount }
}
