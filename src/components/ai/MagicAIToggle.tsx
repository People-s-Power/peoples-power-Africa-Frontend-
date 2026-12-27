"use client"

import React, { useState } from "react"
import { Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"
import { useOrgAiConfig, useSaveOrgAiConfig } from "@/hooks/use-ai-config"

type ChannelKey = "whatsapp" | "native" | "sms" | "email"

interface MagicAIToggleProps {
  orgId: string
  userId?: string
  channel: ChannelKey
  size?: "sm" | "md" | "lg"
  className?: string
}

export function MagicAIToggle({ orgId, userId, channel, size = "md", className }: MagicAIToggleProps) {
  const { data, isLoading: queryLoading } = useOrgAiConfig(orgId)
  const { saveConfig, isPending } = useSaveOrgAiConfig()

  // Safely extract the raw payload from however it comes back
  const payload = (data as any)?.aiConfig || (data as any)?.data?.aiConfig || data || {}
  const channelsConfig = payload.channels || {}
  const isEnabled = Boolean(channelsConfig[channel])

  const [optimisticState, setOptimisticState] = useState<boolean | null>(null)
  const loading = queryLoading || isPending
  const displayState = optimisticState !== null ? optimisticState : isEnabled

  const handleToggle = async () => {
    if (!orgId) return

    const nextEnabled = !displayState
    setOptimisticState(nextEnabled)

    const nextChannels = {
      [channel]: nextEnabled,
    }

    try {
      const savePayload: Record<string, any> = { orgId, userId, channels: nextChannels }

      // Keep existing non-channel config intact in payload if needed by backend validation
      const preserveFields = ["enabled", "tone", "objective", "styleRules", "guardrails", "handoffTriggers", "channelInstructions", "customInstructions"]
      preserveFields.forEach((field) => {
        if (payload[field] !== undefined) savePayload[field] = payload[field]
      })

      await saveConfig(savePayload as any)
      setOptimisticState(null) // rely on the updated query state now
    } catch (err) {
      console.error("MagicAIToggle save error:", err)
      setOptimisticState(null) // Revert optimistic state on error
    }
  }

  const sizeClasses = { sm: "h-7 w-7", md: "h-9 w-9", lg: "h-10 w-10" }
  const iconSizeClasses = { sm: "h-3.5 w-3.5", md: "h-4 w-4", lg: "h-5 w-5" }

  const channelLabel = channel === "native" ? "Messaging" : channel.charAt(0).toUpperCase() + channel.slice(1)

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={loading}
      className={cn(
        "relative inline-flex items-center justify-center rounded-full transition-all duration-300",
        sizeClasses[size],
        displayState
          ? "bg-gradient-to-br from-amber-300 via-yellow-400 to-orange-400 shadow-[0_0_12px_rgba(251,191,36,0.5)] hover:shadow-[0_0_18px_rgba(251,191,36,0.7)]"
          : "bg-white/80 border border-[#d8e3db] text-[#8a9e91] hover:bg-[#f4f8f5] hover:border-[#b7cebe]",
        loading && "opacity-60",
        className,
      )}
      title={displayState ? `AI ${channelLabel} is ON` : `Turn on AI for ${channelLabel}`}
    >
      {queryLoading && optimisticState === null ? (
        <div className={cn("animate-pulse rounded-full bg-[#e7efea]", iconSizeClasses[size])} />
      ) : (
        <Sparkles
          className={cn(
            iconSizeClasses[size],
            displayState ? "text-white" : "text-[#8a9e91]",
            loading && "animate-pulse",
          )}
        />
      )}
    </button>
  )
}
