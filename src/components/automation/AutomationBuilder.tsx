import React, { useEffect, useMemo, useState } from "react"
import { toast } from "react-toastify"
import { Plus, Trash2, Zap } from "lucide-react"
import {
  createAutomation,
  entityId,
  updateAutomation,
  type ActionDescriptor,
  type Automation,
  type AutomationAction,
  type AutomationCatalog,
  type ConditionLeaf,
  type ConditionOperator,
} from "@/automation/automation-api"

type Props = {
  orgId: string
  catalog: AutomationCatalog
  /** Null when creating; an existing rule when editing. */
  automation: Automation | null
  onSaved: (saved: Automation) => void
  onCancel: () => void
}

const OPERATOR_COPY: Record<ConditionOperator, string> = {
  eq: "is",
  neq: "is not",
  in: "is one of",
  nin: "is none of",
  gt: "is more than",
  gte: "is at least",
  lt: "is less than",
  lte: "is at most",
  contains: "contains",
  not_contains: "does not contain",
  exists: "is set",
  not_exists: "is empty",
  regex: "matches pattern",
}

/** Operators that take no value — the value input is hidden for these. */
const VALUELESS: ConditionOperator[] = ["exists", "not_exists"]

/** Operators whose value is a list, entered comma-separated. */
const LIST_OPERATORS: ConditionOperator[] = ["in", "nin"]

type DraftCondition = ConditionLeaf & { id: string }

let conditionSeq = 0
const nextConditionId = () => `c${(conditionSeq += 1)}`

/**
 * Flatten a stored condition tree into the flat AND-list this editor exposes.
 *
 * The backend supports arbitrary nesting; the UI deliberately does not. Anything more complex
 * than a top-level `all` is preserved untouched via `advancedTree` rather than being silently
 * flattened and destroyed on save.
 */
function readConditions(conditions: Automation["conditions"]): {
  leaves: DraftCondition[]
  advanced: boolean
} {
  if (!conditions || typeof conditions !== "object") return { leaves: [], advanced: false }
  const group = conditions as { all?: any[]; any?: any[]; not?: any }
  if (group.any || group.not) return { leaves: [], advanced: true }
  const all = Array.isArray(group.all) ? group.all : null
  if (!all) {
    const leaf = conditions as ConditionLeaf
    if (typeof leaf?.field === "string" && leaf?.op) {
      return { leaves: [{ ...leaf, id: nextConditionId() }], advanced: false }
    }
    return { leaves: [], advanced: true }
  }
  if (all.some((node) => !node || typeof node.field !== "string" || !node.op)) {
    return { leaves: [], advanced: true }
  }
  return { leaves: all.map((node) => ({ ...node, id: nextConditionId() })), advanced: false }
}

function writeConditions(leaves: DraftCondition[]): Automation["conditions"] {
  const cleaned = leaves
    .filter((leaf) => String(leaf.field || "").trim() && leaf.op)
    .map(({ id, ...leaf }) => {
      if (VALUELESS.includes(leaf.op)) {
        const { value, ...rest } = leaf
        return rest
      }
      return leaf
    })
  if (cleaned.length === 0) return null
  return { all: cleaned }
}

function parseValue(op: ConditionOperator, raw: string): any {
  if (LIST_OPERATORS.includes(op)) {
    return raw
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
  }
  if (["gt", "gte", "lt", "lte"].includes(op)) {
    const numeric = Number(raw)
    return Number.isFinite(numeric) ? numeric : raw
  }
  if (raw === "true") return true
  if (raw === "false") return false
  return raw
}

function displayValue(value: any): string {
  if (Array.isArray(value)) return value.join(", ")
  if (value === undefined || value === null) return ""
  return String(value)
}

