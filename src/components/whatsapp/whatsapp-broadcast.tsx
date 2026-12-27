"use client"

import React, { useCallback, useMemo, useRef, useState } from "react"
import { useWhatsAppConversations, useWhatsAppTemplates, useSendBroadcast, useGetBroadcasts } from "@/hooks/use-whatsapp"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { format } from "date-fns"
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  Send,
  ArrowLeft,
  Radio,
  User,
  MessageSquare,
  Search,
  Users,
  FileUp,
  ChevronDown,
  ChevronUp,
  Phone,
} from "lucide-react"
import type { MessageTemplate, Conversation, Broadcast, BroadcastRecipient } from "@/types/whatsapp"

interface WhatsappBroadcastProps {
  orgId: string
  onBack: () => void
}

interface NewContactRow {
  phone: string
  name: string
}

export function WhatsappBroadcast({ orgId, onBack }: WhatsappBroadcastProps) {
  const { data: conversationsData } = useWhatsAppConversations(orgId)
  const { data: templatesData } = useWhatsAppTemplates(orgId)
  const sendBroadcast = useSendBroadcast()
  const { data: broadcastsData } = useGetBroadcasts(orgId)

  const [activeTab, setActiveTab] = useState("compose")
  const [broadcastName, setBroadcastName] = useState("")
  const [audienceType, setAudienceType] = useState<"existing" | "new">("existing")
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedConversationIds, setSelectedConversationIds] = useState<Set<string>>(new Set())
  const [newContacts, setNewContacts] = useState<NewContactRow[]>([{ phone: "", name: "" }])
  const [bulkText, setBulkText] = useState("")
  const [selectedTemplate, setSelectedTemplate] = useState<MessageTemplate | null>(null)
  const [variableValues, setVariableValues] = useState<Record<string, string>>({})
  const [expandedBroadcastId, setExpandedBroadcastId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const conversations = useMemo(() => conversationsData?.conversations || [], [conversationsData])
  const templates = useMemo(() => templatesData?.templates || [], [templatesData])
  const approvedTemplates = useMemo(() => templates.filter((t) => t.status === "approved"), [templates])
  const broadcasts = useMemo(() => broadcastsData?.broadcasts || [], [broadcastsData])

  const filteredConversations = useMemo(() => {
    if (!searchQuery.trim()) return conversations
    const q = searchQuery.toLowerCase()
    return conversations.filter(
      (c) =>
        c.customerPhone.includes(q) ||
        (c.customerName || "").toLowerCase().includes(q) ||
        c.lastMessageText.toLowerCase().includes(q),
    )
  }, [conversations, searchQuery])

  const allFilteredSelected = useMemo(() => {
    if (filteredConversations.length === 0) return false
    return filteredConversations.every((c) => selectedConversationIds.has(c.id))
  }, [filteredConversations, selectedConversationIds])

  const someFilteredSelected = useMemo(() => {
    return filteredConversations.some((c) => selectedConversationIds.has(c.id)) && !allFilteredSelected
  }, [filteredConversations, selectedConversationIds, allFilteredSelected])

  const toggleSelectAll = useCallback(() => {
    setSelectedConversationIds((prev) => {
      const next = new Set(prev)
      if (allFilteredSelected) {
        filteredConversations.forEach((c) => next.delete(c.id))
      } else {
        filteredConversations.forEach((c) => next.add(c.id))
      }
      return next
    })
  }, [filteredConversations, allFilteredSelected])

  const toggleConversation = useCallback((id: string) => {
    setSelectedConversationIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleSelectTemplate = (template: MessageTemplate) => {
    setSelectedTemplate(template)
    const initial: Record<string, string> = {}
    template.variables.forEach((v) => {
      initial[v.key] = ""
    })
    setVariableValues(initial)
  }

  const previewMessage = useMemo(() => {
    if (!selectedTemplate) return ""
    let preview = selectedTemplate.content
    selectedTemplate.variables.forEach((variable) => {
      const value = variableValues[variable.key] || `[${variable.name}]`
      preview = preview.replace(new RegExp(variable.key.replace(/[{}]/g, "\\$&"), "g"), value)
    })
    return preview
  }, [selectedTemplate, variableValues])

  const addNewContactRow = () => {
    setNewContacts((prev) => [...prev, { phone: "", name: "" }])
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
      // Try "Name, Phone" format first
      const parts = line.split(",").map((p) => p.trim())
      if (parts.length >= 2) {
        parsed.push({ name: parts[0], phone: parts[parts.length - 1] })
      } else {
        // Just phone number
        parsed.push({ name: "", phone: line })
      }
    })
    if (parsed.length > 0) {
      setNewContacts((prev) => {
        const filtered = prev.filter((r) => r.phone.trim() || r.name.trim())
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
        if (idx === 0 && (line.toLowerCase().includes("name") || line.toLowerCase().includes("phone"))) return
        const parts = line.split(",").map((p) => p.trim())
        if (parts.length >= 2) {
          parsed.push({ name: parts[0], phone: parts[parts.length - 1] })
        } else {
          parsed.push({ name: "", phone: line })
        }
      })
      if (parsed.length > 0) {
        setNewContacts((prev) => {
          const filtered = prev.filter((r) => r.phone.trim() || r.name.trim())
          return [...filtered, ...parsed]
        })
        toast.success(`Added ${parsed.length} contact${parsed.length > 1 ? "s" : ""} from CSV`)
      }
    }
    reader.readAsText(file)
    e.target.value = ""
  }

  const getRecipients = (): Array<{ phone: string; name?: string; conversationId?: string }> => {
    if (audienceType === "existing") {
      return conversations
        .filter((c) => selectedConversationIds.has(c.id))
        .map((c) => ({
          phone: c.customerPhone,
          name: c.customerName || undefined,
          conversationId: c.id,
        }))
    }
    return newContacts
      .filter((r) => r.phone.trim())
      .map((r) => ({ phone: r.phone.trim(), name: r.name.trim() || undefined }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!broadcastName.trim()) {
      toast.error("Broadcast name is required")
      return
    }

    const recipients = getRecipients()
    if (recipients.length === 0) {
      toast.error("Please select at least one recipient")
      return
    }

    if (!selectedTemplate) {
      toast.error("Please select a template")
      return
    }

    const missingVariables = selectedTemplate.variables.filter((v) => !variableValues[v.key]?.trim())
    if (missingVariables.length > 0) {
      toast.error(`Missing variables: ${missingVariables.map((v) => v.name).join(", ")}`)
      return
    }

    try {
      await sendBroadcast.mutateAsync({
        orgId,
        name: broadcastName.trim(),
        audienceType,
        recipients,
        templateId: selectedTemplate.id,
        variableValues,
      })

      toast.success("Broadcast sent successfully")
      setBroadcastName("")
      setSelectedConversationIds(new Set())
      setNewContacts([{ phone: "", name: "" }])
      setSelectedTemplate(null)
      setVariableValues({})
      setActiveTab("history")
    } catch (error: any) {
      toast.error("Failed to send broadcast", {
        description: error?.message || "An unexpected error occurred",
      })
    }
  }

  const getStatusBadge = (status: Broadcast["status"]) => {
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

  const getRecipientStatusIcon = (status: BroadcastRecipient["status"]) => {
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
      <div className="p-4 border-b bg-white dark:bg-zinc-900 flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Radio className="h-5 w-5" />
            Broadcast Messages
          </h2>
          <p className="text-xs text-muted-foreground">Send template messages to multiple recipients at once</p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
        <div className="px-4 pt-4">
          <TabsList className="grid w-full grid-cols-2 max-w-md">
            <TabsTrigger value="compose">Compose</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="compose" className="flex-1 min-h-0 mt-0">
          <ScrollArea className="h-full">
            <form onSubmit={handleSubmit} className="p-6 max-w-3xl mx-auto space-y-6">
              {/* Broadcast Name */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Radio className="h-4 w-4" />
                    Broadcast Name
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    <Label htmlFor="broadcast-name">
                      Name <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="broadcast-name"
                      value={broadcastName}
                      onChange={(e) => setBroadcastName(e.target.value)}
                      placeholder="e.g., Monthly Newsletter"
                      required
                    />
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
                      variant={audienceType === "existing" ? "default" : "outline"}
                      onClick={() => setAudienceType("existing")}
                      className="flex-1"
                    >
                      Existing Contacts
                    </Button>
                    <Button
                      type="button"
                      variant={audienceType === "new" ? "default" : "outline"}
                      onClick={() => setAudienceType("new")}
                      className="flex-1"
                    >
                      New Contacts
                    </Button>
                  </div>

                  {audienceType === "existing" ? (
                    <div className="space-y-3">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input
                          placeholder="Search contacts..."
                          className="!pl-9"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                        />
                      </div>
                      <div className="flex items-center gap-2 pb-2 border-b">
                        <Checkbox
                          id="select-all"
                          checked={allFilteredSelected}
                          ref={(el) => {
                            if (el) (el as any).indeterminate = someFilteredSelected
                          }}
                          onCheckedChange={toggleSelectAll}
                        />
                        <Label htmlFor="select-all" className="text-sm font-medium cursor-pointer">
                          Select All ({filteredConversations.length})
                        </Label>
                        <span className="ml-auto text-xs text-muted-foreground">
                          {selectedConversationIds.size} selected
                        </span>
                      </div>
                      <div className="space-y-1 max-h-80 overflow-y-auto pr-1">
                        {filteredConversations.map((conversation) => (
                          <div
                            key={conversation.id}
                            className={cn(
                              "flex items-center gap-3 p-2 rounded-md transition-colors",
                              selectedConversationIds.has(conversation.id) && "bg-primary/5",
                            )}
                          >
                            <Checkbox
                              id={`conv-${conversation.id}`}
                              checked={selectedConversationIds.has(conversation.id)}
                              onCheckedChange={() => toggleConversation(conversation.id)}
                            />
                            <Label
                              htmlFor={`conv-${conversation.id}`}
                              className="flex-1 text-sm cursor-pointer flex items-center gap-2"
                            >
                              <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="truncate">
                                {conversation.customerName || conversation.customerPhone}
                              </span>
                              <span className="text-xs text-muted-foreground shrink-0">
                                {conversation.customerPhone}
                              </span>
                            </Label>
                          </div>
                        ))}
                        {filteredConversations.length === 0 && (
                          <div className="text-center py-8 text-muted-foreground text-sm">
                            No contacts found.
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label>Bulk Import</Label>
                        <Textarea
                          placeholder={`Paste contacts here, one per line:\n+1234567890\nJohn Doe, +1234567890`}
                          value={bulkText}
                          onChange={(e) => setBulkText(e.target.value)}
                          rows={3}
                        />
                        <div className="flex gap-2">
                          <Button type="button" variant="outline" size="sm" onClick={parseBulkText} disabled={!bulkText.trim()}>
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
                                placeholder="Phone *"
                                value={row.phone}
                                onChange={(e) => updateNewContact(index, "phone", e.target.value)}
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
                                  <AlertCircle className="h-4 w-4 text-red-500" />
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

              {/* Template Selection */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <MessageSquare className="h-4 w-4" />
                    Select Template <span className="text-destructive ml-1">*</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {approvedTemplates.length === 0 ? (
                    <div className="py-8 text-center">
                      <AlertCircle className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">
                        No approved templates available.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                      {approvedTemplates.map((template) => (
                        <button
                          key={template.id}
                          type="button"
                          onClick={() => handleSelectTemplate(template)}
                          className={cn(
                            "w-full p-3 border rounded-lg text-left transition-all",
                            selectedTemplate?.id === template.id
                              ? "border-primary bg-primary/5 ring-1 ring-primary"
                              : "border-border hover:bg-muted/50",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1">
                                <h4 className="font-semibold text-sm">{template.name}</h4>
                                <Badge className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 text-[10px] h-4">
                                  <CheckCircle2 className="h-2.5 w-2.5 mr-0.5" />
                                  Approved
                                </Badge>
                              </div>
                              <p className="text-xs text-muted-foreground line-clamp-2">{template.content}</p>
                              {template.variables.length > 0 && (
                                <span className="text-[10px] text-muted-foreground mt-1 block">
                                  {template.variables.length} variable{template.variables.length > 1 ? "s" : ""}
                                </span>
                              )}
                            </div>
                            {selectedTemplate?.id === template.id && (
                              <CheckCircle2 className="h-5 w-5 text-primary shrink-0" />
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Variable Input */}
              {selectedTemplate && selectedTemplate.variables.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Fill Template Variables</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {selectedTemplate.variables.map((variable) => (
                      <div key={variable.key} className="space-y-2">
                        <Label htmlFor={`var-${variable.key}`}>
                          {variable.name} <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          id={`var-${variable.key}`}
                          value={variableValues[variable.key] || ""}
                          onChange={(e) =>
                            setVariableValues((prev) => ({ ...prev, [variable.key]: e.target.value }))
                          }
                          placeholder={`e.g., ${variable.example}`}
                          required
                        />
                        <p className="text-xs text-muted-foreground">
                          Will replace <span className="font-mono">{variable.key}</span>
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {/* Preview */}
              {selectedTemplate && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Message Preview</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="bg-[#dcf8c6] dark:bg-[#056162] p-3 rounded-lg rounded-tl-none shadow-sm">
                      <p className="text-sm whitespace-pre-wrap text-foreground">{previewMessage}</p>
                    </div>
                  </CardContent>
                </Card>
              )}

              <Separator />

              <div className="flex justify-end gap-2 pt-2 pb-6">
                <Button
                  type="submit"
                  disabled={
                    !broadcastName.trim() ||
                    !selectedTemplate ||
                    getRecipients().length === 0 ||
                    sendBroadcast.isPending
                  }
                  className="min-w-[160px]"
                >
                  {sendBroadcast.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4 mr-2" />
                      Send Broadcast ({getRecipients().length})
                    </>
                  )}
                </Button>
              </div>
            </form>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="history" className="flex-1 min-h-0 mt-0">
          <ScrollArea className="h-full">
            <div className="p-6 max-w-3xl mx-auto space-y-4">
              {broadcasts.length === 0 ? (
                <div className="text-center py-20">
                  <Radio className="h-12 w-12 text-muted-foreground/20 mx-auto mb-3" />
                  <p className="text-muted-foreground">No broadcasts yet.</p>
                  <Button variant="link" onClick={() => setActiveTab("compose")}>
                    Create your first broadcast
                  </Button>
                </div>
              ) : (
                broadcasts.map((broadcast) => {
                  const isExpanded = expandedBroadcastId === broadcast.id
                  return (
                    <Card key={broadcast.id} className="overflow-hidden">
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <h3 className="font-semibold text-sm truncate">{broadcast.name}</h3>
                              {getStatusBadge(broadcast.status)}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {format(new Date(broadcast.sentAt), "MMM d, yyyy 'at' h:mm a")} ·{" "}
                              {broadcast.audienceType === "existing" ? "Existing Contacts" : "New Contacts"} ·{" "}
                              {broadcast.recipients.length} recipient{broadcast.recipients.length !== 1 ? "s" : ""}
                            </p>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="shrink-0 h-8 w-8"
                            onClick={() => setExpandedBroadcastId(isExpanded ? null : broadcast.id)}
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                        <div className="flex gap-3 mt-2">
                          <div className="flex items-center gap-1 text-xs">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            <span>{broadcast.totalSent} sent</span>
                          </div>
                          {broadcast.totalFailed > 0 && (
                            <div className="flex items-center gap-1 text-xs">
                              <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                              <span>{broadcast.totalFailed} failed</span>
                            </div>
                          )}
                        </div>
                      </CardHeader>
                      {isExpanded && (
                        <CardContent className="pt-0">
                          <Separator className="mb-3" />
                          <div className="space-y-1 max-h-64 overflow-y-auto">
                            {broadcast.recipients.map((recipient, idx) => (
                              <div
                                key={idx}
                                className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-muted/50"
                              >
                                {getRecipientStatusIcon(recipient.status)}
                                <Phone className="h-3 w-3 text-muted-foreground shrink-0" />
                                <span className="text-sm flex-1 truncate">
                                  {recipient.name || recipient.phone}
                                </span>
                                <span className="text-xs text-muted-foreground shrink-0">
                                  {recipient.phone}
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
        </TabsContent>
      </Tabs>
    </div>
  )
}
