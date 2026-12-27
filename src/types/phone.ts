// ─── Phone number ─────────────────────────────────────────────────────────────

export type PhoneNumberWhatsappStatus =
  | "idle"
  | "moving"
  | "registering"
  | "awaiting_voice_otp"
  | "verifying"
  | "online"
  | "failed"


  export interface PhoneNumberWhatsappState {
    connected: boolean
    status: PhoneNumberWhatsappStatus
    senderSid: string | null
    wabaId: string | null
    verificationMethod: "sms" | "voice" | null
    displayName: string | null
    errorMessage: string | null
    movedToSubaccountAt: string | null
    connectedAt: string | null
    // voiceApiKeySecret is stripped server-side — never present here
    voiceTwimlAppSid?: string | null
    voiceApiKeySid?: string | null
  }



export interface PhoneNumberCapabilities {
  sms: boolean
  mms: boolean
  voice: boolean
  fax: boolean
}

export interface PhoneNumberBilling {
  monthlyRate: number
  currency: string
  twilioMonthlyRate: number
  paymentGateway: 'paystack' | 'stripe' | null
  paymentReference: string | null
  paystackAuthorizationCode: string | null
  paystackCustomerEmail: string | null
  paystackSubscriptionCode: string | null
  paystackCustomerCode: string | null
  stripeCustomerId: string | null
  stripeSubscriptionId: string | null
  stripePaymentMethodId: string | null
  billingCycleStart: string | null
  billingCycleEnd: string | null
  lastBilledAt: string | null
  consecutiveFailures: number
}

export type PhoneNumberStatus = "pending" | "active" | "suspended" | "released"

export interface PhoneNumber {
  _id: string   // you removed toJSON transform or it isn't running — use _id
  orgId: string
  purchasedBy: string
  twilioSid: string
  phoneNumber: string
  friendlyName: string
  country: string
  numberType: "local" | "toll-free" | "mobile" | "national"
  areaCode: string | null
  capabilities: PhoneNumberCapabilities
  status: PhoneNumberStatus
  statusReason: string | null
  billing: PhoneNumberBilling
  webhooksConfigured: boolean
  purchasedAt: string
  releasedAt: string | null
  label: string
  twilioAccountSid?: string | null
  whatsapp?: PhoneNumberWhatsappState

}

export interface AvailablePhoneNumber {
  phoneNumber: string
  friendlyName: string
  locality: string | null
  region: string | null
  country: string
  postalCode: string | null
  capabilities: PhoneNumberCapabilities
  monthlyRate: number
}

// ─── SMS ──────────────────────────────────────────────────────────────────────

export type SmsMessageStatus =
  | "queued"
  | "sending"
  | "sent"
  | "delivered"
  | "undelivered"
  | "failed"
  | "received"
  | "read"

export interface SmsMessage {
  // Accept both — toJSON may or may not run depending on how the backend responds
  id?: string
  _id?: string
  conversationId: string
  orgId: string
  phoneNumberId: string
  twilioSid: string | null
  direction: "inbound" | "outbound"
  from: string
  to: string
  body: string
  mediaUrls: string[]
  mediaContentTypes: string[]
  status: SmsMessageStatus
  errorCode: string | null
  errorMessage: string | null
  timestamp: string
  deliveredAt: string | null
  isBulk: boolean
  bulkJobId: string | null
  metadata: {
    numSegments?: number
    numMedia?: number
    priceAmount?: string | null
    priceCurrency?: string | null
  }
}

export interface SmsConversation {
  // Accept both — toJSON may or may not run
  id?: string
  _id?: string
  orgId: string
  phoneNumberId: string
  ourNumber: string
  contactPhone: string
  contactName: string | null
  lastMessageText: string
  lastMessageAt: string
  lastMessageDirection: "inbound" | "outbound"
  unreadCount: number
  status: "active" | "archived" | "closed"
  aiMode: "AUTO" | "AI_ACTIVE" | "HUMAN_ONLY"
  metadata: {
    tags?: string[]
    notes?: string
  }
}

// ─── Voice / calls ────────────────────────────────────────────────────────────

export type CallStatus =
  | "initiated"
  | "ringing"
  | "in-progress"
  | "completed"
  | "busy"
  | "no-answer"
  | "canceled"
  | "failed"

export interface Call {
  id?: string
  _id?: string
  orgId: string
  phoneNumberId: string
  handledBy: string | null
  twilioCallSid: string
  direction: "inbound" | "outbound"
  from: string
  to: string
  status: CallStatus
  duration: number | null
  startedAt: string | null
  answeredAt: string | null
  endedAt: string | null
  recordingUrl: string | null
  voicemailUrl: string | null
  voicemailListened: boolean
  notes: string
  metadata: {
    priceAmount?: string | null
    priceCurrency?: string | null
  }
}

// ─── Payloads ─────────────────────────────────────────────────────────────────

export interface SendSmsPayload {
  orgId: string
  phoneNumberId: string
  to: string
  body: string
  mediaUrls?: string[]
  conversationId?: string  // client-side only for cache invalidation
}

export interface BulkSmsPayload {
  orgId: string
  phoneNumberId: string
  recipients: string[]
  body: string
  scheduleAt?: string
}

export interface BulkSmsResponse {
  success: boolean
  bulkJobId: string
  sent: number
  failed: number
  scheduled?: boolean
  recipientCount?: number
}

export interface InitiatePurchasePayload {
  orgId: string
  phoneNumber: string
  label?: string
  country: string
  numberType: "local" | "toll-free" | "mobile" | "national"
  monthlyRateUsd: number
}

export interface InitiatePurchaseResponse {
  gateway: 'paystack' | 'stripe'
  authorizationUrl?: string  // Paystack
  checkoutUrl?: string       // Stripe
  sessionId?: string         // Stripe
  reference: string
  phoneNumber: string
  monthlyRateUsd: number
}

export interface ConfirmPurchasePayload {
  reference: string
  gateway: 'paystack' | 'stripe'
}

export interface VoiceTokenResponse {
  token: string
  identity: string
  ttl: number
  accountSid?: string
  phoneNumberId?: string
}

// ─── Credit balance ───────────────────────────────────────────────────────────

export interface CreditBalance {
  balanceUsdCents: number
  balanceUsd: number
}

export interface CreditTransaction {
  id: string
  orgId: string
  type: 'topup' | 'sms_debit' | 'call_debit' | 'adjustment'
  amountCents: number
  balanceAfterCents: number
  description: string
  referenceId: string | null
  createdAt: string
}

export interface CreditBalanceResponse {
  success: boolean
  balance: CreditBalance
  transactions: CreditTransaction[]
}

export interface InitiateTopUpPayload {
  orgId: string
  amountUsd: number
  userCountry?: string
}

export interface InitiateTopUpResult {
  gateway: 'stripe' | 'paystack'
  authorizationUrl?: string
  checkoutUrl?: string
  sessionId?: string
  reference: string
}
