"use client"

import type React from "react"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  useMessengerMessages,
  useSendMessengerMessage,
  type MessengerConversation,
  type MetaChannel,
} from "@/hooks/use-messenger"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Send, Loader2, User, AlertCircle, X, Clock, UserPlus } from "lucide-react"
import { formatMessageTime, formatMessageTimeFull } from "@/utils/format-message-time"
import { cn } from "@/lib/utils"
import { AiReplyTag, InboxAiButton, InboxSuggestions, useInboxAi } from "@/components/inbox/InboxAi"
import { toChatItems } from "@/components/inbox/inboxUtils"
import AssignOperatorModal from "@/components/assign-operator-modal"

interface Props {
  orgId: string
  channel: MetaChannel
  conversation: MessengerConversation
  onClose?: () => void
}

interface PendingMessage {
  tempId: string
  body: string
  timestamp: string
  failed?: boolean
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000

export function MessengerChatView({ orgId, channel, conversation, onClose }: Props): React.ReactElement {
  const { data, isLoading } = useMessengerMessages(channel, conversation.id, orgId)
  const sendMessage = useSendMessengerMessage(channel)
  const [inputText, setInputText] = useState("")
  const [sendError, setSendError] = useState<string | null>(null)
  const [pendingMessages, setPendingMessages] = useState<PendingMessage[]>([])
  const [assignModalOpen, setAssignModalOpen] = useState(false)
  const [assignedOperatorId, setAssignedOperatorId] = useState<string | null>(conversation.assignedOperatorId || null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    setAssignedOperatorId(conversation.assignedOperatorId || null)
  }, [conversation.id, conversation.assignedOperatorId])

  const messages = useMemo(() => {
    const items = data || []
    return [...items].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
  }, [data])

  useEffect(() => {
    if (!pendingMessages.length || !messages.length) return
    const recentOutbound = messages.filter((m) => m.direction === "outbound")
    setPendingMessages((prev) => prev.filter((p) => !recentOutbound.some((m) => m.body === p.body)))
  }, [messages])

  const withinWindow = Boolean(
    conversation.lastCustomerMessageAt &&
      Date.now() - new Date(conversation.lastCustomerMessageAt).getTime() < TWENTY_FOUR_HOURS_MS,
  )

  useEffect(() => {
    if (scrollRef.current) {
      const scrollContainer = scrollRef.current.querySelector("[data-radix-scroll-area-viewport]")
      if (scrollContainer) scrollContainer.scrollTop = scrollContainer.scrollHeight
    }
  }, [messages, pendingMessages])

