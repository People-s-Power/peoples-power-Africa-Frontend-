"use client"

import React, { useMemo, useState } from "react"
import { useEmailCampaigns } from "@/hooks/use-email-campaign"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { format } from "date-fns"
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  Send,
  ChevronDown,
  ChevronUp,
  Megaphone,
  Mail,
  Plus,
} from "lucide-react"
import type { EmailCampaign, EmailCampaignRecipient } from "@/types/email-campaign"

interface EmailCampaignHistoryProps {
  orgId: string
  onCompose: () => void
}

export function EmailCampaignHistory({ orgId, onCompose }: EmailCampaignHistoryProps) {
  const { data: campaignsData, isLoading } = useEmailCampaigns(orgId)
  const [expandedCampaignId, setExpandedCampaignId] = useState<string | null>(null)

  const campaigns = useMemo(() => campaignsData?.campaigns || [], [campaignsData])

  const getStatusBadge = (status: EmailCampaign["status"]) => {
    switch (status) {
      case "completed":
        return (
          <Badge className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Completed
          </Badge>
        )
      case "partial":
        return (
          <Badge variant="secondary" className="text-amber-700 bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400">
            <AlertCircle className="h-3 w-3 mr-1" />
            Partial
          </Badge>
        )
      default:
        return (
          <Badge variant="outline">
            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
            In Progress
          </Badge>
        )
    }
  }

  const getRecipientStatusIcon = (status: EmailCampaignRecipient["status"]) => {
    switch (status) {
      case "sent":
        return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
      case "failed":
        return <AlertCircle className="h-3.5 w-3.5 text-red-500" />
      default:
        return <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
    }
  }

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="p-4 border-b bg-white dark:bg-zinc-900 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Megaphone className="h-5 w-5" />
            Campaigns
          </h2>
          <p className="text-xs text-muted-foreground">View and track your email campaigns</p>
        </div>
        <Button onClick={onCompose} className="shrink-0">
          <Plus className="h-4 w-4 mr-1" />
          New Campaign
        </Button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-6 max-w-3xl mx-auto space-y-4">
          {isLoading ? (
            <div className="text-center py-20 text-muted-foreground">Loading campaigns...</div>
          ) : campaigns.length === 0 ? (
            <div className="text-center py-20">
              <Megaphone className="h-12 w-12 text-muted-foreground/20 mx-auto mb-3" />
              <p className="text-muted-foreground">No campaigns yet.</p>
              <Button variant="link" onClick={onCompose}>
                Create your first campaign
              </Button>
            </div>
          ) : (
            campaigns.map((campaign) => {
              const isExpanded = expandedCampaignId === campaign.id
              const progress =
                campaign.totalRecipients > 0
                  ? Math.round((campaign.totalSent / campaign.totalRecipients) * 100)
                  : 0

              return (
                <Card key={campaign.id} className="overflow-hidden">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <h3 className="font-semibold text-sm truncate">{campaign.name}</h3>
                          {getStatusBadge(campaign.status)}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(campaign.startedAt), "MMM d, yyyy 'at' h:mm a")} ·{" "}
                          {campaign.audienceType === "list" ? "From List" : "Manual Entry"} ·{" "}
                          {campaign.totalRecipients} recipient
                          {campaign.totalRecipients !== 1 ? "s" : ""}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          From: {campaign.fromEmail} · Subject: {campaign.subject}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="shrink-0 h-8 w-8"
                        onClick={() => setExpandedCampaignId(isExpanded ? null : campaign.id)}
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </Button>
                    </div>

                    {/* Progress bar for in-progress campaigns */}
                    {campaign.status === "in_progress" && (
                      <div className="mt-3">
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-muted-foreground">Sending...</span>
                          <span className="text-muted-foreground">
                            {campaign.totalSent} / {campaign.totalRecipients}
                          </span>
                        </div>
                        <div className="h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full bg-primary transition-all duration-500"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex gap-3 mt-2">
                      <div className="flex items-center gap-1 text-xs">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <span>{campaign.totalSent} sent</span>
                      </div>
                      {campaign.totalFailed > 0 && (
                        <div className="flex items-center gap-1 text-xs">
                          <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                          <span>{campaign.totalFailed} failed</span>
                        </div>
                      )}
                    </div>
                  </CardHeader>

                  {isExpanded && (
                    <CardContent className="pt-0">
                      <Separator className="mb-3" />
                      <div className="space-y-1 max-h-64 overflow-y-auto">
                        {campaign.recipients.map((recipient, idx) => (
                          <div
                            key={idx}
                            className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-muted/50"
                          >
                            {getRecipientStatusIcon(recipient.status)}
                            <Mail className="h-3 w-3 text-muted-foreground shrink-0" />
                            <span className="text-sm flex-1 truncate">
                              {recipient.name || recipient.email}
                            </span>
                            <span className="text-xs text-muted-foreground shrink-0">
                              {recipient.email}
                            </span>
                            {recipient.errorMessage && (
                              <span className="text-xs text-red-500 truncate max-w-[200px]">
                                {recipient.errorMessage}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  )}
                </Card>
              )
            })
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
