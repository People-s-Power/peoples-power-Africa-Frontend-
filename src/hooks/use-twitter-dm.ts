import { useQueryClient } from "@tanstack/react-query"
import { useApiQuery, useApiMutation, useCustomUrlApiMutation, request } from "./backend-api-query"

export interface TwitterDmConversation {
  id: string
  orgId: string
  customerUserId: string
  customerHandle?: string
  customerName?: string
  customerProfilePicUrl?: string | null
  lastMessageText: string
  lastMessageAt: string
  unreadCount: number
  status: string
  assignedOperatorId?: string | null
  assignedOperatorName?: string | null
}

export interface TwitterDmMessage {
  id: string
  conversationId: string
  direction: "inbound" | "outbound"
  body: string
  mediaUrls: string[]
  status: string
  timestamp: string
  isAi: boolean
}

export interface TwitterDmStatus {
  status: "connected" | "disconnected"
  platformUsername?: string | null
  xchatPinRequired?: boolean
}

export const twitterDmKeys = {
  status: (orgId: string) => ["twitter-status", orgId],
  conversations: (orgId: string, status?: string) => ["twitter-conversations", orgId, status || "all"],
  messages: (orgId: string, conversationId: string) => ["twitter-messages", orgId, conversationId],
}

export function useTwitterDmStatus(orgId: string | undefined) {
  return useApiQuery<TwitterDmStatus>(twitterDmKeys.status(orgId || ""), `/twitter/status/${orgId}`, {
    enabled: !!orgId,
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: 1000 * 60,
  })
}

export function useTwitterDmConversations(orgId: string | undefined, status?: string) {
  const statusQuery = status ? `?status=${encodeURIComponent(status)}` : ""
  return useApiQuery<TwitterDmConversation[]>(
    twitterDmKeys.conversations(orgId || "", status),
    `/twitter/conversations/${orgId}${statusQuery}`,
    { enabled: !!orgId, staleTime: 1000 * 60, refetchInterval: 1000 * 5, refetchIntervalInBackground: true },
  )
}

export function useTwitterDmMessages(conversationId: string | undefined, orgId: string | undefined) {
  return useApiQuery<TwitterDmMessage[]>(
    twitterDmKeys.messages(orgId || "", conversationId || ""),
    `/twitter/conversations/${conversationId}/messages?orgId=${encodeURIComponent(orgId || "")}&limit=50&skip=0`,
    { enabled: !!conversationId && !!orgId, staleTime: 1000 * 10, refetchInterval: 1000 * 5, refetchIntervalInBackground: true },
  )
}

/**
 * One-off "sync now" call — meant for page mount / org switch, NOT for
 * attaching to the 5s conversation-list poll. The backend throttles it
 * server-side regardless, but this is still a real request to X's API on
 * every call, so callers should only fire it on deliberate events.
 */
export function syncTwitterDm(orgId: string): Promise<{ synced: boolean }> {
  return request<{ synced: boolean }>(`/twitter/sync/${orgId}`, { method: "POST" })
}

/**
 * Submits the PIN the account owner set up for encrypted messages directly
 * on X, when status.xchatPinRequired is true. orgId is passed as a query
 * param (not just in the path) so the acting-as header resolves correctly.
 */
export function submitTwitterXChatPin(orgId: string, pin: string): Promise<{ success: boolean; guessesRemaining?: number | null }> {
  return request<{ success: boolean; guessesRemaining?: number | null }>(
    `/twitter/connections/${orgId}/xchat-pin?orgId=${encodeURIComponent(orgId)}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) },
  )
}

export function useSendTwitterDmMessage() {
  const queryClient = useQueryClient()
  return useApiMutation<any, { orgId: string; conversationId: string; text: string; mediaUrls?: string[] }>(
    "POST",
    `/twitter/messages/send`,
    {
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: twitterDmKeys.messages(variables.orgId, variables.conversationId) })
        queryClient.invalidateQueries({ queryKey: twitterDmKeys.conversations(variables.orgId) })
      },
    },
  )
}

export function useClearTwitterDmUnreadCount() {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<any>("POST", {
    onSuccess: (_, variables) => {
      const payloadData = (variables?.data ?? {}) as { orgId?: string }
      if (payloadData.orgId) {
        queryClient.invalidateQueries({ queryKey: twitterDmKeys.conversations(payloadData.orgId) })
      }
    },
  })

  const clearUnreadCount = (vars: { orgId: string; conversationId: string }) =>
    mutation.mutateAsync({
      url: `/twitter/conversations/${vars.conversationId}/clear-unread?orgId=${encodeURIComponent(vars.orgId)}`,
      data: { orgId: vars.orgId },
    })

  return { ...mutation, clearUnreadCount }
}
