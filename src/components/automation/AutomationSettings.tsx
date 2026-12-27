import React, { useEffect, useMemo, useState } from "react"
import { toast } from "react-toastify"
import { AlertTriangle, Plus, ShieldCheck, Trash2 } from "lucide-react"
import {
  fetchSettings,
  saveSettings,
  type AutomationCategory,
  type AutomationChannel,
  type AutomationSettings as Settings,
} from "@/automation/automation-api"
import { crmGetContactMeta } from "@/crm/crm-api"
import type { CrmTag } from "@/types/crm"

type Props = { orgId: string; userId?: string }

/**
 * Org-level automation policy.
 *
 * This panel owns *what automation is permitted to do*. It deliberately does not list rules,
 * runs, or sequences — those live in the Automation workspace tab, and duplicating them here
 * would give the same data two owners that drift apart.
 */

/** Mirrors the backend defaults so the form renders before the first response lands. */
const DEFAULTS: Settings = {
  enabled: false,
  dryRun: true,
  autoSend: false,
  channels: { whatsapp: false, sms: false, email: false, inApp: false },
  allowed: {
    slaEscalation: true,
    followUpSequences: true,
    leadRouting: true,
    leadScoring: true,
    aiDrafting: false,
  },
  quietHours: { enabled: true, start: "21:00", end: "08:00", timezone: "Africa/Lagos" },
  frequencyCaps: {
    whatsapp: { max: 3, windowHours: 24 },
    sms: { max: 2, windowHours: 24 },
    email: { max: 4, windowHours: 24 },
  },
  requireApprovalAboveValue: 0,
  excludedTagIds: [],
  guardrails: [],
}

const CHANNELS: Array<[AutomationChannel, string]> = [
  ["whatsapp", "WhatsApp"],
  ["sms", "SMS"],
  ["email", "Email"],
  ["inApp", "In-app notifications"],
]

const CATEGORIES: Array<[AutomationCategory, string, string]> = [
  ["slaEscalation", "SLA escalation", "Chase and escalate leads that miss their response deadline"],
  ["followUpSequences", "Follow-up sequences", "Multi-step follow-ups that stop when the customer replies"],
  ["leadRouting", "Lead routing", "Assign new leads to an owner automatically"],
  ["leadScoring", "Lead scoring", "Score and band leads as hot, warm or cold"],
  ["aiDrafting", "AI drafting", "Let AI write the message body before it is sent"],
]

const CAP_CHANNELS: Array<["whatsapp" | "sms" | "email", string]> = [
  ["whatsapp", "WhatsApp"],
  ["sms", "SMS"],
  ["email", "Email"],
]

const TIMEZONES = [
  "Africa/Lagos",
  "Africa/Accra",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
  "Asia/Dubai",
  "UTC",
]

/** Merge a partial server response over the defaults without losing nested groups. */
function hydrate(data: Partial<Settings> | null | undefined): Settings {
  const source = data || {}
  return {
    ...DEFAULTS,
    ...source,
    channels: { ...DEFAULTS.channels, ...(source.channels || {}) },
    allowed: { ...DEFAULTS.allowed, ...(source.allowed || {}) },
    quietHours: { ...DEFAULTS.quietHours, ...(source.quietHours || {}) },
    frequencyCaps: {
      whatsapp: { ...DEFAULTS.frequencyCaps.whatsapp, ...(source.frequencyCaps?.whatsapp || {}) },
      sms: { ...DEFAULTS.frequencyCaps.sms, ...(source.frequencyCaps?.sms || {}) },
      email: { ...DEFAULTS.frequencyCaps.email, ...(source.frequencyCaps?.email || {}) },
    },
    excludedTagIds: Array.isArray(source.excludedTagIds) ? source.excludedTagIds : [],
    guardrails: Array.isArray(source.guardrails) ? source.guardrails : [],
  }
}

