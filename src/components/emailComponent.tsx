import React, { useState, useEffect, useMemo } from "react"
import { EmailSidebar } from "./emails/email-sidebar"
import { EmailList } from "./emails/email-list"
import { EmailViewer } from "./emails/email-viewer"
import { EmailToolbar } from "./emails/email-toolbar"
import { ConnectEmail } from "./emails/connect-email"
import { EmailComposer, type ComposeMode, type GenerateDraftInput } from "./emails/email-composer"
import { EmailListManager } from "./emails/email-list-manager"
import { EmailCampaignCompose } from "./emails/email-campaign-compose"
import { EmailCampaignHistory } from "./emails/email-campaign-history"
import type { EmailMessage, EmailFolder } from "@/types/email"
import {
  useEmailFolders,
  useEmailMessages,
  useUpdateMessage,
  useBulkUpdateMessages,
  useSendEmail,
  useDisconnectEmail,
} from "@/hooks/use-email"
import { useSendCampaign } from "@/hooks/use-email-campaign"
import type { SendCampaignPayload } from "@/types/email-campaign"
import { MessagingTabs } from "./messagingTab"
import { ConvertOpportunityModal } from "@/components/crm/ConvertOpportunityModal"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Mail, PlusCircle, Users, Megaphone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { OrgEmailAccount } from "@/types/Applicant.types"
import Cookies from "js-cookie"
import { SERVER_URL, TOKEN_NAME } from "@/utils/constants"
import { useInboxAi } from "@/components/inbox/InboxAi"
import { emailPlainText } from "@/components/inbox/inboxUtils"

interface EmailClientProps {
  emailAccounts: OrgEmailAccount[]
  accountsLoading: boolean
  onConnectEmail: () => void
  onAccountsRefetch: () => void
  orgId?: string
  showTabs?: boolean
}

const mapNylasFolderToSystemFolder = (folder: any): EmailFolder => {
  const attributes = folder.attributes || []
  let systemFolder: string | undefined

  if (attributes.includes("\\Inbox") || folder.name?.toLowerCase() === "inbox") {
    systemFolder = "inbox"
  } else if (attributes.includes("\\Sent") || folder.name?.toLowerCase() === "sent") {
    systemFolder = "sent"
  } else if (attributes.includes("\\Trash") || folder.name?.toLowerCase() === "trash") {
    systemFolder = "trash"
  } else if (attributes.includes("\\Drafts") || folder.name?.toLowerCase() === "drafts") {
    systemFolder = "drafts"
  } else if (attributes.includes("\\Archive") || folder.name?.toLowerCase() === "archive") {
    systemFolder = "archive"
  } else if (
    attributes.includes("\\Junk") ||
    folder.name?.toLowerCase() === "spam" ||
    folder.name?.toLowerCase() === "junk"
  ) {
    systemFolder = "spam"
  } else if (attributes.includes("\\Flagged") || folder.name?.toLowerCase() === "starred") {
    systemFolder = "starred"
  }

  return {
    id: folder.id,
    name: folder.name || folder.id,
    systemFolder,
    totalCount: folder.totalCount || 0,
    unreadCount: folder.unreadCount || 0,
  }
}

const mapNylasMessageToEmail = (msg: any): EmailMessage => ({
  id: msg.id,
  threadId: msg.thread_id,
  from: msg.from || [],
  to: msg.to || [],
  cc: msg.cc,
  bcc: msg.bcc,
  replyTo: msg.reply_to,
  subject: msg.subject || "(No subject)",
  snippet: msg.snippet || "",
  body: msg.body || "",
  date: msg.date ? msg.date * 1000 : Date.now(),
  unread: msg.unread ?? false,
  starred: msg.starred ?? false,
  folders: msg.folders || [],
  labels: msg.labels,
  attachments: msg.attachments?.map((att: any) => ({
    id: att.id,
    filename: att.filename,
    contentType: att.content_type,
    size: att.size,
  })),
})

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : ""
      const marker = "base64,"
      const base64 = result.includes(marker) ? result.slice(result.indexOf(marker) + marker.length) : ""
      if (!base64) {
        reject(new Error(`Failed to encode ${file.name}`))
        return
      }
      resolve(base64)
    }
    reader.onerror = () => reject(reader.error || new Error(`Failed to read ${file.name}`))
    reader.readAsDataURL(file)
  })
}

async function serializeEmailAttachments(files?: File[]) {
  if (!Array.isArray(files) || files.length === 0) return []
  return Promise.all(
    files.map(async (file) => ({
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      size: file.size,
      content: await fileToBase64(file),
    })),
  )
}

