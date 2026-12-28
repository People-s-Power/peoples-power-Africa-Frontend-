"use client"
import React, { useEffect, useMemo, useRef, useState } from "react"
import { ComposerInputWithTemplates } from "@/components/omnichannel/ComposerInputWithTemplates"
import { SendHorizontal, X, Check, CheckCheck, AlertCircle, Loader2 } from "lucide-react"
import { AiReplyTag, InboxAiButton, InboxSuggestions, useInboxAi } from "@/components/inbox/InboxAi"
import { toChatItems } from "@/components/inbox/inboxUtils"
import { Skeleton } from "@/components/ui/skeleton"
import { useSmsMessages, useSendSms } from "@/hooks/use-phone"
import type { SmsConversation, PhoneNumber, SmsMessage } from "@/types/phone"
import dayjs from "dayjs"
import { toast } from "sonner"
import { resolveId } from "@/lib/resolve-id"

interface SmsChatViewProps {
  orgId: string
  conversation: SmsConversation
  selectedNumber: PhoneNumber
  onClose: () => void
}

function MessageStatusIcon({ status }: { status: SmsMessage["status"] }) {
  if (status === "delivered" || status === "read")
    return <CheckCheck className="h-3 w-3 text-emerald-500" />
  if (status === "sent") return <Check className="h-3 w-3 text-[#8faa97]" />
  if (status === "failed" || status === "undelivered")
    return <AlertCircle className="h-3 w-3 text-red-400" />
  return null
}

