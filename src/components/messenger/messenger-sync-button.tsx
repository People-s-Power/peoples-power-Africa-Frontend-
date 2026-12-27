"use client"

import React, { useState } from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import { useSyncMessengerConversations, type MetaChannel } from "@/hooks/use-messenger"

interface Props {
  orgId: string
  channel: MetaChannel
}

/**
 * Pulls existing conversations/messages directly from Meta's Graph API,
 * independent of webhook delivery — lets an operator populate a thread
 * on demand instead of waiting for the webhook to fire.
 */
export function MessengerSyncButton({ orgId, channel }: Props) {
  const [syncing, setSyncing] = useState(false)
  const { sync } = useSyncMessengerConversations(channel)

  const handleSync = async () => {
    setSyncing(true)
    try {
      const result = await sync(orgId)
      toast.success(
        `Synced ${result.syncedConversations} conversation${result.syncedConversations === 1 ? "" : "s"}, ${result.syncedMessages} message${result.syncedMessages === 1 ? "" : "s"}`,
      )
    } catch (err: any) {
      toast.error(err?.message || "Failed to sync conversations")
    } finally {
      setSyncing(false)
    }
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-8 gap-1.5 text-xs text-muted-foreground"
      onClick={handleSync}
      disabled={syncing}
    >
      <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
      Sync
    </Button>
  )
}
