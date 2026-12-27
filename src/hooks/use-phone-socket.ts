import { useEffect, useRef } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { io, Socket } from "socket.io-client"
import Cookies from "js-cookie"
import { TOKEN_NAME, SERVER_URL } from "@/utils/constants"
import { phoneKeys } from "./use-phone"
import type { SmsMessage, Call } from "@/types/phone"

/**
 * Connects to the NestJS `phone` WebSocket namespace and handles real-time
 * events for SMS and voice calls. Mirrors the use-whatsapp-socket pattern.
 *
 * Usage:
 *   usePhoneSocket(orgId, !!orgId)
 */
export function usePhoneSocket(orgId: string | undefined, enabled: boolean) {
  const queryClient = useQueryClient()
  const socketRef = useRef<Socket | null>(null)

  useEffect(() => {
    if (!enabled || !orgId) return

    const token = Cookies.get(TOKEN_NAME)
    if (!token) return

    const socket = io(`${SERVER_URL}/phone`, {
      auth: { token },
      extraHeaders: { Authorization: `Bearer ${token}` },
      transports: ["websocket", "polling"],
      autoConnect: true,
    })

    socketRef.current = socket

    // ── SMS events

    socket.on("new_sms_message", (payload: {
      orgId: string
      conversationId: string
      messageId: string
      message: SmsMessage
    }) => {
      if (payload.orgId !== orgId) return

      // Append new message to the existing cache for this conversation
      queryClient.setQueryData(
        phoneKeys.smsMessages(orgId, payload.conversationId),
        (old: { success: boolean; messages: SmsMessage[] } | undefined) => {
          if (!old) return old
          const already = old.messages.some((m) => m.id === payload.message.id)
          if (already) return old
          return { ...old, messages: [...old.messages, payload.message] }
        },
      )

      // Bump the conversation list so the last message preview updates
      queryClient.invalidateQueries({
        queryKey: phoneKeys.smsConversations(orgId),
      })
    })

    socket.on("sms_message_status", (payload: {
      orgId: string
      conversationId: string
      messageId: string
      twilioSid: string
      status: string
      deliveredAt?: string
    }) => {
      if (payload.orgId !== orgId) return

      // Update the status of the specific message in cache
      queryClient.setQueryData(
        phoneKeys.smsMessages(orgId, payload.conversationId),
        (old: { success: boolean; messages: SmsMessage[] } | undefined) => {
          if (!old) return old
          return {
            ...old,
            messages: old.messages.map((m) =>
              m.id === payload.messageId
                ? { ...m, status: payload.status as SmsMessage["status"], deliveredAt: payload.deliveredAt ?? m.deliveredAt }
                : m,
            ),
          }
        },
      )
    })

    // ── Voice / call events

    socket.on("incoming_call", (payload: {
      orgId: string
      callSid: string
      from: string
      to: string
      phoneNumberId: string
    }) => {
      if (payload.orgId !== orgId) return
      // The Twilio Voice SDK fires its own `incoming` event on the Device —
      // this socket event is a belt-and-suspenders notification that can be
      // used to show a custom notification badge or ring sound independently.
      // Consumers of this hook can subscribe to the `incoming_call` event
      // through the socket ref exposed below.
      queryClient.invalidateQueries({ queryKey: phoneKeys.calls(orgId) })
    })

    socket.on("call_status_update", (payload: {
      orgId: string
      callId: string
      callSid: string
      status: string
      duration?: number
    }) => {
      if (payload.orgId !== orgId) return
      // Refresh call history so the UI reflects the new status in real time
      queryClient.invalidateQueries({ queryKey: phoneKeys.calls(orgId) })
    })

    // ── Number lifecycle ────────────────────────────────────────────────────

    socket.on("phone_number_purchased", (payload: {
      orgId: string
      phoneNumberId: string
      phoneNumber: string
    }) => {
      if (payload.orgId !== orgId) return
      queryClient.invalidateQueries({ queryKey: phoneKeys.numbers(orgId) })
    })

    socket.on("phone_number_renewal_due", (payload: {
      orgId: string
      phoneNumberId: string
      phoneNumber: string
      monthlyRate: number
    }) => {
      if (payload.orgId !== orgId) return
      queryClient.invalidateQueries({ queryKey: phoneKeys.numbers(orgId) })
    })

    socket.on("connect_error", (err) => {
      console.warn("[PhoneSocket] connection error:", err.message)
    })

    return () => {
      socket.disconnect()
      socketRef.current = null
    }
  }, [enabled, orgId, queryClient])

  // Expose the socket ref so consumers can listen to raw events (e.g. incoming_call ringtone)
  return { socketRef }
}