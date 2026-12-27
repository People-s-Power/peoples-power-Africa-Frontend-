"use client"

import React, { useState } from "react"
import { LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { toast } from "sonner"
import { useQueryClient } from "@tanstack/react-query"
import { useDisableMessaging, useMessagingConnectionId, type MessagingPlatform } from "@/hooks/use-messaging-connect"

interface Props {
  orgId: string
  platform: MessagingPlatform
  label: string
  /** Query key(s) to invalidate so the UI drops back to the connect-card immediately. */
  statusQueryKey: unknown[]
}

/**
 * Small "Disconnect" affordance for the OAuth-based messaging channels
 * (Facebook/Instagram/Twitter) — these had no way to turn messaging back off
 * from inside the chat UI itself (only from the org's Connections settings,
 * which most operators never find).
 */
export function MessagingDisconnectButton({ orgId, platform, label, statusQueryKey }: Props) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const queryClient = useQueryClient()
  const { data: connectionId } = useMessagingConnectionId(platform, orgId)
  const { disable } = useDisableMessaging(platform)

  const handleDisconnect = async () => {
    if (!connectionId) {
      toast.error(`Could not find the ${label} connection to disconnect`)
      setConfirmOpen(false)
      return
    }
    setDisconnecting(true)
    try {
      await disable(connectionId, orgId)
      toast.success(`${label} disconnected`)
      queryClient.invalidateQueries({ queryKey: statusQueryKey })
    } catch (err: any) {
      toast.error(err?.response?.data?.message || `Failed to disconnect ${label}`)
    } finally {
      setDisconnecting(false)
      setConfirmOpen(false)
    }
  }

  return (
    <>
      <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-destructive" onClick={() => setConfirmOpen(true)}>
        <LogOut className="h-3.5 w-3.5" />
        Disconnect
      </Button>
      <ConfirmDialog
        isOpen={confirmOpen}
        onOpenChange={setConfirmOpen}
        onConfirm={handleDisconnect}
        title={`Disconnect ${label}?`}
        description={`This stops sending and receiving ${label} messages through People Power for this organization. Existing conversation history is kept.`}
        confirmText="Disconnect"
        variant="destructive"
        status={disconnecting ? "loading" : "idle"}
      />
    </>
  )
}
