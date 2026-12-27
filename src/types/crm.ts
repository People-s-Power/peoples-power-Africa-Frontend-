export type CrmChannel = "dm" | "whatsapp" | "email" | "appointment"
export type CrmLeadSource = CrmChannel | "manual" | "form"

export type CrmOpportunityStatus = "open" | "won" | "lost"

export type CrmNextStepOwedBy = "us" | "them"

export interface CrmSlaPolicy {
  firstResponseMinutes?: number
  nextStepHours?: number
}

export interface CrmStage {
  id: string
  pipelineId: string
  name: string
  order: number
  rule?: string
  slaPolicy?: CrmSlaPolicy
}

export interface CrmPipeline {
  id: string
  orgId: string
  name: string
  order?: number
  stages: CrmStage[]
  createdAt?: string
}

export type CrmStakeholderRole = "champion" | "decision_maker" | "influencer" | "blocker" | "other"

export interface CrmContact {
  id: string
  orgId: string
  kind: "user" | "external"
  userId?: string
  name: string
  email?: string
  phone?: string
  phones?: { label: string; number: string }[]
  companyName?: string
  socials?: Record<string, string>
}

export interface CrmStakeholder {
  contactId: string
  role: CrmStakeholderRole
  isPrimary?: boolean
  userId?: string
  contact?: Partial<CrmContact>
}

export type CrmConvertStakeholderInput =
  | {
      // Preferred: already-resolved CRM contact id (Mongo ObjectId).
      contactId: string
      role?: CrmStakeholderRole | string
      isPrimary?: boolean
    }
  | {
      // Legacy/UX-friendly: provide details and let the CRM layer find/create a contact first.
      name: string
      email?: string
      phone?: string
      phones?: { label: string; number: string }[]
      role?: CrmStakeholderRole | string
      isPrimary?: boolean
    }

export interface CrmNextStep {
  type: string
  summary: string
  owedBy: CrmNextStepOwedBy
  assigneeUserId?: string
  dueAt: string
  status: "pending" | "done" | "overdue"
}

export interface CrmConversationLink {
  opportunityId: string
  channel: CrmChannel
  externalThreadId: string
  metadata?: Record<string, any>
}

export interface CrmAsset {
  id: string
  name: string
  url: string
  type: "file" | "image" | "video" | "document" | "resource"
  origin: "form_submission" | "form_resource" | "appointment_booking" | "activity_attachment"
  sourceLabel: string
  fieldLabel?: string
  activityId?: string
  appointmentId?: string
  mimeType?: string
  sizeBytes?: number
  createdAt?: string
}

export interface CrmLeadAppointment {
  id: string
  status?: string
  mode?: string
  category?: string
  reason?: string
  location?: string
  room?: string
  phone?: string
  source?: string
  date?: string
  time?: string
  duration?: number
  timezone?: string
  participantUserId?: string
  meetingProvider?: string
  meetingJoinUrl?: string
  paymentStatus?: string
  paymentAmount?: number
  paymentCurrency?: string
  paymentDescription?: string
  paymentReference?: string
  paymentGateway?: string
  paidAt?: string
  completedAt?: string
  createdAt?: string
  updatedAt?: string
  startAtUtc?: string
  endAtUtc?: string
  guest?: {
    name?: string
    email?: string
    phone?: string
  }
}

export interface CrmLeadPayment {
  id: string
  kind?: string
  source?: string
  amount: number
  currency?: string
  reference?: string
  paymentMethod?: string
  description?: string
  actorName?: string
  payerEmail?: string
  appointmentId?: string
  formId?: string
  formTitle?: string
  paidAt?: string
  createdAt?: string
}

export interface CrmOpportunity {
  id: string
  orgId: string
  pipelineId: string
  stageId: string
  title: string
  value?: number
  currency?: string
  probability?: number
  status: CrmOpportunityStatus
  userId?: string
  email?: string
  phone?: string
  phones?: { label: string; number: string }[]
  contact?: Partial<CrmContact>
  ownerUserId?: string
  stakeholders?: CrmStakeholder[]
  nextStep?: CrmNextStep
  source?: CrmLeadSource | string
  sourceLabel?: string
  sourceFormId?: string
  sourceFormTitle?: string
  submittedForm?: CrmSubmittedForm
  assets?: CrmAsset[]
  appointments?: CrmLeadAppointment[]
  payments?: CrmLeadPayment[]
  lastActivityAt?: string
  createdAt?: string
  updatedAt?: string
}

export interface CrmActivityEvent {
  id: string
  opportunityId: string
  orgId: string
  type: "message" | "note" | "stage_change" | "appointment" | "task" | "file" | "call"
  payload?: Record<string, any>
  actorId?: string
  createdAt: string
}

export interface CrmConvertInput {
  orgId: string
  pipelineId?: string
  ownerUserId?: string
  title?: string
  nextStep?: Partial<Pick<CrmNextStep, "type" | "summary" | "owedBy" | "assigneeUserId" | "dueAt">>
  stakeholders?: CrmConvertStakeholderInput[]
  conversationLink?: {
    channel: CrmChannel
    externalThreadId: string
    metadata?: Record<string, any>
  }
}

export interface CrmTag {
  id: string
  _id?: string
  orgId: string
  name: string
  key?: string
  color?: string
  createdByUserId?: string
  createdAt?: string
  updatedAt?: string
}

export interface CrmContactType {
  id: string
  _id?: string
  orgId: string
  name: string
  key?: string
  description?: string
  createdByUserId?: string
  createdAt?: string
  updatedAt?: string
}

export interface CrmContactMeta {
  tags: CrmTag[]
  contactTypes: CrmContactType[]
}

export interface CrmFormField {
  id: string
  label: string
  type: "text" | "email" | "tel" | "date" | "select" | "textarea" | "number" | "url" | "file" | "image" | "video" | "resource"
  required: boolean
  placeholder?: string
  options?: string[]
  validation?: {
    min?: number
    max?: number
    step?: number
  }
  mapping: "name" | "firstName" | "surname" | "email" | "phone" | "companyName" | "message" | "none"
}

export interface CrmSubmittedFormField {
  id: string
  label: string
  type: CrmFormField["type"] | string
  required: boolean
  mapping: CrmFormField["mapping"] | string
  options?: string[]
  value?: any
}

export interface CrmSubmittedForm {
  formId?: string
  title?: string
  submittedAt?: string
  updatedAt?: string
  fields: CrmSubmittedFormField[]
}

export interface CrmForm {
  id?: string
  _id?: string
  orgId: string
  title: string
  description?: string
  slug: string
  contactTypeId?: string
  redirectUrl?: string
  resources?: { name: string; url: string; type?: string }[]
  requireConsent?: boolean
  termsUrl?: string
  privacyUrl?: string
  requirePayment?: boolean
  paymentAmount?: number
  paymentCurrency?: string
  paymentDescription?: string
  paymentOptions?: {
    id: string
    amount: number
    currency?: string
    description: string
  }[]
  fields: CrmFormField[]
  isActive: boolean
  successMessage?: string
  ctaText?: string
  ctaColor?: string
  theme?: Record<string, any>
}
