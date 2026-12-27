import React from "react"
import { motion } from "framer-motion"
import {
  Calendar,
  CheckCircle2,
  CircleDollarSign,
  MessageCircle,
  Paperclip,
  Phone,
  RefreshCcw,
  StickyNote,
} from "lucide-react"
import { format, formatDistanceToNowStrict, isValid, parseISO } from "date-fns"
import { CrmActivityEvent } from "@/types/crm"
import { cn } from "@/lib/utils"

interface ActivityNodeProps {
  event: CrmActivityEvent
  actorName?: string
  isUpcoming?: boolean
  contactName?: string
  contactPhone?: string
}

const getActivityConfig = (event: CrmActivityEvent) => {
  const payload = event.payload || {}
  if (event.type === "note" && payload.kind === "payment_received") {
    return { label: "Payment", icon: CircleDollarSign, iconClass: "bg-emerald-100 text-emerald-700" }
  }

  const type = event.type
  switch (type) {
    case "message":
      return { label: "Message", icon: MessageCircle, iconClass: "bg-sky-100 text-sky-700" }
    case "note":
      return { label: "Note", icon: StickyNote, iconClass: "bg-amber-100 text-amber-700" }
    case "stage_change":
      return { label: "Stage Change", icon: RefreshCcw, iconClass: "bg-fuchsia-100 text-fuchsia-700" }
    case "appointment":
      return { label: "Appointment", icon: Calendar, iconClass: "bg-violet-100 text-violet-700" }
    case "task":
      return { label: "Task", icon: CheckCircle2, iconClass: "bg-emerald-100 text-emerald-700" }
    case "file":
      return { label: "Asset", icon: Paperclip, iconClass: "bg-indigo-100 text-indigo-700" }
    case "call":
      return { label: "Call", icon: Phone, iconClass: "bg-rose-100 text-rose-700" }
    default:
      return { label: "Activity", icon: MessageCircle, iconClass: "bg-slate-100 text-slate-700" }
  }
}

const toSentenceCase = (value: string) => {
  const text = String(value || "").trim()
  if (!text) return ""
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const withPeriod = (value: string) => {
  const text = String(value || "").trim()
  if (!text) return ""
  return /[.!?]$/.test(text) ? text : `${text}.`
}

const getMessageChannelMeta = (channel: string) => {
  const normalized = String(channel || "").trim().toLowerCase()
  switch (normalized) {
    case "whatsapp":
      return { label: "WhatsApp", className: "bg-emerald-50 text-emerald-700 ring-emerald-100" }
    case "email":
      return { label: "Email", className: "bg-blue-50 text-blue-700 ring-blue-100" }
    case "sms":
      return { label: "SMS", className: "bg-indigo-50 text-indigo-700 ring-indigo-100" }
    case "messages":
    case "message":
    case "dm":
      return { label: "Platform", className: "bg-slate-100 text-slate-700 ring-slate-200" }
    default:
      return { label: channel ? toSentenceCase(channel) : "Message", className: "bg-slate-100 text-slate-700 ring-slate-200" }
  }
}

const renderSubmittedValue = (value: any): React.ReactNode => {
  if (value === null || value === undefined) {
    return <span className="text-slate-400">No response</span>
  }

  if (typeof value === "string") {
    const trimmed = value.trim()
    return trimmed ? trimmed : <span className="text-slate-400">No response</span>
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value)
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-slate-400">No response</span>
    return (
      <div className="space-y-1">
        {value.map((item, index) => (
          <div key={index} className="text-sm text-slate-700">
            {renderSubmittedValue(item)}
          </div>
        ))}
      </div>
    )
  }

  if (typeof value === "object") {
    const url = String(value.url || value.href || value.src || "").trim()
    const name = String(value.name || value.fileName || value.filename || "").trim()
    if (url) {
      return (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:text-slate-900"
        >
          {name || "Open attachment"}
        </a>
      )
    }

    return JSON.stringify(value)
  }

  return String(value)
}

