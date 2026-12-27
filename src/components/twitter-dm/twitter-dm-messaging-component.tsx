"use client"
import React, { useEffect, useMemo, useState } from "react"
import { useRecoilValue } from "recoil"
import { UserAtom } from "@/atoms/UserAtom"
import { TwitterDmConversationList } from "./twitter-dm-conversation-list"
import { TwitterDmChatView } from "./twitter-dm-chat-view"
import TwitterDmConnectCard from "./twitter-dm-connect-card"
import { TwitterDmPinPrompt } from "./twitter-dm-pin-prompt"
import { MessageSquare, Send } from "lucide-react"
import type { TwitterDmConversation } from "@/hooks/use-twitter-dm"
import { useTwitterDmStatus, useTwitterDmConversations, syncTwitterDm, twitterDmKeys } from "@/hooks/use-twitter-dm"
import { useMessagingOAuthReturn } from "@/hooks/use-messaging-connect"
import { MessagingTabs } from "../messagingTab"
import { MessagingLoadingSkeleton } from "../messaging-loading-skeleton"
import { MessagingDisconnectButton } from "../messaging-disconnect-button"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/router"

interface Props {
  orgId?: string
  showTabs?: boolean
}

export default function TwitterDmMessageComponent({ orgId, showTabs = true }: Props): JSX.Element {
  const user = useRecoilValue(UserAtom)
  const router = useRouter()
  const { query } = router
  const queryClient = useQueryClient()
  const [selectedConversation, setSelectedConversation] = useState<TwitterDmConversation | null>(null)
  const { data: status, isLoading: statusLoading } = useTwitterDmStatus(orgId)
  const { data: conversations } = useTwitterDmConversations(orgId || "")
  const isConnected = useMemo(() => status?.status === "connected", [status?.status])

  useMessagingOAuthReturn("twitter", orgId, () => {
    queryClient.invalidateQueries({ queryKey: ["twitter-status", orgId] })
  })

  useEffect(() => {
    setSelectedConversation(null)
  }, [orgId])

  // Sync once when the page mounts / the active org switches, instead of
  // waiting for the next 2-minute background cron tick. Server-throttled, so
  // this is safe to fire on every mount (e.g. remounts from tab switching).
  useEffect(() => {
    if (!orgId || !isConnected) return
    syncTwitterDm(orgId)
      .then(() => {
        queryClient.invalidateQueries({ queryKey: twitterDmKeys.conversations(orgId) })
        // Also refetch status — a sync is exactly what discovers
        // xchatPinRequired (ensureIdentity runs during it), so without this
        // the PIN modal wouldn't appear until the status query's own 60s
        // poll caught up, or the user hit the error by trying to send.
        queryClient.invalidateQueries({ queryKey: ["twitter-status", orgId] })
      })
      .catch(() => {
        // Best-effort — the regular 5s poll and 2min cron are still there as a fallback.
      })
  }, [orgId, isConnected])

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
        <p className="text-muted-foreground">Please select an organization to access X (Twitter) DM.</p>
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
              <h2 className="text-xl font-bold mb-2">Connect X (Twitter) DM</h2>
              <p className="text-muted-foreground text-sm">This organization hasn't enabled X DM yet.</p>
            </div>
            <TwitterDmConnectCard orgId={orgId} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`flex flex-col ${showTabs ? "h-[calc(100vh-64px)]" : "h-full min-h-0"}`}>
      {showTabs ? <MessagingTabs enableExternalChannels orgIdForExternalChannels={orgId} /> : null}
      <div className="flex shrink-0 items-center justify-between border-b bg-card px-4 py-1.5">
        <span className="text-xs font-medium text-muted-foreground">
          X (Twitter) DM{status?.platformUsername ? ` · @${status.platformUsername}` : ""}
        </span>
        <MessagingDisconnectButton orgId={orgId} platform="twitter" label="X (Twitter) DM" statusQueryKey={["twitter-status", orgId]} />
      </div>
      <TwitterDmPinPrompt orgId={orgId} needsPin={Boolean(status?.xchatPinRequired)} />
      <div className={`flex w-full flex-1 min-h-0 flex-col overflow-hidden bg-background`}>
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <div className={`h-full shrink-0 overflow-hidden border-r lg:block lg:w-[380px] ${selectedConversation ? "hidden" : "block w-full lg:w-[380px]"}`}>
            <TwitterDmConversationList orgId={orgId} selectedConversationId={selectedConversation?.id} onSelectConversation={setSelectedConversation} />
          </div>

          <div className={`relative flex-1 min-w-0 h-full min-h-0 overflow-hidden ${!selectedConversation ? "hidden lg:block" : "block"}`}>
            <div className="h-full min-h-0">
              <div className="flex h-full min-h-0 flex-col items-center justify-center p-8 text-center">
                <div className="mb-6 rounded-full bg-primary/5 p-8 dark:bg-zinc-800">
                  <MessageSquare className="h-16 w-16 text-primary opacity-20" />
                </div>
                <h2 className="mb-2 text-2xl font-bold">Your X (Twitter) DMs</h2>
                <p className="mx-auto max-w-md text-muted-foreground">
                  Select a conversation to view messages and reply. X only allows DMs with accounts
                  that already follow/opt in.
                </p>
              </div>
              {selectedConversation ? (
                <div className="absolute inset-0 z-20 flex min-h-0 flex-col overflow-hidden bg-white lg:inset-3 lg:rounded-2xl lg:border lg:border-[#d8e3db] lg:bg-white/70 lg:shadow-2xl lg:backdrop-blur-sm">
                  <TwitterDmChatView orgId={orgId} conversation={selectedConversation} onClose={() => setSelectedConversation(null)} />
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
