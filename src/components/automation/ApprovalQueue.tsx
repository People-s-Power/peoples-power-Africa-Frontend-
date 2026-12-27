import React, { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "react-toastify"
import { AlertTriangle, Check, Clock, Mail, MessageSquare, Send, ShieldAlert, X } from "lucide-react"
import {
  approveAction,
  fetchApprovals,
  rejectAction,
  type AutomationApproval,
} from "@/automation/automation-api"

type Props = {
  orgId: string
  /** Lets the parent refresh its own run list once a hold is resolved. */
  onResolved?: () => void
}

const CHANNEL_META: Record<string, { label: string; icon: typeof Send }> = {
  whatsapp: { label: "WhatsApp", icon: MessageSquare },
  sms: { label: "SMS", icon: MessageSquare },
  email: { label: "Email", icon: Mail },
  inApp: { label: "In-app", icon: Send },
}

const HOLD_REASON: Record<string, string> = {
  awaiting_approval: "Automatic sending is off, so every message waits for a person",
  value_above_threshold: "This deal is above your approval threshold",
}

function timeAgo(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

export function ApprovalQueue({ orgId, onResolved }: Props) {
  const [approvals, setApprovals] = useState<AutomationApproval[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  /** Ids currently mid-request, so a double click cannot fire two decisions. */
  const [pending, setPending] = useState<Set<string>>(new Set())
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [reason, setReason] = useState("")

  const normalizedOrgId = String(orgId || "").trim()

  const load = useCallback(async () => {
    if (!normalizedOrgId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      setApprovals(await fetchApprovals(normalizedOrgId, { limit: 100 }))
    } catch (e: any) {
      setError(e?.message || "Could not load the approval queue")
    } finally {
      setLoading(false)
    }
  }, [normalizedOrgId])

  useEffect(() => {
    void load()
  }, [load])

  const mark = (id: string, busy: boolean) =>
    setPending((current) => {
      const next = new Set(current)
      if (busy) next.add(id)
      else next.delete(id)
      return next
    })

  const decide = async (id: string, action: "approve" | "reject", rejectReason?: string) => {
    if (pending.has(id)) return
    mark(id, true)
    try {
      if (action === "approve") {
        await approveAction(normalizedOrgId, id)
        toast.success("Message approved and queued to send")
      } else {
        await rejectAction(normalizedOrgId, id, rejectReason)
        toast.success("Message discarded")
      }
      // Drop it locally rather than refetching, so the list does not jump under the reviewer
      // while they are working through a backlog.
      setApprovals((current) => current.filter((item) => item.id !== id))
      setRejecting(null)
      setReason("")
      onResolved?.()
    } catch (e: any) {
      // A 404 means somebody else already resolved it — the honest fix is to reload, not retry.
      if (e?.status === 404) {
        toast.info("Another reviewer already handled this one")
        setApprovals((current) => current.filter((item) => item.id !== id))
      } else {
        toast.error(e?.message || `Could not ${action} this message`)
      }
    } finally {
      mark(id, false)
    }
  }

  const grouped = useMemo(() => {
    const byReason = new Map<string, AutomationApproval[]>()
    approvals.forEach((item) => {
      const key = item.skipReason || "awaiting_approval"
      byReason.set(key, [...(byReason.get(key) || []), item])
    })
    return Array.from(byReason.entries())
  }, [approvals])

  if (!normalizedOrgId) {
    return (
      <div className="rounded-2xl border border-[#bfe3cc] bg-[#f3fbf6] p-6 text-sm text-[#095a41]">
        This organization could not be resolved. Pick an organization from the workspace switcher.
      </div>
    )
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-6 text-sm text-[#5f7267]">
        Loading messages waiting for approval…
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#e4b9b5] bg-[#fff6f5] p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#a33b35]" />
          <div className="flex-1">
            <div className="font-semibold text-[#7d2b26]">Could not load the approval queue</div>
            <div className="mt-1 text-sm text-[#a33b35]">{error}</div>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 rounded-lg border border-[#a33b35] px-3 py-1.5 text-sm font-semibold text-[#a33b35]"
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (approvals.length === 0) {
    return (
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-8 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#e8f6ec]">
          <Check className="h-6 w-6 text-[#0B6E4F]" />
        </div>
        <div className="font-semibold text-[#00401C]">Nothing waiting for approval</div>
        <p className="mx-auto mt-1 max-w-md text-sm text-[#5f7267]">
          When automation is set to hold messages for review, they appear here with the full text
          before anything is sent.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-[#bfe3cc] bg-[#f3fbf6] p-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#095a41]" />
          <div>
            <div className="font-semibold text-[#095a41]">
              {approvals.length} message{approvals.length === 1 ? "" : "s"} waiting for you
            </div>
            <div className="text-sm text-[#095a41]">
              Nothing here has been sent. Approving re-checks your quiet hours, opt-outs and
              frequency caps before it goes out.
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="w-fit rounded-lg border border-[#d9c67f] bg-white px-3 py-1.5 text-sm font-semibold text-[#095a41]"
        >
          Refresh
        </button>
      </div>

      {grouped.map(([holdReason, items]) => (
        <div key={holdReason} className="space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#718278]">
            {HOLD_REASON[holdReason] || "Held for review"} · {items.length}
          </div>

          {items.map((item) => {
            const channel = CHANNEL_META[item.channel] || { label: item.channel || "Message", icon: Send }
            const ChannelIcon = channel.icon
            const busy = pending.has(item.id)
            const isRejecting = rejecting === item.id

            return (
              <div key={item.id} className="rounded-2xl border border-[#e1ebe4] bg-white p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#718278]">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f1f6f2] px-2.5 py-1 font-semibold text-[#00401C]">
                    <ChannelIcon className="h-3.5 w-3.5" />
                    {channel.label}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    Held {timeAgo(item.createdAt)}
                  </span>
                  {item.recipient && <span>To {item.recipient}</span>}
                </div>

                <div className="mt-3 whitespace-pre-wrap rounded-xl bg-[#f8fbf9] p-3 text-sm text-[#00401C]">
                  {item.renderedBody || (
                    <span className="italic text-[#718278]">
                      This action has no message body — it changes CRM data rather than contacting
                      the customer.
                    </span>
                  )}
                </div>

                {isRejecting ? (
                  <div className="mt-3 space-y-2">
                    <label className="block text-xs font-medium text-[#5f7267]">
                      Why are you discarding this? (optional — it is kept on the audit trail)
                      <input
                        autoFocus
                        className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2 text-sm"
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder="e.g. customer already called back"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void decide(item.id, "reject", reason)}
                        className="rounded-lg bg-[#a33b35] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {busy ? "Discarding…" : "Confirm discard"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejecting(null)
                          setReason("")
                        }}
                        className="rounded-lg border border-[#d8e3db] px-3 py-2 text-sm font-semibold text-[#5f7267]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void decide(item.id, "approve")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#00401C] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                      {busy ? "Sending…" : "Approve and send"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setRejecting(item.id)
                        setReason("")
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#e4b9b5] px-3 py-2 text-sm font-semibold text-[#a33b35] disabled:opacity-50"
                    >
                      <X className="h-4 w-4" />
                      Discard
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

export default ApprovalQueue
