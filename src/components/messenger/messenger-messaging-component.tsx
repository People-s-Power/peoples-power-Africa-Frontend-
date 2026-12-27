"use client"
import React, { useEffect, useMemo, useState } from "react"
import { useRecoilValue } from "recoil"
import { UserAtom } from "@/atoms/UserAtom"
import { MessengerConversationList } from "./messenger-conversation-list"
import { MessengerChatView } from "./messenger-chat-view"
import MessengerConnectCard from "./messenger-connect-card"
import { MessageSquare } from "lucide-react"
import type { MessengerConversation, MetaChannel } from "@/hooks/use-messenger"
import { useMessengerStatus, useMessengerConversations } from "@/hooks/use-messenger"
import { useMessagingOAuthReturn } from "@/hooks/use-messaging-connect"
import { MessagingTabs } from "../messagingTab"
import { MessagingLoadingSkeleton } from "../messaging-loading-skeleton"
import { MessagingDisconnectButton } from "../messaging-disconnect-button"
import { MessengerSyncButton } from "./messenger-sync-button"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/router"

interface Props {
  orgId?: string
  channel: MetaChannel
  showTabs?: boolean
}

export default function MessengerMessageComponent({ orgId, channel, showTabs = true }: Props): JSX.Element {
  const user = useRecoilValue(UserAtom)
  const router = useRouter()
  const { query } = router
  const queryClient = useQueryClient()
  const [selectedConversation, setSelectedConversation] = useState<MessengerConversation | null>(null)
  const { data: status, isLoading: statusLoading } = useMessengerStatus(channel, orgId)
  const { data: conversations } = useMessengerConversations(channel, orgId || "")
  const isConnected = useMemo(() => status?.status === "connected", [status?.status])

  useMessagingOAuthReturn(channel, orgId, () => {
    queryClient.invalidateQueries({ queryKey: [`${channel}-status`, orgId] })
  })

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

  const channelLabel = channel === "facebook" ? "Facebook Messenger" : "Instagram DM"

  if (!user?.id || !orgId) {
    return (
      <div className={`flex items-center justify-center ${showTabs ? "h-[calc(100vh-64px)]" : "h-full min-h-0"}`}>
        <p className="text-muted-foreground">Please select an organization to access {channelLabel}.</p>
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
              <MessageSquare className="h-12 w-12 mx-auto text-muted-foreground opacity-30 mb-2" />
              <h2 className="text-xl font-bold mb-2">Connect {channelLabel}</h2>
              <p className="text-muted-foreground text-sm">This organization hasn't enabled {channelLabel} yet.</p>
            </div>
            <MessengerConnectCard orgId={orgId} channel={channel} />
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
          {channelLabel}{status?.pageName ? ` · ${status.pageName}` : ""}
        </span>
        <div className="flex items-center gap-1">
          <MessengerSyncButton orgId={orgId} channel={channel} />
          <MessagingDisconnectButton orgId={orgId} platform={channel} label={channelLabel} statusQueryKey={[`${channel}-status`, orgId]} />
        </div>
      </div>
      <div className={`flex w-full flex-col overflow-hidden bg-background ${showTabs ? "h-[calc(100vh-165px)]" : "h-full min-h-0"}`}>
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <div className={`h-full shrink-0 overflow-hidden border-r lg:block lg:w-[380px] ${selectedConversation ? "hidden" : "block w-full lg:w-[380px]"}`}>
            <MessengerConversationList orgId={orgId} channel={channel} selectedConversationId={selectedConversation?.id} onSelectConversation={setSelectedConversation} />
          </div>

          <div className={`relative flex-1 min-w-0 h-full min-h-0 overflow-hidden ${!selectedConversation ? "hidden lg:block" : "block"}`}>
            <div className="h-full min-h-0">
              <div className="flex h-full min-h-0 flex-col items-center justify-center p-8 text-center">
                <div className="mb-6 rounded-full bg-primary/5 p-8 dark:bg-zinc-800">
                  <MessageSquare className="h-16 w-16 text-primary opacity-20" />
                </div>
                <h2 className="mb-2 text-2xl font-bold">Your {channelLabel} Messages</h2>
                <p className="mx-auto max-w-md text-muted-foreground">Select a conversation to view messages and reply.</p>
              </div>
              {selectedConversation ? (
                <div className="absolute inset-0 z-20 flex min-h-0 flex-col overflow-hidden bg-white lg:inset-3 lg:rounded-2xl lg:border lg:border-[#d8e3db] lg:bg-white/70 lg:shadow-2xl lg:backdrop-blur-sm">
                  <MessengerChatView orgId={orgId} channel={channel} conversation={selectedConversation} onClose={() => setSelectedConversation(null)} />
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
