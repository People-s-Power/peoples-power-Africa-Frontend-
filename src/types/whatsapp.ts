// WhatsApp domain types matching backend schemas

export type ConversationAiMode = "AI_ACTIVE" | "HUMAN_ONLY" | "AUTO"

export interface Conversation {
  id: string
  orgId?: string
  userId?: string
  customerPhone: string
  customerName: string | null
  aiMode?: ConversationAiMode
  aiModeEnabled?: boolean
  lastMessageText: string
  lastMessageAt: string
  unreadCount: number
  status: "active" | "archived" | "closed"
  metadata: {
    customerProfilePicUrl?: string
    aiMode?: ConversationAiMode
    aiModeEnabled?: boolean
    tags?: string[]
    notes?: string
  }
  createdAt: string
  updatedAt: string
}

export interface Message {
  id: string
  conversationId: string
  orgId?: string
  userId?: string
  twilioMessageSid: string
  direction: "inbound" | "outbound"
  from: string
  to: string
  body: string
  mediaUrls: string[]
  mediaContentTypes: string[]
  status: "queued" | "sending" | "sent" | "delivered" | "read" | "failed" | "undelivered"
  errorCode: string | null
  errorMessage: string | null
  timestamp: string
  deliveredAt: string | null
  readAt: string | null
  metadata: {
    twilioAccountSid?: string
    twilioSubaccountSid?: string
    priceAmount?: string
    priceCurrency?: string
    numSegments?: number
    numMedia?: number
  }
  createdAt: string
  updatedAt: string
}

export interface MessageTemplate {
  id: string
  orgId?: string | null
  userId?: string
  subaccountSid?: string | null
  name: string
  content: string
  category: "MARKETING" | "UTILITY" | "AUTHENTICATION"
  language: string
  variables: Array<{
    key: string
    name: string
    example: string
  }>
  status: "pending" | "approved" | "rejected" | "paused" | "received"
  twilioContentSid: string | null
  metaTemplateId: string | null
  isDefault: boolean
  rejectionReason: string | null
  approvedAt: string | null
  lastUsedAt: string | null
  usageCount: number
  components: {
    headerType?: string
    headerText?: string
    headerMediaUrl?: string
    footerText?: string
    buttons?: Array<{
      type: string
      text: string
      url?: string
      phoneNumber?: string
    }>
  }
  createdAt: string
  updatedAt: string
}

export interface SendMessagePayload {
  orgId: string
  conversationId: string
  body: string
  mediaUrls?: string[]
}

export interface SendTemplatePayload {
  orgId: string
  customerPhone: string
  templateId: string
  variableValues?: Record<string, string>
}

export interface CreateTemplatePayload {
  orgId: string
  name: string
  content: string
  category: "MARKETING" | "UTILITY" | "AUTHENTICATION"
  language?: string
  variables?: Array<{ key: string; name: string; example: string }>
  isDefault?: boolean
}

export interface CreateConversationPayload {
  orgId: string
  customerPhone: string
  templateId: string
  variableValues?: Record<string, string>
}

export interface NewConversationPayload extends SendTemplatePayload {
  customerName?: string
}

export interface WhatsAppStatus {
  connected: boolean
  status?: 'CREATING' | 'ONLINE' | 'OFFLINE' | 'PAUSED' | 'DELETED'
  statusMessage?: string
  message?: string
  sender?: {
    sid: string
    senderId: string
    status: string
    configuration: any
    profile: any
  }
  user: {
    whatsappNumber: string | null
    whatsappDisplayName: string | null
    whatsappWabaId?: string | null
  }
  statistics?: {
    totalConversations: number
    unreadMessages: number
  }
  checkedAt?: string
}

export interface ConversationAiStateResponse {
  mode?: ConversationAiMode
}


export interface TwilioNumberEligibleForWhatsapp {
  id: string
  phoneNumber: string
  label: string
  capabilities: { sms: boolean; mms: boolean; voice: boolean; fax: boolean }
  whatsappStatus: string
  whatsappConnected: boolean
}

export interface ConnectTwilioNumberPayload {
  orgId: string
  phoneNumberId: string
  displayName: string
  wabaId?: string
}

export interface ConnectTwilioNumberResponse {
  success: boolean
  phoneNumberId: string
  senderId: string
  phoneNumber: string
  status: string
  verificationMethod: "sms" | "voice"
  requiresVoiceOtp: boolean
  subaccountSid: string
}

export interface VerifyTwilioNumberPayload {
  orgId: string
  phoneNumberId: string
  verificationCode: string
}

export interface TwilioNumberWhatsappStatusResponse {
  success: boolean
  status: string
  connected: boolean
  twilioStatus?: string
}

export type BroadcastAudienceType = "existing" | "new"
export type BroadcastStatus = "in_progress" | "completed" | "partial"

export interface BroadcastRecipient {
  phone: string
  name?: string | null
  conversationId?: string | null
  status: "pending" | "sent" | "failed"
  resultConversationId?: string | null
  errorMessage?: string | null
}

export interface Broadcast {
  id: string
  orgId: string
  userId: string
  name: string
  audienceType: BroadcastAudienceType
  recipients: BroadcastRecipient[]
  templateId: string
  variableValues: Record<string, string>
  status: BroadcastStatus
  totalSent: number
  totalFailed: number
  sentAt: string
  createdAt: string
  updatedAt: string
}

export interface SendBroadcastPayload {
  orgId: string
  name: string
  audienceType: BroadcastAudienceType
  recipients: Array<{
    phone: string
    name?: string
    conversationId?: string
  }>
  templateId: string
  variableValues?: Record<string, string>
}