const Toggle = ({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
  hint?: string
  disabled?: boolean
}) => (
  <label
    className={`flex items-start gap-3 rounded-xl border border-[#e1ebe4] bg-[#f8fbf9] p-3 text-sm ${
      disabled ? "opacity-60" : "cursor-pointer"
    }`}
  >
    <input
      type="checkbox"
      className="mt-0.5"
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
    <span>
      <span className="block font-medium text-[#00401C]">{label}</span>
      {hint ? <span className="block text-xs text-[#5f7267]">{hint}</span> : null}
    </span>
  </label>
)

export function AutomationSettings({ orgId }: Props) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS)
  const [tags, setTags] = useState<CrmTag[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardrailDraft, setGuardrailDraft] = useState("")

  const normalizedOrgId = String(orgId || "").trim()

  const load = async () => {
    if (!normalizedOrgId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const data = await fetchSettings(normalizedOrgId)
      setSettings(hydrate(data))
    } catch (e: any) {
      setError(e?.message || "Could not load automation settings")
    } finally {
      setLoading(false)
    }
    // Tags are only used to label the exclusion list; failing to load them must not block the form.
    try {
      const meta = await crmGetContactMeta(normalizedOrgId)
      setTags(Array.isArray(meta?.tags) ? meta.tags : [])
    } catch {
      setTags([])
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedOrgId])

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((current) => ({ ...current, [key]: value }))

  const save = async () => {
    if (!normalizedOrgId) return toast.error("Select a valid organization first")
    setSaving(true)
    try {
      const saved = await saveSettings(normalizedOrgId, settings)
      setSettings(hydrate(saved))
      toast.success("Automation settings saved")
    } catch (e: any) {
      toast.error(e?.message || "Could not save automation settings")
    } finally {
      setSaving(false)
    }
  }

  const excluded = useMemo(() => new Set(settings.excludedTagIds.map(String)), [settings.excludedTagIds])

  if (!normalizedOrgId) {
    return (
      <div className="rounded-2xl border border-[#bfe3cc] bg-[#f3fbf6] p-6 text-sm text-[#095a41]">
        This organization could not be resolved. Select an organization from the workspace switcher
        and try again.
      </div>
    )
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-6 text-sm text-[#5f7267]">
        Loading automation settings…
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#e4b9b5] bg-[#fff6f5] p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#a33b35]" />
          <div>
            <div className="font-semibold text-[#7d2b26]">Could not load automation settings</div>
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

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#00401C]" />
          <div>
            <h2 className="text-lg font-bold text-[#00401C]">Safety controls</h2>
            <p className="text-sm text-[#5f7267]">
              Automation is off until you switch it on, and starts in review mode so nothing is sent
              while you check what it would have done.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <Toggle
            label="Automation enabled"
            hint="The master switch. Off means nothing runs, whatever the rules say."
            checked={settings.enabled}
            onChange={(value) => set("enabled", value)}
          />
          <Toggle
            label="Review only (dry-run)"
            hint="Messages are written and logged in full but never delivered."
            checked={settings.dryRun}
            onChange={(value) => set("dryRun", value)}
          />
          <Toggle
            label="Send without approval"
            hint="Off means every customer-facing message waits in the approval queue."
            checked={settings.autoSend}
            onChange={(value) => set("autoSend", value)}
          />
        </div>

        {settings.enabled && !settings.dryRun && settings.autoSend ? (
          <div className="rounded-xl border border-[#bfe3cc] bg-[#f3fbf6] px-3 py-2 text-xs text-[#095a41]">
            Automation will send real messages to customers without review. Quiet hours, opt-outs and
            frequency caps still apply.
          </div>
        ) : null}
      </div>

      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-4">
        <div>
          <h3 className="font-semibold text-[#00401C]">Where automation may communicate</h3>
          <p className="text-sm text-[#5f7267]">
            A channel switched off here blocks every rule using it, even one configured to send.
          </p>
        </div>
        <div className="grid gap-2 md:grid-cols-4">
          {CHANNELS.map(([key, channelLabel]) => (
            <label key={key} className="flex items-center gap-2 text-sm text-[#5f7267]">
              <input
                type="checkbox"
                checked={Boolean(settings.channels[key])}
                onChange={(event) => set("channels", { ...settings.channels, [key]: event.target.checked })}
              />
              {channelLabel}
            </label>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-4">
        <div>
          <h3 className="font-semibold text-[#00401C]">What automation may do</h3>
          <p className="text-sm text-[#5f7267]">Switch a category off and every rule in it stops.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {CATEGORIES.map(([key, categoryLabel, hint]) => (
            <Toggle
              key={key}
              label={categoryLabel}
              hint={hint}
              checked={Boolean(settings.allowed[key])}
              onChange={(value) => set("allowed", { ...settings.allowed, [key]: value })}
            />
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-4">
        <div>
          <h3 className="font-semibold text-[#00401C]">Quiet hours</h3>
          <p className="text-sm text-[#5f7267]">
            Messages that fall inside these hours are held and sent afterwards, not dropped.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-[#5f7267]">
          <input
            type="checkbox"
            checked={Boolean(settings.quietHours.enabled)}
            onChange={(event) =>
              set("quietHours", { ...settings.quietHours, enabled: event.target.checked })
            }
          />
          Respect quiet hours
        </label>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-xs text-[#5f7267]">
            Start
            <input
              type="time"
              className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2 text-sm"
              value={settings.quietHours.start}
              onChange={(event) => set("quietHours", { ...settings.quietHours, start: event.target.value })}
            />
          </label>
          <label className="text-xs text-[#5f7267]">
            End
            <input
              type="time"
              className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2 text-sm"
              value={settings.quietHours.end}
              onChange={(event) => set("quietHours", { ...settings.quietHours, end: event.target.value })}
            />
          </label>
          <label className="text-xs text-[#5f7267]">
            Timezone
            <select
              className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2 text-sm"
              value={settings.quietHours.timezone}
              onChange={(event) =>
                set("quietHours", { ...settings.quietHours, timezone: event.target.value })
              }
            >
              {(TIMEZONES.includes(settings.quietHours.timezone)
                ? TIMEZONES
                : [settings.quietHours.timezone, ...TIMEZONES]
              ).map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-4">
        <div>
          <h3 className="font-semibold text-[#00401C]">How often one contact may be messaged</h3>
          <p className="text-sm text-[#5f7267]">
            Counted per contact per channel. Anything over the cap is skipped with a reason you can
            see in the history.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {CAP_CHANNELS.map(([key, capLabel]) => (
            <div key={key} className="rounded-xl border border-[#e1ebe4] p-3">
              <div className="mb-2 text-sm font-medium text-[#00401C]">{capLabel}</div>
              <label className="block text-xs text-[#5f7267]">
                Maximum messages
                <input
                  type="number"
                  min="0"
                  className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2 text-sm"
                  value={settings.frequencyCaps[key].max}
                  onChange={(event) =>
                    set("frequencyCaps", {
                      ...settings.frequencyCaps,
                      [key]: {
                        ...settings.frequencyCaps[key],
                        max: Math.max(0, Number(event.target.value || 0)),
                      },
                    })
                  }
                />
              </label>
              <label className="mt-2 block text-xs text-[#5f7267]">
                Within (hours)
                <input
                  type="number"
                  min="1"
                  className="mt-1 w-full rounded-lg border border-[#d8e3db] p-2 text-sm"
                  value={settings.frequencyCaps[key].windowHours}
                  onChange={(event) =>
                    set("frequencyCaps", {
                      ...settings.frequencyCaps,
                      [key]: {
                        ...settings.frequencyCaps[key],
                        windowHours: Math.max(1, Number(event.target.value || 1)),
                      },
                    })
                  }
                />
              </label>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-4">
        <div>
          <h3 className="font-semibold text-[#00401C]">Approval threshold</h3>
          <p className="text-sm text-[#5f7267]">
            Deals worth more than this always wait for a person, even when automatic sending is on.
            Leave at 0 to never require it.
          </p>
        </div>
        <input
          type="number"
          min="0"
          className="w-full rounded-lg border border-[#d8e3db] p-2.5 text-sm md:w-64"
          value={settings.requireApprovalAboveValue}
          onChange={(event) =>
            set("requireApprovalAboveValue", Math.max(0, Number(event.target.value || 0)))
          }
        />
      </div>

      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-3">
        <div>
          <h3 className="font-semibold text-[#00401C]">Never automate contacts tagged</h3>
          <p className="text-sm text-[#5f7267]">
            Useful for VIPs, staff, or anyone a person should always handle personally.
          </p>
        </div>
        {tags.length === 0 ? (
          <p className="text-sm text-[#718278]">
            No contact tags exist yet. Create them under Contact Types &amp; Tags.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => {
              const id = String(tag.id)
              const on = excluded.has(id)
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    set(
                      "excludedTagIds",
                      on
                        ? settings.excludedTagIds.filter((value) => String(value) !== id)
                        : [...settings.excludedTagIds, id],
                    )
                  }
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    on
                      ? "border-[#a33b35] bg-[#fff0ef] text-[#a33b35]"
                      : "border-[#d8e3db] bg-white text-[#5f7267]"
                  }`}
                >
                  {tag.name}
                  {on ? " · excluded" : ""}
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-[#d8e3db] bg-white p-5 space-y-3">
        <div>
          <h3 className="font-semibold text-[#00401C]">Policy notes for AI drafting</h3>
          <p className="text-sm text-[#5f7267]">
            Rules in your own words. These are given to the AI whenever it writes a message —
            for example &ldquo;never quote a price&rdquo; or &ldquo;always offer a callback&rdquo;.
          </p>
        </div>
        {settings.guardrails.length > 0 && (
          <div className="space-y-2">
            {settings.guardrails.map((note, index) => (
              <div
                key={`${index}:${note}`}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#e1ebe4] bg-[#f8fbf9] p-3"
              >
                <span className="text-sm text-[#3d4f45]">{note}</span>
                <button
                  type="button"
                  onClick={() =>
                    set(
                      "guardrails",
                      settings.guardrails.filter((_, i) => i !== index),
                    )
                  }
                  className="rounded-lg border border-[#e4b9b5] p-1.5 text-[#a33b35]"
                  aria-label="Remove note"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-col gap-2 md:flex-row">
          <input
            className="flex-1 rounded-lg border border-[#d8e3db] p-2.5 text-sm"
            placeholder="Add a policy note"
            value={guardrailDraft}
            onChange={(event) => setGuardrailDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return
              event.preventDefault()
              const value = guardrailDraft.trim()
              if (!value) return
              set("guardrails", [...settings.guardrails, value])
              setGuardrailDraft("")
            }}
          />
          <button
            type="button"
            onClick={() => {
              const value = guardrailDraft.trim()
              if (!value) return
              set("guardrails", [...settings.guardrails, value])
              setGuardrailDraft("")
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#00401C] px-4 py-2 text-sm font-semibold text-[#00401C]"
          >
            <Plus className="h-4 w-4" />
            Add
          </button>
        </div>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-2xl border border-[#d8e3db] bg-white p-4">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="rounded-lg bg-[#00401C] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save automation settings"}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void load()}
          className="rounded-lg border border-[#d8e3db] px-4 py-2.5 text-sm font-semibold text-[#5f7267] disabled:opacity-50"
        >
          Discard changes
        </button>
        <span className="text-xs text-[#718278]">
          Rules, history and follow-ups live in the Automation tab.
        </span>
      </div>
    </div>
  )
}

export default AutomationSettings