export function SmsChatView({
  orgId,
  conversation,
  selectedNumber,
  onClose,
}: SmsChatViewProps): JSX.Element {
  const [body, setBody] = useState("")
  const [isSending, setIsSending] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  // Resolve conversation ID defensively
  const conversationId = resolveId(conversation)

  const { data, isLoading } = useSmsMessages(conversationId || undefined, orgId)
  const { mutateAsync: sendSms } = useSendSms()

  const messages = data?.messages ?? []
  const displayName = conversation.contactName || conversation.contactPhone

  // The one ✨ AI button (SMS auto-reply for this organisation + Suggested replies) and its chips.
  const aiItems = useMemo(
    () => toChatItems(messages, { id: (m) => resolveId(m) || m?.twilioSid, text: (m) => m?.body, mine: (m) => m?.direction === "outbound" }),
    [messages],
  )
  const ai = useInboxAi({ orgId: orgId || null, accountId: orgId, channel: "sms", conversationKey: conversationId ? String(conversationId) : null, items: aiItems })

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages.length])

  // ── Debug: log the resolved ID so you can confirm it in the console
  useEffect(() => {
    if (!conversationId) {
      console.warn("[SmsChatView] conversation has no resolvable id:", conversation)
    }
  }, [conversationId, conversation])

  const handleSend = async () => {
    const trimmed = body.trim()
    if (!trimmed || isSending || !conversationId) return

    setIsSending(true)
    try {
      await sendSms({
        orgId,
        phoneNumberId: selectedNumber._id,
        to: conversation.contactPhone,
        body: trimmed,
        conversationId,  // used client-side for cache invalidation only
      })
      setBody("")
    } catch (err: any) {
      toast.error(err?.message || "Failed to send message")
    } finally {
      setIsSending(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  if (!conversationId) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <div>
          <p className="text-sm font-medium text-red-500">Invalid conversation</p>
          <p className="mt-1 text-xs text-[#5f7267]">
            Could not resolve conversation ID. Please go back and try again.
          </p>
          <button
            onClick={onClose}
            className="mt-3 text-xs text-[#00401C] underline"
          >
            Go back
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-[#e5eee8] bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e0ede4] text-sm font-semibold text-[#00401C]">
            {displayName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-[#00401C]">
              {displayName}
            </div>
            <div className="truncate text-xs text-[#5f7267]">
              via {selectedNumber.label || selectedNumber.phoneNumber}
            </div>
          </div>
          <InboxAiButton ai={ai} />
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#d8e3db] bg-white transition hover:bg-[#f4f8f5]"
          >
            <X className="h-4 w-4 text-[#5f7267]" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-[linear-gradient(180deg,#f7faf8_0%,#f2f7f4_100%)] px-4 py-5">
        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className={`flex ${i % 2 === 0 ? "justify-end" : "justify-start"}`}
              >
                <Skeleton
                  className={`h-12 w-48 rounded-2xl ${
                    i % 2 === 0 ? "rounded-br-sm" : "rounded-bl-sm"
                  }`}
                />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full min-h-[16rem] items-center justify-center text-center">
            <div>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-[#d8e3db]">
                <span className="text-xl">{displayName.charAt(0).toUpperCase()}</span>
              </div>
              <p className="mt-4 text-sm font-semibold text-[#00401C]">
                Start the conversation
              </p>
              <p className="mt-1 text-xs text-[#5f7267]">
                Send a message to {displayName}
              </p>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const msgId = resolveId(msg)
            const isOutbound = msg.direction === "outbound"

            return (
              <div
                key={msgId || msg.twilioSid || Math.random()}
                className={`group mb-4 flex items-end ${
                  isOutbound ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`flex max-w-[78%] flex-col break-words rounded-[20px] p-3.5 text-sm shadow-sm md:max-w-[62%] ${
                    isOutbound
                      ? "rounded-br-md border border-[#d7ebc7] bg-[linear-gradient(180deg,#e7f8d8_0%,#daf1c8_100%)] text-[#00401C]"
                      : "rounded-bl-md border border-[#dde8e1] bg-white text-[#00401C]"
                  }`}
                >
                  {msg.mediaUrls?.length > 0 && (
                    <div className="mb-2 space-y-2">
                      {msg.mediaUrls.map((url, i) => (
                        <img
                          key={i}
                          src={url}
                          alt="Media"
                          className="max-h-48 w-full rounded-xl object-cover"
                        />
                      ))}
                    </div>
                  )}
                  <AiReplyTag msg={msg} />
                  {msg.body && <div className="mb-1 leading-6">{msg.body}</div>}
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#6c8074]">
                      {dayjs(msg.timestamp).isSame(dayjs(), "day")
                        ? dayjs(msg.timestamp).format("h:mm A")
                        : dayjs(msg.timestamp).format("MMM D, h:mm A")}
                    </span>
                    {isOutbound && (
                      <span className="opacity-70">
                        <MessageStatusIcon status={msg.status} />
                      </span>
                    )}
                  </div>
                  {msg.status === "failed" && msg.errorMessage && (
                    <div className="mt-1 flex items-center gap-1 text-[10px] text-red-500">
                      <AlertCircle className="h-3 w-3" />
                      {msg.errorMessage}
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}
        <div ref={bottomRef} />
      </div>

      <div className="shrink-0 border-t border-[#d8e3db] bg-white/95 px-4 py-3 backdrop-blur">
        <InboxSuggestions ai={ai} onPick={(text) => setBody(text)} />
        <div className="flex items-end gap-3">
          <div className="relative flex-1">
            <ComposerInputWithTemplates
              orgId={orgId}
              value={body}
              onChange={setBody}
              onKeyDown={handleKeyDown}
              placeholder={`Message ${displayName}`}
              className="h-12 min-h-[3rem] w-full resize-none rounded-2xl border border-[#dce8e0] bg-[#f7faf8] px-4 py-3 text-sm text-[#00401C] placeholder:text-[#8faa97] outline-none transition focus:border-[#b0cdb9] focus:bg-white"
              isTextarea
            />
          </div>
          <button
            onClick={handleSend}
            disabled={!body.trim() || isSending || !conversationId}
            className="inline-flex h-12 shrink-0 items-center gap-2 rounded-2xl bg-[#00401C] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#095a41] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <SendHorizontal color="white" className="h-4 w-4" />
            )}
            Send
          </button>
        </div>
        <p className="mt-1.5 text-[10px] text-[#8faa97]">
          Enter to send · Shift+Enter for new line
        </p>
      </div>
    </div>
  )
}
