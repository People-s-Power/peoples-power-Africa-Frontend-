import React, { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "react-toastify"
import { AlertTriangle, ListChecks, Plus, Trash2, Workflow } from "lucide-react"
import {
  cancelEnrollment,
  createSequence,
  enrollInSequence,
  entityId,
  fetchApprovals,
  fetchAutomations,
  fetchCatalog,
  fetchEnrollments,
  fetchHealth,
  fetchSequences,
  toggleAutomation,
  updateSequence,
  type Automation,
  type AutomationCatalog,
  type AutomationHealth,
  type AutomationSequence,
  type AutomationSequenceStep,
  type SequenceEnrollment,
} from "@/automation/automation-api"
import AutomationBuilder from "./AutomationBuilder"
import AutomationRunHistory from "./AutomationRunHistory"
import ApprovalQueue from "./ApprovalQueue"

type Props = {
  orgId: string
  /** False for viewers — the UI hides every mutating control rather than failing on 403. */
  canManage?: boolean
}

type View = "rules" | "approvals" | "history" | "sequences"

const CHANNEL_LABELS: Array<[AutomationSequenceStep["channel"], string]> = [
  ["whatsapp", "WhatsApp"],
  ["sms", "SMS"],
  ["email", "Email"],
  ["inApp", "In-app"],
]

function dateLabel(value?: string): string {
  if (!value) return "—"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString()
}

const emptyStep = (): AutomationSequenceStep => ({ channel: "whatsapp", body: "", delayMs: 0, enabled: true })

export function AutomationWorkspace({ orgId, canManage = true }: Props) {
  const [view, setView] = useState<View>("rules")
  const [catalog, setCatalog] = useState<AutomationCatalog | null>(null)
  const [automations, setAutomations] = useState<Automation[]>([])
  const [sequences, setSequences] = useState<AutomationSequence[]>([])
  const [enrollments, setEnrollments] = useState<SequenceEnrollment[]>([])
  const [health, setHealth] = useState<AutomationHealth | null>(null)
  const [approvalCount, setApprovalCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Automation | null>(null)
  const [creating, setCreating] = useState(false)
  /** Bumped to force the history panel to refetch after a hold is resolved. */
  const [refreshToken, setRefreshToken] = useState(0)

  const [sequenceDraft, setSequenceDraft] = useState<{ name: string; steps: AutomationSequenceStep[] } | null>(null)
  const [enrollForm, setEnrollForm] = useState({ sequenceId: "", contactId: "", opportunityId: "" })

  const normalizedOrgId = String(orgId || "").trim()

  const load = useCallback(async () => {
    if (!normalizedOrgId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      // The catalog and health are advisory; a failure there must not blank the whole workspace,
      // so they are settled separately from the data the screen cannot work without.
      const [core, extras] = await Promise.all([
        Promise.all([
          fetchAutomations(normalizedOrgId),
          fetchSequences(normalizedOrgId),
          fetchEnrollments(normalizedOrgId, { limit: 50 }),
        ]),
        Promise.allSettled([
          fetchCatalog(normalizedOrgId),
          fetchHealth(normalizedOrgId),
          fetchApprovals(normalizedOrgId, { limit: 100 }),
        ]),
      ])
      const [automationList, sequenceList, enrollmentList] = core
      setAutomations(automationList)
      setSequences(sequenceList)
      setEnrollments(enrollmentList)
      if (extras[0].status === "fulfilled") setCatalog(extras[0].value)
      if (extras[1].status === "fulfilled") setHealth(extras[1].value)
      setApprovalCount(extras[2].status === "fulfilled" ? extras[2].value.length : 0)
    } catch (e: any) {
      setError(e?.message || "Could not load the automation workspace")
    } finally {
      setLoading(false)
    }
  }, [normalizedOrgId])

  useEffect(() => {
    void load()
  }, [load])

  const onApprovalResolved = () => {
    setApprovalCount((current) => Math.max(0, current - 1))
    setRefreshToken((current) => current + 1)
  }

  const toggle = async (automation: Automation) => {
    const id = entityId(automation)
    // Optimistic: the switch should feel immediate, and it is reverted if the call fails.
    setAutomations((current) =>
      current.map((item) => (entityId(item) === id ? { ...item, enabled: !item.enabled } : item)),
    )
    try {
      await toggleAutomation(normalizedOrgId, id, !automation.enabled)
      toast.success(automation.enabled ? "Rule paused" : "Rule switched on")
    } catch (e: any) {
      setAutomations((current) =>
        current.map((item) => (entityId(item) === id ? { ...item, enabled: automation.enabled } : item)),
      )
      toast.error(e?.message || "Could not update this rule")
    }
  }

  const saveSequence = async () => {
    if (!sequenceDraft) return
    if (!sequenceDraft.name.trim()) return toast.error("Give this follow-up a name")
    const steps = sequenceDraft.steps.filter((step) => String(step.body || "").trim())
    if (steps.length === 0) return toast.error("Add at least one message")
    try {
      await createSequence(normalizedOrgId, { name: sequenceDraft.name.trim(), enabled: false, steps })
      toast.success("Follow-up created — switch it on when you are ready")
      setSequenceDraft(null)
      await load()
    } catch (e: any) {
      toast.error(e?.message || "Could not create this follow-up")
    }
  }

  const toggleSequence = async (sequence: AutomationSequence) => {
    try {
      await updateSequence(normalizedOrgId, entityId(sequence), { enabled: !sequence.enabled })
      toast.success(sequence.enabled ? "Follow-up paused" : "Follow-up switched on")
      await load()
    } catch (e: any) {
      toast.error(e?.message || "Could not update this follow-up")
    }
  }

  const enroll = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!enrollForm.sequenceId || !enrollForm.contactId.trim()) {
      return toast.error("Choose a follow-up and enter a contact ID")
    }
    try {
      await enrollInSequence(normalizedOrgId, enrollForm.sequenceId, {
        contactId: enrollForm.contactId.trim(),
        opportunityId: enrollForm.opportunityId.trim() || undefined,
      })
      toast.success("Contact added to the follow-up")
      setEnrollForm({ ...enrollForm, contactId: "", opportunityId: "" })
      await load()
    } catch (e: any) {
      toast.error(e?.message || "Could not start this follow-up. Check the IDs and status.")
    }
  }

  const stopEnrollment = async (id: string) => {
    try {
      await cancelEnrollment(normalizedOrgId, id)
      toast.success("Follow-up stopped")
      await load()
    } catch (e: any) {
      toast.error(e?.message || "Could not stop this follow-up")
    }
  }

  const sequenceNames = useMemo(() => {
    const map = new Map<string, string>()
    sequences.forEach((item) => map.set(entityId(item), item.name))
    return map
  }, [sequences])

  const tabs: Array<[View, string, number]> = [
    ["rules", "Rules", automations.length],
    ["approvals", "Waiting for you", approvalCount],
    ["history", "History", 0],
    ["sequences", "Follow-ups", sequences.length],
  ]

  if (!normalizedOrgId) {
    return (
      <div className="rounded-2xl border border-[#bfe3cc] bg-[#f3fbf6] p-6 text-sm text-[#095a41]">
        This organization could not be resolved. Pick an organization from the workspace switcher
        and try again.
      </div>
    )
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-6 text-sm text-[#5f7267]">
        Loading automation workspace…
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#e4b9b5] bg-[#fff6f5] p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#a33b35]" />
          <div>
            <div className="font-semibold text-[#7d2b26]">Could not load automation</div>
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

  if (creating || editing) {
    if (!catalog) {
      return (
        <div className="rounded-2xl border border-[#bfe3cc] bg-[#f3fbf6] p-6 text-sm text-[#095a41]">
          The rule builder needs the trigger list, which could not be loaded. Refresh and try again.
        </div>
      )
    }
    return (
      <AutomationBuilder
        orgId={normalizedOrgId}
        catalog={catalog}
        automation={editing}
        onCancel={() => {
          setCreating(false)
          setEditing(null)
        }}
        onSaved={() => {
          setCreating(false)
          setEditing(null)
          void load()
        }}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#d8e3db] bg-gradient-to-r from-[#f2f9f4] to-[#fbfdfb] p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Workflow className="h-5 w-5 text-[#00401C]" />
              <span className="text-lg font-semibold text-[#00401C]">Automation</span>
            </div>
            <div className="text-sm text-[#5f7267]">
              Rules that react to your CRM, follow-ups that stop when a customer replies, and a
              record of everything that happened.
            </div>
          </div>
          <div className="flex flex-wrap gap-1 rounded-xl border border-[#d8e3db] bg-white p-1">
            {tabs.map(([key, tabLabel, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setView(key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                  view === key ? "bg-[#00401C] text-white" : "text-[#5f7267]"
                }`}
              >
                {tabLabel}
                {count > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[10px] font-bold ${
                      key === "approvals" && view !== key
                        ? "bg-[#ffe8a3] text-[#095a41]"
                        : view === key
                          ? "bg-white/20 text-white"
                          : "bg-[#eef3f0] text-[#53675b]"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {health && !health.enabled ? (
          <div className="mt-3 rounded-xl border border-[#bfe3cc] bg-[#f3fbf6] px-3 py-2 text-xs text-[#095a41]">
            Automation is switched off for this deployment, so nothing will run. Rules and
            follow-ups can still be prepared here.
          </div>
        ) : health && !health.queueAvailable ? (
          <div className="mt-3 rounded-xl border border-[#bfe3cc] bg-[#f3fbf6] px-3 py-2 text-xs text-[#095a41]">
            The scheduler is not reachable, so delayed steps will not fire. Immediate actions still
            run.
          </div>
        ) : null}
      </div>

      {view === "rules" && (
        <div className="space-y-3">
          {canManage && (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#00401C] px-4 py-2 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              New rule
            </button>
          )}
          {automations.length === 0 ? (
            <div className="rounded-2xl border border-[#d8e3db] bg-white p-8 text-center text-sm text-[#5f7267]">
              No rules yet. Create one to have the CRM chase leads, escalate missed SLAs, or assign
              new opportunities on its own.
            </div>
          ) : (
            automations.map((automation) => (
              <div
                key={entityId(automation)}
                className="flex flex-col gap-3 rounded-2xl border border-[#e1ebe4] bg-white p-4 md:flex-row md:items-center md:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#00401C]">{automation.name}</span>
                    {automation.isSystem ? (
                      <span className="rounded-full bg-[#eef3f0] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#53675b]">
                        Built in
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-[#718278]">
                    {automation.trigger?.type || "CRM event"} · {automation.actions?.length || 0} step(s)
                    {automation.stats?.lastRunAt ? ` · last ran ${dateLabel(automation.stats.lastRunAt)}` : " · never run"}
                  </div>
                  {automation.stats && (automation.stats.runs || 0) > 0 ? (
                    <div className="mt-1 text-xs text-[#8a998f]">
                      {automation.stats.succeeded || 0} succeeded · {automation.stats.failed || 0} failed of{" "}
                      {automation.stats.runs} run(s)
                    </div>
                  ) : null}
                </div>
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(automation)}
                      className="rounded-lg border border-[#d8e3db] px-3 py-2 text-sm font-semibold text-[#5f7267]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggle(automation)}
                      className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                        automation.enabled ? "bg-[#e8f6ec] text-[#0B6E4F]" : "bg-[#f1f4f2] text-[#68786d]"
                      }`}
                    >
                      {automation.enabled ? "On · pause" : "Paused · switch on"}
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {view === "approvals" && <ApprovalQueue orgId={normalizedOrgId} onResolved={onApprovalResolved} />}

      {view === "history" && (
        <AutomationRunHistory orgId={normalizedOrgId} automations={automations} refreshToken={refreshToken} />
      )}

      {view === "sequences" && (
        <div className="space-y-4">
          {canManage && !sequenceDraft && (
            <button
              type="button"
              onClick={() => setSequenceDraft({ name: "", steps: [emptyStep()] })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#00401C] px-4 py-2 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              New follow-up
            </button>
          )}

          {sequenceDraft && (
            <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-3">
              <div>
                <h3 className="font-semibold text-[#00401C]">New follow-up sequence</h3>
                <p className="text-sm text-[#5f7267]">
                  Messages go out in order. The whole sequence stops on its own the moment the
                  customer replies.
                </p>
              </div>
              <input
                className="w-full rounded-lg border border-[#d8e3db] p-2.5 text-sm"
                placeholder="Follow-up name"
                value={sequenceDraft.name}
                onChange={(event) => setSequenceDraft({ ...sequenceDraft, name: event.target.value })}
              />
              {sequenceDraft.steps.map((step, index) => (
                <div key={index} className="rounded-xl border border-[#e1ebe4] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#718278]">Message {index + 1}</span>
                    {sequenceDraft.steps.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSequenceDraft({
                            ...sequenceDraft,
                            steps: sequenceDraft.steps.filter((_, i) => i !== index),
                          })
                        }
                        className="rounded-lg border border-[#e4b9b5] p-1.5 text-[#a33b35]"
                        aria-label="Remove message"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <select
                    className="w-full rounded-lg border border-[#d8e3db] p-2 text-sm"
                    value={step.channel}
                    onChange={(event) =>
                      setSequenceDraft({
                        ...sequenceDraft,
                        steps: sequenceDraft.steps.map((item, i) =>
                          i === index ? { ...item, channel: event.target.value as AutomationSequenceStep["channel"] } : item,
                        ),
                      })
                    }
                  >
                    {CHANNEL_LABELS.map(([value, channelLabel]) => (
                      <option key={value} value={value}>
                        {channelLabel}
                      </option>
                    ))}
                  </select>
                  <textarea
                    className="min-h-[90px] w-full rounded-lg border border-[#d8e3db] p-2.5 text-sm"
                    placeholder="Write the message… You can use {{contact.name}}"
                    value={step.body}
                    onChange={(event) =>
                      setSequenceDraft({
                        ...sequenceDraft,
                        steps: sequenceDraft.steps.map((item, i) =>
                          i === index ? { ...item, body: event.target.value } : item,
                        ),
                      })
                    }
                  />
                  <label className="block text-xs text-[#5f7267]">
                    Wait before sending (minutes)
                    <input
                      type="number"
                      min="0"
                      className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2 text-sm md:w-40"
                      value={Math.round(Number(step.delayMs || 0) / 60000)}
                      onChange={(event) =>
                        setSequenceDraft({
                          ...sequenceDraft,
                          steps: sequenceDraft.steps.map((item, i) =>
                            i === index
                              ? { ...item, delayMs: Math.max(0, Number(event.target.value || 0)) * 60000 }
                              : item,
                          ),
                        })
                      }
                    />
                  </label>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSequenceDraft({ ...sequenceDraft, steps: [...sequenceDraft.steps, emptyStep()] })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8e3db] px-3 py-2 text-sm font-semibold text-[#5f7267]"
                >
                  <Plus className="h-4 w-4" />
                  Add message
                </button>
                <button
                  type="button"
                  onClick={() => void saveSequence()}
                  className="rounded-lg bg-[#00401C] px-4 py-2 text-sm font-semibold text-white"
                >
                  Create follow-up
                </button>
                <button
                  type="button"
                  onClick={() => setSequenceDraft(null)}
                  className="rounded-lg border border-[#d8e3db] px-4 py-2 text-sm font-semibold text-[#5f7267]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-[#d8e3db] bg-white p-5">
            <h3 className="mb-3 font-semibold text-[#00401C]">Follow-up sequences</h3>
            {sequences.length === 0 ? (
              <p className="text-sm text-[#5f7267]">No follow-ups yet.</p>
            ) : (
              <div className="space-y-2">
                {sequences.map((sequence) => (
                  <div
                    key={entityId(sequence)}
                    className="flex flex-col gap-2 rounded-xl border border-[#e1ebe4] p-3 md:flex-row md:items-center md:justify-between"
                  >
                    <div>
                      <div className="font-medium text-[#00401C]">{sequence.name}</div>
                      <div className="text-xs text-[#718278]">
                        {sequence.steps?.length || 0} message(s) ·{" "}
                        {(sequence.steps || []).map((step) => step.channel).join(" → ") || "no channels"}
                      </div>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => void toggleSequence(sequence)}
                        className={`w-fit rounded-lg px-3 py-1.5 text-sm font-semibold ${
                          sequence.enabled ? "bg-[#e8f6ec] text-[#0B6E4F]" : "bg-[#f1f4f2] text-[#68786d]"
                        }`}
                      >
                        {sequence.enabled ? "On · pause" : "Paused · switch on"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {canManage && (
            <form onSubmit={enroll} className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-3">
              <div>
                <h3 className="font-semibold text-[#00401C]">Start a follow-up for a lead</h3>
                <p className="text-sm text-[#5f7267]">Paste the contact ID from the CRM record.</p>
              </div>
              <select
                className="w-full rounded-lg border border-[#d8e3db] p-2.5 text-sm"
                value={enrollForm.sequenceId}
                onChange={(event) => setEnrollForm({ ...enrollForm, sequenceId: event.target.value })}
              >
                <option value="">Choose a follow-up</option>
                {sequences
                  .filter((sequence) => sequence.enabled)
                  .map((sequence) => (
                    <option key={entityId(sequence)} value={entityId(sequence)}>
                      {sequence.name}
                    </option>
                  ))}
              </select>
              <input
                className="w-full rounded-lg border border-[#d8e3db] p-2.5 text-sm"
                placeholder="Contact ID"
                value={enrollForm.contactId}
                onChange={(event) => setEnrollForm({ ...enrollForm, contactId: event.target.value })}
              />
              <input
                className="w-full rounded-lg border border-[#d8e3db] p-2.5 text-sm"
                placeholder="Opportunity ID (optional)"
                value={enrollForm.opportunityId}
                onChange={(event) => setEnrollForm({ ...enrollForm, opportunityId: event.target.value })}
              />
              <button className="rounded-lg border border-[#00401C] px-4 py-2 text-sm font-semibold text-[#00401C]">
                Start follow-up
              </button>
            </form>
          )}

          <div className="rounded-2xl border border-[#d8e3db] bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-[#00401C]" />
              <h3 className="font-semibold text-[#00401C]">Active follow-ups</h3>
            </div>
            {enrollments.length === 0 ? (
              <p className="text-sm text-[#5f7267]">No follow-ups have been started.</p>
            ) : (
              <div className="space-y-2">
                {enrollments.map((enrollment) => (
                  <div
                    key={entityId(enrollment)}
                    className="flex flex-col gap-2 rounded-xl border border-[#e1ebe4] p-3 md:flex-row md:items-center md:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#00401C]">
                        {sequenceNames.get(String(enrollment.sequenceId || "")) || "Follow-up sequence"}
                      </div>
                      <div className="text-xs text-[#718278]">
                        Contact {enrollment.contactId} · step {Number(enrollment.currentStep || 0) + 1} ·{" "}
                        {enrollment.status}
                        {enrollment.status === "active" ? ` · next ${dateLabel(enrollment.nextRunAt)}` : ""}
                        {enrollment.exitReason ? ` · ended: ${enrollment.exitReason.replace(/_/g, " ")}` : ""}
                      </div>
                    </div>
                    {canManage && enrollment.status === "active" && (
                      <button
                        type="button"
                        onClick={() => void stopEnrollment(entityId(enrollment))}
                        className="w-fit rounded-lg border border-[#e4b9b5] px-3 py-1.5 text-xs font-semibold text-[#a33b35]"
                      >
                        Stop follow-up
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default AutomationWorkspace