export function AutomationBuilder({ orgId, catalog, automation, onSaved, onCancel }: Props) {
  const [name, setName] = useState(automation?.name || "")
  const [description, setDescription] = useState(automation?.description || "")
  const [trigger, setTrigger] = useState(automation?.trigger?.type || catalog.triggers[0]?.event || "")
  const [conditions, setConditions] = useState<DraftCondition[]>(() => readConditions(automation?.conditions).leaves)
  const [advancedConditions] = useState(() => readConditions(automation?.conditions).advanced)
  const [actions, setActions] = useState<AutomationAction[]>(
    automation?.actions?.length ? automation.actions.map((action) => ({ ...action })) : [],
  )
  const [respectQuietHours, setRespectQuietHours] = useState(automation?.guardrails?.respectQuietHours !== false)
  const [requireApproval, setRequireApproval] = useState(automation?.guardrails?.requireApproval === true)
  const [maxPerContact, setMaxPerContact] = useState(String(automation?.guardrails?.maxRunsPerContactPerDay ?? 0))
  const [saving, setSaving] = useState(false)

  const normalizedOrgId = String(orgId || "").trim()
  const editingId = automation ? entityId(automation) : ""

  useEffect(() => {
    if (!trigger && catalog.triggers[0]?.event) setTrigger(catalog.triggers[0].event)
  }, [catalog.triggers, trigger])

  const selectedTrigger = useMemo(
    () => catalog.triggers.find((item) => item.event === trigger) || null,
    [catalog.triggers, trigger],
  )

  const actionsByType = useMemo(() => {
    const map = new Map<string, ActionDescriptor>()
    catalog.actions.forEach((item) => map.set(item.type, item))
    return map
  }, [catalog.actions])

  const addCondition = () => {
    const field = selectedTrigger?.contextFields[0] || ""
    setConditions((current) => [...current, { id: nextConditionId(), field, op: "eq", value: "" }])
  }

  const updateCondition = (id: string, patch: Partial<ConditionLeaf>) =>
    setConditions((current) => current.map((leaf) => (leaf.id === id ? { ...leaf, ...patch } : leaf)))

  const addAction = () => {
    const first = catalog.actions[0]
    if (!first) return
    setActions((current) => [...current, { type: first.type, config: {}, delayMs: 0, enabled: true }])
  }

  const updateAction = (index: number, patch: Partial<AutomationAction>) =>
    setActions((current) => current.map((action, i) => (i === index ? { ...action, ...patch } : action)))

  const updateActionConfig = (index: number, key: string, value: any) =>
    setActions((current) =>
      current.map((action, i) => (i === index ? { ...action, config: { ...action.config, [key]: value } } : action)),
    )

  const move = (index: number, direction: -1 | 1) =>
    setActions((current) => {
      const target = index + direction
      if (target < 0 || target >= current.length) return current
      const next = [...current]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })

  const save = async () => {
    if (!normalizedOrgId) return toast.error("Select a valid organization first")
    if (!name.trim()) return toast.error("Give this rule a name")
    if (!trigger) return toast.error("Choose what starts this rule")
    if (actions.length === 0) return toast.error("Add at least one action")

    const payload: Partial<Automation> = {
      name: name.trim(),
      description: description.trim(),
      trigger: { type: trigger },
      actions: actions.map((action) => ({
        type: action.type,
        config: action.config || {},
        delayMs: Math.max(0, Number(action.delayMs || 0)),
        enabled: action.enabled !== false,
      })),
      guardrails: {
        respectQuietHours,
        requireApproval,
        maxRunsPerContactPerDay: Math.max(0, Number(maxPerContact || 0)),
      },
    }
    // An advanced tree the editor cannot represent is left exactly as it was, so opening a
    // hand-built rule in this UI and saving it cannot quietly widen who it matches.
    if (!advancedConditions) payload.conditions = writeConditions(conditions)

    setSaving(true)
    try {
      const saved = editingId
        ? await updateAutomation(normalizedOrgId, editingId, payload)
        : await createAutomation(normalizedOrgId, { ...payload, enabled: false })
      toast.success(
        editingId ? "Rule saved" : "Rule created — it stays paused until you switch it on",
      )
      onSaved(saved)
    } catch (e: any) {
      toast.error(e?.message || "Could not save this rule")
    } finally {
      setSaving(false)
    }
  }

  const fieldOptions = selectedTrigger?.contextFields || []

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#00401C]">{editingId ? "Edit rule" : "New rule"}</h2>
          <p className="text-sm text-[#5f7267]">
            A rule watches for something happening in your CRM, checks a few conditions, then runs
            the steps you choose.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-xs text-[#5f7267]">
            Rule name
            <input
              className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2.5 text-sm"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Chase new website leads"
            />
          </label>
          <label className="text-xs text-[#5f7267]">
            Description (optional)
            <input
              className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2.5 text-sm"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What this is for"
            />
          </label>
        </div>
      </div>

      {/* Trigger */}
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#f1f6f2] text-xs font-bold text-[#00401C]">
            1
          </span>
          <h3 className="font-semibold text-[#00401C]">When this happens</h3>
        </div>
        <select
          className="w-full rounded-lg border border-[#d8e3db] p-2.5 text-sm"
          value={trigger}
          onChange={(event) => {
            setTrigger(event.target.value)
            // Fields belong to a trigger, so stale paths would never match. Clearing is the
            // honest behaviour rather than leaving conditions that silently never fire.
            setConditions([])
          }}
        >
          {catalog.triggers.map((item) => (
            <option key={item.event} value={item.event}>
              {item.label}
            </option>
          ))}
        </select>
        {selectedTrigger ? <p className="text-xs text-[#718278]">{selectedTrigger.description}</p> : null}
      </div>

      {/* Conditions */}
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#f1f6f2] text-xs font-bold text-[#00401C]">
              2
            </span>
            <h3 className="font-semibold text-[#00401C]">Only if — all of these are true</h3>
          </div>
          {!advancedConditions && (
            <button
              type="button"
              onClick={addCondition}
              disabled={fieldOptions.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8e3db] px-3 py-1.5 text-sm font-semibold text-[#5f7267] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Add condition
            </button>
          )}
        </div>

        {advancedConditions ? (
          <div className="rounded-xl bg-[#ecf8f0] p-3 text-sm text-[#095a41]">
            This rule uses advanced conditions that this editor cannot show. They are kept exactly
            as they are — everything else on this page is still safe to edit.
          </div>
        ) : conditions.length === 0 ? (
          <p className="text-sm text-[#5f7267]">
            No conditions — this rule runs every time the trigger happens.
          </p>
        ) : (
          <div className="space-y-2">
            {conditions.map((leaf) => (
              <div
                key={leaf.id}
                className="flex flex-col gap-2 rounded-xl border border-[#e1ebe4] p-3 md:flex-row md:items-center"
              >
                <select
                  className="flex-1 rounded-lg border border-[#d8e3db] p-2 text-sm"
                  value={leaf.field}
                  onChange={(event) => updateCondition(leaf.id, { field: event.target.value })}
                >
                  {/* A field saved against an older trigger shape stays selectable rather than
                      silently resetting to the first option. */}
                  {!fieldOptions.includes(leaf.field) && leaf.field ? (
                    <option value={leaf.field}>{leaf.field}</option>
                  ) : null}
                  {fieldOptions.map((field) => (
                    <option key={field} value={field}>
                      {field.replace(/^data\./, "")}
                    </option>
                  ))}
                </select>
                <select
                  className="rounded-lg border border-[#d8e3db] p-2 text-sm"
                  value={leaf.op}
                  onChange={(event) =>
                    updateCondition(leaf.id, { op: event.target.value as ConditionOperator })
                  }
                >
                  {catalog.operators.map((op) => (
                    <option key={op} value={op}>
                      {OPERATOR_COPY[op] || op}
                    </option>
                  ))}
                </select>
                {!VALUELESS.includes(leaf.op) && (
                  <input
                    className="flex-1 rounded-lg border border-[#d8e3db] p-2 text-sm"
                    value={displayValue(leaf.value)}
                    onChange={(event) =>
                      updateCondition(leaf.id, { value: parseValue(leaf.op, event.target.value) })
                    }
                    placeholder={LIST_OPERATORS.includes(leaf.op) ? "value, value, value" : "value"}
                  />
                )}
                <button
                  type="button"
                  onClick={() => setConditions((current) => current.filter((item) => item.id !== leaf.id))}
                  className="w-fit rounded-lg border border-[#e4b9b5] p-2 text-[#a33b35]"
                  aria-label="Remove condition"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#f1f6f2] text-xs font-bold text-[#00401C]">
              3
            </span>
            <h3 className="font-semibold text-[#00401C]">Then do this, in order</h3>
          </div>
          <button
            type="button"
            onClick={addAction}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8e3db] px-3 py-1.5 text-sm font-semibold text-[#5f7267]"
          >
            <Plus className="h-4 w-4" />
            Add step
          </button>
        </div>

        {actions.length === 0 ? (
          <p className="text-sm text-[#5f7267]">No steps yet. Add at least one.</p>
        ) : (
          <div className="space-y-3">
            {actions.map((action, index) => {
              const descriptor = actionsByType.get(action.type)
              return (
                <div key={index} className="rounded-xl border border-[#e1ebe4] p-3 space-y-2">
                  <div className="flex flex-col gap-2 md:flex-row md:items-center">
                    <span className="text-xs font-semibold text-[#718278]">Step {index + 1}</span>
                    <select
                      className="flex-1 rounded-lg border border-[#d8e3db] p-2 text-sm"
                      value={action.type}
                      onChange={(event) => updateAction(index, { type: event.target.value, config: {} })}
                    >
                      {catalog.actions.map((item) => (
                        <option key={item.type} value={item.type}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => move(index, -1)}
                        disabled={index === 0}
                        className="rounded-lg border border-[#d8e3db] px-2 py-1.5 text-xs text-[#5f7267] disabled:opacity-40"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => move(index, 1)}
                        disabled={index === actions.length - 1}
                        className="rounded-lg border border-[#d8e3db] px-2 py-1.5 text-xs text-[#5f7267] disabled:opacity-40"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => setActions((current) => current.filter((_, i) => i !== index))}
                        className="rounded-lg border border-[#e4b9b5] p-1.5 text-[#a33b35]"
                        aria-label="Remove step"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {descriptor?.customerFacing ? (
                    <div className="rounded-lg bg-[#f1f6f2] px-2.5 py-1.5 text-[11px] text-[#3d4f45]">
                      This message goes to the customer, so your channel switches, opt-outs, quiet
                      hours and frequency caps all apply before it sends.
                    </div>
                  ) : null}

                  {(descriptor?.configFields || []).map((field) => {
                    const isLong = field === "body" || field === "payload"
                    const isFlag = field === "aiPolish" || field === "usePolicy"
                    const isNumber = field === "dueInMinutes"
                    if (isFlag) {
                      return (
                        <label key={field} className="flex items-center gap-2 text-sm text-[#5f7267]">
                          <input
                            type="checkbox"
                            checked={Boolean(action.config?.[field])}
                            onChange={(event) => updateActionConfig(index, field, event.target.checked)}
                          />
                          {field === "aiPolish" ? "Let AI polish the wording" : "Use the pipeline's assignment policy"}
                        </label>
                      )
                    }
                    return (
                      <label key={field} className="block text-xs text-[#5f7267]">
                        {field === "body" ? "Message" : field.replace(/([A-Z])/g, " $1").toLowerCase()}
                        {isLong ? (
                          <textarea
                            className="mt-1 min-h-[90px] w-full rounded-lg border border-[#d8e3db] p-2.5 text-sm"
                            value={String(action.config?.[field] ?? "")}
                            onChange={(event) => updateActionConfig(index, field, event.target.value)}
                            placeholder="You can use {{contact.name}} and {{opportunity.title}}"
                          />
                        ) : (
                          <input
                            type={isNumber ? "number" : "text"}
                            min={isNumber ? 0 : undefined}
                            className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2 text-sm"
                            value={String(action.config?.[field] ?? "")}
                            onChange={(event) =>
                              updateActionConfig(
                                index,
                                field,
                                isNumber ? Number(event.target.value || 0) : event.target.value,
                              )
                            }
                          />
                        )}
                      </label>
                    )
                  })}

                  <label className="block text-xs text-[#5f7267]">
                    Wait before this step (minutes)
                    <input
                      type="number"
                      min="0"
                      className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2 text-sm md:w-40"
                      value={Math.round(Number(action.delayMs || 0) / 60000)}
                      onChange={(event) =>
                        updateAction(index, { delayMs: Math.max(0, Number(event.target.value || 0)) * 60000 })
                      }
                    />
                  </label>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Rule-level guardrails */}
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-3">
        <h3 className="font-semibold text-[#00401C]">Extra limits for this rule</h3>
        <p className="text-xs text-[#718278]">
          These only tighten things. This rule can never do more than your organization settings
          already allow.
        </p>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="flex items-center gap-2 rounded-xl bg-[#f5f9f6] p-3 text-sm text-[#00401C]">
            <input
              type="checkbox"
              checked={respectQuietHours}
              onChange={(event) => setRespectQuietHours(event.target.checked)}
            />
            Respect quiet hours
          </label>
          <label className="flex items-center gap-2 rounded-xl bg-[#f5f9f6] p-3 text-sm text-[#00401C]">
            <input
              type="checkbox"
              checked={requireApproval}
              onChange={(event) => setRequireApproval(event.target.checked)}
            />
            Always ask a person first
          </label>
          <label className="text-xs text-[#5f7267]">
            Max messages per contact per day (0 = use org limit)
            <input
              type="number"
              min="0"
              className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2 text-sm"
              value={maxPerContact}
              onChange={(event) => setMaxPerContact(event.target.value)}
            />
          </label>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#00401C] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          <Zap className="h-4 w-4" />
          {saving ? "Saving…" : editingId ? "Save rule" : "Create rule"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-[#d8e3db] px-4 py-2 text-sm font-semibold text-[#5f7267]"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

export default AutomationBuilder
