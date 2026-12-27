"use client"

import React, { useMemo, useRef, useState } from "react"
import { useEmailLists, useSendCampaign } from "@/hooks/use-email-campaign"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import {
  Loader2,
  Send,
  ArrowLeft,
  Megaphone,
  Users,
  FileUp,
  X,
  Mail,
} from "lucide-react"
import type { OrgEmailAccount } from "@/types/Applicant.types"

interface EmailCampaignComposeProps {
  orgId: string
  connectedAccounts: OrgEmailAccount[]
  onBack: () => void
  defaultGrantId?: string | null
}

interface NewContactRow {
  email: string
  name: string
}

export function EmailCampaignCompose({
  orgId,
  connectedAccounts,
  onBack,
  defaultGrantId,
}: EmailCampaignComposeProps) {
  const { data: listsData } = useEmailLists(orgId)
  const sendCampaign = useSendCampaign()

  const [campaignName, setCampaignName] = useState("")
  const [fromGrantId, setFromGrantId] = useState(defaultGrantId || "")
  const [audienceType, setAudienceType] = useState<"list" | "manual">("list")
  const [selectedListId, setSelectedListId] = useState<string>("")
  const [newContacts, setNewContacts] = useState<NewContactRow[]>([{ email: "", name: "" }])
  const [bulkText, setBulkText] = useState("")
  const [subject, setSubject] = useState("")
  const [body, setBody] = useState("")
  const fileInputRef = useRef<HTMLInputElement>(null)

  const lists = useMemo(() => listsData?.lists || [], [listsData])
  const selectedList = useMemo(
    () => lists.find((l) => l.id === selectedListId),
    [lists, selectedListId],
  )

  const addNewContactRow = () => {
    setNewContacts((prev) => [...prev, { email: "", name: "" }])
  }

  const updateNewContact = (index: number, field: keyof NewContactRow, value: string) => {
    setNewContacts((prev) => {
      const next = [...prev]
      next[index] = { ...next[index], [field]: value }
      return next
    })
  }

  const removeNewContactRow = (index: number) => {
    setNewContacts((prev) => prev.filter((_, i) => i !== index))
  }

  const parseBulkText = () => {
    const lines = bulkText.split(/\n/).map((l) => l.trim()).filter(Boolean)
    const parsed: NewContactRow[] = []
    lines.forEach((line) => {
      const parts = line.split(",").map((p) => p.trim())
      if (parts.length >= 2) {
        parsed.push({ name: parts[0], email: parts[parts.length - 1] })
      } else {
        parsed.push({ name: "", email: line })
      }
    })
    if (parsed.length > 0) {
      setNewContacts((prev) => {
        const filtered = prev.filter((r) => r.email.trim() || r.name.trim())
        return [...filtered, ...parsed]
      })
      setBulkText("")
      toast.success(`Added ${parsed.length} contact${parsed.length > 1 ? "s" : ""}`)
    }
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (event) => {
      const text = String(event.target?.result || "")
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
      const parsed: NewContactRow[] = []
      lines.forEach((line, idx) => {
        if (idx === 0 && (line.toLowerCase().includes("name") || line.toLowerCase().includes("email"))) return
        const parts = line.split(",").map((p) => p.trim())
        if (parts.length >= 2) {
          parsed.push({ name: parts[0], email: parts[parts.length - 1] })
        } else {
          parsed.push({ name: "", email: line })
        }
      })
      if (parsed.length > 0) {
        setNewContacts((prev) => {
          const filtered = prev.filter((r) => r.email.trim() || r.name.trim())
          return [...filtered, ...parsed]
        })
        toast.success(`Added ${parsed.length} contact${parsed.length > 1 ? "s" : ""} from CSV`)
      }
    }
    reader.readAsText(file)
    e.target.value = ""
  }

  const getRecipients = (): Array<{ email: string; name?: string }> => {
    if (audienceType === "list") {
      return []
    }
    return newContacts
      .filter((r) => r.email.trim())
      .map((r) => ({ email: r.email.trim(), name: r.name.trim() || undefined }))
  }

  const getRecipientCount = (): number => {
    if (audienceType === "list") {
      return selectedList?.contactCount || 0
    }
    return getRecipients().length
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!campaignName.trim()) {
      toast.error("Campaign name is required")
      return
    }
    if (!fromGrantId) {
      toast.error("Please select a sender email account")
      return
    }
    if (!subject.trim()) {
      toast.error("Subject is required")
      return
    }
    if (!body.trim()) {
      toast.error("Body is required")
      return
    }

    const recipientCount = getRecipientCount()
    if (recipientCount === 0) {
      toast.error("Please add at least one recipient")
      return
    }

    const payload: {
      orgId: string
      name: string
      fromGrantId: string
      subject: string
      body: string
      audienceType: "list" | "manual"
      listId?: string
      recipients?: Array<{ email: string; name?: string }>
    } = {
      orgId,
      name: campaignName.trim(),
      fromGrantId,
      subject: subject.trim(),
      body,
      audienceType,
    }

    if (audienceType === "list") {
      if (!selectedListId) {
        toast.error("Please select a list")
        return
      }
      payload.listId = selectedListId
    } else {
      payload.recipients = getRecipients()
    }

    try {
      await sendCampaign.mutateAsync(payload)
      toast.success("Campaign started")
      onBack()
    } catch (error: any) {
      toast.error("Failed to send campaign", {
        description: error?.message || "An unexpected error occurred",
      })
    }
  }

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="p-4 border-b bg-white dark:bg-zinc-900 flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Megaphone className="h-5 w-5" />
            New Campaign
          </h2>
          <p className="text-xs text-muted-foreground">Send bulk emails to your contacts</p>
        </div>
      </div>

      <ScrollArea className="flex-1">
        <form onSubmit={handleSubmit} className="p-6 max-w-3xl mx-auto space-y-6">
          {/* Campaign Name */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Megaphone className="h-4 w-4" />
                Campaign Name
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label htmlFor="campaign-name">
                  Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="campaign-name"
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  placeholder="e.g., Monthly Newsletter"
                  required
                />
              </div>
            </CardContent>
          </Card>

          {/* From Account */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="h-4 w-4" />
                From Account
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label>
                  Sender <span className="text-destructive">*</span>
                </Label>
                <Select value={fromGrantId} onValueChange={setFromGrantId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select email account" />
                  </SelectTrigger>
                  <SelectContent>
                    {connectedAccounts.map((account) => (
                      <SelectItem key={account.grantId} value={account.grantId}>
                        {account.connectedEmail}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* Audience Selection */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4" />
                Select Audience
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={audienceType === "list" ? "default" : "outline"}
                  onClick={() => setAudienceType("list")}
                  className="flex-1"
                >
                  From List
                </Button>
                <Button
                  type="button"
                  variant={audienceType === "manual" ? "default" : "outline"}
                  onClick={() => setAudienceType("manual")}
                  className="flex-1"
                >
                  Manual Entry
                </Button>
              </div>

              {audienceType === "list" ? (
                <div className="space-y-2">
                  <Label>
                    Select List <span className="text-destructive">*</span>
                  </Label>
                  {lists.length === 0 ? (
                    <div className="text-center py-6 text-muted-foreground text-sm border rounded-lg">
                      No lists available. Create a list first.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                      {lists.map((list) => (
                        <button
                          key={list.id}
                          type="button"
                          onClick={() => setSelectedListId(list.id)}
                          className={cn(
                            "w-full p-3 border rounded-lg text-left transition-all",
                            selectedListId === list.id
                              ? "border-primary bg-primary/5 ring-1 ring-primary"
                              : "border-border hover:bg-muted/50",
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <h4 className="font-semibold text-sm">{list.name}</h4>
                              {list.description && (
                                <p className="text-xs text-muted-foreground">{list.description}</p>
                              )}
                            </div>
                            <span className="text-xs text-muted-foreground">
                              {list.contactCount} contacts
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Bulk Import</Label>
                    <Textarea
                      placeholder={`Paste contacts here, one per line:\njohn@example.com\nJohn Doe, john@example.com`}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      rows={3}
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={parseBulkText}
                        disabled={!bulkText.trim()}
                      >
                        Add from Text
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <FileUp className="h-3.5 w-3.5 mr-1" />
                        Upload CSV
                      </Button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,.txt"
                        className="hidden"
                        onChange={handleFileUpload}
                      />
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label>Contacts</Label>
                      <Button type="button" variant="ghost" size="sm" onClick={addNewContactRow}>
                        + Add Row
                      </Button>
                    </div>
                    <div className="space-y-2">
                      {newContacts.map((row, index) => (
                        <div key={index} className="flex gap-2 items-center">
                          <Input
                            placeholder="Name (optional)"
                            value={row.name}
                            onChange={(e) => updateNewContact(index, "name", e.target.value)}
                            className="flex-1"
                          />
                          <Input
                            placeholder="Email *"
                            value={row.email}
                            onChange={(e) => updateNewContact(index, "email", e.target.value)}
                            className="flex-1"
                          />
                          {newContacts.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="shrink-0 h-9 w-9"
                              onClick={() => removeNewContactRow(index)}
                            >
                              <X className="h-4 w-4 text-red-500" />
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Message Content */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Message Content</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="subject">
                  Subject <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Enter subject line"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="body">
                  Body <span className="text-destructive">*</span>
                </Label>
                <Textarea
                  id="body"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Enter email body (HTML supported)"
                  rows={8}
                  required
                />
                {/*<p className="text-xs text-muted-foreground">
                  Rich text editor will be added in a future update.
                </p>*/}
              </div>
            </CardContent>
          </Card>

          <Separator />

          <div className="flex justify-end gap-2 pt-2 pb-6">
            <Button
              type="submit"
              disabled={
                !campaignName.trim() ||
                !fromGrantId ||
                !subject.trim() ||
                !body.trim() ||
                getRecipientCount() === 0 ||
                sendCampaign.isPending
              }
              className="min-w-[160px]"
            >
              {sendCampaign.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  Send Campaign ({getRecipientCount()})
                </>
              )}
            </Button>
          </div>
        </form>
      </ScrollArea>
    </div>
  )
}