export function EmailClient({
  emailAccounts,
  accountsLoading,
  onConnectEmail,
  onAccountsRefetch,
  orgId,
  showTabs = true,
}: EmailClientProps): JSX.Element {
  const connectedAccounts = emailAccounts.filter((a) => a.status === "connected")

  // Active account: default to first connected account
  const [activeGrantId, setActiveGrantId] = useState<string | null>(
    connectedAccounts[0]?.grantId ?? null,
  )

  // When accounts list changes (e.g. after connect/disconnect), sync active account
  useEffect(() => {
    if (connectedAccounts.length === 0) {
      setActiveGrantId(null)
      return
    }
    // If current active is still in the list, keep it; otherwise pick first
    const stillExists = connectedAccounts.some((a) => a.grantId === activeGrantId)
    if (!stillExists) {
      setActiveGrantId(connectedAccounts[0]?.grantId ?? null)
    }
  }, [connectedAccounts.map((a) => a.grantId).join(",")])

  const activeAccount = connectedAccounts.find((a) => a.grantId === activeGrantId) ?? null

  const [activeFolder, setActiveFolder] = useState("inbox")
  const [activeFolderId, setActiveFolderId] = useState<string | undefined>()
  const [selectedMessage, setSelectedMessage] = useState<EmailMessage | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [searchQuery, setSearchQuery] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [composeOpen, setComposeOpen] = useState(false)
  const [composeMode, setComposeMode] = useState<ComposeMode>("new")
  const [composeOriginalMessage, setComposeOriginalMessage] = useState<EmailMessage | null>(null)
  const [convertOpen, setConvertOpen] = useState(false)
  const [viewMode, setViewMode] = useState<"inbox" | "lists" | "compose-campaign" | "campaign-history">("inbox")

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 500)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const { data: foldersResponse, isLoading: foldersLoading, refetch: refetchFolders } =
    useEmailFolders(activeGrantId)

  const folders: EmailFolder[] = foldersResponse?.data
    ? [
        { id: "starred", name: "Starred", systemFolder: "starred", totalCount: 0 },
        ...foldersResponse.data.map(mapNylasFolderToSystemFolder),
      ]
    : []

  useEffect(() => {
    if (folders.length > 0 && activeFolder !== "starred") {
      const folder = folders.find((f) => f.systemFolder === activeFolder || f.id === activeFolder)
      setActiveFolderId(folder?.id)
    } else {
      setActiveFolderId(undefined)
    }
  }, [activeFolder, folders])

  const {
    data: messagesData,
    isLoading: messagesLoading,
    refetch: refetchMessages,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useEmailMessages(activeGrantId, activeFolderId, {
    limit: 25,
    searchQuery: debouncedSearch || undefined,
  })

  const messages: EmailMessage[] = useMemo(() => {
    if (!messagesData?.pages) return []
    return messagesData.pages.flatMap((page) => page.data?.map(mapNylasMessageToEmail) || [])
  }, [messagesData?.pages])

  const filteredMessages =
    activeFolder === "starred" ? messages.filter((m) => m.starred) : messages

  const updateMessage = useUpdateMessage(activeGrantId)
  const bulkUpdate = useBulkUpdateMessages(activeGrantId)
  const sendEmail = useSendEmail(activeGrantId)
  const sendCampaign = useSendCampaign()
  const disconnectEmail = useDisconnectEmail()

  const handleFolderSelect = (folderId: string) => {
    const folder = folders.find((f) => f.id === folderId)
    if (folder?.systemFolder) {
      setActiveFolder(folder.systemFolder)
    } else {
      setActiveFolder(folderId)
    }
    setSelectedMessage(null)
    setSelectedIds([])
  }

  const handleMessageSelect = (message: EmailMessage) => {
    setSelectedMessage(message)
    if (message.unread) {
      updateMessage.mutate({
        url: `/email/messages/${message.id}?grantId=${activeGrantId}`,
        data: { unread: false },
      })
    }
  }

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]))
  }

  const handleSelectAll = (checked: boolean) => {
    setSelectedIds(checked ? filteredMessages.map((m) => m.id) : [])
  }

  const handleToggleStar = (id: string) => {
    const message = messages.find((m) => m.id === id)
    if (message) {
      updateMessage.mutate({
        url: `/email/messages/${id}?grantId=${activeGrantId}`,
        data: { starred: !message.starred },
      })
    }
  }

  const handleDelete = () => {
    const idsToDelete = selectedMessage ? [selectedMessage.id] : selectedIds
    bulkUpdate.mutate(
      { messageIds: idsToDelete, action: "delete" },
      {
        onSuccess: () => {
          setSelectedMessage(null)
          setSelectedIds([])
          refetchMessages()
          refetchFolders()
        },
      },
    )
  }

  const handleArchive = () => {
    const idsToArchive = selectedMessage ? [selectedMessage.id] : selectedIds
    bulkUpdate.mutate(
      { messageIds: idsToArchive, action: "archive" },
      {
        onSuccess: () => {
          setSelectedMessage(null)
          setSelectedIds([])
          refetchMessages()
          refetchFolders()
        },
      },
    )
  }

  const handleMarkRead = () => {
    bulkUpdate.mutate({ messageIds: selectedIds, action: "markRead" }, {
      onSuccess: () => refetchMessages(),
    })
  }

  const handleMarkUnread = () => {
    bulkUpdate.mutate({ messageIds: selectedIds, action: "markUnread" }, {
      onSuccess: () => refetchMessages(),
    })
  }

  const handleRefresh = () => {
    refetchFolders()
    refetchMessages()
  }

  const handleLoadMore = () => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage()
  }

  const handleCompose = () => {
    setComposeMode("new")
    setComposeOriginalMessage(null)
    setComposeOpen(true)
  }

  const handleReply = () => {
    setComposeMode("reply")
    setComposeOriginalMessage(selectedMessage)
    setComposeOpen(true)
  }

  const handleReplyAll = () => {
    setComposeMode("replyAll")
    setComposeOriginalMessage(selectedMessage)
    setComposeOpen(true)
  }

  const handleForward = () => {
    setComposeMode("forward")
    setComposeOriginalMessage(selectedMessage)
    setComposeOpen(true)
  }

  const handleSendEmail = async (data: {
    to: { email: string; name?: string }[]
    cc?: { email: string; name?: string }[]
    bcc?: { email: string; name?: string }[]
    subject: string
    body: string
    replyToMessageId?: string
    attachments?: File[]
  }) => {
    const serializedAttachments = await serializeEmailAttachments(data.attachments)
    sendEmail.mutate(
      {
        to: data.to,
        cc: data.cc,
        bcc: data.bcc,
        subject: data.subject,
        body: data.body,
        replyToMessageId: data.replyToMessageId,
        ...(serializedAttachments.length ? { attachments: serializedAttachments } : {}),
      },
      {
        onSuccess: () => {
          setComposeOpen(false)
          refetchMessages()
        },
      },
    )
  }

  const handleSendCampaign = async (payload: SendCampaignPayload) => {
    await sendCampaign.mutateAsync(payload)
    setComposeOpen(false)
    setViewMode("campaign-history")
  }

  const handleGenerateDraft = async (input: GenerateDraftInput): Promise<string> => {
    if (!orgId) {
      throw new Error("Organization context is required to generate an email draft")
    }

    const token = Cookies.get(TOKEN_NAME)
    const response = await fetch(
      `${SERVER_URL}/api/v5/ai-agent/email/reply-draft?orgId=${encodeURIComponent(orgId)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          orgId,
          grantId: activeGrantId ?? undefined,
          mode: input.mode,
          subject: input.subject,
          currentDraft: input.draftText,
          to: input.to,
          cc: input.cc,
          bcc: input.bcc,
          originalMessage: input.originalMessage
            ? {
                id: input.originalMessage.id,
                threadId: input.originalMessage.threadId,
                from: input.originalMessage.from,
                to: input.originalMessage.to,
                cc: input.originalMessage.cc,
                subject: input.originalMessage.subject,
                snippet: input.originalMessage.snippet,
                body: input.originalMessage.body,
                date: input.originalMessage.date,
              }
            : undefined,
        }),
      },
    )

    const data = await response.json()
    if (!response.ok) {
      throw new Error(data?.message || data?.error || "Failed to generate reply draft")
    }

    const draft = data?.data?.draft?.trim()
    if (!draft) throw new Error("AI returned an empty draft")
    return draft
  }

  // The one ✨ AI button (email auto-reply for this organisation + Suggested replies). Suggestions are asked for only
  // while a reply to someone else's email is being written, and appear above the reply box.
  const replyTarget = composeOpen && (composeMode === "reply" || composeMode === "replyAll") ? composeOriginalMessage : null
  const ownEmail = String(activeAccount?.connectedEmail || "").trim().toLowerCase()
  const aiItems = useMemo(() => {
    if (!replyTarget) return []
    const from = String(replyTarget.from?.[0]?.email || "").trim().toLowerCase()
    const body = emailPlainText(replyTarget.body || replyTarget.snippet || "", 760)
    const text = [replyTarget.subject ? `Subject: ${replyTarget.subject}` : "", body].filter(Boolean).join("\n")
    return [{ _id: String(replyTarget.id || ""), text, mine: !!ownEmail && from === ownEmail }]
  }, [replyTarget, ownEmail])
  const emailAi = useInboxAi({
    orgId: orgId || null,
    accountId: orgId || "",
    channel: "email",
    conversationKey: replyTarget ? String(replyTarget.threadId || replyTarget.id || "") || null : null,
    items: aiItems,
  })

  const handleDisconnect = (grantId: string) => {
    if (!orgId) return
    disconnectEmail.mutate(
      { orgId, grantId },
      {
        onSuccess: () => {
          onAccountsRefetch()
        },
      },
    )
  }

  // Loading state for accounts fetch
  if (accountsLoading) {
    return (
      <div className={showTabs ? "" : "h-full min-h-0"}>
        {showTabs ? <MessagingTabs enableExternalChannels orgIdForExternalChannels={orgId} /> : null}
        <div className="flex items-center justify-center h-64 text-muted-foreground">
          Loading email accounts...
        </div>
      </div>
    )
  }

  // No connected accounts — show connect screen
  if (connectedAccounts.length === 0) {
    return (
      <ConnectEmail
        onConnect={onConnectEmail}
        orgId={orgId}
        showTabs={showTabs}
      />
    )
  }

  const isLoading = foldersLoading || messagesLoading

  return (
    <div className={showTabs ? "" : "h-full min-h-0"}>
      {showTabs ? <MessagingTabs enableExternalChannels orgIdForExternalChannels={orgId} /> : null}

      {/* Account switcher bar */}
      {connectedAccounts.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-2 border-b border-border bg-muted/20">
          <Mail className="w-4 h-4 text-muted-foreground flex-shrink-0" />
          <Select value={activeGrantId ?? ""} onValueChange={setActiveGrantId}>
            <SelectTrigger className="w-64 h-8 text-sm">
              <SelectValue placeholder="Select inbox" />
            </SelectTrigger>
            <SelectContent>
              {connectedAccounts.map((account) => (
                <SelectItem key={account.grantId} value={account.grantId}>
                  {account.connectedEmail}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground text-xs ml-auto"
            onClick={onConnectEmail}
          >
            <PlusCircle className="w-3 h-3 mr-1" />
            Add inbox
          </Button>
          <Button
            variant={viewMode === "inbox" ? "secondary" : "ghost"}
            size="sm"
            className="text-xs"
            onClick={() => setViewMode("inbox")}
          >
            <Mail className="w-3 h-3 mr-1" />
            Inbox
          </Button>
          <Button
            variant={viewMode === "lists" ? "secondary" : "ghost"}
            size="sm"
            className="text-xs"
            onClick={() => setViewMode("lists")}
          >
            <Users className="w-3 h-3 mr-1" />
            Lists
          </Button>
          <Button
            variant={viewMode === "campaign-history" || viewMode === "compose-campaign" ? "secondary" : "ghost"}
            size="sm"
            className="text-xs"
            onClick={() => setViewMode("campaign-history")}
          >
            <Megaphone className="w-3 h-3 mr-1" />
            Campaigns
          </Button>
        </div>
      )}

      {viewMode === "lists" && orgId ? (
        <div className={showTabs ? "h-[calc(100vh-185px)]" : "h-full min-h-0"}>
          <EmailListManager orgId={orgId} />
        </div>
      ) : viewMode === "compose-campaign" && orgId ? (
        <div className={showTabs ? "h-[calc(100vh-185px)]" : "h-full min-h-0"}>
          <EmailCampaignCompose
            orgId={orgId}
            connectedAccounts={connectedAccounts}
            onBack={() => setViewMode("campaign-history")}
            defaultGrantId={activeGrantId}
          />
        </div>
      ) : viewMode === "campaign-history" && orgId ? (
        <div className={showTabs ? "h-[calc(100vh-185px)]" : "h-full min-h-0"}>
          <EmailCampaignHistory
            orgId={orgId}
            onCompose={() => setViewMode("compose-campaign")}
          />
        </div>
      ) : (

      <div
        className={`flex border border-border rounded-lg overflow-hidden ${
          showTabs ? "h-[calc(100vh-185px)]" : "h-full min-h-0"
        }`}
      >
        <div className="hidden md:block">
          <EmailSidebar
            folders={folders}
            activeFolder={activeFolder}
            onFolderSelect={handleFolderSelect}
            onCompose={handleCompose}
          />
        </div>

        <div className={`flex-1 flex flex-col min-w-0 ${selectedMessage ? "hidden md:flex" : "flex"}`}>
          <div className="md:hidden p-3 border-b border-border bg-muted/20 flex gap-2">
            <div className="flex-1 flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Active Folder</label>
              <Select value={activeFolderId || folders.find((f) => f.systemFolder === activeFolder)?.id || activeFolder} onValueChange={(val) => setActiveFolder(val)}>
                <SelectTrigger className="w-full h-9 bg-background">
                  <SelectValue placeholder="Select folder" />
                </SelectTrigger>
                <SelectContent>
                  {folders.map(f => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name.charAt(0).toUpperCase() + f.name.slice(1).toLowerCase()} {f.unreadCount ? `(${f.unreadCount})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col justify-end">
              <Button onClick={() => { setComposeMode("new"); setComposeOpen(true); }} className="h-9 bg-primary" size="icon">
                 <PlusCircle className="w-4 h-4" color="white" />
              </Button>
            </div>
          </div>
          <EmailToolbar
            selectedCount={selectedIds.length}
            totalCount={filteredMessages.length}
            allSelected={
              selectedIds.length === filteredMessages.length && filteredMessages.length > 0
            }
            onSelectAll={handleSelectAll}
            onArchive={handleArchive}
            onDelete={handleDelete}
            onMarkRead={handleMarkRead}
            onMarkUnread={handleMarkUnread}
            onRefresh={handleRefresh}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            activeAccount={activeAccount}
            onDisconnect={handleDisconnect}
            isDisconnecting={disconnectEmail.isPending}
          />

          <div className="flex-1 flex min-h-0">
            <div className={`w-full md:w-96 border-r border-border flex flex-col ${selectedMessage ? "hidden md:flex" : "flex"}`}>
              <EmailList
                messages={filteredMessages}
                selectedMessageId={selectedMessage?.id || null}
                selectedIds={selectedIds}
                onMessageSelect={handleMessageSelect}
                onToggleSelect={handleToggleSelect}
                onToggleStar={handleToggleStar}
                isLoading={isLoading}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                onLoadMore={handleLoadMore}
              />
            </div>

            <div className={`flex-1 flex-col min-w-0 h-full overflow-hidden ${selectedMessage ? "flex" : "hidden md:flex"}`}>
              <EmailViewer
                message={selectedMessage}
                onClose={() => setSelectedMessage(null)}
                onReply={handleReply}
                onReplyAll={handleReplyAll}
                onForward={handleForward}
                onDelete={handleDelete}
                onArchive={handleArchive}
                onToggleStar={() => selectedMessage && handleToggleStar(selectedMessage.id)}
                canConvertToOpportunity={Boolean(orgId) && Boolean(selectedMessage)}
                ai={orgId ? emailAi : undefined}
                onConvertToOpportunity={() => setConvertOpen(true)}
              />
            </div>
          </div>
        </div>

        <EmailComposer
          open={composeOpen}
          onOpenChange={setComposeOpen}
          mode={composeMode}
          originalMessage={composeOriginalMessage}
          ai={orgId ? emailAi : undefined}
          onSend={handleSendEmail}
          onSendCampaign={handleSendCampaign}
          onGenerateDraft={handleGenerateDraft}
          isSending={sendEmail.isPending || sendCampaign.isPending}
          orgId={orgId}
          activeGrantId={activeGrantId}
        />

        {orgId && selectedMessage ? (
          <ConvertOpportunityModal
            open={convertOpen}
            onOpenChange={setConvertOpen}
            orgId={orgId}
            source={{
              channel: "email",
              externalThreadId: String(selectedMessage.threadId || selectedMessage.id),
              suggestedTitle: `Email: ${selectedMessage.subject || "(No subject)"}`,
              contact: {
                name: selectedMessage.from?.[0]?.name || undefined,
                email: selectedMessage.from?.[0]?.email || undefined,
              },
              metadata: {
                messageId: selectedMessage.id,
                threadId: selectedMessage.threadId,
                subject: selectedMessage.subject,
              },
            }}
          />
        ) : null}
      </div>
      )}
    </div>
  )
}
