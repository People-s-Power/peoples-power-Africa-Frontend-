export interface EmailContact {
  email: string
  name?: string | null
}

export interface EmailList {
  id: string
  orgId: string
  createdBy: string
  name: string
  description: string
  contacts: EmailContact[]
  contactCount: number
  createdAt: string
  updatedAt: string
}

export type CampaignRecipientStatus = "pending" | "sent" | "failed"

export interface EmailCampaignRecipient {
  email: string
  name?: string | null
  status: CampaignRecipientStatus
  messageId?: string | null
  errorMessage?: string | null
  sentAt?: string | null
}

export type CampaignAudienceType = "list" | "manual"
export type CampaignStatus = "in_progress" | "completed" | "partial"

export interface EmailCampaign {
  id: string
  orgId: string
  createdBy: string
  name: string
  fromGrantId: string
  fromEmail: string
  subject: string
  body: string
  audienceType: CampaignAudienceType
  listId?: string | null
  recipients: EmailCampaignRecipient[]
  status: CampaignStatus
  totalRecipients: number
  totalSent: number
  totalFailed: number
  startedAt: string
  completedAt?: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateListPayload {
  orgId: string
  name: string
  description?: string
}

export interface AddContactsPayload {
  orgId: string
  contacts: Array<{ email: string; name?: string }>
}

export interface RemoveContactsPayload {
  orgId: string
  emails: string[]
}

export interface SendCampaignPayload {
  orgId: string
  name: string
  fromGrantId: string
  subject: string
  body: string
  audienceType: CampaignAudienceType
  listId?: string
  recipients?: Array<{ email: string; name?: string }>
}
