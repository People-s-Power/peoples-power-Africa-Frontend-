"use client"

import React, { useState } from "react"
import { useConversationAiState, useToggleConversationAiMode, useWhatsAppConversations, useWhatsAppStatus } from "@/hooks/use-whatsapp"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { CheckCircle2, XCircle, Loader2, AlertCircle, RefreshCw, Sparkles, Settings2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { WhatsAppDisconnectModal } from "./whatsapp-disconnect-modal"
import type { Conversation, ConversationAiMode } from "@/types/whatsapp"
import { toast } from "sonner"

interface WhatsAppStatusHeaderProps {
  orgId: string
}

export function WhatsAppStatusHeader({ orgId }: WhatsAppStatusHeaderProps) {
  const { data, isLoading, refetch, isFetching } = useWhatsAppStatus(orgId)
  const { data: conversationData } = useWhatsAppConversations(orgId)
  const toggleAiMode = useToggleConversationAiMode()
  const [isApplyingGlobalAi, setIsApplyingGlobalAi] = useState(false)
  const [globalAiOverride, setGlobalAiOverride] = useState<boolean | null>(null)
  const conversations = conversationData?.conversations || []
  const liveConversationCount = conversations.length
  const liveUnreadCount = conversations.reduce((total, conversation) => total + (conversation.unreadCount || 0), 0)
  const totalConversations = conversationData ? liveConversationCount : (data?.statistics?.totalConversations ?? 0)
  const unreadMessages = conversationData ? liveUnreadCount : (data?.statistics?.unreadMessages ?? 0)
  const firstConversationId = conversations[0]?.id
  const { data: firstConversationAiState } = useConversationAiState(firstConversationId, orgId)
  const status = data?.status

  const isModeAiEnabled = (mode: ConversationAiMode) => mode === "AI_ACTIVE" || mode === "AUTO"

  const getConversationAiEnabled = (conversation: Conversation) => {
    const mode = conversation.aiMode ?? conversation.metadata?.aiMode
    if (mode) return isModeAiEnabled(mode)
    return Boolean(conversation.aiModeEnabled ?? conversation.metadata?.aiModeEnabled)
  }

  const allConversationsAiEnabled =
    conversations.length > 0 ? conversations.every((conversation) => getConversationAiEnabled(conversation)) : false
  const fallbackGlobalState = firstConversationAiState?.mode ? isModeAiEnabled(firstConversationAiState.mode) : allConversationsAiEnabled
  const isGlobalAiEnabled = globalAiOverride ?? fallbackGlobalState

  const handleToggleAllConversationsAiMode = async () => {
    if (conversations.length === 0) {
      toast.error("No conversations found to update.")
      return
    }

    const nextEnabledState = !isGlobalAiEnabled
    const nextMode: ConversationAiMode = nextEnabledState ? "AI_ACTIVE" : "HUMAN_ONLY"
    setGlobalAiOverride(nextEnabledState)
    setIsApplyingGlobalAi(true)

    const results = await Promise.allSettled(
      conversations.map((conversation) =>
        toggleAiMode.toggleConversationAiMode({
          orgId,
          conversationId: conversation.id,
          mode: nextMode,
        })
      )
    )

    setIsApplyingGlobalAi(false)
    setGlobalAiOverride(null)

    const failureCount = results.filter((r) => r.status === "rejected").length
    const successCount = results.length - failureCount

    if (failureCount === 0) {
      toast.success(nextEnabledState ? "AI auto-reply enabled for all conversations." : "AI auto-reply disabled for all conversations.")
      return
    }

    if (successCount === 0) {
      toast.error("Failed to update AI mode for conversations.")
      return
    }

    toast.warning(`Updated ${successCount} conversations. ${failureCount} failed.`)
  }

  const getStatusIcon = () => {
    if (isLoading) {
      return <Loader2 className="h-4 w-4 animate-spin" />
    }

    if (!status) {
      return <AlertCircle className="h-4 w-4 text-muted-foreground" />
    }

    if (data.connected && data.status === "ONLINE") {
      return <CheckCircle2 className="h-4 w-4 text-emerald-600" />
    }

    if (data.status === "CREATING") {
      return <Loader2 className="h-4 w-4 text-blue-600 animate-spin" />
    }

    if (data.status === "OFFLINE" || !data.connected) {
      return <XCircle className="h-4 w-4 text-red-600" />
    }

    return <AlertCircle className="h-4 w-4 text-amber-600" />
  }

  const getStatusBadgeVariant = () => {
    if (!status) return "secondary"
    if (data.connected && data.status === "ONLINE") return "default"
    if (data.status === "CREATING") return "secondary"
    if (data.status === "OFFLINE" || !data.connected) return "destructive"
    return "secondary"
  }

  const getStatusText = () => {
    if (isLoading) return "Checking..."
    if (!status) return "Unknown"
    if (data.connected && data.status === "ONLINE") return "Connected"
    if (data.status === "CREATING") return "Setting up"
    if (data.status === "OFFLINE") return "Offline"
    if (data.status === "PAUSED") return "Paused"
    if (data.status === "DELETED") return "Deleted"
    return "Not connected"
  }

  return (
    <div className="flex items-center justify-between gap-3 border-b bg-card px-4 py-2">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex items-center gap-2">
          {getStatusIcon()}
          <span className="text-sm font-medium">WhatsApp</span>
        </div>
        <Badge
          variant={getStatusBadgeVariant()}
          className={cn(
            "text-xs",
            data?.connected &&
              data.status === "ONLINE" &&
              "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800",
          )}
        >
          {getStatusText()}
        </Badge>
        {(conversationData || data?.statistics) && (
          <div className="hidden items-center gap-3 text-xs text-muted-foreground md:flex">
            <span>
              <span className="font-semibold text-foreground">{totalConversations}</span> chats
            </span>
            {unreadMessages > 0 && (
              <span>
                <span className="font-semibold text-red-600">{unreadMessages}</span> unread
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={isGlobalAiEnabled ? "default" : "outline"}
          className="h-8 gap-1.5 rounded-full px-3 text-[#4b5563]"
          onClick={handleToggleAllConversationsAiMode}
          disabled={isApplyingGlobalAi || toggleAiMode.isPending}
        >
          {isApplyingGlobalAi || toggleAiMode.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {isGlobalAiEnabled ? "AI On" : "AI Off"}
        </Button>

        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 w-8 rounded-full p-0">
              <Settings2 className="h-4 w-4" />
              <span className="sr-only">WhatsApp settings</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80">
            <div className="space-y-4">
              <div>
                <h4 className="mb-2 text-sm font-semibold">Connection Status</h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Status:</span>
                    <span className="font-medium">{data?.status || "Unknown"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Connected:</span>
                    <span className="font-medium">{data?.connected ? "Yes" : "No"}</span>
                  </div>
                  {data?.statusMessage && (
                    <p className="text-xs text-muted-foreground pt-2">{data.statusMessage}</p>
                  )}
                </div>
              </div>

              <Separator />

              <div>
                <h4 className="mb-2 text-sm font-semibold">Workspace Settings</h4>
                <div className="flex items-center gap-2">
                  <WhatsAppDisconnectModal orgId={orgId} />
                </div>
              </div>

              <Separator />

              {data?.user && (
                <div>
                  <h4 className="mb-2 text-sm font-semibold">Account Details</h4>
                  <div className="space-y-2 text-sm">
                    {data.user.whatsappNumber && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Number:</span>
                        <span className="font-medium font-mono text-xs">{data.user.whatsappNumber}</span>
                      </div>
                    )}
                    {data.user.whatsappDisplayName && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Display Name:</span>
                        <span className="font-medium">{data.user.whatsappDisplayName}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(conversationData || data?.statistics) && (
                <>
                  <Separator />
                  <div>
                    <h4 className="mb-2 text-sm font-semibold">Statistics</h4>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Total Conversations:</span>
                        <span className="font-medium">{totalConversations}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Unread Messages:</span>
                        <span className="font-medium">{unreadMessages}</span>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {data?.checkedAt && (
                <>
                  <Separator />
                  <div className="text-xs text-muted-foreground">
                    Last checked: {new Date(data.checkedAt).toLocaleTimeString()}
                  </div>
                </>
              )}
            </div>
          </PopoverContent>
        </Popover>

        <Button variant="ghost" size="sm" className="h-8 w-8 rounded-full p-0" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
        </Button>
      </div>
    </div>
  )
}
