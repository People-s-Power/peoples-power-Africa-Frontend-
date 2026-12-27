import { useQueryClient } from "@tanstack/react-query"
import { useApiQuery, useApiMutation, useCustomUrlApiMutation } from "./backend-api-query"

export type MetaChannel = "facebook" | "instagram"

export interface MessengerConversation {
  id: string
  orgId: string
  channel: MetaChannel
  customerPsid: string
  customerName?: string
  customerProfilePicUrl?: string | null
  lastMessageText: string
  lastMessageAt: string
  lastCustomerMessageAt?: string | null
  unreadCount: number
  status: string
  assignedOperatorId?: string | null
  assignedOperatorName?: string | null
}

export interface MessengerMessage {
  id: string
  conversationId: string
  channel: MetaChannel
  direction: "inbound" | "outbound"
  body: string
  mediaUrls: string[]
  status: string
  timestamp: string
  isAi: boolean
}

export interface MessengerStatus {
  status: "connected" | "disconnected"
  pageName?: string | null
}

export const messengerKeys = {
  status: (channel: MetaChannel, orgId: string) => [`${channel}-status`, orgId],
  conversations: (channel: MetaChannel, orgId: string, status?: string) => [
    `${channel}-conversations`,
    orgId,
    status || "all",
  ],
  messages: (channel: MetaChannel, orgId: string, conversationId: string) => [
    `${channel}-messages`,
    orgId,
    conversationId,
  ],
}

export function useMessengerStatus(channel: MetaChannel, orgId: string | undefined) {
  return useApiQuery<MessengerStatus>(
    messengerKeys.status(channel, orgId || ""),
    `/meta/${channel}/status/${orgId}`,
    { enabled: !!orgId, staleTime: 0, refetchOnMount: "always", refetchInterval: 1000 * 60 },
  )
}

export function useMessengerConversations(channel: MetaChannel, orgId: string | undefined, status?: string) {
  const statusQuery = status ? `?status=${encodeURIComponent(status)}` : ""
  return useApiQuery<MessengerConversation[]>(
    messengerKeys.conversations(channel, orgId || "", status),
    `/meta/${channel}/conversations/${orgId}${statusQuery}`,
    { enabled: !!orgId, staleTime: 1000 * 60, refetchInterval: 1000 * 5, refetchIntervalInBackground: true },
  )
}

export function useMessengerMessages(channel: MetaChannel, conversationId: string | undefined, orgId: string | undefined) {
  return useApiQuery<MessengerMessage[]>(
    messengerKeys.messages(channel, orgId || "", conversationId || ""),
    `/meta/${channel}/conversations/${conversationId}/messages?orgId=${encodeURIComponent(orgId || "")}&limit=50&skip=0`,
    { enabled: !!conversationId && !!orgId, staleTime: 1000 * 10, refetchInterval: 1000 * 5, refetchIntervalInBackground: true },
  )
}

export function useSendMessengerMessage(channel: MetaChannel) {
  const queryClient = useQueryClient()
  return useApiMutation<any, { orgId: string; conversationId: string; text: string; mediaUrls?: string[] }>(
    "POST",
    `/meta/${channel}/messages/send`,
    {
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: messengerKeys.messages(channel, variables.orgId, variables.conversationId) })
        queryClient.invalidateQueries({ queryKey: messengerKeys.conversations(channel, variables.orgId) })
      },
    },
  )
}

/** Pulls existing conversations/messages straight from Meta's Graph API, independent of webhook delivery. */
export function useSyncMessengerConversations(channel: MetaChannel) {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<{ syncedConversations: number; syncedMessages: number }>("POST", {
    onSuccess: (_, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string }
      if (payloadData.orgId) {
        queryClient.invalidateQueries({ queryKey: messengerKeys.conversations(channel, payloadData.orgId) })
      }
    },
  })

  const sync = (orgId: string) =>
    mutation.mutateAsync({
      url: `/meta/${channel}/conversations/${orgId}/sync`,
      data: { orgId },
    })

  return { ...mutation, sync }
}

/** Wires up webhook delivery for a connection that already has messaging scope granted (or tears it down). */
export function useSetMessagingActive() {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<{ success: boolean }>("PATCH", {
    onSuccess: (_, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string; channel?: MetaChannel }
      if (payloadData.orgId && payloadData.channel) {
        queryClient.invalidateQueries({ queryKey: messengerKeys.status(payloadData.channel, payloadData.orgId) })
      }
    },
  })

  const setMessagingActive = (vars: { connectionId: string; orgId: string; channel: MetaChannel; enable: boolean }) =>
    mutation.mutateAsync({
      url: `/social/connections/${vars.connectionId}/messaging`,
      data: { orgId: vars.orgId, enable: vars.enable, channel: vars.channel },
    })

  return { ...mutation, setMessagingActive }
}
