import { useQueryClient, useInfiniteQuery } from "@tanstack/react-query"
import { useApiQuery, useApiMutation, useCustomUrlApiMutation } from "./api"
import type { EmailMessage, EmailFolder } from "@/types/email"
import { OrgEmailAccount } from "@/types/Applicant.types"

export const emailKeys = {
  all: ["email"] as const,
  folders: (grantId: string) => [...emailKeys.all, "folders", grantId] as const,
  messages: (grantId: string, folderId?: string, searchQuery?: string) =>
    [...emailKeys.all, "messages", grantId, folderId, searchQuery] as const,
  message: (grantId: string, messageId: string) => [...emailKeys.all, "message", grantId, messageId] as const,
  threads: (grantId: string) => [...emailKeys.all, "threads", grantId] as const,
}

export function useEmailFolders(grantId: string | null) {
  return useApiQuery<{ data: EmailFolder[] }>(
    emailKeys.folders(grantId || "") as unknown as string[],
    `/email/folders?grantId=${grantId}`,
    {
      enabled: !!grantId,
      staleTime: 1000 * 60 * 5,
    },
  )
}

interface MessagesResponse {
  data: any[]
  nextCursor: string | null
}

export function useEmailMessages(
  grantId: string | null,
  folderId?: string,
  options?: { limit?: number; searchQuery?: string },
) {
  const buildUrl = (pageToken?: string) => {
    const params = new URLSearchParams()
    if (grantId) params.append("grantId", grantId)
    if (folderId) params.append("folderId", folderId)
    if (options?.limit) params.append("limit", options.limit.toString())
    if (options?.searchQuery) params.append("searchQuery", options.searchQuery)
    if (pageToken) params.append("pageToken", pageToken)
    return `/api/email/messages?${params.toString()}`
  }

  return useInfiniteQuery<MessagesResponse>({
    queryKey: emailKeys.messages(grantId || "", folderId, options?.searchQuery) as unknown as string[],
    queryFn: async ({ pageParam }) => {
      const response = await fetch(buildUrl(pageParam as string | undefined), {
        headers: {
          "Content-Type": "application/json",
          "x-grant-id": grantId || "",
        },
      })
      if (!response.ok) {
        throw new Error("Failed to fetch messages")
      }
      return response.json()
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor || undefined,
    enabled: !!grantId,
    staleTime: 1000 * 60,
  })
}

export function useEmailMessage(grantId: string | null, messageId: string | null) {
  return useApiQuery<{ data: EmailMessage }>(
    emailKeys.message(grantId || "", messageId || "") as unknown as string[],
    `/email/messages/${messageId}?grantId=${grantId}`,
    {
      enabled: !!grantId && !!messageId,
    },
  )
}

export function useUpdateMessage(grantId: string | null) {
  const queryClient = useQueryClient()

  return useCustomUrlApiMutation<{ data: EmailMessage }>("PUT", {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: emailKeys.messages(grantId || "") })
    },
  })
}

export function useDeleteMessage(grantId: string | null) {
  const queryClient = useQueryClient()

  return useCustomUrlApiMutation<{ success: boolean }>("DELETE", {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: emailKeys.messages(grantId || "") })
      queryClient.invalidateQueries({ queryKey: emailKeys.folders(grantId || "") })
    },
  })
}

interface SendEmailPayload {
  to: Array<{ email: string; name?: string }>
  cc?: Array<{ email: string; name?: string }>
  bcc?: Array<{ email: string; name?: string }>
  subject: string
  body: string
  replyToMessageId?: string
  attachments?: Array<{
    filename: string
    contentType: string
    size?: number
    content: string
  }>
}

export function useSendEmail(grantId: string | null) {
  const queryClient = useQueryClient()

  return useApiMutation<{ data: EmailMessage }, SendEmailPayload>("POST", `/email/send?grantId=${grantId}`, {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: emailKeys.messages(grantId || "", "sent") })
    },
  })
}

export type EmailComposeMode = "new" | "reply" | "replyAll" | "forward"

export interface GenerateEmailReplyPayload {
  orgId: string
  grantId?: string
  mode?: EmailComposeMode
  subject?: string
  currentDraft?: string
  to?: Array<{ email: string; name?: string }>
  cc?: Array<{ email: string; name?: string }>
  bcc?: Array<{ email: string; name?: string }>
  originalMessage?: {
    id?: string
    threadId?: string
    from?: Array<{ email: string; name?: string }>
    to?: Array<{ email: string; name?: string }>
    cc?: Array<{ email: string; name?: string }>
    subject?: string
    snippet?: string
    body?: string
    date?: number
  }
}

export interface GenerateEmailReplyResponse {
  success: boolean
  data: {
    draft: string
    modelUsed?: string
  }
}

export function useGenerateEmailReply() {
  return useCustomUrlApiMutation<GenerateEmailReplyResponse>("POST")
}

interface BulkUpdatePayload {
  messageIds: string[]
  action: "archive" | "delete" | "markRead" | "markUnread" | "star" | "unstar"
}

export function useBulkUpdateMessages(grantId: string | null) {
  const queryClient = useQueryClient()

  return useApiMutation<{ success: boolean }, BulkUpdatePayload>("POST", `/email/messages/bulk?grantId=${grantId}`, {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: emailKeys.messages(grantId || "") })
      queryClient.invalidateQueries({ queryKey: emailKeys.folders(grantId || "") })
    },
  })
}

export function useOrgEmailAccounts(orgId: string | null) {
  return useApiQuery<{ emailAccounts: OrgEmailAccount[] }>(
    ["org-email-accounts", orgId || ""],
    `/email/accounts?orgId=${orgId}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 60 * 2,
    },
  )
}

interface DisconnectEmailPayload {
  orgId: string
  grantId: string
}

// Disconnect a specific email account from an org
export function useDisconnectEmail() {
  const queryClient = useQueryClient()

  return useApiMutation<{ success: boolean; disconnectedEmail: string }, DisconnectEmailPayload>(
    "DELETE",
    `/email/disconnect`,
    {
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: ["org-email-accounts", variables.orgId] })
      },
    },
  )
}
