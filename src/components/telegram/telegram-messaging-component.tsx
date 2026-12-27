"use client"
import React, { useEffect, useMemo, useState } from "react"
import { useRecoilValue } from "recoil"
import { UserAtom } from "@/atoms/UserAtom"
import { TelegramConversationList } from "./telegram-conversation-list"
import { TelegramChatView } from "./telegram-chat-view"
import TelegramBotConnect from "./telegram-bot-connect"
import { LogOut, MessageSquare, Send } from "lucide-react"
import type { TelegramConversation } from "@/hooks/use-telegram"
import { MessagingTabs } from "../messagingTab"
import { MessagingLoadingSkeleton } from "../messaging-loading-skeleton"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useTelegramStatus, useTelegramConversations, useDisconnectTelegram } from "@/hooks/use-telegram"
import { useRouter } from "next/router"

interface TelegramMessageComponentProps {
  orgId?: string
  showTabs?: boolean
}

export default function TelegramMessageComponent({ orgId, showTabs = true }: TelegramMessageComponentProps): JSX.Element {
  const user = useRecoilValue(UserAtom)
  const router = useRouter()
  const { query } = router
  const [selectedConversation, setSelectedConversation] = useState<TelegramConversation | null>(null)
  const [disconnectOpen, setDisconnectOpen] = useState(false)
  const { data: status, isLoading: statusLoading } = useTelegramStatus(orgId)
  const { data: conversations } = useTelegramConversations(orgId || "")
  const isConnected = useMemo(() => status?.status === "connected", [status?.status])
  const disconnectMutation = useDisconnectTelegram()

  const handleDisconnect = async () => {
    if (!orgId) return
    try {
      await disconnectMutation.disconnectTelegram({ orgId })
    } finally {
      setDisconnectOpen(false)
    }
  }

  useEffect(() => {
    setSelectedConversation(null)
  }, [orgId])

  useEffect(() => {
    if (query.chat && conversations && !selectedConversation) {
      const chatId = String(query.chat)
      const found = conversations.find((c) => c.id === chatId)
      if (found) setSelectedConversation(found)
    }
  }, [query.chat, conversations, selectedConversation])

  useEffect(() => {
    if (!selectedConversation?.id || !conversations) return
    const latest = conversations.find((c) => c.id === selectedConversation.id)
    if (!latest) {
      setSelectedConversation(null)
      return
    }
    if (
      latest.lastMessageText !== selectedConversation.lastMessageText ||
      latest.lastMessageAt !== selectedConversation.lastMessageAt ||
      latest.unreadCount !== selectedConversation.unreadCount
    ) {
      setSelectedConversation(latest)
    }
  }, [conversations, selectedConversation])

  if (!user?.id || !orgId) {
    return (
      <div className={`flex items-center justify-center ${showTabs ? "h-[calc(100vh-64px)]" : "h-full min-h-0"}`}>
        <p className="text-muted-foreground">Please select an organization to access Telegram.</p>
      </div>
    )
  }

  if (statusLoading) {
    return (
      <div>
        {showTabs ? <MessagingTabs enableExternalChannels orgIdForExternalChannels={orgId} /> : null}
        <MessagingLoadingSkeleton showTabs={showTabs} />
      </div>
    )
  }

  if (!isConnected) {
    return (
      <div>
        {showTabs ? <MessagingTabs enableExternalChannels orgIdForExternalChannels={orgId} /> : null}
        <div className={`flex items-start justify-center overflow-y-auto p-6 ${showTabs ? "h-[calc(100vh-165px)]" : "h-full min-h-0"}`}>
          <div className="max-w-md w-full my-auto">
            <div className="text-center mb-4">
              <Send className="h-12 w-12 mx-auto text-muted-foreground opacity-30 mb-2" />
              <h2 className="text-xl font-bold mb-2">Connect Telegram to continue</h2>
              <p className="text-muted-foreground text-sm">This organization does not have an active Telegram bot yet.</p>
            </div>
            <TelegramBotConnect orgId={orgId} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={showTabs ? "" : "h-full min-h-0"}>
      {showTabs ? <MessagingTabs enableExternalChannels orgIdForExternalChannels={orgId} /> : null}
      <div className="flex items-center justify-between border-b bg-card px-4 py-1.5">
        <span className="text-xs font-medium text-muted-foreground">
          Telegram{status?.botUsername ? ` · @${status.botUsername}` : ""}
        </span>
        <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-destructive" onClick={() => setDisconnectOpen(true)}>
          <LogOut className="h-3.5 w-3.5" />
          Disconnect
        </Button>
        <ConfirmDialog
          isOpen={disconnectOpen}
          onOpenChange={setDisconnectOpen}
          onConfirm={handleDisconnect}
          title="Disconnect Telegram bot?"
          description="This stops the bot from sending and receiving messages through People Power for this organization. Existing conversation history is kept."
          confirmText="Disconnect"
          variant="destructive"
          status={disconnectMutation.isPending ? "loading" : "idle"}
        />
      </div>
      <div className={`flex w-full flex-col overflow-hidden bg-background ${showTabs ? "h-[calc(100vh-165px)]" : "h-full min-h-0"}`}>
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <div
            className={`h-full shrink-0 overflow-hidden border-r lg:block lg:w-[380px] ${selectedConversation ? "hidden" : "block w-full lg:w-[380px]"}`}
          >
            <TelegramConversationList
              orgId={orgId}
              selectedConversationId={selectedConversation?.id}
              onSelectConversation={setSelectedConversation}
            />
          </div>

          <div
            className={`relative flex-1 min-w-0 h-full min-h-0 overflow-hidden ${!selectedConversation ? "hidden lg:block" : "block"}`}
          >
            <div className="h-full min-h-0">
              <div className="flex h-full min-h-0 flex-col items-center justify-center p-8 text-center">
                <div className="mb-6 rounded-full bg-primary/5 p-8 dark:bg-zinc-800">
                  <MessageSquare className="h-16 w-16 text-primary opacity-20" />
                </div>
                <h2 className="mb-2 text-2xl font-bold">Your Telegram Messages</h2>
                <p className="mx-auto max-w-md text-muted-foreground">
                  Select a conversation to view messages and reply. Telegram bots can only reply to
                  customers who have messaged first.
                </p>
              </div>
              {selectedConversation ? (
                <div className="absolute inset-0 z-20 flex min-h-0 flex-col overflow-hidden bg-white lg:inset-3 lg:rounded-2xl lg:border lg:border-[#d8e3db] lg:bg-white/70 lg:shadow-2xl lg:backdrop-blur-sm">
                  <TelegramChatView orgId={orgId} conversation={selectedConversation} onClose={() => setSelectedConversation(null)} />
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
