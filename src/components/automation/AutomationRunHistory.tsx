import React, { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "react-toastify"
import { AlertTriangle, ChevronDown, ChevronRight, Filter } from "lucide-react"
import {
  entityId,
  fetchRunDetail,
  fetchRuns,
  type Automation,
  type AutomationRun,
  type AutomationStepLog,
} from "@/automation/automation-api"

type Props = {
  orgId: string
  automations: Automation[]
  /** Bumping this from the parent forces a reload — used after an approval is resolved. */
  refreshToken?: number
}

/**
 * Plain-English explanations for every machine-readable skip reason the backend can emit.
 *
 * This map is the whole point of the screen: an org has to be able to answer "why didn't that
 * send?" without reading logs. A reason with no entry here still renders — it just falls back to
 * the raw code rather than showing nothing.
 */
const SKIP_REASON_COPY: Record<string, string> = {
  global_disabled: "Automation is switched off for the whole platform",
  org_disabled: "Automation is switched off for this organization",
  category_not_allowed: "This kind of automation is not allowed in your settings",
  channel_not_allowed: "This channel is switched off in your settings",
  contact_excluded: "This contact carries a tag you excluded from automation",
  contact_suppressed: "This contact opted out of messages on this channel",
  quiet_hours: "It was quiet hours, so this was rescheduled rather than sent",
  frequency_cap: "This contact had already received the maximum messages for the period",
  duplicate_run: "The same event had already been handled",
  dry_run: "Review mode is on — the message was written but not sent",
  awaiting_approval: "Held for a person to approve",
  value_above_threshold: "The deal is above your approval threshold, so it was held",
  missing_recipient: "No phone number or email address on the contact",
  missing_channel_config: "This channel is not fully set up for your organization",
  whatsapp_window_closed: "WhatsApp's 24-hour reply window had closed, so a template was required",
  sequence_exited: "The follow-up had already ended, usually because the customer replied",
  sequence_disabled: "The follow-up sequence was switched off",
  entity_missing: "The contact or deal no longer exists",
  entity_closed: "The deal was already closed",
  condition_not_met: "The rule's conditions did not match",
  action_disabled: "This step was switched off inside the rule",
  automation_disabled: "The rule was switched off",
  rate_limited: "Too many actions at once — this was throttled",
  unsupported_action: "This action type is not available",
}

const STATUS_COPY: Record<string, string> = {
  sent: "Sent",
  executed: "Done",
  dry_run: "Review only",
  skipped: "Skipped",
  suppressed: "Blocked",
  failed: "Failed",
  rescheduled: "Rescheduled",
  awaiting_approval: "Waiting for approval",
  succeeded: "Succeeded",
  partial: "Partly done",
  pending: "Pending",
  running: "Running",
}

function statusClass(status: string): string {
  if (["succeeded", "sent", "executed", "completed"].includes(status)) return "bg-[#e8f6ec] text-[#0B6E4F]"
  if (["failed"].includes(status)) return "bg-[#fff0ef] text-[#a33b35]"
  if (["partial", "suppressed"].includes(status)) return "bg-[#fdeee2] text-[#a35f22]"
  if (["skipped", "dry_run", "pending", "rescheduled", "awaiting_approval", "running"].includes(status))
    return "bg-[#ecf8f0] text-[#095a41]"
  return "bg-[#eef3f0] text-[#53675b]"
}

function label(map: Record<string, string>, key: string | undefined): string {
  const raw = String(key || "").trim()
  if (!raw) return "—"
  return map[raw] || raw.replace(/_/g, " ")
}

function dateLabel(value?: string): string {
  if (!value) return "—"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString()
}

export function AutomationRunHistory({ orgId, automations, refreshToken = 0 }: Props) {
  const [runs, setRuns] = useState<AutomationRun[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState("")
  const [automationFilter, setAutomationFilter] = useState("")
  const [expanded, setExpanded] = useState<string | null>(null)
  const [steps, setSteps] = useState<Record<string, AutomationStepLog[]>>({})
  const [loadingSteps, setLoadingSteps] = useState<string | null>(null)

  const normalizedOrgId = String(orgId || "").trim()

  const automationNames = useMemo(() => {
    const map = new Map<string, string>()
    automations.forEach((item) => map.set(entityId(item), item.name))
    return map
  }, [automations])

  const load = useCallback(async () => {
    if (!normalizedOrgId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      setRuns(
        await fetchRuns(normalizedOrgId, {
          limit: 100,
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(automationFilter ? { automationId: automationFilter } : {}),
        }),
      )
    } catch (e: any) {
      setError(e?.message || "Could not load the automation history")
    } finally {
      setLoading(false)
    }
  }, [normalizedOrgId, statusFilter, automationFilter])

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  const toggle = async (runId: string) => {
    if (expanded === runId) {
      setExpanded(null)
      return
    }
    setExpanded(runId)
    // Steps are fetched once per run and cached — a reviewer opening and closing the same row
    // should not re-hit the API each time.
    if (steps[runId]) return
    setLoadingSteps(runId)
    try {
      const detail = await fetchRunDetail(normalizedOrgId, runId)
      setSteps((current) => ({ ...current, [runId]: Array.isArray(detail?.steps) ? detail.steps : [] }))
    } catch (e: any) {
      toast.error(e?.message || "Could not load the steps for this run")
      setExpanded(null)
    } finally {
      setLoadingSteps(null)
    }
  }

  if (!normalizedOrgId) {
    return (
      <div className="rounded-2xl border border-[#bfe3cc] bg-[#f3fbf6] p-6 text-sm text-[#095a41]">
        This organization could not be resolved. Pick an organization from the workspace switcher.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#00401C]">What automation did</h2>
            <p className="text-sm text-[#5f7267]">
              Every action is recorded — including the ones that were held back. Open a row to see
              the exact message and why each step ended the way it did.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-[#5f7267]">
              Rule
              <select
                className="mt-1 block rounded-lg border border-[#d8e3db] p-2 text-sm"
                value={automationFilter}
                onChange={(event) => setAutomationFilter(event.target.value)}
              >
                <option value="">All rules</option>
                {automations.map((item) => (
                  <option key={entityId(item)} value={entityId(item)}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-[#5f7267]">
              Outcome
              <select
                className="mt-1 block rounded-lg border border-[#d8e3db] p-2 text-sm"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="">All outcomes</option>
                <option value="succeeded">Succeeded</option>
                <option value="partial">Partly done</option>
                <option value="failed">Failed</option>
                <option value="skipped">Skipped</option>
                <option value="awaiting_approval">Waiting for approval</option>
                <option value="running">Running</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8e3db] px-3 py-2 text-sm font-semibold text-[#5f7267]"
            >
              <Filter className="h-4 w-4" />
              Apply
            </button>
          </div>
        </div>
      </div>

      {error ? (
        <div className="rounded-2xl border border-[#e4b9b5] bg-[#fff6f5] p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#a33b35]" />
            <div>
              <div className="font-semibold text-[#7d2b26]">Could not load the history</div>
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
      ) : loading ? (
        <div className="rounded-2xl border border-[#d8e3db] bg-white p-6 text-sm text-[#5f7267]">
          Loading automation history…
        </div>
      ) : runs.length === 0 ? (
        <div className="rounded-2xl border border-[#d8e3db] bg-white p-8 text-center text-sm text-[#5f7267]">
          Nothing has run yet with these filters.
        </div>
      ) : (
        <div className="space-y-2">
          {runs.map((run) => {
            const runId = entityId(run)
            const isOpen = expanded === runId
            const runSteps = steps[runId] || []
            return (
              <div key={runId} className="overflow-hidden rounded-2xl border border-[#e1ebe4] bg-white">
                <button
                  type="button"
                  onClick={() => void toggle(runId)}
                  className="flex w-full flex-col gap-2 p-4 text-left md:flex-row md:items-center md:justify-between"
                >
                  <div className="flex items-start gap-2">
                    {isOpen ? (
                      <ChevronDown className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#718278]" />
                    ) : (
                      <ChevronRight className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#718278]" />
                    )}
                    <div>
                      <div className="font-medium text-[#00401C]">
                        {run.automationName || automationNames.get(String(run.automationId || "")) || "Automation run"}
                      </div>
                      <div className="text-xs text-[#718278]">
                        {label({}, run.triggerEvent)} · started {dateLabel(run.createdAt)} ·{" "}
                        {run.actionsSucceeded || 0} done · {run.actionsSkipped || 0} skipped ·{" "}
                        {run.actionsFailed || 0} failed
                      </div>
                    </div>
                  </div>
                  <span
                    className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(String(run.status))}`}
                  >
                    {label(STATUS_COPY, run.status)}
                  </span>
                </button>

                {isOpen && (
                  <div className="border-t border-[#eef3f0] bg-[#fbfdfb] p-4">
                    {loadingSteps === runId ? (
                      <div className="text-sm text-[#5f7267]">Loading steps…</div>
                    ) : runSteps.length === 0 ? (
                      <div className="text-sm text-[#5f7267]">
                        No steps were recorded for this run.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {runSteps.map((step, index) => (
                          <div
                            key={entityId(step) || `${runId}:${index}`}
                            className="rounded-xl border border-[#e1ebe4] bg-white p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-sm font-medium text-[#00401C]">
                                {label({}, step.actionType)}
                                {step.channel ? (
                                  <span className="ml-2 text-xs text-[#718278]">via {step.channel}</span>
                                ) : null}
                              </div>
                              <span
                                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusClass(String(step.status))}`}
                              >
                                {label(STATUS_COPY, step.status)}
                              </span>
                            </div>

                            {step.skipReason ? (
                              <div className="mt-2 rounded-lg bg-[#ecf8f0] px-2.5 py-1.5 text-xs text-[#095a41]">
                                {label(SKIP_REASON_COPY, step.skipReason)}
                              </div>
                            ) : null}

                            {step.error ? (
                              <div className="mt-2 rounded-lg bg-[#fff0ef] px-2.5 py-1.5 text-xs text-[#a33b35]">
                                {step.error}
                              </div>
                            ) : null}

                            {step.renderedBody ? (
                              <div className="mt-2 whitespace-pre-wrap rounded-lg bg-[#f8fbf9] p-2.5 text-xs text-[#3d4f45]">
                                {step.renderedBody}
                              </div>
                            ) : null}

                            <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-[#8a998f]">
                              {step.recipient ? <span>To {step.recipient}</span> : null}
                              {typeof step.durationMs === "number" ? <span>{step.durationMs}ms</span> : null}
                              <span>{dateLabel(step.createdAt)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {run.error ? (
                      <div className="mt-3 rounded-lg bg-[#fff0ef] px-3 py-2 text-xs text-[#a33b35]">
                        Run error: {run.error}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default AutomationRunHistory
