import type { CrmOpportunity } from "@/types/crm"

export function labelFromLeadSourceValue(value?: string | null) {
  const source = String(value || "").trim().toLowerCase()
  if (source === "whatsapp") return "WhatsApp"
  if (source === "email") return "Email"
  if (source === "appointment") return "Appointment"
  if (source === "phone_call") return "Phone call"
  if (source === "dm") return "DM"
  if (source === "form") return "Form"
  return "Manual"
}

export function getLeadSourceLabel(opportunity?: Partial<CrmOpportunity> | null) {
  const explicitLabel = typeof opportunity?.sourceLabel === "string" ? opportunity.sourceLabel.trim() : ""
  if (explicitLabel) return explicitLabel

  const explicitSource = typeof opportunity?.source === "string" ? opportunity.source : ""
  if (explicitSource && explicitSource.toLowerCase() !== 'manual') return labelFromLeadSourceValue(explicitSource)

  const anyOpp = opportunity as any
  const fallbackSource =
    (typeof anyOpp?.channel === "string" ? anyOpp.channel : undefined) ||
    (typeof anyOpp?.conversationLink?.channel === "string" ? anyOpp.conversationLink.channel : undefined) ||
    (typeof anyOpp?.createdFrom?.channel === "string" ? anyOpp.createdFrom.channel : undefined)

  return labelFromLeadSourceValue(fallbackSource)
}
