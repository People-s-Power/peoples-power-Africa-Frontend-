import { useEffect, useRef, useCallback } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { io, Socket } from "socket.io-client"
import { whatsappKeys } from "./use-whatsapp"
import type { Message } from "@/types/whatsapp"
import cookie from "js-cookie"
import { SERVER_URL, TOKEN_NAME } from "@/utils/constants"

interface NewMessagePayload {
  userId: string
  orgId?: string
  conversationId?: string
  message: Message
}
const hasValidToken = (value?: string) => Boolean(value && value !== "undefined" && value !== "null")

export function useWhatsAppSocket(userId: string | undefined, orgId: string | undefined, enabled: boolean = true) {
  const socketRef = useRef<Socket | null>(null)
  const queryClient = useQueryClient()
  const normalizedUserId = (userId ?? "").trim()

  const handleNewMessage = useCallback(
    (payload: NewMessagePayload) => {
      const conversationId = payload?.conversationId ?? payload?.message?.conversationId
      const payloadOrgId = String(payload?.orgId ?? orgId ?? "")

      if (conversationId && payload?.message && payloadOrgId) {
        queryClient.setQueryData<{ success: boolean; messages: Message[] }>(
          whatsappKeys.messages(payloadOrgId, conversationId),
          (existing) => {
            if (!existing) {
              return { success: true, messages: [payload.message] }
            }

            const alreadyExists = existing.messages.some(
              (msg) =>
                msg.id === payload.message.id ||
                (msg.twilioMessageSid && msg.twilioMessageSid === payload.message.twilioMessageSid),
            )
            if (alreadyExists) return existing

            const messages = [...existing.messages, payload.message].sort(
              (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
            )

            return { ...existing, messages }
          },
        )
      }

      if (conversationId) {
        queryClient.invalidateQueries({
          queryKey: payloadOrgId ? whatsappKeys.messages(payloadOrgId, conversationId) : ["whatsapp-messages"],
          refetchType: "active",
        })
      }

      queryClient.invalidateQueries({
        queryKey: ["whatsapp-messages"],
        exact: false,
        refetchType: "active",
      })

      if (payloadOrgId) {
        queryClient.invalidateQueries({
          queryKey: whatsappKeys.conversations(payloadOrgId),
          refetchType: "active",
        })
      }

      queryClient.invalidateQueries({
        queryKey: ["whatsapp-conversations"],
        exact: false,
        refetchType: "active",
      })
    },
    [queryClient, orgId],
  )

  useEffect(() => {
    const token = cookie.get(TOKEN_NAME)
    if (!enabled || !normalizedUserId || !hasValidToken(token)) {
      if (socketRef.current) {
        socketRef.current.disconnect()
        socketRef.current = null
      }
      return
    }

    if (socketRef.current?.connected) {
      return
    }

    console.log("Connecting to WhatsApp WebSocket...")
    const authorization = `Bearer ${token}`

    const socket = io(`${SERVER_URL}/whatsapp`, {
      query: { userId: normalizedUserId, orgId: orgId ?? "" },
      auth: { userId: normalizedUserId, orgId: orgId ?? "", token, Authorization: authorization },
      extraHeaders: { Authorization: authorization },
      transportOptions: {
        polling: {
          extraHeaders: { Authorization: authorization },
        },
      },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      forceNew: true,
    })

    socketRef.current = socket

    socket.on("connect", () => {
      console.log(" WhatsApp WebSocket connected")
    })

    socket.on("disconnect", (reason) => {
      console.log(" WhatsApp WebSocket disconnected:", reason)
    })

    socket.on("connect_error", (error) => {
      console.error(" WhatsApp WebSocket connection error:", error)
    })

    const messageEvents = ["new_whatsapp_message", "whatsapp:new_message", "whatsapp_message"]
    for (const eventName of messageEvents) {
      socket.on(eventName, handleNewMessage)
    }

    return () => {
      console.log(" Disconnecting WhatsApp WebSocket...")
      for (const eventName of messageEvents) {
        socket.off(eventName, handleNewMessage)
      }
      socket.disconnect()
      socketRef.current = null
    }
  }, [normalizedUserId, enabled, handleNewMessage])

  return {
    socket: socketRef.current,
    isConnected: socketRef.current?.connected ?? false,
  }
}
