import withWorkspaceProviders from "@/workspace/withWorkspaceProviders"
import React, { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/router"
import { useRecoilValue } from "recoil"
import authGuard from "hooks/authGuard"
import FrontLayout from "layout/FrontLayout"
import { UserAtom } from "atoms/UserAtom"
import { useApiQuery } from "@/hooks/backend-api-query"
import {
	ArrowLeft,
	History,
	User,
	Mail,
	Phone,
	ExternalLink,
	Download,
	Edit3,
	FileText,
	ImageIcon,
	Settings,
	MoreHorizontal,
	MessageSquare,
	MessageCircle,
	Paperclip,
	Video,
	CalendarDays,
	Calendar,
	ChevronLeft,
	ChevronDown,
	Search,
	Pencil,
	Plus,
	Check,
	X as XIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
	useCrmActivity,
	useCrmAddNote,
	useCrmCloseOpportunity,
	useCrmOpportunity,
	useCrmOpportunities,
	useCrmPatchOpportunity,
	useCrmPatchContact,
	useCrmPipelines,
	useCrmRecordActivity,
} from "@/hooks/use-crm"
import { getLeadSourceLabel } from "@/crm/lead-source"
import { PipelineActivityTimeline } from "@/components/crm/PipelineActivityTimeline"
import { CrmStageProgressBar } from "@/components/crm/CrmStageProgressBar"
import { format } from "date-fns"
import { TasksAtAGlance } from "@/components/crm/TasksAtAGlance"
import { cn } from "@/lib/utils"
import { useQuery } from "@apollo/client"
import { GET_ORGANIZATION } from "@/workspace/apollo/queries/orgQuery"
import { GET_USERS } from "@/workspace/apollo/queries/userQuery"
import { GET_TASKS, NEW_TASK, TASKS_FETCH_LIMIT } from "@/workspace/apollo/queries/taskQuery"
import { apollo } from "apollo"
import { toast } from "sonner"
import { EmailComposer } from "@/components/emails/email-composer"
import { useOrgEmailAccounts, useSendEmail } from "@/hooks/use-email"
import { WhatsAppComposerModal, PlatformMessageComposerModal } from "@/components/crm/LeadComposerModals"
import { useSendWhatsAppMessage, useStartNewConversation, useWhatsAppConversations, useWhatsAppStatus } from "@/hooks/use-whatsapp"
import { useOrgPhoneNumbers } from "@/hooks/use-phone"
import { BulkSmsModal } from "@/components/phone/bulk-sms-modal"
import AppointmentModal from "@/components/modals/AppointmentModal"
import { CalendlyScheduler } from "@/components/crm/CalendlyScheduler"
import { RCCallButton } from "@/components/crm/RingCentralWidget"
import { useVoiceContext } from "@/context/VoiceContext"
import { useWebRTCContext } from "@/context/WebRTCContext"
import { useActiveProfile } from "@/hooks/use-active-profile"
import { socket } from "@/lib/app-socket"
import axios from "axios"
import { print } from "graphql"
import { SERVER_URL } from "@/utils/constants"
import { TASK_ACTION_OPTIONS } from "@/lib/task-options"
import { useTaskActionSettings } from "@/hooks/use-task-action-settings"
import type { CrmAsset, CrmLeadAppointment, CrmLeadPayment, CrmSubmittedFormField } from "@/types/crm"

function getMessageChannelMeta(channel?: string) {
	const normalized = String(channel || "messages")
		.trim()
		.toLowerCase()
	if (normalized === "whatsapp") {
		return { label: "WhatsApp", query: "whatsapp", className: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100" }
	}
	if (normalized === "sms" || normalized === "phone") {
		return { label: "SMS", query: "sms", className: "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100" }
	}
	if (normalized === "email") {
		return { label: "Email", query: "emails", className: "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100" }
	}
	return { label: "Messages", query: "messages", className: "border-slate-200 bg-white text-slate-600 hover:bg-slate-100" }
}

function normalizePhoneDigits(value?: string): string {
	return String(value || "").replace(/\D/g, "")
}

function dedupeEmailList(emails: Array<string | null | undefined>): string[] {
	const seen = new Set<string>()

	return emails.filter((email): email is string => {
		const normalized = String(email || "")
			.trim()
			.toLowerCase()
		if (!normalized || seen.has(normalized)) return false
		seen.add(normalized)
		return true
	})
}

function isRoleLikeLabel(value: string): boolean {
	const normalized = String(value || "")
		.trim()
		.toLowerCase()
	return ["admin", "administrator", "editor", "author", "member", "staff", "operator", "professional", "pending"].includes(normalized)
}

function resolveStaffName(person: any): string {
	const directName = typeof person?.name === "string" ? person.name.trim() : ""
	const fullName = [person?.firstName, person?.lastName].filter(Boolean).join(" ").trim()
	const otherName = typeof person?.otherName === "string" ? person.otherName.trim() : ""
	const nestedUser = person?.user || person?.userId
	const nestedName =
		(typeof nestedUser?.name === "string" ? nestedUser.name.trim() : "") || [nestedUser?.firstName, nestedUser?.lastName].filter(Boolean).join(" ").trim()
	const nestedOtherName = typeof nestedUser?.otherName === "string" ? nestedUser.otherName.trim() : ""
	const email = (typeof person?.email === "string" ? person.email.trim() : "") || (typeof nestedUser?.email === "string" ? nestedUser.email.trim() : "")
	const roleLabel = [person?.orgRole, person?.role, nestedUser?.orgRole, nestedUser?.role].map((value) => String(value || "").trim()).find(Boolean) || ""

	if (directName && !isRoleLikeLabel(directName) && directName.toLowerCase() !== roleLabel.toLowerCase()) {
		return directName
	}

	return fullName || otherName || nestedName || nestedOtherName || directName || email || ""
}

function normalizeLeadStatus(value: unknown): "open" | "won" | "lost" | "" {
	const normalized = String(value || "")
		.trim()
		.toLowerCase()
	if (normalized === "open" || normalized === "won" || normalized === "lost") return normalized
	return ""
}

function getLeadIdentityLabel(opportunity: any): string {
	if (!opportunity) return "Lead"

	const first = (values: Array<unknown>) => values.map((value) => (typeof value === "string" ? value.trim() : "")).find(Boolean) || ""

	return (
		first([
			opportunity?.contact?.name,
			opportunity?.primaryContact?.name,
			opportunity?.lead?.name,
			opportunity?.customer?.name,
			opportunity?.leadName,
			opportunity?.customerName,
			opportunity?.contactName,
			opportunity?.name,
			opportunity?.title,
			opportunity?.contact?.email,
			opportunity?.email,
			opportunity?.contact?.phone,
			opportunity?.phone,
		]) || "Lead"
	)
}

function stripLeadTitlePrefix(value?: string): string {
	return String(value || "")
		.replace(/^Lead:\s*/i, "")
		.trim()
}

function getLeadDisplayName(opportunity: any): string {
	if (!opportunity) return ""
	return stripLeadTitlePrefix(opportunity?.title) || stripLeadTitlePrefix(getLeadIdentityLabel(opportunity)) || "Lead"
}

function toDateTimeInputValue(value?: string): string {
	const fallback = new Date(Date.now() + 24 * 60 * 60 * 1000)
	const parsed = value ? new Date(value) : fallback
	const safeDate = Number.isNaN(parsed.getTime()) ? fallback : parsed
	return format(safeDate, "yyyy-MM-dd'T'HH:mm")
}

function normalizeTaskText(value?: string): string {
	return String(value || "")
		.trim()
		.toLowerCase()
}

function normalizeTaskDate(value?: string): string {
	const raw = String(value || "").trim()
	if (!raw) return ""
	if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
	const parsed = new Date(raw)
	if (Number.isNaN(parsed.getTime())) return raw
	return format(parsed, "yyyy-MM-dd")
}

function tasksRepresentSameWork(
	left: {
		summary?: string
		dueAt?: string
		assigneeName?: string
		priority?: string
	},
	right: {
		summary?: string
		dueAt?: string
		assigneeName?: string
		priority?: string
	},
): boolean {
	return (
		normalizeTaskText(left.summary) === normalizeTaskText(right.summary) &&
		normalizeTaskDate(left.dueAt) === normalizeTaskDate(right.dueAt) &&
		normalizeTaskText(left.assigneeName) === normalizeTaskText(right.assigneeName) &&
		normalizeTaskText(left.priority) === normalizeTaskText(right.priority)
	)
}

function formatAssetSize(bytes?: number): string {
	if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return ""
	if (bytes < 1024) return `${bytes} B`
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
	if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
	return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

function getAssetOriginLabel(origin?: CrmAsset["origin"]): string {
	if (origin === "form_submission") return "Client upload"
	if (origin === "form_resource") return "Shared resource"
	if (origin === "appointment_booking") return "Appointment file"
	if (origin === "activity_attachment") return "Sent attachment"
	return "Attachment"
}

function getAssetTypeLabel(type?: CrmAsset["type"]): string {
	if (type === "image") return "Image"
	if (type === "video") return "Video"
	if (type === "document") return "Document"
	if (type === "resource") return "Resource"
	return "File"
}

function isCoreSubmittedFieldMapping(mapping?: string): boolean {
	return ["name", "email", "phone", "companyName"].includes(String(mapping || "").trim())
}

function isFileLikeSubmittedField(type?: string): boolean {
	return ["file", "image", "video", "resource"].includes(
		String(type || "")
			.trim()
			.toLowerCase(),
	)
}

function hasSubmittedFieldValue(value: any): boolean {
	if (value === undefined || value === null) return false
	if (typeof value === "string") return value.trim().length > 0
	if (Array.isArray(value)) return value.some((entry) => hasSubmittedFieldValue(entry))
	if (typeof value === "object") {
		const url = String(value.url || value.href || value.src || "").trim()
		if (url) return true
		return Object.values(value).some((entry) => hasSubmittedFieldValue(entry))
	}
	return true
}

function resolveSubmittedFieldFileUrl(value: any): string {
	if (!value) return ""
	if (typeof value === "string") return value.trim()
	if (typeof value === "object") {
		return String(value.url || value.href || value.src || "").trim()
	}
	return ""
}

function resolveSubmittedFieldFileName(value: any, fallback?: string): string {
	if (value && typeof value === "object") {
		const explicit = String(value.name || value.fileName || value.filename || "").trim()
		if (explicit) return explicit
	}
	return String(fallback || "Attachment").trim() || "Attachment"
}

function formatSubmittedFieldValue(value: any): string {
	if (value === undefined || value === null) return "No response"
	if (typeof value === "string") return value.trim() || "No response"
	if (typeof value === "number" || typeof value === "boolean") return String(value)
	if (Array.isArray(value)) {
		const rendered = value.map((entry) => formatSubmittedFieldValue(entry)).filter(Boolean)
		return rendered.length > 0 ? rendered.join(", ") : "No response"
	}
	if (typeof value === "object") {
		const fileUrl = resolveSubmittedFieldFileUrl(value)
		if (fileUrl) return resolveSubmittedFieldFileName(value)
		try {
			return JSON.stringify(value)
		} catch {
			return "Submitted response"
		}
	}
	return String(value)
}

function extractFileExtension(value?: string): string {
	const raw = String(value || "").trim()
	if (!raw) return ""
	const clean = raw.split("?")[0].split("#")[0]
	const tail = clean.split("/").filter(Boolean).pop() || clean
	const match = tail.match(/\.([a-z0-9]{2,8})$/i)
	return match ? match[1].toLowerCase() : ""
}

function extensionFromMimeType(mimeType?: string): string {
	const normalized = String(mimeType || "")
		.trim()
		.toLowerCase()
	if (!normalized) return ""
	if (normalized === "application/pdf") return "pdf"
	if (normalized === "image/jpeg") return "jpg"
	if (normalized === "image/png") return "png"
	if (normalized === "image/webp") return "webp"
	if (normalized === "image/gif") return "gif"
	if (normalized === "video/mp4") return "mp4"
	if (normalized.includes("word")) return "docx"
	if (normalized.includes("sheet") || normalized.includes("excel")) return "xlsx"
	if (normalized.includes("presentation")) return "pptx"
	if (normalized.includes("csv")) return "csv"
	if (normalized.startsWith("text/plain")) return "txt"
	const slashIndex = normalized.indexOf("/")
	return slashIndex >= 0 ? normalized.slice(slashIndex + 1).replace(/[^a-z0-9]/g, "") : ""
}

function buildAssetDownloadName(asset: CrmAsset): string {
	const baseName = String(asset.name || "").trim() || "attachment"
	if (extractFileExtension(baseName)) return baseName
	const extension = extractFileExtension(asset.url) || extensionFromMimeType(asset.mimeType)
	return extension ? `${baseName}.${extension}` : baseName
}

function normalizeActivityKind(value?: string): string {
	return String(value || "")
		.trim()
		.toLowerCase()
}

function formatAppointmentStatusLabel(value?: string): string {
	const normalized = String(value || "").trim()
	if (!normalized) return "Unknown"
	return normalized
		.toLowerCase()
		.replace(/_/g, " ")
		.replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function formatMoneyValue(amount?: number, currency?: string): string {
	const numericAmount = Number(amount || 0)
	const normalizedCurrency =
		String(currency || "NGN")
			.trim()
			.toUpperCase() || "NGN"
	return `${normalizedCurrency} ${numericAmount.toLocaleString("en-US", {
		minimumFractionDigits: Number.isInteger(numericAmount) ? 0 : 2,
		maximumFractionDigits: 2,
	})}`
}

function formatPaymentSourceLabel(value?: string): string {
	const normalized = String(value || "").trim()
	if (!normalized) return "Payment"
	return normalized
		.replace(/_/g, " ")
		.toLowerCase()
		.replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function normalizeAppointmentMeetingProvider(value?: string): "experthub" | "zoom" | "microsoft teams" | "" {
	const normalized = String(value || "")
		.trim()
		.toLowerCase()
	if (!normalized) return ""
	if (normalized === "experthub" || normalized === "experthub video call" || normalized === "experthub-video-call" || normalized === "platform") {
		return "experthub"
	}
	if (normalized === "zoom") return "zoom"
	if (normalized === "microsoft teams" || normalized === "microsoft-teams" || normalized === "teams") return "microsoft teams"
	return ""
}

function normalizeSubmittedFieldDraftValue(field: CrmSubmittedFormField): any {
	if (field.value === undefined || field.value === null) {
		return isFileLikeSubmittedField(field.type) ? null : ""
	}
	return field.value
}

function getSavedSubmittedFieldValue(
	field: CrmSubmittedFormField,
	fieldDraft: Record<string, any>,
	coreValues: { title: string; email: string; phone: string; companyName: string },
): any {
	const mapping = String(field.mapping || "").trim()
	if (mapping === "name") return coreValues.title
	if (mapping === "email") return coreValues.email
	if (mapping === "phone") return coreValues.phone
	if (mapping === "companyName") return coreValues.companyName
	return fieldDraft[field.id]
}

function buildSubmittedFormResponsePatch(
	fields: CrmSubmittedFormField[],
	fieldDraft: Record<string, any>,
	coreValues: { title: string; email: string; phone: string; companyName: string },
): Record<string, any> {
	const response: Record<string, any> = {}
	fields.forEach((field) => {
		if (!field.id) return
		response[field.id] = getSavedSubmittedFieldValue(field, fieldDraft, coreValues)
	})
	return response
}

function buildSubmittedCustomFieldsPatch(
	fields: CrmSubmittedFormField[],
	fieldDraft: Record<string, any>,
	coreValues: { title: string; email: string; phone: string; companyName: string },
): Record<string, any> {
	const customFields: Record<string, any> = {}
	fields.forEach((field) => {
		if (!field.label || isCoreSubmittedFieldMapping(field.mapping)) return
		customFields[field.label] = getSavedSubmittedFieldValue(field, fieldDraft, coreValues)
	})
	return customFields
}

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

function WhatsAppIcon({ size = 16, className }: { size?: number; className?: string }) {
	return (
		<svg viewBox="0 0 24 24" width={size} height={size} fill="#16a34a" color="#16a34a" className={className}>
			<path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.067 2.877 1.215 3.076.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
		</svg>
	)
}

const PHONE_LABELS = ["Primary", "Mobile", "WhatsApp", "Work", "Home", "Other"] as const

const LeadDetailPage = (): JSX.Element => {
	const router = useRouter()
	const currentUser = useRecoilValue(UserAtom)
	const { activeProfile } = useActiveProfile()
	const { startCall } = useWebRTCContext()
	const id = Array.isArray(router.query.id) ? router.query.id[0] : String(router.query.id || "")
	const orgId = Array.isArray(router.query.page) ? router.query.page[0] : String(router.query.page || "")
	const returnTabRaw = Array.isArray(router.query.returnTab) ? router.query.returnTab[0] : router.query.returnTab
	const requestedReturnTab = String(returnTabRaw || "").trim().toLowerCase()
	const returnTab = requestedReturnTab === "contacts" || requestedReturnTab === "tasks" ? requestedReturnTab : "pipeline"
	const routePipelineId = Array.isArray(router.query.pipelineId) ? router.query.pipelineId[0] : String(router.query.pipelineId || "")
	const routeLeadStatusRaw = Array.isArray(router.query.leadStatus) ? router.query.leadStatus[0] : router.query.leadStatus
	const routeLeadStatus = normalizeLeadStatus(routeLeadStatusRaw)

	const oppQuery = useCrmOpportunity(orgId, id)
	const opportunity = oppQuery.data
	const pipelinesQuery = useCrmPipelines(orgId)
	const activityQuery = useCrmActivity(orgId, id)
	const relatedLeadsQuery = useCrmOpportunities(
		orgId,
		routePipelineId || opportunity?.pipelineId,
		routeLeadStatus || normalizeLeadStatus(opportunity?.status) || "open",
	)
	const addNote = useCrmAddNote(orgId)
	const patchOpportunity = useCrmPatchOpportunity(orgId)
	const patchContact = useCrmPatchContact(orgId)
	const closeOpportunity = useCrmCloseOpportunity(orgId)
	const recordActivity = useCrmRecordActivity(orgId)
	const activity = useMemo(() => {
		const list = Array.isArray(activityQuery.data) ? activityQuery.data : []
		const sorted = list.slice().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

		return sorted.filter((event, index, all) => {
			if (event.type !== "task") return true

			const payload = (event as any)?.payload || {}
			if (payload?.kind !== "next_step") return true

			const nextSummary = String(payload?.to?.summary || payload?.summary || "")
				.trim()
				.toLowerCase()
			if (!nextSummary) return true

			const matchingTaskRecord = all.find((candidate, candidateIndex) => {
				if (candidateIndex === index || candidate.type !== "task") return false
				const candidatePayload = (candidate as any)?.payload || {}
				if (candidatePayload?.kind !== "task_record") return false
				const candidateSummary = String(candidatePayload?.summary || candidatePayload?.title || "")
					.trim()
					.toLowerCase()
				if (!candidateSummary || candidateSummary !== nextSummary) return false

				const delta = Math.abs(new Date(candidate.createdAt).getTime() - new Date(event.createdAt).getTime())
				return Number.isFinite(delta) && delta <= 2 * 60 * 1000
			})

			return !matchingTaskRecord
		})
	}, [activityQuery.data])

	const { pipeline, stageName, allStages } = useMemo(() => {
		const pipelines = Array.isArray(pipelinesQuery.data) ? pipelinesQuery.data : []
		const p = pipelines.find((pipe) => pipe.id === opportunity?.pipelineId)
		const stage = p?.stages?.find((s) => s.id === opportunity?.stageId)
		return {
			pipeline: p,
			stageName: stage?.name || "Stage",
			allStages: p?.stages || [],
		}
	}, [pipelinesQuery.data, opportunity?.pipelineId, opportunity?.stageId])

	const sourceLabel = useMemo(() => getLeadSourceLabel(opportunity), [opportunity])
	const leadDisplayName = useMemo(() => getLeadDisplayName(opportunity), [opportunity])
	const leadContactId = useMemo(() => {
		const stakeholder = opportunity?.stakeholders?.find((s) => s?.isPrimary) || opportunity?.stakeholders?.[0]
		return (
			String(stakeholder?.contactId || "").trim() ||
			String((opportunity as any)?.contact?.id || "").trim() ||
			String((opportunity as any)?.contactId || "").trim() ||
			String((opportunity as any)?.primaryContact?.id || "").trim() ||
			String((opportunity as any)?.customer?.id || "").trim() ||
			""
		)
	}, [opportunity])

	const initials = useMemo(() => {
		const name = leadDisplayName || "Lead"
		return name
			.split(" ")
			.map((n) => n[0])
			.join("")
			.slice(0, 2)
			.toUpperCase()
	}, [leadDisplayName])
	const leadIdentityLabel = useMemo(() => getLeadIdentityLabel(opportunity), [opportunity])
	const leadAssets = useMemo(() => {
		const list = Array.isArray(opportunity?.assets) ? opportunity.assets : []
		const seen = new Set<string>()
		return list.filter((asset) => {
			const key = `${asset.origin}|${asset.activityId || ""}|${asset.appointmentId || ""}|${asset.url || ""}|${asset.name || ""}`.toLowerCase()
			if (!asset?.id || seen.has(key)) return false
			seen.add(key)
			return true
		})
	}, [opportunity?.assets])
	const submittedFormFields = useMemo(
		() => (Array.isArray(opportunity?.submittedForm?.fields) ? opportunity.submittedForm.fields : []),
		[opportunity?.submittedForm?.fields],
	)
	const editableSubmittedFormFields = useMemo(() => submittedFormFields.filter((field) => !isCoreSubmittedFieldMapping(field.mapping)), [submittedFormFields])
	const hasSubmittedFormAsset = useMemo(() => submittedFormFields.some((field) => hasSubmittedFieldValue(field.value)), [submittedFormFields])
	const assetItemCount = leadAssets.length + (hasSubmittedFormAsset ? 1 : 0)
	const leadAppointments = useMemo<CrmLeadAppointment[]>(() => {
		const appointments = Array.isArray(opportunity?.appointments) ? opportunity.appointments : []
		return [...appointments].sort((left, right) => {
			const leftTime = new Date(left.startAtUtc || left.createdAt || 0).getTime()
			const rightTime = new Date(right.startAtUtc || right.createdAt || 0).getTime()
			return rightTime - leftTime
		})
	}, [opportunity?.appointments])
	const leadPayments = useMemo<CrmLeadPayment[]>(() => {
		const payments = Array.isArray(opportunity?.payments) ? opportunity.payments : []
		return [...payments].sort((left, right) => {
			const leftTime = new Date(left.paidAt || left.createdAt || 0).getTime()
			const rightTime = new Date(right.paidAt || right.createdAt || 0).getTime()
			return rightTime - leftTime
		})
	}, [opportunity?.payments])

	const [note, setNote] = useState("")
	const [isLeadSearchOpen, setIsLeadSearchOpen] = useState(false)
	const [leadSearchQuery, setLeadSearchQuery] = useState("")
	const leadSearchRef = useRef<HTMLDivElement | null>(null)
	const [isEditingTitle, setIsEditingTitle] = useState(false)
	const [editedTitle, setEditedTitle] = useState("")
	const [activeComposerTab, setActiveComposerTab] = useState<
		"notes" | "activity" | "tasks" | "assets" | "messages" | "calls" | "email" | "appointments" | "payments"
	>("activity")
	useEffect(() => {
		if (router.query.view === "activity") setActiveComposerTab("activity")
	}, [id, router.query.view])
	const [isEmailComposerOpen, setIsEmailComposerOpen] = useState(false)
	const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false)
	const [isStageMoveDialogOpen, setIsStageMoveDialogOpen] = useState(false)
	const [targetStageId, setTargetStageId] = useState("")
	const [stageNextStepSummary, setStageNextStepSummary] = useState("")
	const [stageNextStepDueAt, setStageNextStepDueAt] = useState(toDateTimeInputValue())
	const [commDialog, setCommDialog] = useState<{ open: boolean; type: "invite" | "no-phone" | "no-email"; channel?: string }>({ open: false, type: "invite" })

	// Inline edit states for email and phones
	type PhoneEntry = { label: string; number: string }
	const [editingEmail, setEditingEmail] = useState(false)
	const [emailDraft, setEmailDraft] = useState("")
	const [isSavingEmail, setIsSavingEmail] = useState(false)
	const [editingPhones, setEditingPhones] = useState(false)
	const [phonesDraft, setPhonesDraft] = useState<PhoneEntry[]>([])
	const [isSavingPhones, setIsSavingPhones] = useState(false)

	// Inline composer modal states
	const [isWhatsAppComposerOpen, setIsWhatsAppComposerOpen] = useState(false)
	const [isSmsComposerOpen, setIsSmsComposerOpen] = useState(false)
	const [isPlatformMsgComposerOpen, setIsPlatformMsgComposerOpen] = useState(false)
	const [isAppointmentModalOpen, setIsAppointmentModalOpen] = useState(false)
	const [isSubmittedFormDialogOpen, setIsSubmittedFormDialogOpen] = useState(false)
	const [isPlatformMsgSending, setIsPlatformMsgSending] = useState(false)
	const [isCalendarOpen, setIsCalendarOpen] = useState(false)
	const [expandedCalendarEventId, setExpandedCalendarEventId] = useState<string | null>(null)
	const [calendarViewDate, setCalendarViewDate] = useState(() => new Date())
	const [orgAppointments, setOrgAppointments] = useState<CrmLeadAppointment[]>([])

	useEffect(() => {
		if (!isCalendarOpen) return
		let isMounted = true

		const fetchOrgAppointments = async () => {
			const orgId = activeProfile?.type === "org" ? String(activeProfile?.id) : ""
			if (!orgId) return

			try {
				const response = await axios.get(`${SERVER_URL}/api/v5/appointments`, {
					params: { orgId, _ts: Date.now() },
					headers: { "x-acting-as": `org:${orgId}` },
				})
				if (!isMounted) return

				const rawAppts = Array.isArray(response.data)
					? response.data
					: Array.isArray(response.data?.appointments)
						? response.data.appointments
						: Array.isArray(response.data?.data)
							? response.data.data
							: []

				const mapped = rawAppts.map((a: any) => {
					let startAtUtc = null
					if (a.date) {
						const time = a.time ? a.time.split("-")[0].trim() : "00:00"
						const d = new Date(`${a.date}T${time}`)
						startAtUtc = !isNaN(d.getTime()) ? d.toISOString() : null
					}
					const guestName = a.guest?.name || a.guestName || a.bookerName || a.externalBooker?.name || a.to?.name
					return {
						id: a._id || a.id,
						category: a.category || (guestName ? `Appt with ${guestName}` : "Appointment"),
						status: a.status || "SCHEDULED",
						startAtUtc: startAtUtc || a.startAtUtc,
						endAtUtc: a.endAtUtc,
						duration: a.duration,
						mode: a.mode,
						location: a.location,
						room: a.room,
						meetingJoinUrl: a.meetingUrl || a.meetingLink || a.joinUrl || a.meeting?.joinUrl || a.meeting?.url,
						meetingProvider: a.meetingProvider,
						participantUserId: a.from?._id || a.from?.id || a.fromId || a.from,
						guest: {
							name: guestName,
							email: a.guest?.email || a.guestEmail || a.bookerEmail || a.externalBooker?.email,
							phone: a.guest?.phone,
						},
						reason: a.reason,
						paymentAmount: a.paymentAmount,
						paymentCurrency: a.paymentCurrency,
						paymentStatus: a.paymentStatus,
					}
				})
				setOrgAppointments(mapped)
			} catch (err) {
				console.error("Failed to fetch org appointments", err)
			}
		}
		fetchOrgAppointments()
		return () => {
			isMounted = false
		}
	}, [isCalendarOpen, activeProfile?.id, activeProfile?.type])

	const allCalendarAppointments = useMemo(() => {
		const map = new Map<string, CrmLeadAppointment>()
		leadAppointments.forEach((a) => map.set(a.id, a))
		orgAppointments.forEach((a) => {
			if (!map.has(a.id)) map.set(a.id, a)
		})
		return Array.from(map.values())
	}, [leadAppointments, orgAppointments])
	const composerTabsRef = useRef<HTMLDivElement | null>(null)
	const [canScrollComposerTabsLeft, setCanScrollComposerTabsLeft] = useState(false)
	const [canScrollComposerTabsRight, setCanScrollComposerTabsRight] = useState(false)
	const [submittedFormDraft, setSubmittedFormDraft] = useState<Record<string, any>>({})
	const [uploadingSubmittedFieldId, setUploadingSubmittedFieldId] = useState<string | null>(null)
	const [localTaskItems, setLocalTaskItems] = useState<
		Array<{
			id: string
			summary: string
			dueAt?: string
			status?: string
			priority?: string
			actions?: string[]
			assigneeName?: string
			createdAt?: string
		}>
	>([])
	const [taskDraft, setTaskDraft] = useState({
		summary: "",
		priority: "medium",
		assigneeUserId: "",
		dueDate: format(new Date(Date.now() + 86400000), "yyyy-MM-dd"),
		actions: [] as string[],
	})

	const syncComposerTabScrollState = () => {
		const node = composerTabsRef.current
		if (!node) return

		const maxScrollLeft = Math.max(0, node.scrollWidth - node.clientWidth)
		setCanScrollComposerTabsLeft(node.scrollLeft > 8)
		setCanScrollComposerTabsRight(node.scrollLeft < maxScrollLeft - 8)
	}

	const scrollComposerTabsToEdge = (direction: "start" | "end") => {
		const node = composerTabsRef.current
		if (!node) return

		node.scrollTo({
			left: direction === "end" ? node.scrollWidth : 0,
			behavior: "smooth",
		})
	}

	useEffect(() => {
		syncComposerTabScrollState()

		const node = composerTabsRef.current
		if (!node) return

		const handleScroll = () => syncComposerTabScrollState()
		const handleResize = () => syncComposerTabScrollState()

		node.addEventListener("scroll", handleScroll, { passive: true })
		window.addEventListener("resize", handleResize)

		return () => {
			node.removeEventListener("scroll", handleScroll)
			window.removeEventListener("resize", handleResize)
		}
	}, [assetItemCount, leadAppointments.length, leadPayments.length])

	// Fetch organization members
	const { data: orgData } = useQuery(GET_ORGANIZATION, {
		variables: { ID: orgId },
		client: apollo,
		skip: !orgId,
	})

	const operators = useMemo(() => {
		const ops = Array.isArray(orgData?.getOrganzation?.operators) ? orgData.getOrganzation.operators : []
		return ops.map((op) => ({
			userId: String(op?.userId?._id || op?.userId?.id || op.userId || op.id || ""),
			id: String(op.id || op._id || ""),
			name: String(op.name || "").trim(),
			role: String(op.role || "").trim(),
			user: op?.user,
			rawUserId: op?.userId,
		}))
	}, [orgData])

	const { data: usersData } = useQuery(GET_USERS, {
		client: apollo,
		skip: !orgId,
	})
	const { data: leadTasksData, refetch: refetchLeadTasks } = useQuery(GET_TASKS, {
		client: apollo,
		variables: { orgId, page: 1, limit: TASKS_FETCH_LIMIT, opportunityId: id },
		skip: !orgId || !id,
		fetchPolicy: "network-only",
	})
	const { data: orgOperatorsData } = useApiQuery<any[]>(["lead-assignees", orgId], `/organization/${orgId}/operators`, { enabled: !!orgId })
	const taskActionSettingsQuery = useTaskActionSettings(orgId)
	const orgAdmins = useMemo(() => (Array.isArray(orgOperatorsData) ? orgOperatorsData : []), [orgOperatorsData])

	const assigneeOptions = useMemo(() => {
		const options: Array<{ userId: string; name: string }> = []
		const seen = new Set<string>()

		const pushOption = (entry: any, fallbackLabel?: string) => {
			const userId = [
				entry?.userId,
				entry?.id,
				entry?._id,
				entry?.user?._id,
				entry?.user?.id,
				entry?.userId?._id,
				entry?.userId?.id,
				entry?.rawUserId?._id,
				entry?.rawUserId?.id,
			]
				.map((value) => String(value || "").trim())
				.find(Boolean)

			if (!userId || seen.has(userId)) return

			const name = resolveStaffName(entry) || String(fallbackLabel || "").trim()
			if (!name) return

			seen.add(userId)
			options.push({ userId, name })
		}

		orgAdmins.forEach((admin: any) => pushOption(admin))
		operators.forEach((op: any) => pushOption(op, op.role))

		const users = Array.isArray((usersData as any)?.getUsers) ? (usersData as any).getUsers : []
		users.forEach((user: any) => pushOption(user))

		return options
	}, [operators, orgAdmins, usersData])
	const taskActionOptions = useMemo(() => {
		const merged: Array<{ label: string; value: string }> = []
		const seen = new Set<string>()
		const customRaw = Array.isArray(taskActionSettingsQuery.data?.customActions) ? taskActionSettingsQuery.data.customActions : []

		for (const option of Array.isArray(TASK_ACTION_OPTIONS) ? TASK_ACTION_OPTIONS : []) {
			const value = String(option?.value || "").trim()
			if (!value) continue
			const key = value.toLowerCase()
			if (seen.has(key)) continue
			seen.add(key)
			merged.push({ label: String(option?.label || value).trim() || value, value })
		}

		for (const raw of customRaw) {
			const value = String(raw || "")
				.trim()
				.replace(/\s+/g, " ")
			if (!value) continue
			const key = value.toLowerCase()
			if (seen.has(key)) continue
			seen.add(key)
			merged.push({ label: value, value })
		}

		return merged
	}, [taskActionSettingsQuery.data?.customActions])

	// Email Accounts
	const { data: emailAccountsData } = useOrgEmailAccounts(orgId)
	const emailAccount = emailAccountsData?.emailAccounts?.[0]
	const sendEmail = useSendEmail(emailAccount?.grantId || null)

	// WhatsApp
	const whatsappStatus = useWhatsAppStatus(orgId)
	const whatsappConversations = useWhatsAppConversations(orgId)
	const sendWhatsApp = useSendWhatsAppMessage()
	const startNewWhatsApp = useStartNewConversation()

	// Phone / SMS
	const phoneNumbersQuery = useOrgPhoneNumbers(orgId)
	const orgPhoneNumber =
		phoneNumbersQuery.data?.numbers?.find((n) => n.status === "active" && n.capabilities?.sms) ||
		phoneNumbersQuery.data?.numbers?.find((n) => n.status === "active")
	const { setDialInput, setIsDialerOpen } = useVoiceContext()

	// Helper to extract lead phone
	const leadPhone = useMemo(() => {
		return (
			(opportunity as any)?.phones?.[0]?.number ||
			(opportunity as any)?.phone ||
			(opportunity as any)?.contact?.phones?.[0]?.number ||
			(opportunity as any)?.contact?.phone ||
			(opportunity?.stakeholders?.find((s) => (s as any).contact?.phone) as any)?.contact?.phone ||
			""
		)
	}, [opportunity])

	const leadPhones = useMemo<{ label: string; number: string }[]>(() => {
		const phonesArr: { label: string; number: string }[] = (opportunity as any)?.phones || (opportunity as any)?.contact?.phones || []
		if (phonesArr.length > 0) return phonesArr
		const legacyPhone =
			(opportunity as any)?.phone ||
			(opportunity as any)?.contact?.phone ||
			(opportunity?.stakeholders?.find((s) => (s as any).contact?.phone) as any)?.contact?.phone ||
			""
		return legacyPhone ? [{ label: "Primary", number: legacyPhone }] : []
	}, [opportunity])

	const leadEmail = useMemo(() => {
		return (
			(opportunity as any)?.email ||
			(opportunity as any)?.contact?.email ||
			(opportunity?.stakeholders?.find((s) => (s as any).contact?.email) as any)?.contact?.email ||
			""
		)
	}, [opportunity])
	const canEditContactDetails = Boolean(leadContactId)
	const trimmedEmailDraft = emailDraft.trim().toLowerCase()
	const emailDraftHasError = Boolean(trimmedEmailDraft && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmailDraft))

	const leadSmsRecipients = useMemo(() => (leadPhone ? [leadPhone] : [""]), [leadPhone])

	const leadEmailRecipients = useMemo(
		() =>
			dedupeEmailList([
				...(opportunity?.stakeholders?.map((s) => (s as any).contact?.email) || []),
				(opportunity as any)?.contact?.email,
				(opportunity as any)?.email,
			]),
		[opportunity],
	)

	const platformRecipientUserId = useMemo(() => {
		const stakeholders = Array.isArray(opportunity?.stakeholders) ? opportunity.stakeholders : []
		const primaryStakeholder = stakeholders.find((s: any) => s?.isPrimary) || stakeholders[0]

		const directUserId = [
			(primaryStakeholder as any)?.userId,
			(primaryStakeholder as any)?.contact?.userId,
			(opportunity as any)?.userId,
			(opportunity as any)?.contact?.userId,
		]
			.map((value) => String(value || "").trim())
			.find(Boolean)

		if (directUserId) return directUserId

		const users = Array.isArray((usersData as any)?.getUsers) ? (usersData as any).getUsers : []
		if (!users.length) return ""

		const emailCandidates = [(primaryStakeholder as any)?.contact?.email, (opportunity as any)?.contact?.email, (opportunity as any)?.email]
			.map((value) =>
				String(value || "")
					.trim()
					.toLowerCase(),
			)
			.filter(Boolean)

		const phoneCandidates = [(primaryStakeholder as any)?.contact?.phone, (opportunity as any)?.contact?.phone, (opportunity as any)?.phone]
			.map((value) => normalizePhoneDigits(value))
			.filter(Boolean)

		const emailMatch = users.find((candidate: any) => {
			const email = String(candidate?.email || "")
				.trim()
				.toLowerCase()
			return email && emailCandidates.includes(email)
		})
		if (emailMatch?._id) return String(emailMatch._id)

		const phoneMatch = users.find((candidate: any) => {
			const candidatePhone = normalizePhoneDigits(candidate?.phone)
			if (!candidatePhone) return false
			return phoneCandidates.some((phone) => phone === candidatePhone || phone.slice(-10) === candidatePhone.slice(-10))
		})
		if (phoneMatch?._id) return String(phoneMatch._id)

		return ""
	}, [opportunity, usersData])

	const leadWhatsAppConversationId = useMemo(() => {
		const conversations = Array.isArray(whatsappConversations.data?.conversations) ? whatsappConversations.data.conversations : []
		const targetPhone = normalizePhoneDigits(leadPhone)
		if (!targetPhone) return ""

		const match = conversations.find((conversation) => {
			const candidatePhone = normalizePhoneDigits(conversation.customerPhone)
			if (!candidatePhone) return false
			return candidatePhone === targetPhone || candidatePhone.slice(-10) === targetPhone.slice(-10)
		})

		return String(match?.id || "")
	}, [leadPhone, whatsappConversations.data?.conversations])

	const externalAppointmentChannelAvailability = useMemo(
		() => ({
			email: leadEmailRecipients.length > 0,
			sms: Boolean(orgPhoneNumber && leadPhone),
			whatsapp: Boolean(whatsappStatus.data?.connected && leadWhatsAppConversationId && leadPhone),
		}),
		[leadEmailRecipients.length, orgPhoneNumber, leadPhone, whatsappStatus.data?.connected, leadWhatsAppConversationId],
	)

	const stageOptions = useMemo(() => allStages.slice().sort((a, b) => a.order - b.order), [allStages])

	const relatedLeads = useMemo(() => {
		const fetched = Array.isArray(relatedLeadsQuery.data) ? relatedLeadsQuery.data : []
		// The list request can finish before the current lead's pipeline/status is
		// known. Keep the current lead in the navigator so Next/Prev never become
		// unusable because it is temporarily absent from that response.
		const byId = new Map<string, any>()
		for (const lead of [...fetched, opportunity]) {
			const leadId = String(lead?.id || (lead as unknown as { _id?: string } | undefined)?._id || "").trim()
			if (leadId) byId.set(leadId, { ...lead, id: leadId })
		}
		return Array.from(byId.values()).sort((a, b) => String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")))
	}, [relatedLeadsQuery.data, opportunity])
	const leadSwitchOptions = relatedLeads
	const filteredLeadSwitchOptions = useMemo(() => {
		const query = leadSearchQuery.trim().toLowerCase()
		if (!query) return leadSwitchOptions

		return leadSwitchOptions.filter((lead) => {
			const searchable = [
				getLeadIdentityLabel(lead),
				lead?.title,
				lead?.contact?.email,
				lead?.email,
				lead?.contact?.phone,
				lead?.phone,
			]
				.filter(Boolean)
				.join(" ")
				.toLowerCase()

			return searchable.includes(query)
		})
	}, [leadSearchQuery, leadSwitchOptions])

	const currentLeadIndex = useMemo(() => relatedLeads.findIndex((lead) => String(lead?.id || lead?._id || "").trim() === id), [relatedLeads, id])

	const previousLead = currentLeadIndex > 0 ? relatedLeads[currentLeadIndex - 1] : null
	const nextLead = currentLeadIndex >= 0 && currentLeadIndex < relatedLeads.length - 1 ? relatedLeads[currentLeadIndex + 1] : null
	const hasSiblingLeads = relatedLeads.length > 1

	useEffect(() => {
		setIsLeadSearchOpen(false)
		setLeadSearchQuery("")
	}, [id])

	useEffect(() => {
		if (!isLeadSearchOpen) return

		const closeOnOutsideClick = (event: MouseEvent) => {
			if (!leadSearchRef.current?.contains(event.target as Node)) {
				setIsLeadSearchOpen(false)
				setLeadSearchQuery("")
			}
		}

		document.addEventListener("mousedown", closeOnOutsideClick)
		return () => document.removeEventListener("mousedown", closeOnOutsideClick)
	}, [isLeadSearchOpen])

	const openStageMoveDialog = (stageId?: string) => {
		if (!opportunity || opportunity.status !== "open") {
			toast.error("Only active leads can be moved to another stage")
			return
		}

		setTargetStageId(stageId || opportunity.stageId || stageOptions[0]?.id || "")
		setStageNextStepSummary(String(opportunity.nextStep?.summary || "").trim())
		setStageNextStepDueAt(toDateTimeInputValue(opportunity.nextStep?.dueAt))
		setIsStageMoveDialogOpen(true)
	}

	const navigateToLead = async (leadId: string) => {
		if (!leadId || leadId === id) return

		await router.push(
			{
				pathname: "/mycamp/leads/[id]",
				query: {
					...router.query,
					id: leadId,
					page: orgId,
					returnTab,
					pipelineId: routePipelineId || opportunity?.pipelineId || "",
					leadStatus: routeLeadStatus || normalizeLeadStatus(opportunity?.status) || "open",
				},
			},
			undefined,
			{ scroll: false },
		)
	}

	const handleSendEmail = async (data: any) => {
		if (!emailAccount?.grantId) {
			toast.error("No connected email account found")
			return
		}
		try {
			const serializedAttachments = await serializeEmailAttachments(data?.attachments)
			await sendEmail.mutateAsync({
				...data,
				...(serializedAttachments.length ? { attachments: serializedAttachments } : {}),
			})
			await recordActivity.mutateAsync({
				opportunityId: id,
				type: "message",
				payload: {
					channel: "email",
					subject: String(data?.subject || "").trim(),
					body: String(data?.body || data?.html || "")
						.replace(/<[^>]+>/g, " ")
						.replace(/\s+/g, " ")
						.trim(),
					recipients: Array.isArray(data?.to) ? data.to : [],
					attachments: serializedAttachments.map((attachment) => ({
						name: attachment.filename,
						filename: attachment.filename,
						type: attachment.contentType,
						contentType: attachment.contentType,
						size: attachment.size,
					})),
				},
			})
			toast.success("Email sent successfully")
			setIsEmailComposerOpen(false)
		} catch (err) {
			console.error("Failed to send email:", err)
			toast.error("Failed to send email")
		}
	}

	const handleSendWhatsApp = async (message: string) => {
		if (!leadPhone) return
		try {
			// Check if there's an existing conversation with this phone
			const conversations = whatsappConversations.data?.conversations || []
			const existing = conversations.find((c) => c.customerPhone?.replace(/\D/g, "").endsWith(leadPhone.replace(/\D/g, "").slice(-10)))

			if (existing) {
				await sendWhatsApp.mutateAsync({
					orgId,
					conversationId: existing.id,
					body: message,
				})
				await recordActivity.mutateAsync({
					opportunityId: id,
					type: "message",
					payload: {
						channel: "whatsapp",
						externalThreadId: existing.id,
						body: message,
						summary: message,
					},
				})
			} else {
				// Open WhatsApp web as fallback for new conversations (template required)
				const cleanPhone = leadPhone.replace(/\D/g, "")
				window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`, "_blank")
				await recordActivity.mutateAsync({
					opportunityId: id,
					type: "message",
					payload: {
						channel: "whatsapp",
						body: message,
						summary: message,
						note: "Opened WhatsApp to start a new conversation.",
					},
				})
			}
			toast.success("WhatsApp message sent")
			setIsWhatsAppComposerOpen(false)
		} catch (err) {
			console.error("Failed to send WhatsApp:", err)
			toast.error("Failed to send WhatsApp message")
		}
	}

	const handleSmsSent = async ({ recipients, body }: { recipients: string[]; body: string }) => {
		const primaryRecipient = recipients.find(Boolean) || leadPhone
		if (!primaryRecipient) return

		try {
			await recordActivity.mutateAsync({
				opportunityId: id,
				type: "message",
				payload: {
					channel: "sms",
					body,
					summary: body,
					to: primaryRecipient,
					recipients,
				},
			})
			setIsSmsComposerOpen(false)
		} catch (err) {
			console.error("Failed to record SMS activity:", err)
		}
	}

	const openLeadPhoneDialer = () => {
		if (!leadPhone) {
			setCommDialog({ open: true, type: "no-phone", channel: "Call" })
			return
		}
		setDialInput(leadPhone)
		setIsDialerOpen(true)
	}

	const openLeadSmsComposer = () => {
		if (!leadPhone) {
			setCommDialog({ open: true, type: "no-phone", channel: "SMS" })
			return
		}
		if (!orgPhoneNumber) {
			toast.error("No active SMS-enabled phone number configured for this organization")
			return
		}
		setIsSmsComposerOpen(true)
	}

	const handleSendPlatformMessage = async (message: string) => {
		if (!platformRecipientUserId) {
			toast.error("Lead is not on the platform yet")
			return
		}
		if (!orgId) {
			toast.error("Organization context is required to send this message")
			return
		}
		if (!socket.connected) {
			toast.error("Messaging service is not connected yet. Please try again.")
			return
		}

		setIsPlatformMsgSending(true)

		try {
			const response = await new Promise<any>((resolve, reject) => {
				socket.emit(
					"send_dm",
					{
						to: platformRecipientUserId,
						from: orgId,
						type: "text",
						text: message,
						dmType: "consumer-to-org",
						actingAsType: "org",
						actingAsId: orgId,
						delegateData: {
							senderId: String(currentUser?.id || ""),
							senderName: String(currentUser?.name || "Owner"),
							orgId,
							isDelegate: true,
							createdByUserId: String(currentUser?.id || ""),
							actorProfileType: "org",
							actorProfileId: orgId,
						},
					},
					(result: any) => {
						if (typeof result === "string") {
							reject(new Error(result))
							return
						}
						resolve(result)
					},
				)
			})

			const threadId = String(response?.id || response?._id || platformRecipientUserId).trim()

			void recordActivity.mutateAsync({
				opportunityId: id,
				type: "message",
				payload: {
					channel: "messages",
					externalThreadId: threadId,
					recipientUserId: platformRecipientUserId,
					summary: message,
					body: message,
					note: "Sent native message from lead page.",
				},
			})

			setIsPlatformMsgComposerOpen(false)
			await router.push(`/mycamp?page=${encodeURIComponent(orgId)}&tab=message&channel=messages&thread=${encodeURIComponent(threadId)}`)
		} catch (error: any) {
			toast.error(error?.message || "Failed to send platform message")
		} finally {
			setIsPlatformMsgSending(false)
		}
	}

	const memberMap = useMemo(() => {
		const map: Record<string, string> = {}
		assigneeOptions.forEach((option) => {
			map[option.userId] = option.name
		})
		operators.forEach((op: any) => {
			const displayName = map[String(op.userId || "").trim()] || resolveStaffName(op) || op.role || ""
			const keys = [op.userId, op.id, op._id, op?.user?._id, op?.user?.id, op?.userId?._id, op?.userId?.id]
			keys
				.map((k) => String(k || "").trim())
				.filter(Boolean)
				.forEach((k) => {
					map[k] = displayName
				})
		})
		orgAdmins.forEach((admin: any) => {
			const displayName = map[String(admin?.userId || admin?._id || admin?.id || "").trim()] || resolveStaffName(admin) || ""
			const keys = [admin?._id, admin?.id, admin?.userId, admin?.user?._id, admin?.user?.id]
			keys
				.map((k) => String(k || "").trim())
				.filter(Boolean)
				.forEach((k) => {
					if (displayName) map[k] = displayName
				})
		})
		const users = Array.isArray((usersData as any)?.getUsers) ? (usersData as any).getUsers : []
		users.forEach((u: any) => {
			const id = String(u?._id || u?.id || "").trim()
			const name = resolveStaffName(u)
			if (id && name && !map[id]) map[id] = name
		})
		return map
	}, [assigneeOptions, operators, orgAdmins, usersData])

	const resolveActorName = (event: any): string => {
		if (event?.actorId === "system") return "System"
		const actorKeys = [
			event?.actorId,
			event?.payload?.actorId,
			event?.payload?.performedById,
			event?.payload?.createdByUserId,
			event?.payload?.createdById,
			event?.payload?.authorId,
			event?.payload?.userId,
			event?.payload?.operatorId,
			event?.payload?.createdBy?._id,
			event?.payload?.createdBy?.id,
			event?.payload?.author?._id,
			event?.payload?.author?.id,
			event?.payload?.user?._id,
			event?.payload?.user?.id,
		]
			.map((v) => String(v || "").trim())
			.filter(Boolean)
		const payload = event?.payload || {}
		const nestedName = payload?.createdBy?.name || payload?.author?.name || payload?.user?.name || payload?.operator?.name || ""
		const nestedFullName =
			[payload?.createdBy?.firstName, payload?.createdBy?.lastName].filter(Boolean).join(" ").trim() ||
			[payload?.author?.firstName, payload?.author?.lastName].filter(Boolean).join(" ").trim() ||
			[payload?.user?.firstName, payload?.user?.lastName].filter(Boolean).join(" ").trim() ||
			[payload?.operator?.firstName, payload?.operator?.lastName].filter(Boolean).join(" ").trim()
		const payloadName =
			(typeof payload?.actorName === "string" && payload.actorName.trim()) ||
			(typeof payload?.performedByName === "string" && payload.performedByName.trim()) ||
			(typeof payload?.createdByName === "string" && payload.createdByName.trim()) ||
			(typeof payload?.authorName === "string" && payload.authorName.trim()) ||
			(typeof payload?.userName === "string" && payload.userName.trim()) ||
			(typeof nestedName === "string" && nestedName.trim()) ||
			(typeof nestedFullName === "string" && nestedFullName.trim()) ||
			""
		for (const key of actorKeys) {
			if (memberMap[key]) return memberMap[key]
		}
		return payloadName || "Unknown User"
	}

	useEffect(() => {
		if (leadDisplayName) setEditedTitle(leadDisplayName)
	}, [leadDisplayName])

	const [updateFormData, setUpdateFormData] = useState({
		title: "",
		email: "",
		phone: "",
		companyName: "",
	})

	useEffect(() => {
		if (opportunity) {
			setUpdateFormData({
				title: leadDisplayName || "",
				email: (opportunity as any).email || (opportunity as any).contact?.email || "",
				phone: (opportunity as any).phone || (opportunity as any).contact?.phone || "",
				companyName: (opportunity as any)?.contact?.companyName || "",
			})
		}
	}, [leadDisplayName, opportunity])

	useEffect(() => {
		const nextDraft: Record<string, any> = {}
		submittedFormFields.forEach((field) => {
			nextDraft[field.id] = normalizeSubmittedFieldDraftValue(field)
		})
		setSubmittedFormDraft(nextDraft)
	}, [submittedFormFields])

	const handleSubmittedFormFieldChange = (fieldId: string, value: any) => {
		setSubmittedFormDraft((prev) => ({ ...prev, [fieldId]: value }))
	}

	const handleSubmittedFormFileChange = async (field: CrmSubmittedFormField, file?: File | null) => {
		if (!file) return
		setUploadingSubmittedFieldId(field.id)
		try {
			const payload = new FormData()
			payload.append("file", file)
			const res = await axios.post(`${SERVER_URL}/api/v5/crm-forms/upload`, payload, {
				headers: { "Content-Type": "multipart/form-data" },
			})
			const uploaded = res?.data?.data
			if (!uploaded?.url) throw new Error("Upload failed")
			handleSubmittedFormFieldChange(field.id, {
				url: String(uploaded.url),
				name: String(uploaded.name || file.name),
				type: String(uploaded.type || file.type || ""),
				size: Number(uploaded.size || file.size || 0),
			})
			toast.success(`${field.label} uploaded`)
		} catch (err: any) {
			toast.error(String(err?.response?.data?.message || err?.message || "File upload failed"))
		} finally {
			setUploadingSubmittedFieldId(null)
		}
	}

	const handleUpdateLead = async () => {
		try {
			const normalizedLeadTitle = stripLeadTitlePrefix(updateFormData.title) || leadDisplayName || "Lead"
			const coreFormValues = {
				title: normalizedLeadTitle,
				email: updateFormData.email,
				phone: updateFormData.phone,
				companyName: updateFormData.companyName,
			}
			const nextFormResponse = buildSubmittedFormResponsePatch(submittedFormFields, submittedFormDraft, coreFormValues)
			const nextCustomFields = buildSubmittedCustomFieldsPatch(submittedFormFields, submittedFormDraft, coreFormValues)
			const nextSubmittedFields = submittedFormFields.map((field) => ({
				...field,
				value: getSavedSubmittedFieldValue(field, submittedFormDraft, coreFormValues),
			}))
			const hadSubmittedForm = submittedFormFields.length > 0
			const originalFormResponse = buildSubmittedFormResponsePatch(
				submittedFormFields,
				Object.fromEntries(submittedFormFields.map((field) => [field.id, normalizeSubmittedFieldDraftValue(field)])),
				{
					title: leadDisplayName || "",
					email: (opportunity as any).email || (opportunity as any).contact?.email || "",
					phone: (opportunity as any).phone || (opportunity as any).contact?.phone || "",
					companyName: (opportunity as any)?.contact?.companyName || "",
				},
			)
			const originalCustomFields = buildSubmittedCustomFieldsPatch(
				submittedFormFields,
				Object.fromEntries(submittedFormFields.map((field) => [field.id, normalizeSubmittedFieldDraftValue(field)])),
				{
					title: leadDisplayName || "",
					email: (opportunity as any).email || (opportunity as any).contact?.email || "",
					phone: (opportunity as any).phone || (opportunity as any).contact?.phone || "",
					companyName: (opportunity as any)?.contact?.companyName || "",
				},
			)
			const submittedFormChanged =
				hadSubmittedForm &&
				(JSON.stringify(nextFormResponse) !== JSON.stringify(originalFormResponse) || JSON.stringify(nextCustomFields) !== JSON.stringify(originalCustomFields))

			// 1. Patch Opportunity (title only)
			const oppPatch: any = { title: normalizedLeadTitle }
			if (!opportunity?.nextStep) {
				oppPatch.nextStep = {
					type: "task",
					summary: "Initial follow up after profile update",
					owedBy: "us",
					dueAt: new Date(Date.now() + 86400000).toISOString(),
					status: "pending",
				}
			}
			await patchOpportunity.mutateAsync({ id, patch: oppPatch })

			// 2. Patch Contact record directly (name, email, phone)
			if (leadContactId) {
				await patchContact.mutateAsync({
					id: leadContactId,
					patch: {
						name: normalizedLeadTitle,
						email: updateFormData.email,
						phone: updateFormData.phone,
						companyName: updateFormData.companyName,
						...(hadSubmittedForm ? { formResponse: nextFormResponse, customFields: nextCustomFields } : {}),
					},
				})
			}

			if (submittedFormChanged) {
				await recordActivity.mutateAsync({
					opportunityId: id,
					type: "note",
					payload: {
						kind: "form_submission_updated",
						actorName:
							String((currentUser as any)?.name || "").trim() ||
							[currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(" ").trim() ||
							"Organization",
						body: `Updated ${String(opportunity?.submittedForm?.title || "lead form")}.`,
						formId: opportunity?.submittedForm?.formId,
						formTitle: opportunity?.submittedForm?.title || "Lead form",
						fields: nextSubmittedFields,
					},
				})
			}

			await oppQuery.refetch()
			toast.success("Lead profile updated")
			setIsUpdateModalOpen(false)
		} catch (err) {
			console.error("Failed to update lead:", err)
			toast.error("Failed to update lead profile")
		}
	}

	const handleSaveEmail = async () => {
		if (!leadContactId) {
			toast.error("No contact record found for this lead")
			return
		}
		const trimmed = trimmedEmailDraft
		if (emailDraftHasError) {
			toast.error("Enter a valid email address")
			return
		}
		if (trimmed === leadEmail.toLowerCase()) {
			setEditingEmail(false)
			return
		}
		setIsSavingEmail(true)
		try {
			await patchContact.mutateAsync({ id: leadContactId, patch: { email: trimmed } })
			await oppQuery.refetch()
			toast.success("Email updated")
			setEditingEmail(false)
		} catch {
			toast.error("Failed to update email")
		} finally {
			setIsSavingEmail(false)
		}
	}

	const handleSavePhones = async () => {
		if (!leadContactId) {
			toast.error("No contact record found for this lead")
			return
		}
		const cleaned = phonesDraft
			.map((p) => ({ label: String(p.label || "").trim() || "Primary", number: String(p.number || "").trim() }))
			.filter((p) => p.number.length > 0)
		setIsSavingPhones(true)
		try {
			await patchContact.mutateAsync({ id: leadContactId, patch: { phones: cleaned } })
			await oppQuery.refetch()
			toast.success("Phone numbers updated")
			setEditingPhones(false)
		} catch {
			toast.error("Failed to update phone numbers")
		} finally {
			setIsSavingPhones(false)
		}
	}

	const handleBack = () => {
		const destination = orgId
			? `/mycamp?page=${encodeURIComponent(orgId)}&tab=${encodeURIComponent(returnTab)}`
			: `/mycamp?tab=${encodeURIComponent(returnTab)}`
		router.push(destination)
	}

	const handleAddNote = async () => {
		if (!note.trim()) return
		await addNote.mutateAsync({ opportunityId: id, note: note.trim() })
		setNote("")
	}

	const handleStageChange = async (stageId: string) => {
		if (!stageId || stageId === opportunity?.stageId) return
		openStageMoveDialog(stageId)
	}

	const handleStageMoveSubmit = async () => {
		if (!opportunity || !targetStageId || targetStageId === opportunity.stageId) {
			setIsStageMoveDialogOpen(false)
			return
		}

		const trimmedSummary = stageNextStepSummary.trim()
		if (!trimmedSummary) {
			toast.error("Add the next action for this stage move")
			return
		}

		try {
			const patch: any = {
				stageId: targetStageId,
				nextStep: {
					type: String(opportunity.nextStep?.type || "next_step"),
					summary: trimmedSummary,
					owedBy: opportunity.nextStep?.owedBy === "them" ? "them" : "us",
					dueAt: new Date(stageNextStepDueAt || toDateTimeInputValue()).toISOString(),
					status: "pending",
				},
			}

			if (typeof opportunity.nextStep?.assigneeUserId === "string" && opportunity.nextStep.assigneeUserId.trim()) {
				patch.nextStep.assigneeUserId = opportunity.nextStep.assigneeUserId.trim()
			}

			await patchOpportunity.mutateAsync({ id, patch })
			toast.success("Lead moved to the new stage")
			setIsStageMoveDialogOpen(false)
		} catch (err: any) {
			console.error("Failed to update stage:", err)
			toast.error(err?.message || "Failed to move lead")
		}
	}

	const handleConvert = async () => {
		if (!opportunity) return
		try {
			await closeOpportunity.mutateAsync({
				id,
				outcome: "won",
				reason: "Lead converted from detail view",
				value: opportunity.value || 0,
			})
			router.push(`/mycamp?page=${encodeURIComponent(orgId)}&tab=pipeline`)
		} catch (err) {
			console.error("Failed to convert lead:", err)
		}
	}

	const openThread = (event: any) => {
		const payload = event.payload || {}
		const channel = String(payload.channel || "messages")
			.trim()
			.toLowerCase()
		const channelMeta = getMessageChannelMeta(channel)
		const threadId = String(
			payload.externalThreadId ||
				payload.conversationId ||
				payload.threadId ||
				payload?.message?.conversationId ||
				payload?.message?.threadId ||
				(channelMeta.query === "messages" ? platformRecipientUserId : "") ||
				"",
		).trim()
		const phoneForThread = String(
			payload.to || payload.phone || payload.customerPhone || payload.recipientPhone || payload?.message?.to || payload?.message?.from || leadPhone || "",
		).trim()
		const cleanPhone = normalizePhoneDigits(phoneForThread)
		const baseUrl = `/mycamp?page=${encodeURIComponent(orgId)}&tab=message&channel=${encodeURIComponent(channelMeta.query)}`

		if (channelMeta.query === "whatsapp") {
			if (threadId) {
				router.push(`${baseUrl}&chat=${encodeURIComponent(threadId)}`)
				return
			}
			if (cleanPhone) {
				router.push(`${baseUrl}&phone=${encodeURIComponent(cleanPhone)}`)
				return
			}
			toast.error("Conversation thread not found")
			return
		}

		if (channelMeta.query === "sms") {
			if (cleanPhone) {
				router.push(`${baseUrl}&subtab=sms&phone=${encodeURIComponent(cleanPhone)}`)
				return
			}
			toast.error("SMS conversation not found")
			return
		}

		if (channelMeta.query === "messages") {
			if (threadId) {
				router.push(`${baseUrl}&thread=${encodeURIComponent(threadId)}`)
				return
			}
			toast.error("Conversation thread not found")
			return
		}

		if (channelMeta.query === "emails") {
			router.push(baseUrl)
		}
	}

	const handleAction = (action: string) => {
		if (action === "convert") {
			handleConvert()
		} else if (action === "call") {
			openLeadPhoneDialer()
		} else if (action === "sms") {
			openLeadSmsComposer()
		} else if (action === "follow-up") {
			setActiveComposerTab("tasks")
			scrollToComposer()
		}
	}

	const handleSaveTitle = async () => {
		const normalizedTitle = stripLeadTitlePrefix(editedTitle)
		if (!normalizedTitle || normalizedTitle === leadDisplayName) {
			setIsEditingTitle(false)
			return
		}
		try {
			if (leadContactId) {
				await patchContact.mutateAsync({
					id: leadContactId,
					patch: {
						name: normalizedTitle,
					},
				})
			} else {
				await patchOpportunity.mutateAsync({ id, patch: { title: normalizedTitle } as any })
			}
			toast.success("Lead name updated")
			setIsEditingTitle(false)
		} catch (err) {
			console.error("Failed to update title:", err)
			toast.error("Failed to update lead name")
		}
	}

	const handleAddTask = async (summary: string) => {
		if (!summary.trim()) return
		const normalizedSummary = summary.trim()
		const dueAt = taskDraft.dueDate ? new Date(`${taskDraft.dueDate}T09:00:00`).toISOString() : new Date(Date.now() + 86400000).toISOString()
		const dueDate = format(new Date(dueAt), "yyyy-MM-dd")
		const priority = String(taskDraft.priority || "medium").toUpperCase()
		const assigneeUserId = taskDraft.assigneeUserId || opportunity?.ownerUserId || ""
		const actions = Array.from(new Set((Array.isArray(taskDraft.actions) ? taskDraft.actions : []).map((value) => String(value || "").trim()).filter(Boolean)))
		try {
			const response = await axios.post(SERVER_URL + "/graphql", {
				query: print(NEW_TASK),
				variables: {
					createTaskInput: {
						name: normalizedSummary,
						dueDate,
						dueTime: "09:00",
						instruction: normalizedSummary,
						author: orgId,
						opportunityId: id,
						assigne: assigneeUserId ? [assigneeUserId] : [],
						priority,
						actions,
						subtasks: [],
					},
				},
			})
			const createdTask = response?.data?.data?.createTask
			// GraphQL errors come back with HTTP 200; don't show a task that wasn't saved.
			if (!createdTask?._id) {
				throw new Error(response?.data?.errors?.[0]?.message || "Task could not be saved")
			}
			const assigneeName = assigneeOptions.find((op) => String(op.userId) === String(assigneeUserId))?.name || ""

			setLocalTaskItems((current) => [
				{
					id: String(createdTask?._id || `local-${Date.now()}`),
					summary: normalizedSummary,
					dueAt,
					status: String(createdTask?.status || "OPEN"),
					priority: String(createdTask?.priority || priority),
					actions: Array.isArray(createdTask?.actions) ? createdTask.actions : actions,
					assigneeName,
					createdAt: String(createdTask?.createdAt || new Date().toISOString()),
				},
				...current,
			])

			await patchOpportunity.mutateAsync({
				id,
				patch: {
					nextStep: {
						type: taskDraft.priority || "medium",
						summary: normalizedSummary,
						owedBy: "us",
						assigneeUserId: taskDraft.assigneeUserId || opportunity?.ownerUserId,
						dueAt,
						status: "pending",
					},
				} as any,
			})
			await refetchLeadTasks()
			setTaskDraft((prev) => ({ ...prev, summary: "" }))
			toast.success("Task set")
		} catch (err) {
			console.error("Failed to add task:", err)
			const reason = (err as any)?.message
			toast.error(reason && reason !== "Task could not be saved" ? `Failed to set task: ${reason}` : "Failed to set task")
		}
	}

	const taskItems = useMemo(() => {
		const list: Array<{
			id: string
			summary: string
			dueAt?: string
			status?: string
			priority?: string
			actions?: string[]
			assigneeName?: string
			createdAt?: string
		}> = []

		const persistedTasks = Array.isArray(leadTasksData?.tasks?.tasks) ? leadTasksData.tasks.tasks : []

		persistedTasks.forEach((task: any) => {
			const assignee = Array.isArray(task?.assigne) ? task.assigne[0] : null
			list.push({
				id: String(task?._id || ""),
				summary: String(task?.name || "").trim(),
				dueAt: task?.dueDate,
				status: task?.status || "OPEN",
				priority: task?.priority || "MEDIUM",
				actions: Array.isArray(task?.actions) ? task.actions.map((action: any) => String(action || "").trim()).filter(Boolean) : [],
				assigneeName: memberMap[String(assignee?._id || assignee?.id || "")] || String(assignee?.name || "").trim(),
				createdAt: task?.createdAt,
			})
		})

		localTaskItems.forEach((task) => {
			list.push(task)
		})

		if (opportunity?.nextStep?.summary) {
			const nextStepItem = {
				summary: opportunity.nextStep.summary,
				dueAt: opportunity.nextStep.dueAt,
				priority: opportunity.nextStep.type,
				assigneeName: memberMap[String(opportunity.nextStep.assigneeUserId || "")],
			}
			const hasMatchingPersistedTask = list.some((task: any) => tasksRepresentSameWork(task, nextStepItem))

			if (!hasMatchingPersistedTask) {
				list.push({
					id: `next-step-${opportunity.id}`,
					summary: nextStepItem.summary,
					dueAt: nextStepItem.dueAt,
					status: opportunity.nextStep.status,
					priority: nextStepItem.priority,
					assigneeName: nextStepItem.assigneeName,
					createdAt: opportunity.updatedAt,
				})
			}
		}

		const uniqueById = new Map<string, (typeof list)[number]>()
		const semanticOnlyItems: Array<(typeof list)[number]> = []

		list.forEach((item) => {
			const idKey = String(item.id || "").trim()
			if (idKey) {
				if (!uniqueById.has(idKey)) {
					uniqueById.set(idKey, item)
				}
				return
			}

			if (!semanticOnlyItems.some((candidate) => tasksRepresentSameWork(candidate, item))) {
				semanticOnlyItems.push(item)
			}
		})

		return [...uniqueById.values(), ...semanticOnlyItems].sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
	}, [leadTasksData?.tasks?.tasks, localTaskItems, opportunity?.id, opportunity?.nextStep, opportunity?.updatedAt, memberMap])

	useEffect(() => {
		const persistedTasks = Array.isArray(leadTasksData?.tasks?.tasks) ? leadTasksData.tasks.tasks : []
		if (persistedTasks.length === 0) return

		const persistedTaskIds = new Set(persistedTasks.map((task: any) => String(task?._id || "").trim()).filter(Boolean))

		setLocalTaskItems((current) =>
			current.filter((localTask) => {
				if (persistedTaskIds.has(String(localTask.id || "").trim())) {
					return false
				}

				return !persistedTasks.some((task: any) => {
					const assignee = Array.isArray(task?.assigne) ? task.assigne[0] : null
					const persistedTask = {
						summary: String(task?.name || "").trim(),
						dueAt: task?.dueDate,
						priority: task?.priority || "MEDIUM",
						assigneeName: memberMap[String(assignee?._id || assignee?.id || "")] || String(assignee?.name || "").trim(),
					}

					return tasksRepresentSameWork(persistedTask, localTask)
				})
			}),
		)
	}, [leadTasksData?.tasks?.tasks, memberMap])

	const scrollToComposer = () => {
		document.getElementById("note-composer")?.scrollIntoView({ behavior: "smooth", block: "center" })
		document.getElementById("note-textarea")?.focus()
	}

	const resolveAssetHref = (url?: string) => {
		const raw = String(url || "").trim()
		if (!raw || typeof window === "undefined") return raw
		try {
			return new URL(raw, window.location.origin).toString()
		} catch {
			return raw
		}
	}

	const openAssetInNewTab = (url?: string) => {
		const href = resolveAssetHref(url)
		if (!href) {
			toast.error("This asset is missing a file URL.")
			return
		}
		window.open(href, "_blank", "noopener,noreferrer")
	}

	const startLeadAppointmentVideoCall = async (appointment: CrmLeadAppointment) => {
		const targetUserId = String(appointment.participantUserId || "").trim()
		if (!targetUserId) {
			toast.error("This lead cannot be reached on People Power video.")
			return
		}

		const callerName = String(activeProfile?.name || currentUser?.name || "People Power org").trim() || "People Power org"
		const targetName = String(appointment.guest?.name || opportunity?.contact?.name || opportunity?.title || "Lead").trim() || "Lead"

		try {
			await startCall(
				targetUserId,
				targetName,
				callerName,
				"video",
				typeof activeProfile?.image === "string" && activeProfile.image.trim()
					? activeProfile.image
					: typeof currentUser?.image === "string"
						? currentUser.image
						: undefined,
			)
		} catch (error: any) {
			const message = error?.response?.data?.message || error?.message || "Failed to start the video call."
			toast.error(String(message))
		}
	}

	const triggerBrowserDownload = (href: string, fileName: string) => {
		const link = document.createElement("a")
		link.href = href
		link.download = fileName
		link.rel = "noreferrer"
		link.target = "_blank"
		document.body.appendChild(link)
		link.click()
		link.remove()
	}

	const handleAssetDownload = async (asset: CrmAsset) => {
		const href = resolveAssetHref(asset.url)
		if (!href) {
			toast.error("This asset is missing a file URL.")
			return
		}

		const fileName = buildAssetDownloadName(asset)

		try {
			const response = await axios.get(href, { responseType: "blob" })
			const blobUrl = window.URL.createObjectURL(response.data)
			triggerBrowserDownload(blobUrl, fileName)
			window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000)
		} catch {
			triggerBrowserDownload(href, fileName)
		}
	}

	return (
		<FrontLayout showFooter={false}><>
			<div className="container max-w-7xl pb-20 lead-detail-scroll-fix">
				{/* Lead Identity Header */}
				<div className="flex flex-col gap-4 mb-5 pt-3 xl:flex-row xl:items-end xl:justify-between">
					<div className="flex items-start gap-4">
						<Button variant="outline" size="sm" className="h-9 rounded-xl gap-2 border-slate-200 self-start" onClick={handleBack}>
							<ArrowLeft className="h-4 w-4" />
							Back
						</Button>
						<div className="w-24 h-24 rounded-full bg-slate-50 flex items-center justify-center border-4 border-white shadow-md text-2xl font-black text-slate-300">
							{initials}
						</div>
						<div>
							<div className="flex items-center gap-3">
								{isEditingTitle ? (
									<div className="flex items-center gap-2">
										<input
											autoFocus
											className="text-2xl font-black text-slate-900 bg-emerald-50/50 border-b-2 border-emerald-500 outline-none px-1"
											value={editedTitle}
											onChange={(e) => setEditedTitle(e.target.value)}
											onBlur={handleSaveTitle}
											onKeyDown={(e) => e.key === "Enter" && handleSaveTitle()}
										/>
									</div>
								) : (
									<>
										<h1 className="text-2xl font-black text-slate-900 leading-tight tracking-tight">{leadDisplayName || "Pending..."}</h1>
										<button onClick={() => setIsEditingTitle(true)} className="text-slate-300 hover:text-slate-500 transition-colors">
											<Edit3 size={16} />
										</button>
									</>
								)}
							</div>
							<div className="mt-2 flex flex-wrap items-center gap-2">
								<Badge className="bg-emerald-50 text-emerald-700 hover:bg-emerald-50 border-emerald-100 font-bold uppercase text-[9px] tracking-widest px-2 py-0.5">
									{sourceLabel}
								</Badge>
								<div className="flex items-center gap-1.5 ml-2">
									<div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
									<span className="text-xs font-bold text-slate-400 uppercase tracking-tighter">Active Prospect</span>
								</div>
							</div>
						</div>
					</div>

					<div className="flex flex-col gap-3 xl:items-end">
						<div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white/90 p-3 shadow-sm md:flex-row md:items-center md:justify-between md:gap-3">
							<div className="min-w-0">
								<p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Lead Navigator</p>
								<p className="mt-1 text-xs font-semibold text-slate-600">
									{currentLeadIndex >= 0 ? `Lead ${currentLeadIndex + 1} of ${relatedLeads.length}` : "Browse this pipeline without leaving the page"}
								</p>
							</div>
							<div className="flex flex-col gap-2 md:flex-row md:items-center">
								<Button
									type="button"
									variant="outline"
									className="h-9 rounded-xl border-slate-200 px-3 text-xs font-bold"
									onClick={() => previousLead && navigateToLead(previousLead.id)}
									disabled={!previousLead}
								>
									<ArrowLeft className="mr-2 h-3.5 w-3.5" />
									Prev Lead
								</Button>
								<div ref={leadSearchRef} className="relative min-w-[220px]">
									{isLeadSearchOpen ? (
										<div className="relative">
											<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600" />
											<input
												autoFocus
												value={leadSearchQuery}
												onChange={(event) => setLeadSearchQuery(event.target.value)}
												onKeyDown={(event) => {
													if (event.key === "Escape") {
														setIsLeadSearchOpen(false)
														setLeadSearchQuery("")
													}
													if (event.key === "Enter" && filteredLeadSwitchOptions[0]) {
														navigateToLead(String(filteredLeadSwitchOptions[0].id || filteredLeadSwitchOptions[0]._id || ""))
													}
												}}
												placeholder="Search leads..."
												aria-label="Search leads"
												className="h-9 w-full rounded-xl border border-emerald-300 bg-white pl-9 pr-3 text-sm font-semibold text-slate-700 outline-none ring-4 ring-emerald-50 placeholder:text-slate-400"
											/>
										</div>
									) : (
										<button
											type="button"
											disabled={!hasSiblingLeads}
											onClick={() => setIsLeadSearchOpen(true)}
											className="flex h-9 w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 text-left text-sm font-semibold text-slate-700 outline-none transition-colors hover:border-emerald-300 hover:bg-emerald-50/40 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
											aria-label="Open lead search"
										>
											<span className="truncate">{getLeadIdentityLabel(opportunity)}</span>
											<Search className="h-4 w-4 shrink-0 text-slate-400" />
										</button>
									)}

									{isLeadSearchOpen ? (
										<div className="absolute left-0 right-0 top-11 z-50 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10">
											{filteredLeadSwitchOptions.length ? (
												filteredLeadSwitchOptions.map((lead) => {
													const leadId = String(lead?.id || lead?._id || "")
													const isCurrent = leadId === id
													return (
														<button
															key={leadId}
															type="button"
															onClick={() => navigateToLead(leadId)}
															className={cn(
																"flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
																isCurrent ? "bg-emerald-50 text-emerald-800" : "text-slate-700 hover:bg-slate-50",
															)}
														>
															<span className="min-w-0">
																<span className="block truncate text-sm font-bold">{getLeadIdentityLabel(lead)}</span>
																{lead?.title && lead.title !== getLeadIdentityLabel(lead) ? (
																	<span className="mt-0.5 block truncate text-[11px] font-medium text-slate-400">{lead.title}</span>
																) : null}
															</span>
															{isCurrent ? <Check className="h-4 w-4 shrink-0 text-emerald-600" /> : null}
														</button>
													)
												})
											) : (
												<p className="px-3 py-6 text-center text-xs font-semibold text-slate-500">No leads match “{leadSearchQuery}”.</p>
											)}
										</div>
									) : null}
								</div>
								<Button
									type="button"
									variant="outline"
									className="h-9 rounded-xl border-slate-200 px-3 text-xs font-bold"
									onClick={() => nextLead && navigateToLead(nextLead.id)}
									disabled={!nextLead}
								>
									Next Lead
									<span className="ml-2 inline-flex">
										<ChevronRight size={14} />
									</span>
								</Button>
							</div>
						</div>

						<div className="flex flex-wrap items-center gap-3">
							<div className="flex items-center gap-1.5 px-1.5 py-1 bg-slate-50 rounded-2xl border border-slate-200">
								<Button
									variant="ghost"
									size="icon"
									className="h-8 w-8 rounded-xl hover:bg-emerald-100 transition-colors"
									title="WhatsApp"
									onClick={() => {
										if (leadPhone) {
											setIsWhatsAppComposerOpen(true)
										} else {
											setCommDialog({ open: true, type: "no-phone", channel: "WhatsApp" })
										}
									}}
								>
									<WhatsAppIcon size={18} />
								</Button>

								<Button
									variant="ghost"
									size="icon"
									className="h-8 w-8 rounded-xl hover:bg-blue-100 transition-colors"
									title="Platform Message"
									onClick={() => {
										const primaryStakeholder = opportunity?.stakeholders?.find((s) => s.isPrimary) || opportunity?.stakeholders?.[0]
										const contactUserId = (primaryStakeholder as any)?.userId || (primaryStakeholder as any)?.contact?.userId || (opportunity as any)?.userId

										if (contactUserId) {
											setIsPlatformMsgComposerOpen(true)
										} else {
											setCommDialog({ open: true, type: "invite", channel: "Platform" })
										}
									}}
								>
									<MessageSquare size={16} color="#2563eb" />
								</Button>

								<Button
									variant="ghost"
									size="icon"
									className="h-8 w-8 rounded-xl hover:bg-slate-200 transition-colors"
									title="Send Email"
									onClick={() => {
										const hasEmail =
											(opportunity as any)?.email || (opportunity as any)?.contact?.email || opportunity?.stakeholders?.some((s) => (s as any).contact?.email)
										if (hasEmail) {
											setIsEmailComposerOpen(true)
										} else {
											setCommDialog({ open: true, type: "no-email", channel: "Email" })
										}
									}}
								>
									<Mail size={16} color="#475569" />
								</Button>

								<div className="w-[1px] h-4 bg-slate-200 mx-0.5" />

								<Button
									variant="ghost"
									size="icon"
									className="h-8 w-8 rounded-xl hover:bg-amber-50 transition-colors"
									title="Book Appointment"
									onClick={() => setIsAppointmentModalOpen(true)}
								>
									<CalendarDays size={15} color="#d97706" />
								</Button>

								<CalendlyScheduler
									orgId={orgId}
									opportunityId={id}
									contactName={leadDisplayName}
									contactEmail={leadEmail}
									contactPhone={leadPhone}
									title="Schedule via Calendly"
									className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-violet-600 hover:bg-violet-50 transition-colors"
								>
									<Calendar size={15} color="#7c3aed" />
								</CalendlyScheduler>

								<Button
									variant="ghost"
									size="icon"
									className="h-8 w-8 rounded-xl hover:bg-rose-50 transition-colors"
									title="Start Call"
									onClick={openLeadPhoneDialer}
								>
									<Phone size={14} color="#f43f5e" />
								</Button>

								{leadPhone ? (
									<RCCallButton
										orgId={orgId}
										phoneNumber={leadPhone}
										contactName={leadDisplayName}
										title="Call via RingCentral"
										className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-emerald-600 hover:bg-emerald-50 transition-colors"
									>
										<Phone size={14} color="#059669" />
									</RCCallButton>
								) : null}

								<Button
									variant="ghost"
									size="icon"
									className="h-8 w-8 rounded-xl hover:bg-indigo-50 transition-colors"
									title="Send SMS"
									onClick={openLeadSmsComposer}
								>
									<MessageCircle size={14} color="#6366f1" />
								</Button>

								<div className="w-[1px] h-4 bg-slate-200 mx-0.5" />

								<Button
									variant="ghost"
									size="icon"
									className="h-8 w-8 rounded-xl hover:bg-violet-50 transition-colors"
									title="View Calendar"
									onClick={() => setIsCalendarOpen(true)}
								>
									<Calendar size={15} color="#7c3aed" />
								</Button>
							</div>

							<Button
								type="button"
								variant="outline"
								className="h-9 rounded-xl border-slate-200 px-3 text-[11px] font-black uppercase tracking-[0.14em]"
								onClick={() => setIsUpdateModalOpen(true)}
							>
								Edit Lead
							</Button>
						</div>
					</div>
				</div>

				{/* Stage Progress Tracker */}
				<div className="mb-6">
					<CrmStageProgressBar
						stages={allStages}
						currentStageId={opportunity?.stageId}
						onStageChange={handleStageChange}
						isLoading={patchOpportunity.isPending}
						disabled={opportunity?.status !== "open"}
					/>
				</div>

				{/* Main Workspace Layout */}
				<div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1.55fr)_240px] gap-6 xl:gap-8 items-start">
					{/* Left Pillar: SME context */}
					<aside className="space-y-6 lg:order-1">
						<div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden ring-4 ring-slate-50">
							<div className="border-b border-slate-100 bg-slate-50/70 px-4 py-3">
								<div className="flex items-center justify-between gap-3">
									<div className="space-y-1">
										<h4 className="text-xs font-black uppercase tracking-[0.18em] text-[#00401C]">SME Overview</h4>
										<p className="text-[11px] font-medium text-slate-500">Lead snapshot and contact essentials</p>
									</div>
									<div className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500">
										<ChevronRight size={12} />
									</div>
								</div>
							</div>

							<div className="p-4 space-y-3">
								<div className="rounded-2xl bg-[#00401C] px-4 py-3.5 text-white">
									<p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-100/90">Active pipeline</p>
									<div className="mt-2.5 space-y-1.5">
										<div>
											<p className="text-lg font-black leading-tight text-white">{pipeline?.name || "Standard"}</p>
											<p className="text-[11px] font-medium text-white/80">{stageName}</p>
										</div>
										<div className="flex items-end justify-between gap-3 border-t border-white/10 pt-2.5">
											<div>
												<p className="text-[9px] font-black uppercase tracking-[0.2em] text-white/80">Deal value</p>
												<p className="mt-1 text-xl font-black text-white">{opportunity?.value ? `$${opportunity.value.toLocaleString()}` : "$0.00"}</p>
											</div>
											<div className="text-right">
												<p className="text-[9px] font-black uppercase tracking-[0.2em] text-white/80">Close prob.</p>
												<p className="mt-1 text-lg font-black text-white">{opportunity?.probability != null ? `${opportunity.probability}%` : "0%"}</p>
											</div>
										</div>
										<div className="mt-3 border-t border-white/10 pt-3">
											<Button
												type="button"
												variant="secondary"
												onClick={() => openStageMoveDialog()}
												disabled={!opportunity || opportunity.status !== "open" || stageOptions.length <= 1}
												className="h-9 w-full rounded-xl border border-white/10 bg-white/10 text-[10px] font-black uppercase tracking-[0.16em] text-white hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
											>
												Move Stage
											</Button>
										</div>
									</div>
								</div>

								<div className="space-y-2.5">
									{/* Industry */}
									<div className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5">
										<p className="text-[9px] font-black uppercase tracking-[0.18em] text-slate-400">Industry</p>
										<p className="mt-1.5 text-[13px] font-bold leading-snug text-slate-800">{(opportunity as any)?.practiceArea || "Not Specified"}</p>
									</div>

									{/* Lead Source */}
									<div className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5">
										<p className="text-[9px] font-black uppercase tracking-[0.18em] text-slate-400">Lead Source</p>
										<p className="mt-1.5 text-[13px] font-bold leading-snug text-emerald-700">{sourceLabel}</p>
									</div>

									{/* Email */}
									<div
										className={cn(
											"rounded-2xl border bg-white px-4 py-3 transition-all duration-200",
											editingEmail ? "border-emerald-300 shadow-sm ring-4 ring-emerald-50" : "border-slate-200 hover:border-slate-300",
										)}
									>
										<div className="flex items-start justify-between gap-3">
											<div className="flex min-w-0 items-center gap-2">
												<div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-xl", editingEmail ? "bg-emerald-50 text-emerald-700" : "bg-blue-50 text-blue-700")}>
													<Mail size={15} />
												</div>
												<div className="min-w-0 flex-1">
													<div className="flex items-center justify-between gap-2">
														<p className="text-[9px] font-black uppercase tracking-[0.18em] text-slate-400">Email</p>
														{!editingEmail && leadEmail ? (
										<CalendlyScheduler
											orgId={orgId}
											opportunityId={id}
																contactName={leadDisplayName}
																contactEmail={leadEmail}
																contactPhone={leadPhone}
																title="Schedule via Calendly"
																className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-700 hover:bg-violet-100 transition-colors"
															>
																<Calendar size={10} />
																<span>Calendly</span>
															</CalendlyScheduler>
														) : null}
													</div>
													{!editingEmail && (
														<p className={cn("mt-1 text-[13px] font-bold leading-snug", leadEmail ? "break-all text-slate-800" : "text-slate-400")}>
															{leadEmail || "Not set"}
														</p>
													)}
												</div>
											</div>
											{!editingEmail && (
												<button
													onClick={() => {
														setEmailDraft(leadEmail)
														setEditingEmail(true)
													}}
													disabled={!canEditContactDetails}
													className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
													title="Edit email"
												>
													<Pencil size={13} />
												</button>
											)}
										</div>
										{editingEmail ? (
											<div className="mt-2.5 space-y-3">
												<div className="relative">
													<Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
													<input
														autoFocus
														type="email"
														value={emailDraft}
														onChange={(e) => setEmailDraft(e.target.value)}
														onKeyDown={(e) => {
															if (e.key === "Enter" && !isSavingEmail) handleSaveEmail()
															if (e.key === "Escape") {
																setEmailDraft(leadEmail)
																setEditingEmail(false)
															}
														}}
														aria-invalid={emailDraftHasError}
														className={cn(
															"w-full rounded-xl border bg-slate-50 py-2 pl-9 pr-3 text-sm font-semibold text-slate-800 outline-none transition-all focus:bg-white",
															emailDraftHasError ? "border-rose-300 focus:border-rose-400" : "border-slate-200 focus:border-emerald-400",
														)}
														placeholder="email@example.com"
													/>
												</div>
												{emailDraftHasError && <p className="text-[11px] font-semibold text-rose-600">Use a valid email format.</p>}
												<div className="flex items-center gap-2">
													<button
														onClick={handleSaveEmail}
														disabled={isSavingEmail || emailDraftHasError}
														className="flex-1 rounded-lg bg-emerald-600 py-2 text-xs font-black uppercase tracking-wider text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
													>
														{isSavingEmail ? (
															<span className="animate-pulse">Saving...</span>
														) : (
															<>
																<Check size={12} /> Save
															</>
														)}
													</button>
													<button
														onClick={() => {
															setEmailDraft(leadEmail)
															setEditingEmail(false)
														}}
														className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-black uppercase tracking-wider text-slate-600 hover:bg-slate-50 transition-colors"
													>
														Cancel
													</button>
												</div>
											</div>
										) : !canEditContactDetails ? (
											<p className="mt-2 text-[11px] font-semibold text-slate-400">Contact details cannot be edited until a contact record is linked.</p>
										) : null}
									</div>

									{/* Phone numbers */}
									<div
										className={cn(
											"rounded-2xl border bg-white px-4 py-3 transition-all duration-200",
											editingPhones ? "border-emerald-300 shadow-sm ring-4 ring-emerald-50" : "border-slate-200 hover:border-slate-300",
										)}
									>
										<div className="flex items-start justify-between gap-3">
											<div className="flex min-w-0 items-start gap-2">
												<div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-xl", editingPhones ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600")}>
													<Phone size={15} />
												</div>
												<div className="min-w-0">
													<p className="text-[9px] font-black uppercase tracking-[0.18em] text-slate-400">Phone</p>
													{!editingPhones && (
														<div className="mt-1.5 space-y-1.5">
															{leadPhones.length > 0 ? (
																leadPhones.map((ph, idx) => (
																	<div key={idx} className="min-w-0 rounded-xl border border-slate-100 bg-slate-50 px-2.5 py-2">
																		<div className="flex items-center justify-between gap-1">
																			<span className="block truncate text-[9px] font-black uppercase tracking-widest text-slate-400">{ph.label}</span>
																			{ph.number ? (
															<RCCallButton
																orgId={orgId}
																					phoneNumber={ph.number}
																					contactName={leadDisplayName}
																					className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100 transition-colors"
																					title={`Call ${ph.number} via RingCentral`}
																				>
																					<Phone size={10} />
																					<span>RingCentral</span>
																				</RCCallButton>
																			) : null}
																		</div>
																		<span className="mt-0.5 block truncate text-[13px] font-bold text-slate-800" title={ph.number}>
																			{ph.number}
																		</span>
																	</div>
																))
															) : (
																<p className="text-[13px] font-medium text-slate-400">Not set</p>
															)}
														</div>
													)}
												</div>
											</div>
											{!editingPhones && (
												<button
													onClick={() => {
														setPhonesDraft(leadPhones.length > 0 ? [...leadPhones] : [{ label: "Primary", number: "" }])
														setEditingPhones(true)
													}}
													disabled={!canEditContactDetails}
													className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
													title="Edit phone numbers"
												>
													<Pencil size={13} />
												</button>
											)}
										</div>
										{editingPhones ? (
											<div className="mt-2.5 space-y-3">
												{phonesDraft.map((ph, idx) => (
													<div key={idx} className="flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2">
														<div className="flex items-center justify-between px-1">
															<select
																value={ph.label}
																onChange={(e) => setPhonesDraft(phonesDraft.map((p, i) => (i === idx ? { ...p, label: e.target.value } : p)))}
																className="max-w-[150px] appearance-none bg-transparent text-[10px] font-black uppercase tracking-widest text-emerald-700 outline-none cursor-pointer"
															>
																{PHONE_LABELS.map((l) => (
																	<option key={l} value={l}>
																		{l}
																	</option>
																))}
															</select>
															<button
																onClick={() => setPhonesDraft(phonesDraft.filter((_, i) => i !== idx))}
																className="text-slate-400 hover:text-rose-500 transition-colors p-1"
																title="Remove"
															>
																<XIcon size={12} />
															</button>
														</div>
														<div className="relative">
															<Phone size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
															<input
																type="tel"
																value={ph.number}
																onChange={(e) => setPhonesDraft(phonesDraft.map((p, i) => (i === idx ? { ...p, number: e.target.value } : p)))}
																onKeyDown={(e) => {
																	if (e.key === "Enter" && !isSavingPhones) handleSavePhones()
																	if (e.key === "Escape") {
																		setPhonesDraft(leadPhones.length > 0 ? [...leadPhones] : [{ label: "Primary", number: "" }])
																		setEditingPhones(false)
																	}
																}}
																placeholder="+1 234 567 8900"
																className="h-9 w-full min-w-0 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-sm font-semibold text-slate-800 outline-none transition-all focus:border-emerald-400"
															/>
														</div>
													</div>
												))}

												<button
													onClick={() => setPhonesDraft([...phonesDraft, { label: "Mobile", number: "" }])}
													className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-200 py-2 text-xs font-black uppercase tracking-wider text-slate-500 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
												>
													<Plus size={12} /> Add Number
												</button>

												<div className="flex items-center gap-2 pt-1">
													<button
														onClick={handleSavePhones}
														disabled={isSavingPhones}
														className="flex-1 rounded-lg bg-emerald-600 py-2 text-xs font-black uppercase tracking-wider text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
													>
														{isSavingPhones ? (
															<span className="animate-pulse">Saving...</span>
														) : (
															<>
																<Check size={12} /> Save
															</>
														)}
													</button>
													<button
														onClick={() => {
															setPhonesDraft(leadPhones.length > 0 ? [...leadPhones] : [{ label: "Primary", number: "" }])
															setEditingPhones(false)
														}}
														className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-black uppercase tracking-wider text-slate-600 hover:bg-slate-50 transition-colors"
													>
														Cancel
													</button>
												</div>
											</div>
										) : !canEditContactDetails ? (
											<p className="mt-2 text-[11px] font-semibold text-slate-400">Contact details cannot be edited until a contact record is linked.</p>
										) : null}
									</div>
								</div>
							</div>
						</div>
					</aside>

					{/* Main Column: Timeline & Notes */}
					<div className="space-y-8 min-w-0 lg:order-2">
						{/* Note Composer Case */}
						<div id="note-composer" className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden ring-4 ring-slate-50 transition-all">
							<div className="p-5">
								<div className="flex items-center justify-between mb-4 gap-3">
									<Button
										type="button"
										variant="outline"
										size="icon"
										className="h-8 w-8 shrink-0 rounded-full border-slate-200 bg-white text-slate-500 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
										onClick={() => scrollComposerTabsToEdge("start")}
										disabled={!canScrollComposerTabsLeft}
										aria-label="Scroll lead header tabs to the start"
									>
										<ArrowLeft className="h-3.5 w-3.5" />
									</Button>
									<div
										ref={composerTabsRef}
										className="max-w-full flex-1 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
									>
										<div className="flex min-w-max items-center gap-4">
											<button
												onClick={() => setActiveComposerTab("activity")}
												className={cn(
													"text-[11px] font-black uppercase tracking-widest pb-1 transition-all whitespace-nowrap",
													activeComposerTab === "activity" ? "text-[#00401C] border-b-2 border-[#00401C]" : "text-slate-400 hover:text-slate-600",
												)}
											>
												Activity Timeline
											</button>
											<button
												onClick={() => setActiveComposerTab("messages")}
												className={cn(
													"text-[11px] font-black uppercase tracking-widest pb-1 transition-all whitespace-nowrap",
													activeComposerTab === "messages" ? "text-[#00401C] border-b-2 border-[#00401C]" : "text-slate-400 hover:text-slate-600",
												)}
											>
												Messages
											</button>
											<button
												onClick={() => setActiveComposerTab("calls")}
												className={cn(
													"text-[11px] font-black uppercase tracking-widest pb-1 transition-all whitespace-nowrap",
													activeComposerTab === "calls" ? "text-[#00401C] border-b-2 border-[#00401C]" : "text-slate-400 hover:text-slate-600",
												)}
											>
												Calls
											</button>
											<button
												onClick={() => setActiveComposerTab("email")}
												className={cn(
													"text-[11px] font-black uppercase tracking-widest pb-1 transition-all whitespace-nowrap",
													activeComposerTab === "email" ? "text-[#00401C] border-b-2 border-[#00401C]" : "text-slate-400 hover:text-slate-600",
												)}
											>
												Email
											</button>
											<button
												onClick={() => setActiveComposerTab("tasks")}
												className={cn(
													"text-[11px] font-black uppercase tracking-widest pb-1 transition-all whitespace-nowrap",
													activeComposerTab === "tasks" ? "text-[#00401C] border-b-2 border-[#00401C]" : "text-slate-400 hover:text-slate-600",
												)}
											>
												Tasks
											</button>
											<button
												onClick={() => setActiveComposerTab("assets")}
												className={cn(
													"text-[11px] font-black uppercase tracking-widest pb-1 transition-all whitespace-nowrap",
													activeComposerTab === "assets" ? "text-[#00401C] border-b-2 border-[#00401C]" : "text-slate-400 hover:text-slate-600",
												)}
											>
												{assetItemCount > 0 ? `Assets (${assetItemCount})` : "Assets"}
											</button>
											<button
												onClick={() => setActiveComposerTab("notes")}
												className={cn(
													"text-[11px] font-black uppercase tracking-widest pb-1 transition-all whitespace-nowrap",
													activeComposerTab === "notes" ? "text-[#00401C] border-b-2 border-[#00401C]" : "text-slate-400 hover:text-slate-600",
												)}
											>
												Internal Notes
											</button>
											<button
												onClick={() => setActiveComposerTab("appointments")}
												className={cn(
													"text-[11px] font-black uppercase tracking-widest pb-1 transition-all whitespace-nowrap",
													activeComposerTab === "appointments" ? "text-[#00401C] border-b-2 border-[#00401C]" : "text-slate-400 hover:text-slate-600",
												)}
											>
												{leadAppointments.length > 0 ? `Appointments (${leadAppointments.length})` : "Appointments"}
											</button>
											<button
												onClick={() => setActiveComposerTab("payments")}
												className={cn(
													"text-[11px] font-black uppercase tracking-widest pb-1 transition-all whitespace-nowrap",
													activeComposerTab === "payments" ? "text-[#00401C] border-b-2 border-[#00401C]" : "text-slate-400 hover:text-slate-600",
												)}
											>
												{leadPayments.length > 0 ? `Payments (${leadPayments.length})` : "Payments"}
											</button>
										</div>
									</div>
									<Button
										type="button"
										variant="outline"
										size="icon"
										className="h-8 w-8 shrink-0 rounded-full border-slate-200 bg-white text-slate-500 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
										onClick={() => scrollComposerTabsToEdge("end")}
										disabled={!canScrollComposerTabsRight}
										aria-label="Scroll lead header tabs to the end"
									>
										<ChevronRight size={14} />
									</Button>
								</div>

								{(activeComposerTab === "messages" || activeComposerTab === "calls" || activeComposerTab === "email") && (
									<div className="animate-in fade-in duration-300 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
										{(() => {
											const filtered = activity.filter((e) => {
												if (activeComposerTab === "messages") return e.type === "message" && e.payload?.channel !== "email"
												if (activeComposerTab === "calls") return e.type === "call"
												if (activeComposerTab === "email") return e.type === "message" && e.payload?.channel === "email"
												return false
											})

											if (filtered.length === 0 && !activityQuery.isLoading) {
												return (
													<div className="py-12 text-center">
														<p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">No {activeComposerTab} recorded yet.</p>
													</div>
												)
											}

											return (
												<div className="space-y-4">
													{filtered.map((event) => {
														const payload = event.payload || {}
														const channelMeta = getMessageChannelMeta(payload.channel)
														const threadId = String(
															payload.externalThreadId ||
																payload.conversationId ||
																payload.threadId ||
																payload?.message?.conversationId ||
																payload?.message?.threadId ||
																(channelMeta.query === "messages" ? platformRecipientUserId : "") ||
																"",
														).trim()
														const phoneForThread = String(
															payload.to ||
																payload.phone ||
																payload.customerPhone ||
																payload.recipientPhone ||
																payload?.message?.to ||
																payload?.message?.from ||
																leadPhone ||
																"",
														).trim()
														const canOpenThread = Boolean(threadId || normalizePhoneDigits(phoneForThread))
														const messageText = String(
															payload.body ||
																payload.content ||
																payload?.message?.body ||
																payload?.message?.text ||
																payload?.message?.message ||
																payload?.message?.content ||
																payload?.message?.caption ||
																payload.summary ||
																payload.note ||
																"",
														).trim()
														const callText = String(
															payload.summary ||
																payload.note ||
																payload.outcome ||
																payload.to ||
																payload.phone ||
																payload.contactName ||
																payload.leadName ||
																"",
														).trim()

														return (
															<div
																key={event.id}
																className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-start gap-3 transition-all hover:bg-white hover:border-[#00401C]/20 hover:shadow-sm"
															>
																<div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shadow-sm">
																	<User size={14} className="text-slate-400" />
																</div>
																<div className="flex-1 min-w-0">
																	<div className="flex items-center justify-between gap-2 mb-1">
																		<div className="flex min-w-0 items-center gap-2">
																			<span className="truncate text-[10px] font-black text-[#00401C] uppercase tracking-tight">{resolveActorName(event)}</span>
																			{event.type === "message" && (
																				<button
																					type="button"
																					onClick={(clickEvent) => {
																						clickEvent.stopPropagation()
																						openThread(event)
																					}}
																					disabled={!canOpenThread}
																					className={cn(
																						"inline-flex h-5 shrink-0 items-center gap-1 rounded-md border px-1.5 text-[8px] font-black uppercase tracking-[0.12em] transition-colors disabled:cursor-not-allowed disabled:opacity-50",
																						channelMeta.className,
																					)}
																					title={canOpenThread ? `Open ${channelMeta.label} thread` : `${channelMeta.label} thread not available`}
																				>
																					{channelMeta.label}
																					<ExternalLink size={9} />
																				</button>
																			)}
																		</div>
																		<span className="shrink-0 text-[9px] text-slate-400 font-bold">{format(new Date(event.createdAt), "MMM d, h:mm a")}</span>
																	</div>
																	<p className="text-xs text-slate-600 font-medium line-clamp-2">
																		{event.type === "note"
																			? payload.body || payload.note
																			: event.type === "stage_change"
																				? `Moved to ${payload.toStageName}`
																				: event.type === "message"
																					? messageText || "Message recorded."
																					: event.type === "call"
																						? callText || "Call logged."
																						: `Performed ${event.type.replace("_", " ")}`}
																	</p>
																</div>
															</div>
														)
													})}
												</div>
											)
										})()}
									</div>
								)}

								{activeComposerTab === "activity" && (
									<div className="animate-in fade-in duration-300">
										<PipelineActivityTimeline
											activities={activity}
											isLoading={activityQuery.isLoading}
											onAction={handleAction}
											memberMap={memberMap}
											title="Activity Timeline"
											contactName={leadIdentityLabel !== "Lead" ? leadIdentityLabel : undefined}
											contactPhone={leadPhone || undefined}
										/>
									</div>
								)}

								{activeComposerTab === "tasks" && (
									<div className="grid gap-4 animate-in fade-in slide-in-from-top-1 duration-300">
										<div className="space-y-4">
											<Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Set Task</Label>
											<div className="flex flex-col md:flex-row gap-2">
												<Input
													value={taskDraft.summary}
													placeholder="e.g., Send follow-up email tomorrow"
													className="rounded-xl border-slate-100 bg-slate-50/50 h-10 text-sm font-medium md:flex-1"
													onChange={(e) => setTaskDraft((prev) => ({ ...prev, summary: e.target.value }))}
													onKeyDown={(e) => {
														if (e.key === "Enter") handleAddTask(taskDraft.summary)
													}}
												/>
												<Button
													type="button"
													onClick={() => handleAddTask(taskDraft.summary)}
													disabled={!taskDraft.summary.trim() || patchOpportunity.isPending}
													className="h-10 rounded-xl bg-[#00401C] text-white hover:bg-[#095a41] font-black uppercase text-[10px] tracking-widest px-5"
												>
													{patchOpportunity.isPending ? "Saving..." : "Set Task"}
												</Button>
											</div>
											<div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2">
												<select
													value={taskDraft.priority}
													onChange={(e) => setTaskDraft((prev) => ({ ...prev, priority: e.target.value }))}
													className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 outline-none"
												>
													<option value="high">High Priority</option>
													<option value="medium">Medium Priority</option>
													<option value="low">Low Priority</option>
												</select>
												<select
													value={taskDraft.assigneeUserId}
													onChange={(e) => setTaskDraft((prev) => ({ ...prev, assigneeUserId: e.target.value }))}
													className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 outline-none"
												>
													<option value="">Assign to owner</option>
													{assigneeOptions.map((op, index: number) => (
														<option key={`${op.userId}-${index}`} value={op.userId}>
															{op.name}
														</option>
													))}
												</select>
												<Input
													type="date"
													value={taskDraft.dueDate}
													min={format(new Date(), "yyyy-MM-dd")}
													onChange={(e) => setTaskDraft((prev) => ({ ...prev, dueDate: e.target.value }))}
													className="rounded-xl border-slate-200 bg-white h-10 text-sm font-medium"
												/>
												<div className="min-w-0">
													<select
														value={taskDraft.actions[0] || ""}
														onChange={(e) =>
															setTaskDraft((prev) => ({
																...prev,
																actions: e.target.value ? [e.target.value] : [],
															}))
														}
														className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 outline-none"
													>
														<option value="">Task actions</option>
														{taskActionOptions.map((option) => (
															<option key={option.value} value={option.value}>
																{option.label}
															</option>
														))}
													</select>
												</div>
											</div>
											{taskActionSettingsQuery.isError && (
												<p className="text-[10px] font-semibold text-amber-700">
													Custom task actions could not be loaded. Default actions are still available.
												</p>
											)}
										</div>
										<div className="space-y-3 pt-1">
											<h5 className="text-[10px] font-black uppercase tracking-widest text-slate-400">Task Queue</h5>
											{taskItems.length === 0 ? (
												<div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4 text-[11px] font-medium text-slate-500">
													No tasks available yet.
												</div>
											) : (
												<div className="space-y-2.5">
													{taskItems.map((task) => {
														const due = task.dueAt ? new Date(task.dueAt) : null
														const hasDue = !!due && !Number.isNaN(due.getTime())
														const isOverdue = hasDue ? due.getTime() < Date.now() : false
														const status = String(task.status || (isOverdue ? "overdue" : "pending"))
														const priority = String(task.priority || "normal")
														return (
															<div key={task.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
																<div className="flex items-start justify-between gap-2">
																	<p className="text-sm font-bold text-slate-800 leading-snug">{task.summary}</p>
																	<span
																		className={cn(
																			"px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-widest",
																			status.toLowerCase() === "overdue" ? "bg-rose-500 text-white" : "bg-emerald-500 text-white",
																		)}
																	>
																		{status}
																	</span>
																</div>
																<div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold text-slate-500">
																	<span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 uppercase text-[8px] tracking-widest">
																		{priority}
																	</span>
																	{task.assigneeName && <span>Assigned to {task.assigneeName}</span>}
																	<span>{hasDue ? `Due ${format(due as Date, "MMM d, yyyy")}` : "No due date"}</span>
																</div>
																{Array.isArray(task.actions) && task.actions.length > 0 && (
																	<div className="flex flex-wrap gap-1.5">
																		{task.actions.map((action) => (
																			<span
																				key={`${task.id}-${action}`}
																				className="inline-flex items-center rounded-full bg-[#e3f5e9] px-2.5 py-1 text-[10px] font-semibold text-[#095a41]"
																			>
																				{action}
																			</span>
																		))}
																	</div>
																)}
															</div>
														)
													})}
												</div>
											)}
										</div>
									</div>
								)}

								{activeComposerTab === "assets" && (
									<div className="animate-in fade-in duration-300 space-y-4">
										<div className="flex items-center justify-between gap-3">
											<div>
												<p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Lead Assets</p>
												<p className="text-xs text-slate-500 mt-1">
													Files the client uploaded, shared resources from the lead form, appointment uploads, and sent attachments.
												</p>
											</div>
											<div className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-500">
												{assetItemCount} item{assetItemCount === 1 ? "" : "s"}
											</div>
										</div>

										{assetItemCount === 0 ? (
											<div className="py-12 flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60">
												<div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-slate-300 border border-slate-100">
													<Paperclip size={20} />
												</div>
												<p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">No assets recorded yet</p>
											</div>
										) : (
											<div className="grid gap-3">
												{hasSubmittedFormAsset && (
													<div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50/80 p-4 shadow-sm">
														<div className="flex items-start gap-3">
															<div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 shadow-sm">
																<FileText size={18} />
															</div>

															<div className="min-w-0 flex-1 space-y-2">
																<div className="flex flex-wrap items-start justify-between gap-2">
																	<div className="min-w-0">
																		<p className="truncate text-sm font-black tracking-tight text-slate-800">
																			FORM: {(opportunity?.submittedForm?.title || opportunity?.sourceFormTitle || "Submitted Form").toUpperCase()}
																		</p>
																		<div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
																			<span className="rounded-full bg-[#eef5f0] px-2 py-1 text-[#00401C]">Client submission</span>
																			<span>
																				{submittedFormFields.filter((field) => hasSubmittedFieldValue(field.value)).length} response
																				{submittedFormFields.filter((field) => hasSubmittedFieldValue(field.value)).length === 1 ? "" : "s"}
																			</span>
																		</div>
																	</div>

																	<div className="flex items-center gap-2">
																		<button
																			type="button"
																			onClick={() => setIsSubmittedFormDialogOpen(true)}
																			className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
																		>
																			<ExternalLink size={14} />
																			Open
																		</button>
																	</div>
																</div>

																<div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-500">
																	{opportunity?.submittedForm?.submittedAt && (
																		<span>Submitted {format(new Date(opportunity.submittedForm.submittedAt), "MMM d, yyyy h:mm a")}</span>
																	)}
																	{opportunity?.submittedForm?.updatedAt &&
																		opportunity?.submittedForm?.updatedAt !== opportunity?.submittedForm?.submittedAt && (
																			<span>Updated {format(new Date(opportunity.submittedForm.updatedAt), "MMM d, yyyy h:mm a")}</span>
																		)}
																</div>
															</div>
														</div>
													</div>
												)}

												{leadAssets.map((asset) => {
													const createdAt = asset.createdAt ? new Date(asset.createdAt) : null
													const hasDate = !!createdAt && !Number.isNaN(createdAt.getTime())
													const meta = [getAssetTypeLabel(asset.type), formatAssetSize(asset.sizeBytes)].filter(Boolean).join(" . ")

													return (
														<div key={asset.id} className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50/80 p-4 shadow-sm">
															<div className="flex items-start gap-3">
																<div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 shadow-sm">
																	{asset.type === "image" ? <ImageIcon size={18} /> : asset.type === "video" ? <Video size={18} /> : <FileText size={18} />}
																</div>

																<div className="min-w-0 flex-1 space-y-2">
																	<div className="flex flex-wrap items-start justify-between gap-2">
																		<div className="min-w-0">
																			<p className="truncate text-sm font-black tracking-tight text-slate-800">{asset.name}</p>
																			<div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
																				<span className="rounded-full bg-[#eef5f0] px-2 py-1 text-[#00401C]">{getAssetOriginLabel(asset.origin)}</span>
																				<span>{asset.sourceLabel}</span>
																				{asset.fieldLabel && <span>{asset.fieldLabel}</span>}
																			</div>
																		</div>

																		<div className="flex items-center gap-2">
																			{asset.url ? (
																				<>
																					<button
																						type="button"
																						onClick={() => openAssetInNewTab(asset.url)}
																						className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
																					>
																						<ExternalLink size={14} />
																						Open
																					</button>
																					<button
																						type="button"
																						onClick={() => handleAssetDownload(asset)}
																						className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#00401C] px-3 text-[11px] font-black text-white transition hover:bg-[#095a41]"
																					>
																						<Download size={14} />
																						Download
																					</button>
																				</>
																			) : (
																				<div className="inline-flex h-9 items-center rounded-xl border border-dashed border-slate-200 px-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">
																					Metadata only
																				</div>
																			)}
																		</div>
																	</div>

																	<div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-500">
																		{meta && <span>{meta}</span>}
																		{asset.mimeType && <span>{asset.mimeType}</span>}
																		{asset.appointmentId && <span>Appointment asset</span>}
																		{hasDate && <span>Added {format(createdAt as Date, "MMM d, yyyy h:mm a")}</span>}
																	</div>
																</div>
															</div>
														</div>
													)
												})}
											</div>
										)}
									</div>
								)}

								{activeComposerTab === "notes" && (
									<div className="grid gap-6 animate-in fade-in slide-in-from-top-1 duration-300">
										<div className="space-y-4">
											<Textarea
												id="note-textarea"
												value={note}
												onChange={(e) => setNote(e.target.value)}
												placeholder="Document lead insights, project scope, or meeting highlights..."
												className="min-h-[120px] bg-slate-50/50 border-slate-100 rounded-xl focus:bg-white focus:ring-emerald-50 transition-all text-sm font-medium"
											/>
											<div className="flex items-center justify-between">
												<div className="flex items-center gap-2 text-[10px] text-slate-400 font-bold uppercase tracking-tight">
													<Settings size={12} /> Team Access: Shared
												</div>
												<Button
													onClick={handleAddNote}
													disabled={addNote.isPending}
													className="bg-[#00401C] text-white hover:bg-[#095a41] rounded-xl h-9 px-6 font-black uppercase text-[10px] tracking-widest"
												>
													{addNote.isPending ? "Sharing..." : "Post Update"}
												</Button>
											</div>
										</div>

										{/* Historical Notes specifically for this tab */}
										<div className="space-y-3 pt-2 border-t border-slate-100">
											<h5 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Previous Insights</h5>
											<div className="space-y-3 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
												{activity.filter(
													(a) =>
														a.type === "note" &&
														!["form_submission", "form_submission_updated", "payment_received"].includes(normalizeActivityKind(a.payload?.kind)),
												).length === 0 ? (
													<p className="text-[10px] text-slate-300 italic py-4">No internal notes yet.</p>
												) : (
													activity
														.filter(
															(a) =>
																a.type === "note" &&
																!["form_submission", "form_submission_updated", "payment_received"].includes(normalizeActivityKind(a.payload?.kind)),
														)
														.map((n) => (
															<div key={n.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
																<div className="flex items-center justify-between">
																	<span className="text-[9px] font-black text-slate-500 uppercase">{resolveActorName(n)}</span>
																	<span className="text-[8px] text-slate-400 font-bold">{format(new Date(n.createdAt), "MMM d, h:mm a")}</span>
																</div>
																<p className="text-xs text-slate-600 font-medium leading-relaxed">{n.payload.body || n.payload.note}</p>
															</div>
														))
												)}
											</div>
										</div>
									</div>
								)}

								{activeComposerTab === "appointments" && (
									<div className="animate-in fade-in duration-300 space-y-4">
										<div className="flex items-center justify-between gap-3">
											<div>
												<p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Appointments</p>
												<p className="mt-1 text-xs text-slate-500">Booked and completed appointments linked to this lead.</p>
											</div>
											<div className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-500">
												{leadAppointments.length} item{leadAppointments.length === 1 ? "" : "s"}
											</div>
										</div>

										{leadAppointments.length === 0 ? (
											<div className="py-12 flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60">
												<div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-slate-300 border border-slate-100">
													<History size={20} />
												</div>
												<p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">No appointments linked yet</p>
											</div>
										) : (
											<div className="grid gap-3">
												{leadAppointments.map((appointment) => {
													const scheduledAt = appointment.startAtUtc ? new Date(appointment.startAtUtc) : null
													const completed =
														String(appointment.status || "")
															.trim()
															.toLowerCase() === "completed"
													const normalizedMode = String(appointment.mode || "")
														.trim()
														.toLowerCase()
													const meetingJoinUrl = String(appointment.meetingJoinUrl || "").trim()
													const meetingProvider = normalizeAppointmentMeetingProvider(appointment.meetingProvider)
													const canStartPlatformVideoCall =
														normalizedMode === "online" &&
														Boolean(String(appointment.participantUserId || "").trim()) &&
														(meetingProvider === "experthub" || !meetingJoinUrl)
													return (
														<div key={appointment.id} className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50/80 p-4 shadow-sm">
															<div className="flex flex-wrap items-start justify-between gap-3">
																<div className="space-y-2">
																	<div className="flex flex-wrap items-center gap-2">
																		<p className="text-sm font-black tracking-tight text-slate-800">{appointment.category || "Appointment"}</p>
																		<span
																			className={cn(
																				"rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-widest",
																				completed ? "bg-emerald-100 text-emerald-700" : "bg-violet-100 text-violet-700",
																			)}
																		>
																			{formatAppointmentStatusLabel(appointment.status)}
																		</span>
																	</div>
																	<div className="flex flex-wrap gap-3 text-xs font-medium text-slate-500">
																		{scheduledAt && !Number.isNaN(scheduledAt.getTime()) && <span>{format(scheduledAt, "MMM d, yyyy h:mm a")}</span>}
																		{appointment.timezone && <span>{appointment.timezone}</span>}
																		{appointment.duration ? <span>{appointment.duration} mins</span> : null}
																		{appointment.mode && <span>{appointment.mode}</span>}
																	</div>
																	{appointment.reason && <p className="text-sm text-slate-600 leading-relaxed">{appointment.reason}</p>}
																	<div className="flex flex-wrap gap-3 text-xs font-medium text-slate-500">
																		{appointment.guest?.name && <span>{appointment.guest.name}</span>}
																		{appointment.guest?.email && <span>{appointment.guest.email}</span>}
																		{appointment.location && <span>{appointment.location}</span>}
																		{appointment.room && <span>Room: {appointment.room}</span>}
																	</div>
																</div>

																<div className="space-y-2 text-right">
																	{appointment.paymentAmount ? (
																		<p className="text-sm font-black text-[#00401C]">
																			{formatMoneyValue(appointment.paymentAmount, appointment.paymentCurrency)}
																		</p>
																	) : null}
																	{appointment.paymentStatus && (
																		<p className="text-[11px] font-semibold text-slate-500">
																			Payment: {formatAppointmentStatusLabel(appointment.paymentStatus)}
																		</p>
																	)}
																	{canStartPlatformVideoCall ? (
																		<button
																			type="button"
																			onClick={() => startLeadAppointmentVideoCall(appointment)}
																			className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
																		>
																			<Video size={14} />
																			Start Video Call
																		</button>
																	) : meetingJoinUrl ? (
																		<button
																			type="button"
																			onClick={() => openAssetInNewTab(meetingJoinUrl)}
																			className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
																		>
																			<ExternalLink size={14} />
																			Open Meeting
																		</button>
																	) : null}
																</div>
															</div>
														</div>
													)
												})}
											</div>
										)}
									</div>
								)}

								{activeComposerTab === "payments" && (
									<div className="animate-in fade-in duration-300 space-y-4">
										<div className="flex items-center justify-between gap-3">
											<div>
												<p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Payments</p>
												<p className="mt-1 text-xs text-slate-500">Payments this organization has received from this lead.</p>
											</div>
											<div className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-500">
												{leadPayments.length} item{leadPayments.length === 1 ? "" : "s"}
											</div>
										</div>

										{leadPayments.length === 0 ? (
											<div className="py-12 flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60">
												<div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-slate-300 border border-slate-100">
													<FileText size={20} />
												</div>
												<p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">No payments recorded yet</p>
											</div>
										) : (
											<div className="grid gap-3">
												{leadPayments.map((payment) => {
													const paidAt = payment.paidAt ? new Date(payment.paidAt) : null
													const paymentFor = String(payment.description || "").trim() || "Payment received"
													const paymentSource = formatPaymentSourceLabel(payment.source)
													const paymentMethod = String(payment.paymentMethod || "").trim()
													return (
														<div key={payment.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
															<div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
																<div className="min-w-0">
																	<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Payment for</p>
																	<p className="mt-1 text-sm font-black text-slate-900 leading-snug break-words">{paymentFor}</p>
																	<p className="mt-1 text-xs font-semibold text-slate-500">{paymentSource}</p>
																</div>
																<div className="shrink-0 text-right">
																	<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Amount</p>
																	<p className="mt-1 text-lg font-black tracking-tight text-slate-900">{formatMoneyValue(payment.amount, payment.currency)}</p>
																</div>
															</div>
															<dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
																{payment.actorName && (
																	<div>
																		<dt className="text-[10px] font-black uppercase tracking-widest text-slate-400">From</dt>
																		<dd className="mt-1 text-xs font-semibold text-slate-700 break-words">{payment.actorName}</dd>
																	</div>
																)}
																{payment.payerEmail && (
																	<div>
																		<dt className="text-[10px] font-black uppercase tracking-widest text-slate-400">Payer email</dt>
																		<dd className="mt-1 text-xs font-semibold text-slate-700 break-words">{payment.payerEmail}</dd>
																	</div>
																)}
																{paymentMethod && (
																	<div>
																		<dt className="text-[10px] font-black uppercase tracking-widest text-slate-400">Method</dt>
																		<dd className="mt-1 text-xs font-semibold text-slate-700 capitalize">{paymentMethod}</dd>
																	</div>
																)}
																{paidAt && !Number.isNaN(paidAt.getTime()) && (
																	<div>
																		<dt className="text-[10px] font-black uppercase tracking-widest text-slate-400">Paid on</dt>
																		<dd className="mt-1 text-xs font-semibold text-slate-700">{format(paidAt, "MMM d, yyyy h:mm a")}</dd>
																	</div>
																)}
																{payment.reference && (
																	<div>
																		<dt className="text-[10px] font-black uppercase tracking-widest text-slate-400">Reference</dt>
																		<dd className="mt-1 text-xs font-semibold text-slate-700 break-all">{payment.reference}</dd>
																	</div>
																)}
																{payment.formTitle && (
																	<div>
																		<dt className="text-[10px] font-black uppercase tracking-widest text-slate-400">Source form</dt>
																		<dd className="mt-1 text-xs font-semibold text-slate-700 break-words">{payment.formTitle}</dd>
																	</div>
																)}
															</dl>
														</div>
													)
												})}
											</div>
										)}
									</div>
								)}
							</div>
						</div>
					</div>

					{/* Right Pillar: Tasks context */}
					<aside className="space-y-6 lg:order-3">
						{opportunity && (
							<TasksAtAGlance
								opportunity={opportunity}
								activities={activity}
								tasks={taskItems}
								onAddTask={handleAddTask}
								onManageQueue={() => {
									setActiveComposerTab("tasks")
									scrollToComposer()
								}}
								isLoading={patchOpportunity.isPending}
							/>
						)}
					</aside>
				</div>
			</div>

			<EmailComposer
				open={isEmailComposerOpen}
				onOpenChange={setIsEmailComposerOpen}
				mode="new"
				initialRecipients={leadEmailRecipients}
				onSend={handleSendEmail}
				isSending={sendEmail.isPending}
			/>

			<WhatsAppComposerModal
				open={isWhatsAppComposerOpen}
				onOpenChange={setIsWhatsAppComposerOpen}
				phone={leadPhone}
				leadName={leadDisplayName}
				onSend={handleSendWhatsApp}
				isSending={sendWhatsApp.isPending}
				orgId={orgId}
			/>

			{orgPhoneNumber && (
				<BulkSmsModal
					open={isSmsComposerOpen}
					onOpenChange={setIsSmsComposerOpen}
					orgId={orgId}
					selectedNumber={orgPhoneNumber}
					recipients={leadSmsRecipients}
					title={`Send SMS to ${leadDisplayName}`}
					onSent={handleSmsSent}
				/>
			)}

			<PlatformMessageComposerModal
				open={isPlatformMsgComposerOpen}
				onOpenChange={setIsPlatformMsgComposerOpen}
				leadName={leadDisplayName}
				onSend={handleSendPlatformMessage}
				isSending={isPlatformMsgSending}
				orgId={orgId}
			/>

			<AppointmentModal
				open={isAppointmentModalOpen}
				handleClick={() => setIsAppointmentModalOpen(false)}
				to={orgId}
				opportunityId={opportunity?.id}
				leadRecipient={{
					name: leadDisplayName,
					email: leadEmailRecipients[0] || "",
					phone: leadPhone,
					platformUserId: platformRecipientUserId,
					whatsappConversationId: leadWhatsAppConversationId,
				}}
				externalChannelAvailability={externalAppointmentChannelAvailability}
				onBooked={async () => {
					setActiveComposerTab("appointments")
					await Promise.all([oppQuery.refetch(), activityQuery.refetch()])
				}}
			/>

			<Dialog open={isSubmittedFormDialogOpen} onOpenChange={setIsSubmittedFormDialogOpen}>
				<DialogContent className="max-w-2xl rounded-3xl border-none p-8 shadow-2xl ring-1 ring-slate-100">
					<DialogHeader className="space-y-2">
						<DialogTitle className="text-xl font-black text-slate-900 tracking-tight">
							{opportunity?.submittedForm?.title || opportunity?.sourceFormTitle || "Submitted Form"}
						</DialogTitle>
						<DialogDescription className="text-sm font-medium leading-relaxed text-slate-500">
							Review the lead's submitted answers and open any uploaded files directly from here.
						</DialogDescription>
					</DialogHeader>

					<div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
						{submittedFormFields
							.filter((field) => hasSubmittedFieldValue(field.value))
							.map((field) => {
								const fileUrl = isFileLikeSubmittedField(field.type) ? resolveSubmittedFieldFileUrl(field.value) : ""
								const fileName = resolveSubmittedFieldFileName(field.value, field.label)

								return (
									<div key={field.id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
										<div className="space-y-2">
											<div className="flex flex-wrap items-center justify-between gap-2">
												<p className="text-sm font-black text-slate-800">{field.label}</p>
												<span className="rounded-full bg-white px-2 py-1 text-[10px] font-black uppercase tracking-widest text-slate-400">
													{field.type || "response"}
												</span>
											</div>

											{fileUrl ? (
												<button
													type="button"
													onClick={() => openAssetInNewTab(fileUrl)}
													className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
												>
													<ExternalLink size={14} />
													Open {fileName}
												</button>
											) : (
												<p className="whitespace-pre-wrap break-words text-sm font-medium leading-relaxed text-slate-600">
													{formatSubmittedFieldValue(field.value)}
												</p>
											)}
										</div>
									</div>
								)
							})}
					</div>
				</DialogContent>
			</Dialog>

			<Dialog open={isStageMoveDialogOpen} onOpenChange={setIsStageMoveDialogOpen}>
				<DialogContent className="max-w-lg rounded-3xl border-none p-8 shadow-2xl ring-1 ring-slate-100">
					<DialogHeader className="space-y-2">
						<DialogTitle className="text-xl font-black text-slate-900 tracking-tight">Move Lead To Another Stage</DialogTitle>
						<DialogDescription className="text-sm font-medium leading-relaxed text-slate-500">
							Update <span className="font-black text-slate-800">{leadIdentityLabel}</span> and capture the next action required in the destination stage.
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-5 py-4">
						<div className="space-y-2">
							<Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Destination Stage</Label>
							<select
								value={targetStageId}
								onChange={(e) => setTargetStageId(e.target.value)}
								className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none"
							>
								{stageOptions.map((stage) => (
									<option key={stage.id} value={stage.id}>
										{stage.name}
									</option>
								))}
							</select>
						</div>

						<div className="space-y-2">
							<Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Next Action</Label>
							<Textarea
								value={stageNextStepSummary}
								onChange={(e) => setStageNextStepSummary(e.target.value)}
								placeholder="What should happen next in this stage?"
								className="min-h-[110px] rounded-xl border-slate-200 bg-slate-50/40 text-sm font-medium"
							/>
						</div>

						<div className="space-y-2">
							<Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Next Action Due</Label>
							<Input
								type="datetime-local"
								value={stageNextStepDueAt}
								onChange={(e) => setStageNextStepDueAt(e.target.value)}
								className="h-11 rounded-xl border-slate-200 bg-white text-sm font-semibold"
							/>
						</div>
					</div>

					<DialogFooter className="gap-3 sm:justify-between">
						<Button type="button" variant="outline" className="rounded-xl border-slate-200 font-bold" onClick={() => setIsStageMoveDialogOpen(false)}>
							Cancel
						</Button>
						<Button
							type="button"
							className="rounded-xl bg-[#00401C] px-6 font-black uppercase text-[10px] tracking-widest text-white hover:bg-[#095a41]"
							onClick={handleStageMoveSubmit}
							disabled={patchOpportunity.isPending || !targetStageId || targetStageId === opportunity?.stageId}
						>
							{patchOpportunity.isPending ? "Moving..." : "Confirm Move"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={commDialog.open} onOpenChange={(o) => setCommDialog((prev) => ({ ...prev, open: o }))}>
				<DialogContent className="max-w-md rounded-3xl p-8 border-none shadow-2xl overflow-hidden ring-1 ring-slate-100">
					<div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-emerald-400 via-indigo-500 to-rose-400" />

					<div className="space-y-6 text-center pt-2">
						<div className="mx-auto w-16 h-16 rounded-2xl bg-slate-50 flex items-center justify-center shadow-inner">
							{commDialog.type === "invite" ? (
								<User size={32} className="text-indigo-500" />
							) : commDialog.type === "no-phone" ? (
								<Phone size={32} className="text-rose-500" />
							) : (
								<Mail size={32} className="text-amber-500" />
							)}
						</div>

						<div className="space-y-2">
							<h3 className="text-xl font-black text-slate-800 tracking-tight">
								{commDialog.type === "invite" ? "Lead Not on Platform" : commDialog.type === "no-phone" ? `Missing Phone Number` : "Missing Email Address"}
							</h3>
							<p className="text-sm text-slate-500 font-medium leading-relaxed">
								{commDialog.type === "invite"
									? "This lead hasn't created an People Power account yet. Invite them to join so you can message them directly on the platform."
									: commDialog.type === "no-phone"
										? `We don't have a valid phone number to start this ${commDialog.channel}. Would you like to update the lead's profile?`
										: "We don't have an email address for this lead. Please add one to proceed with sending an email."}
							</p>
						</div>

						<div className="flex flex-col gap-2 pt-2">
							{commDialog.type === "invite" ? (
								<>
									<Button
										className="w-full bg-[#00401C] text-white hover:bg-[#095a41] rounded-xl h-11 font-black uppercase text-[11px] tracking-widest shadow-lg shadow-emerald-900/10"
										onClick={() => {
											toast.success("Invitation link copied to clipboard")
											setCommDialog((prev) => ({ ...prev, open: false }))
										}}
									>
										Send Invite Link
									</Button>
									<Button
										variant="ghost"
										className="w-full text-slate-400 font-bold uppercase text-[10px] tracking-widest h-10"
										onClick={() => setCommDialog((prev) => ({ ...prev, open: false }))}
									>
										Maybe Later
									</Button>
								</>
							) : (
								<>
									<Button
										className="w-full bg-slate-800 text-white hover:bg-slate-900 rounded-xl h-11 font-black uppercase text-[11px] tracking-widest"
										onClick={() => {
											setCommDialog((prev) => ({ ...prev, open: false }))
											setIsUpdateModalOpen(true)
										}}
									>
										Update Profile
									</Button>
									<Button
										variant="ghost"
										className="w-full text-slate-400 font-bold uppercase text-[10px] tracking-widest h-10"
										onClick={() => setCommDialog((prev) => ({ ...prev, open: false }))}
									>
										Dismiss
									</Button>
								</>
							)}
						</div>
					</div>
				</DialogContent>
			</Dialog>

			<Dialog open={isUpdateModalOpen} onOpenChange={setIsUpdateModalOpen}>
				<DialogContent className="max-w-md rounded-3xl p-8 border-none shadow-2xl ring-1 ring-slate-100">
					<div className="space-y-6">
						<div className="space-y-1">
							<h3 className="text-xl font-black text-slate-800 tracking-tight">Edit Lead Profile</h3>
							<p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Update core contact information</p>
						</div>

						<div className="space-y-4">
							<div className="space-y-2">
								<Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Full Name</Label>
								<Input
									value={updateFormData.title}
									onChange={(e) => setUpdateFormData((p) => ({ ...p, title: e.target.value }))}
									className="rounded-xl border-slate-100 bg-slate-50/50 h-11 text-sm font-bold"
									placeholder="Lead Name"
								/>
							</div>

							<div className="space-y-2">
								<Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Email Address</Label>
								<Input
									value={updateFormData.email}
									onChange={(e) => setUpdateFormData((p) => ({ ...p, email: e.target.value }))}
									className="rounded-xl border-slate-100 bg-slate-50/50 h-11 text-sm font-bold"
									placeholder="email@example.com"
								/>
							</div>

							<div className="space-y-2">
								<Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Phone Number</Label>
								<Input
									value={updateFormData.phone}
									onChange={(e) => setUpdateFormData((p) => ({ ...p, phone: e.target.value }))}
									className="rounded-xl border-slate-100 bg-slate-50/50 h-11 text-sm font-bold"
									placeholder="+1234567890"
								/>
							</div>

							<div className="space-y-2">
								<Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Company Name</Label>
								<Input
									value={updateFormData.companyName}
									onChange={(e) => setUpdateFormData((p) => ({ ...p, companyName: e.target.value }))}
									className="rounded-xl border-slate-100 bg-slate-50/50 h-11 text-sm font-bold"
									placeholder="Company or organization"
								/>
							</div>

							{editableSubmittedFormFields.length > 0 && (
								<div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
									<div className="space-y-1">
										<h4 className="text-sm font-black text-slate-800">{opportunity?.submittedForm?.title || "Submitted form"}</h4>
										<p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Additional form inputs</p>
									</div>

									<div className="space-y-4">
										{editableSubmittedFormFields.map((field) => {
											const value = submittedFormDraft[field.id]
											const fileValue = value && typeof value === "object" ? value : null
											const fileUrl = typeof value === "string" ? value : String(fileValue?.url || "").trim()
											const fileName = typeof value === "string" ? field.label || "file" : String(fileValue?.name || field.label || "file")

											return (
												<div key={field.id} className="space-y-2">
													<Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">{field.label}</Label>

													{field.type === "textarea" ? (
														<Textarea
															value={String(value ?? "")}
															onChange={(e) => handleSubmittedFormFieldChange(field.id, e.target.value)}
															className="min-h-[100px] rounded-xl border-slate-100 bg-white text-sm font-medium"
														/>
													) : field.type === "select" ? (
														<select
															value={String(value ?? "")}
															onChange={(e) => handleSubmittedFormFieldChange(field.id, e.target.value)}
															className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none"
														>
															<option value="">Select an option</option>
															{(field.options || []).map((option) => (
																<option key={option} value={option}>
																	{option}
																</option>
															))}
														</select>
													) : isFileLikeSubmittedField(field.type) ? (
														<div className="space-y-2 rounded-xl border border-dashed border-slate-200 bg-white p-3">
															{fileUrl ? (
																<a
																	href={fileUrl}
																	target="_blank"
																	rel="noreferrer"
																	className="inline-flex items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:text-slate-900"
																>
																	Open {fileName}
																</a>
															) : (
																<p className="text-xs font-medium text-slate-500">No file uploaded yet.</p>
															)}
															<Input
																type="file"
																onChange={(e) => handleSubmittedFormFileChange(field, e.target.files?.[0] || null)}
																className="rounded-xl border-slate-200 bg-white text-sm"
															/>
															{uploadingSubmittedFieldId === field.id && <p className="text-[11px] font-semibold text-slate-500">Uploading...</p>}
														</div>
													) : (
														<Input
															type={
																field.type === "number" || field.type === "date" || field.type === "url" || field.type === "email"
																	? field.type
																	: field.type === "tel"
																		? "tel"
																		: "text"
															}
															value={String(value ?? "")}
															onChange={(e) => handleSubmittedFormFieldChange(field.id, e.target.value)}
															className="rounded-xl border-slate-100 bg-slate-50/50 h-11 text-sm font-bold"
														/>
													)}
												</div>
											)
										})}
									</div>
								</div>
							)}
						</div>

						<div className="flex gap-3 pt-2">
							<Button
								variant="outline"
								className="flex-1 rounded-xl h-11 font-black uppercase text-[11px] tracking-widest border-slate-200"
								onClick={() => setIsUpdateModalOpen(false)}
							>
								Cancel
							</Button>
							<Button
								className="flex-1 bg-[#00401C] text-white hover:bg-[#095a41] rounded-xl h-11 font-black uppercase text-[11px] tracking-widest shadow-lg shadow-emerald-900/10"
								onClick={handleUpdateLead}
								disabled={patchOpportunity.isPending || patchContact.isPending || !!uploadingSubmittedFieldId}
							>
								{patchOpportunity.isPending || patchContact.isPending ? "Saving..." : uploadingSubmittedFieldId ? "Uploading..." : "Save Changes"}
							</Button>
						</div>
					</div>
				</DialogContent>
			</Dialog>

			{isCalendarOpen && (
				<LeadCalendarModal
					appointments={allCalendarAppointments}
					viewDate={calendarViewDate}
					onViewDateChange={setCalendarViewDate}
					expandedEventId={expandedCalendarEventId}
					onExpandEvent={(id) => setExpandedCalendarEventId((prev) => (prev === id ? null : id))}
					onClose={() => {
						setIsCalendarOpen(false)
						setExpandedCalendarEventId(null)
					}}
					onStartVideoCall={startLeadAppointmentVideoCall}
					onOpenMeeting={openAssetInNewTab}
				/>
			)}

			{/* Modals for email and phone are replaced by inline editing in the sidebar */}

			<style jsx global>{`
				.lead-detail-scroll-fix,
				.lead-detail-scroll-fix * {
					overscroll-behavior-y: auto;
				}
			`}</style>
		</></FrontLayout>
	)
}

function ChevronRight({ size, className }: { size?: number; className?: string }) {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width={size || 16}
			height={size || 16}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="3"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={className}
		>
			<path d="m9 18 6-6-6-6" />
		</svg>
	)
}

function LeadCalendarModal({
	appointments,
	viewDate,
	onViewDateChange,
	expandedEventId,
	onExpandEvent,
	onClose,
	onStartVideoCall,
	onOpenMeeting,
}: {
	appointments: CrmLeadAppointment[]
	viewDate: Date
	onViewDateChange: (d: Date) => void
	expandedEventId: string | null
	onExpandEvent: (id: string) => void
	onClose: () => void
	onStartVideoCall: (a: CrmLeadAppointment) => void
	onOpenMeeting: (url: string) => void
}) {
	const year = viewDate.getFullYear()
	const month = viewDate.getMonth()

	const firstDay = new Date(year, month, 1).getDay()
	const daysInMonth = new Date(year, month + 1, 0).getDate()

	const appointmentsByDay = React.useMemo(() => {
		const map: Record<number, CrmLeadAppointment[]> = {}
		appointments.forEach((appt) => {
			const d = appt.startAtUtc ? new Date(appt.startAtUtc) : appt.date ? new Date(appt.date) : null
			if (!d || Number.isNaN(d.getTime())) return
			if (d.getFullYear() === year && d.getMonth() === month) {
				const day = d.getDate()
				if (!map[day]) map[day] = []
				map[day].push(appt)
			}
		})
		return map
	}, [appointments, year, month])

	const goToPrevMonth = () => onViewDateChange(new Date(year, month - 1, 1))
	const goToNextMonth = () => onViewDateChange(new Date(year, month + 1, 1))

	const today = new Date()
	const todayDay = today.getFullYear() === year && today.getMonth() === month ? today.getDate() : -1

	const calendarCells: (number | null)[] = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]
	// pad to complete last week row
	while (calendarCells.length % 7 !== 0) calendarCells.push(null)

	const monthName = viewDate.toLocaleString("default", { month: "long", year: "numeric" })

	const expandedAppt = expandedEventId ? (appointments.find((a) => a.id === expandedEventId) ?? null) : null

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose()
			}}
		>
			<div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl ring-1 ring-slate-100 overflow-hidden flex flex-col max-h-[92vh]">
				{/* Header */}
				<div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-violet-600 to-indigo-600">
					<div className="flex items-center gap-3">
						<div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
							<Calendar size={18} color="white" />
						</div>
						<div>
							<p className="text-[10px] font-black uppercase tracking-[0.18em] text-violet-200">Lead Calendar</p>
							<p className="text-sm font-black text-white">{monthName}</p>
						</div>
					</div>
					<div className="flex items-center gap-2">
						<button
							type="button"
							onClick={goToPrevMonth}
							className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 transition flex items-center justify-center text-white"
						>
							<ChevronLeft size={16} />
						</button>
						<button
							type="button"
							onClick={goToNextMonth}
							className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 transition flex items-center justify-center text-white"
						>
							<ChevronRight size={16} />
						</button>
						<button
							type="button"
							onClick={onClose}
							className="ml-2 w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 transition flex items-center justify-center text-white"
							aria-label="Close calendar"
						>
							<XIcon size={16} />
						</button>
					</div>
				</div>

				<div className="overflow-y-auto flex-1">
					{/* Day-of-week labels */}
					<div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50">
						{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
							<div key={d} className="py-2 text-center text-[10px] font-black uppercase tracking-widest text-slate-400">
								{d}
							</div>
						))}
					</div>

					{/* Calendar grid */}
					<div className="grid grid-cols-7">
						{calendarCells.map((day, idx) => {
							const dayAppts = day ? (appointmentsByDay[day] ?? []) : []
							const isToday = day === todayDay
							const hasEvents = dayAppts.length > 0
							return (
								<div
									key={idx}
									className={cn(
										"min-h-[72px] p-1.5 border-b border-r border-slate-100 flex flex-col gap-1",
										!day && "bg-slate-50/60",
										isToday && "bg-violet-50/60",
									)}
								>
									{day && (
										<>
											<span
												className={cn(
													"self-end w-6 h-6 flex items-center justify-center rounded-full text-[11px] font-black",
													isToday ? "bg-violet-600 text-white" : hasEvents ? "text-slate-900" : "text-slate-400",
												)}
											>
												{day}
											</span>
											{dayAppts.map((appt) => {
												const apptTime = appt.startAtUtc
													? new Date(appt.startAtUtc).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
													: appt.time || ""
												const isCompleted = String(appt.status || "").toLowerCase() === "completed"
												const isExpanded = expandedEventId === appt.id
												return (
													<button
														key={appt.id}
														type="button"
														onClick={() => onExpandEvent(appt.id)}
														className={cn(
															"w-full text-left rounded-lg px-1.5 py-1 text-[10px] font-bold leading-tight transition-all",
															isExpanded
																? "bg-violet-600 text-white shadow-md"
																: isCompleted
																	? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
																	: "bg-indigo-100 text-indigo-800 hover:bg-indigo-200",
														)}
													>
														<div className="flex items-center justify-between gap-1">
															<span className="truncate">{appt.category || "Appt"}</span>
															<ChevronDown size={10} className={cn("shrink-0 transition-transform", isExpanded && "rotate-180")} />
														</div>
														{apptTime && <span className="opacity-75">{apptTime}</span>}
													</button>
												)
											})}
										</>
									)}
								</div>
							)
						})}
					</div>

					{/* Expanded event detail panel */}
					{expandedAppt && (
						<div className="border-t border-slate-100 bg-gradient-to-br from-violet-50 to-indigo-50/60 animate-in slide-in-from-bottom-2 duration-200">
							<div className="px-6 py-5 space-y-4">
								<div className="flex items-start justify-between gap-4">
									<div className="space-y-1">
										<p className="text-[10px] font-black uppercase tracking-[0.18em] text-violet-500">Appointment Detail</p>
										<h3 className="text-base font-black text-slate-900 tracking-tight">{expandedAppt.category || "Appointment"}</h3>
									</div>
									<span
										className={cn(
											"rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest shrink-0",
											String(expandedAppt.status || "").toLowerCase() === "completed" ? "bg-emerald-100 text-emerald-700" : "bg-violet-100 text-violet-700",
										)}
									>
										{formatAppointmentStatusLabel(expandedAppt.status)}
									</span>
								</div>

								<div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
									{expandedAppt.startAtUtc && (
										<div>
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Date & Time</p>
											<p className="mt-1 text-xs font-semibold text-slate-700">{format(new Date(expandedAppt.startAtUtc), "MMM d, yyyy h:mm a")}</p>
										</div>
									)}
									{expandedAppt.endAtUtc && (
										<div>
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Ends At</p>
											<p className="mt-1 text-xs font-semibold text-slate-700">{format(new Date(expandedAppt.endAtUtc), "h:mm a")}</p>
										</div>
									)}
									{expandedAppt.duration && (
										<div>
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Duration</p>
											<p className="mt-1 text-xs font-semibold text-slate-700">{expandedAppt.duration} mins</p>
										</div>
									)}
									{expandedAppt.mode && (
										<div>
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Mode</p>
											<p className="mt-1 text-xs font-semibold text-slate-700 capitalize">{expandedAppt.mode}</p>
										</div>
									)}
									{expandedAppt.timezone && (
										<div>
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Timezone</p>
											<p className="mt-1 text-xs font-semibold text-slate-700">{expandedAppt.timezone}</p>
										</div>
									)}
									{expandedAppt.location && (
										<div>
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Location</p>
											<p className="mt-1 text-xs font-semibold text-slate-700">{expandedAppt.location}</p>
										</div>
									)}
									{expandedAppt.room && (
										<div>
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Room</p>
											<p className="mt-1 text-xs font-semibold text-slate-700">{expandedAppt.room}</p>
										</div>
									)}
									{expandedAppt.guest?.name && (
										<div>
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Guest</p>
											<p className="mt-1 text-xs font-semibold text-slate-700">{expandedAppt.guest.name}</p>
										</div>
									)}
									{expandedAppt.guest?.email && (
										<div>
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Guest Email</p>
											<p className="mt-1 text-xs font-semibold text-slate-700 break-all">{expandedAppt.guest.email}</p>
										</div>
									)}
									{expandedAppt.guest?.phone && (
										<div>
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Guest Phone</p>
											<p className="mt-1 text-xs font-semibold text-slate-700">{expandedAppt.guest.phone}</p>
										</div>
									)}
									{expandedAppt.reason && (
										<div className="col-span-2 sm:col-span-3">
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Reason</p>
											<p className="mt-1 text-xs font-semibold text-slate-700 leading-relaxed">{expandedAppt.reason}</p>
										</div>
									)}
									{expandedAppt.paymentAmount ? (
										<div>
											<p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Payment</p>
											<p className="mt-1 text-xs font-semibold text-slate-700">
												{formatMoneyValue(expandedAppt.paymentAmount, expandedAppt.paymentCurrency)}
												{expandedAppt.paymentStatus && (
													<span className="ml-1.5 text-slate-400">· {formatAppointmentStatusLabel(expandedAppt.paymentStatus)}</span>
												)}
											</p>
										</div>
									) : null}
								</div>

								{/* Meeting actions */}
								{(() => {
									const meetingProvider = normalizeAppointmentMeetingProvider(expandedAppt.meetingProvider)
									const meetingJoinUrl = String(expandedAppt.meetingJoinUrl || "").trim()
									const canStartPlatformCall =
										String(expandedAppt.mode || "").toLowerCase() === "online" &&
										Boolean(String(expandedAppt.participantUserId || "").trim()) &&
										(meetingProvider === "experthub" || !meetingJoinUrl)

									if (!canStartPlatformCall && !meetingJoinUrl) return null
									return (
										<div className="flex flex-wrap gap-2 pt-2">
											{canStartPlatformCall && (
												<button
													type="button"
													onClick={() => onStartVideoCall(expandedAppt)}
													className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-violet-600 px-4 text-[11px] font-black text-white transition hover:bg-violet-700"
												>
													<Video size={14} />
													Start Video Call
												</button>
											)}
											{meetingJoinUrl && (
												<button
													type="button"
													onClick={() => onOpenMeeting(meetingJoinUrl)}
													className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-[11px] font-bold text-slate-700 transition hover:border-slate-300 hover:text-slate-900"
												>
													<ExternalLink size={14} />
													Open Meeting
												</button>
											)}
										</div>
									)
								})()}
							</div>
						</div>
					)}
				</div>
			</div>
		</div>
	)
}

export default withWorkspaceProviders(authGuard(LeadDetailPage), { realtime: true })