export const ActivityNode: React.FC<ActivityNodeProps> = ({ event, actorName, isUpcoming, contactName, contactPhone }) => {
  const config = getActivityConfig(event)
  const Icon = config.icon

  const payload = event.payload || {}
  const noteText = payload.body || payload.note || payload.message || payload.content || ""
  const toStage = payload.toStageName || payload.toStage || payload.to?.name || payload.to?.label || payload.to
  const titleText =
    payload.kind === "form_submission"
      ? "Form Submission"
      : payload.kind === "form_submission_updated"
        ? "Form Update"
        : config.label
  const dueAt = payload.dueAt || payload.dueDate || payload.date || null
  const payloadActorName =
    (typeof payload?.actorName === "string" && payload.actorName.trim()) ||
    (typeof payload?.performedByName === "string" && payload.performedByName.trim()) ||
    (typeof payload?.createdByName === "string" && payload.createdByName.trim()) ||
    (typeof payload?.authorName === "string" && payload.authorName.trim()) ||
    (typeof payload?.userName === "string" && payload.userName.trim()) ||
    (typeof payload?.createdBy?.name === "string" && payload.createdBy.name.trim()) ||
    (typeof payload?.author?.name === "string" && payload.author.name.trim()) ||
    (typeof payload?.user?.name === "string" && payload.user.name.trim()) ||
    (typeof payload?.operator?.name === "string" && payload.operator.name.trim()) ||
    [payload?.createdBy?.firstName, payload?.createdBy?.lastName].filter(Boolean).join(" ").trim() ||
    [payload?.author?.firstName, payload?.author?.lastName].filter(Boolean).join(" ").trim() ||
    [payload?.user?.firstName, payload?.user?.lastName].filter(Boolean).join(" ").trim() ||
    [payload?.operator?.firstName, payload?.operator?.lastName].filter(Boolean).join(" ").trim() ||
    ""
  const messageDirection = event.type === "message" ? String(payload?.message?.direction || "").trim().toLowerCase() : ""
  const isInboundMessage = messageDirection === "inbound"
  const customerLabel = contactName || contactPhone || String(payload?.message?.from || "").trim() || "Customer"
  const displayActor = event.type === "message"
    ? (isInboundMessage ? customerLabel : actorName || payloadActorName || "Unknown User")
    : (event.actorId === "system" ? "System" : actorName || payloadActorName || "Unknown User")
  const createdDate = parseISO(event.createdAt)
  const hasValidCreatedDate = isValid(createdDate)
  const createdLabel = hasValidCreatedDate
    ? `${format(createdDate, "MMM dd, yyyy")} at ${format(createdDate, "h:mm a")}`
    : "Unknown date"
  const upcomingLabel = hasValidCreatedDate ? `${formatDistanceToNowStrict(createdDate, { addSuffix: true })}` : "Upcoming"
  const messageBody =
    String(
      payload.body ||
      payload.content ||
      payload?.message?.body ||
      payload?.message?.text ||
      payload?.message?.message ||
      payload?.message?.content ||
      payload?.message?.caption ||
      payload.summary ||
      payload.note ||
      payload.subject ||
      ""
    ).trim()
  const taskSummary = String(payload.summary || payload.to?.summary || payload.title || payload?.taskName || "").trim()
  const taskAssignee = String(payload.assigneeName || payload.to?.assigneeName || "").trim()
  const callSummary = String(payload.summary || payload.outcome || payload.direction || "").trim()
  const fileSummary = String(payload.fileName || payload.name || payload.summary || payload.title || "").trim()
  const paymentAmount = Number(payload.amount || 0)
  const paymentCurrency = String(payload.currency || "NGN").trim().toUpperCase()
  const paymentReference = String(payload.reference || "").trim()
  const paymentMethod = String(payload.paymentMethod || "").trim()
  const paymentDescription = String(payload.description || "").trim()
  const appointmentStatus = String(payload.status || "").trim()
  const previousAppointmentStatus = String(payload.previousStatus || "").trim()
  const appointmentCategory = String(payload.category || "").trim()
  const appointmentReason = String(payload.reason || "").trim()
  const appointmentGuestName = String(payload?.guest?.name || "").trim()
  const appointmentStart = String(payload.startAtUtc || "").trim()

  const activityDetail = (() => {
    if (event.type === "note" && payload.kind === "payment_received") {
      const moneyLabel = `${paymentCurrency} ${paymentAmount.toLocaleString("en-US", {
        minimumFractionDigits: Number.isInteger(paymentAmount) ? 0 : 2,
        maximumFractionDigits: 2,
      })}`
      return (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-slate-800 leading-relaxed">
            Received {moneyLabel}
            {paymentMethod ? ` via ${paymentMethod}` : ""}
            {paymentDescription ? ` for ${paymentDescription}` : ""}.
          </p>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-slate-500">
            {paymentReference && <span>Ref: {paymentReference}</span>}
            {payload.payerEmail && <span>{String(payload.payerEmail)}</span>}
            {payload.paymentSource && <span>{toSentenceCase(String(payload.paymentSource).replace(/_/g, " "))}</span>}
          </div>
        </div>
      )
    }

    if (event.type === "note" && (payload.kind === "form_submission" || payload.kind === "form_submission_updated")) {
      const formTitle = String(payload.formTitle || payload.title || "Lead form").trim()
      const fields = Array.isArray(payload.fields) ? payload.fields : []
      const intro =
        payload.kind === "form_submission_updated"
          ? `Updated answers for ${formTitle}.`
          : `Submitted ${formTitle}.`

      return (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-slate-800 leading-relaxed">{intro}</p>
          {fields.length > 0 && (
            <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              {fields.map((field: any, index: number) => (
                <div key={`${field?.id || field?.label || "field"}-${index}`} className="grid gap-1 md:grid-cols-[160px_1fr] md:items-start">
                  <div className="text-[11px] font-black uppercase tracking-[0.14em] text-slate-400">
                    {String(field?.label || field?.id || "Field")}
                  </div>
                  <div className="text-sm text-slate-700 leading-relaxed">
                    {renderSubmittedValue(field?.value)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )
    }

    if (event.type === "appointment") {
      if (payload.kind === "status_updated") {
        const nextStatusLabel = appointmentStatus ? appointmentStatus.replace(/_/g, " ") : "updated"
        const prevStatusLabel = previousAppointmentStatus ? previousAppointmentStatus.replace(/_/g, " ") : ""
        return (
          <div className="space-y-2">
            <p className="text-sm text-slate-700 leading-relaxed">
              Appointment status changed
              {prevStatusLabel ? ` from ${prevStatusLabel}` : ""}
              {nextStatusLabel ? ` to ${nextStatusLabel}` : ""}.
            </p>
            <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-slate-500">
              {appointmentGuestName && <span>{appointmentGuestName}</span>}
              {appointmentCategory && <span>{appointmentCategory}</span>}
              {appointmentStart && isValid(parseISO(appointmentStart)) && <span>{format(parseISO(appointmentStart), "MMM d, yyyy h:mm a")}</span>}
            </div>
          </div>
        )
      }

      return (
        <div className="space-y-2">
          <p className="text-sm text-slate-700 leading-relaxed">
            {withPeriod(appointmentReason || `Booked ${appointmentCategory || "appointment"}`)}
          </p>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-slate-500">
            {appointmentGuestName && <span>{appointmentGuestName}</span>}
            {appointmentCategory && <span>{appointmentCategory}</span>}
            {appointmentStart && isValid(parseISO(appointmentStart)) && <span>{format(parseISO(appointmentStart), "MMM d, yyyy h:mm a")}</span>}
            {appointmentStatus && <span>{appointmentStatus.replace(/_/g, " ")}</span>}
          </div>
        </div>
      )
    }

    if (event.type === "stage_change") {
      return (
        <p className="text-sm text-slate-700 leading-relaxed">
          {toStage ? `Moved lead to ${toStage}` : "Stage updated."}
        </p>
      )
    }

    if (event.type === "task") {
      const beforeSummary = String(payload.from?.summary || "").trim()
      const afterSummary = String(payload.to?.summary || "").trim()
      const assigneeText = taskAssignee ? ` Assigned to ${taskAssignee}.` : ""

      if (payload.kind === "task_record") {
        return <p className="text-sm text-slate-700 leading-relaxed">{withPeriod(taskSummary || "Untitled task")}{assigneeText}</p>
      }
      if (payload.kind === "next_step") {
        if (beforeSummary && afterSummary && beforeSummary !== afterSummary) {
          return <p className="text-sm text-slate-700 leading-relaxed">Next step updated from <span className="font-semibold">{beforeSummary}</span> to <span className="font-semibold">{afterSummary}</span>.{assigneeText}</p>
        }
        if (afterSummary) {
          return <p className="text-sm text-slate-700 leading-relaxed">{withPeriod(afterSummary)}{assigneeText}</p>
        }
      }
      if (payload.kind === "close") {
        return <p className="text-sm text-slate-700 leading-relaxed">Marked lead as <span className="font-semibold uppercase">{String(payload.outcome || "closed")}</span>{payload.reason ? `: ${payload.reason}` : "."}</p>
      }
      if (taskSummary) {
        return <p className="text-sm text-slate-700 leading-relaxed">{withPeriod(taskSummary)}{assigneeText}</p>
      }
    }

    if (event.type === "message") {
      const channel = String(payload.channel || "message").trim()
      const channelMeta = getMessageChannelMeta(channel)
      return (
        <div className="space-y-2">
          <span className={cn("inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.16em] ring-1", channelMeta.className)}>
            {channelMeta.label}
          </span>
          <p className="text-sm font-semibold text-slate-800 leading-relaxed">
            {messageBody || "Message recorded."}
          </p>
        </div>
      )
    }

    if (event.type === "call") {
      return <p className="text-sm text-slate-700 leading-relaxed">{callSummary || "Call logged."}</p>
    }

    if (event.type === "file") {
      return <p className="text-sm text-slate-700 leading-relaxed">{fileSummary || "Asset added."}</p>
    }

    if (noteText) {
      return <p className="text-sm text-slate-700 leading-relaxed">{withPeriod(noteText)}</p>
    }

    if (dueAt) {
      return (
        <p className="text-sm text-slate-600">
          Due on <span className="font-medium">{format(new Date(dueAt), "MMM dd, yyyy")}</span>
        </p>
      )
    }

    return <p className="text-sm text-slate-400">Activity recorded.</p>
  })()

  return (
    <motion.div initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="relative">
      <div
        className={cn(
          "absolute -left-[22px] md:-left-[26px] top-[18px] z-20 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white shadow-sm",
          config.iconClass
        )}
      >
        <Icon className="h-2.5 w-2.5" />
      </div>

      <article className="rounded-xl bg-white/90 px-4 py-3 shadow-sm ring-1 ring-slate-200/70 backdrop-blur-sm transition-all hover:bg-white hover:shadow-md">
        <div className="grid grid-cols-1 md:grid-cols-[220px_1fr_auto] gap-4 items-start">
          <div className="space-y-1.5">
            <h4 className="text-base font-semibold text-slate-800 leading-tight">{titleText}</h4>
            <p className="text-xs text-slate-500">
              {isUpcoming ? upcomingLabel : createdLabel}
            </p>
            <p className="text-xs text-slate-500">
              {event.type === "message" && isInboundMessage ? "Received from" : event.type === "stage_change" ? "Updated by" : "Created by"}{" "}
              <span className="text-slate-700">{displayActor}</span>
            </p>
          </div>

          <div className="min-h-[52px] flex items-center">
            {activityDetail}
          </div>
        </div>
      </article>
    </motion.div>
  )
}
