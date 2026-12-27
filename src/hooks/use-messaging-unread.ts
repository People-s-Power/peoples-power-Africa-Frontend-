import { useEffect, useRef } from "react"
import { useQueryClient, UseQueryResult } from "@tanstack/react-query"
import { io, Socket } from "socket.io-client"
import Cookies from "js-cookie"
import { useApiQuery } from "./api"
import { TOKEN_NAME, SERVER_URL } from "@/utils/constants"
import { useCustomUrlApiMutation } from "./backend-api-query"

interface UnreadCountResponse {
  success: boolean
  totalUnread: number
  details: {
    chat: number
    whatsapp: number
    sms: number
    email: number
  }
}

export const messagingKeys = {
  unreadCount: (orgId: string) => ["messaging", "unread-count", orgId] as const,
}

export function useMessagingUnreadCount(orgId: string | null | undefined, authorId?: string | null): UseQueryResult<UnreadCountResponse, Error> {
  const queryClient = useQueryClient()
  const socketRef = useRef<Socket | null>(null)

  const query = useApiQuery<UnreadCountResponse>(
    messagingKeys.unreadCount(orgId || "") as unknown as string[],
    `/messaging/unread-count?orgId=${orgId}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 60,
      refetchInterval: 1000 * 30,
      refetchOnWindowFocus: true,
    },
  )

  // Invalidate on socket events
  useEffect(() => {
    if (!orgId) return

    const token = Cookies.get(TOKEN_NAME)
    if (!token) return

    const socket = io(`${SERVER_URL}/chat`, {
      auth: { token },
      extraHeaders: { Authorization: `Bearer ${token}` },
      transports: ["websocket", "polling"],
      autoConnect: true,
    })
    socketRef.current = socket

    const handleMessage = () => {
      queryClient.invalidateQueries({ queryKey: messagingKeys.unreadCount(orgId) })
    }

    const nativeEvents = ["receive_dm", "message_received", "message_read", "message_deleted"]
    nativeEvents.forEach((evt) => socket.on(evt, handleMessage))

    return () => {
      nativeEvents.forEach((evt) => socket.off(evt, handleMessage))
      socket.disconnect()
      socketRef.current = null
    }
  }, [orgId, queryClient])

  return query
}

export function useInvalidateMessagingUnreadCount(): (orgId: string) => void {
  const queryClient = useQueryClient()
  return (orgId: string) => {
    queryClient.invalidateQueries({ queryKey: messagingKeys.unreadCount(orgId) })
  }
}

/**
 * Mirrors useClearUnreadCount from use-whatsapp.ts.
 * Calls the REST endpoint POST /api/v5/chat/dms/:dmId/mark-read so the
 * read state is written to DB and survives page reloads — unlike the socket
 * event which is fire-and-forget.
 */
export function useMarkNativeDmRead() {
  const mutation = useCustomUrlApiMutation<any>("POST")

  const markDmRead = (dmId: string) =>
    mutation.mutateAsync({
      url: `/chat/dms/${dmId}/mark-read`,
      data: {},
    }).catch(() => {
      // Fire-and-forget — optimistic update already applied in UI
    })

  return { ...mutation, markDmRead }
}