  const doSend = async () => {
    const text = inputText.trim()
    if (!text || sendMessage.isPending || !withinWindow) return
    const tempId = `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`
    setPendingMessages((prev) => [...prev, { tempId, body: text, timestamp: new Date().toISOString() }])
    setInputText("")
    setSendError(null)
    try {
      await sendMessage.mutateAsync({ orgId, conversationId: conversation.id, text })
      setPendingMessages((prev) => prev.filter((p) => p.tempId !== tempId))
    } catch (error: unknown) {
      const err = error as { message?: string }
      setSendError(err.message || "Failed to send message")
      setPendingMessages((prev) => prev.map((p) => (p.tempId === tempId ? { ...p, failed: true } : p)))
    }
  }

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    await doSend()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      void doSend()
    }
  }

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }, [inputText])

  const displayName = conversation.customerName || "Unknown"

  // The one ✨ AI button (Suggested replies; auto-reply too once the server supports this channel) and its chips.
  // Messages still sending count as ours, so the chips go away as soon as a reply is sent.
  const aiItems = useMemo(
    () =>
      toChatItems([...messages, ...pendingMessages.map((p) => ({ id: p.tempId, body: p.body, direction: "outbound" }))], {
        id: (m) => m?.id,
        text: (m) => m?.body,
        mine: (m) => m?.direction === "outbound",
      }),
    [messages, pendingMessages],
  )
  const ai = useInboxAi({ orgId: orgId || null, accountId: orgId, channel: (channel === "instagram" ? "instagram" : "messenger"), conversationKey: conversation?.id ? String(conversation.id) : null, items: aiItems })
  const pickSuggestion = (text: string) => {
    setInputText(text)
    setTimeout(() => textareaRef.current?.focus(), 0)
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#eef4ef] dark:bg-zinc-950 lg:rounded-2xl lg:border lg:border-[#d8e3db] dark:lg:border-zinc-800">
      <div className="z-10 flex flex-wrap items-center justify-between gap-y-2 border-b border-[#d8e3db] bg-white/95 p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-3 flex-1 min-w-[10rem]">
          <Avatar className="h-10 w-10 border border-border">
            <AvatarImage src={conversation.customerProfilePicUrl || undefined} />
            <AvatarFallback className="bg-primary/10 text-primary">
              <User className="h-5 w-5" />
            </AvatarFallback>
          </Avatar>
          <h3 className="font-semibold text-sm leading-tight truncate">{displayName}</h3>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <InboxAiButton ai={ai} />
          <Button
            size="sm"
            className={`h-8 gap-1.5 ${assignedOperatorId ? "bg-rose-600 text-white hover:bg-rose-700" : "bg-[#18C73E] text-[#00401C] hover:bg-[#095a41]"}`}
            onClick={() => setAssignModalOpen(true)}
          >
            <UserPlus className="h-3.5 w-3.5" />
            {assignedOperatorId ? "Unassign" : "Assign"}
          </Button>
          {onClose ? (
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 rounded-full" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1 p-3 sm:p-4" ref={scrollRef}>
        <div className="mx-auto max-w-4xl space-y-4 py-3 sm:py-4">
          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : messages.length === 0 && pendingMessages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center text-muted-foreground">
              <div className="bg-white/50 dark:bg-zinc-800/50 p-4 rounded-full mb-4">
                <Send className="h-8 w-8 opacity-20" />
              </div>
              <p>No messages yet.</p>
            </div>
          ) : (
            <>
              {messages.map((msg) => (
                <div key={msg.id} className={cn("flex w-full mb-2", msg.direction === "outbound" ? "justify-end" : "justify-start")}>
                  <div
                    className={cn(
                      "max-w-[88%] sm:max-w-[70%] px-3 py-2 rounded-2xl shadow-sm text-sm border",
                      msg.direction === "outbound"
                        ? "bg-[#dbe8fb] border-[#c2d9f5] dark:bg-blue-900/40 dark:border-blue-800/60 text-foreground rounded-tr-md"
                        : "bg-white border-[#dce6de] dark:bg-zinc-800 dark:border-zinc-700 text-foreground rounded-tl-md",
                    )}
                  >
                    {msg.mediaUrls?.length > 0 && (
                      <img src={msg.mediaUrls[0]} alt="" className="mb-1 max-h-64 rounded-lg object-contain" />
                    )}
                    <AiReplyTag msg={msg} />
                    <p className="whitespace-pre-wrap">{msg.body}</p>
                    <div className="mt-1 flex items-center justify-end gap-1">
                      <span className="text-[10px] text-muted-foreground/70" title={formatMessageTimeFull(msg.timestamp)}>
                        {formatMessageTime(msg.timestamp)}
                      </span>
                      {msg.direction === "outbound" && (
                        <span className="text-[10px] leading-none">
                          {msg.status === "delivered" && <span className="text-muted-foreground">✓✓</span>}
                          {msg.status === "sent" && <span className="text-muted-foreground">✓</span>}
                          {msg.status === "failed" && <AlertCircle className="h-3 w-3 text-destructive" />}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {pendingMessages.map((p) => (
                <div key={p.tempId} className="flex w-full mb-2 justify-end">
                  <div
                    className={cn(
                      "max-w-[88%] sm:max-w-[70%] px-3 py-2 rounded-2xl shadow-sm text-sm border rounded-tr-md",
                      p.failed
                        ? "bg-red-50 border-red-200 dark:bg-red-950/40 dark:border-red-900"
                        : "bg-[#dbe8fb] border-[#c2d9f5] dark:bg-blue-900/40 dark:border-blue-800/60 text-foreground opacity-70",
                    )}
                  >
                    <p className="whitespace-pre-wrap">{p.body}</p>
                    <div className="mt-1 flex items-center justify-end gap-1">
                      <span className="text-[10px] text-muted-foreground/70">{formatMessageTime(p.timestamp)}</span>
                      <span className="text-[10px] leading-none">
                        {p.failed ? <AlertCircle className="h-3 w-3 text-destructive" /> : <Clock className="h-3 w-3 animate-pulse text-muted-foreground" />}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </ScrollArea>

      <div className="bg-white/95 dark:bg-zinc-900 border-t border-[#d8e3db] dark:border-zinc-800 z-10">
        <div className="mx-auto max-w-4xl px-2 pt-2 pb-2 sm:px-4">
          {sendError && (
            <div className="mb-2 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-sm text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="flex-1">{sendError}</span>
              <button type="button" onClick={() => setSendError(null)} className="shrink-0 text-red-400 hover:text-red-600">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {!withinWindow && (
            <div className="mb-2 p-2 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              Outside the 24-hour window — {channel === "facebook" ? "Messenger" : "Instagram"} only allows
              replies within 24 hours of the customer&apos;s last message.
            </div>
          )}
          <InboxSuggestions ai={ai} onPick={pickSuggestion} />
          <form onSubmit={handleSend} className="relative flex w-full min-w-0 items-end gap-2">
            <Textarea
              ref={textareaRef}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={withinWindow ? "Type a message... (Shift+Enter for a new line)" : "Outside 24-hour window"}
              rows={1}
              className="flex-1 min-h-[40px] max-h-40 resize-none rounded-xl border border-[#d3dfd6] bg-muted/40 px-3 py-2 text-sm"
              disabled={sendMessage.isPending || !withinWindow}
            />
            <Button type="submit" size="icon" disabled={!inputText.trim() || sendMessage.isPending || !withinWindow} className="rounded-full shrink-0 h-9 w-9 bg-primary hover:bg-primary/90">
              {sendMessage.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" color="gray" />}
            </Button>
          </form>
        </div>
      </div>

      <AssignOperatorModal
        open={assignModalOpen}
        setOpen={setAssignModalOpen}
        orgId={orgId}
        channel={channel}
        conversationId={conversation.id}
        assignedOperatorId={assignedOperatorId}
        conversationLabel={displayName}
        onAssignmentChange={setAssignedOperatorId}
      />
    </div>
  )
}
