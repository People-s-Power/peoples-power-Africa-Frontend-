/**
 * Automation API client.
 *
 * Mirrors the request handling in `crm-api.ts` — same proxy base, same timeout, same
 * retry-reads-only rule — so an automation call behaves exactly like a CRM call from the
 * caller's point of view.
 */

const PROXY_BASE_URL = "/api/v5/automation"
const ORG_SETTINGS_URL = "/api/v5/organization/automation-settings"

/** Sits just above the BFF's own upstream budget so a real gateway timeout is typed, not opaque. */
const REQUEST_TIMEOUT_MS = 28_000

const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504])

export class AutomationRequestError extends Error {
  status: number
  data: unknown
  retryable: boolean
  constructor(message: string, status: number, data: unknown, retryable = false) {
    super(message)
    this.name = "AutomationRequestError"
    this.status = status
    this.data = data
    this.retryable = retryable
  }
}

/* ------------------------------------------------------------------ *
 * Types — the shapes the backend actually returns
 * ------------------------------------------------------------------ */

export type AutomationChannel = "whatsapp" | "sms" | "email" | "inApp"

export type AutomationCategory =
  | "slaEscalation"
  | "followUpSequences"
  | "leadRouting"
  | "leadScoring"
  | "aiDrafting"

export type ConditionOperator =
  | "eq" | "neq" | "in" | "nin" | "gt" | "gte" | "lt" | "lte"
  | "contains" | "not_contains" | "exists" | "not_exists" | "regex"

export type ConditionLeaf = { field: string; op: ConditionOperator; value?: any }
export type ConditionGroup = { all?: ConditionNode[]; any?: ConditionNode[]; not?: ConditionNode }
export type ConditionNode = ConditionLeaf | ConditionGroup

export type AutomationAction = {
  type: string
  config?: Record<string, any>
  delayMs?: number
  enabled?: boolean
}

export type Automation = {
  _id?: string
  id?: string
  orgId?: string
  name: string
  description?: string
  enabled: boolean
  trigger?: { type: string; filters?: Record<string, any> }
  conditions?: ConditionNode | null
  actions?: AutomationAction[]
  guardrails?: {
    respectQuietHours?: boolean
    maxRunsPerContactPerDay?: number
    requireApproval?: boolean
  }
  stats?: { runs?: number; succeeded?: number; failed?: number; lastRunAt?: string }
  isSystem?: boolean
  createdAt?: string
  updatedAt?: string
}

export type AutomationRun = {
  _id?: string
  id?: string
  automationId?: string
  automationName?: string
  triggerEvent?: string
  entityRef?: { type?: string; id?: string }
  status: string
  actionsTotal?: number
  actionsSucceeded?: number
  actionsFailed?: number
  actionsSkipped?: number
  error?: string
  createdAt?: string
  finishedAt?: string
}

export type AutomationStepLog = {
  _id?: string
  id?: string
  runId?: string
  actionIndex?: number
  actionType?: string
  channel?: string
  status: string
  skipReason?: string
  detail?: string
  recipient?: string
  renderedBody?: string
  providerMessageId?: string
  durationMs?: number
  error?: string
  createdAt?: string
}

export type AutomationApproval = {
  id: string
  automationId: string | null
  runId: string
  actionType: string
  channel: string
  skipReason: string
  recipient: string
  renderedBody: string
  contactId: string | null
  opportunityId: string | null
  createdAt: string
}

export type AutomationSequenceStep = {
  channel: AutomationChannel
  subject?: string
  body: string
  delayMs: number
  enabled?: boolean
  aiPolish?: boolean
  templateName?: string
}

export type AutomationSequence = {
  _id?: string
  id?: string
  name: string
  description?: string
  enabled: boolean
  steps: AutomationSequenceStep[]
  exitConditions?: string[]
  createdAt?: string
  updatedAt?: string
}

export type SequenceEnrollment = {
  _id?: string
  id?: string
  sequenceId?: string
  contactId?: string
  opportunityId?: string
  currentStep?: number
  status: string
  nextRunAt?: string
  exitReason?: string
  createdAt?: string
}

export type TriggerDescriptor = {
  event: string
  label: string
  description: string
  contextFields: string[]
}

export type ActionDescriptor = {
  type: string
  label: string
  category: AutomationCategory
  configFields: string[]
  customerFacing: boolean
}

export type AutomationCatalog = {
  triggers: TriggerDescriptor[]
  actions: ActionDescriptor[]
  operators: ConditionOperator[]
  categories: AutomationCategory[]
  channels: AutomationChannel[]
  actionTypes: string[]
}

export type AutomationSettings = {
  enabled: boolean
  dryRun: boolean
  autoSend: boolean
  channels: Record<AutomationChannel, boolean>
  allowed: Record<AutomationCategory, boolean>
  quietHours: { enabled: boolean; start: string; end: string; timezone: string }
  frequencyCaps: Record<"whatsapp" | "sms" | "email", { max: number; windowHours: number }>
  requireApprovalAboveValue: number
  excludedTagIds: string[]
  guardrails: string[]
  scoring?: { warmThreshold?: number; hotThreshold?: number } & Record<string, any>
}

export type AutomationHealth = {
  enabled: boolean
  queueAvailable: boolean
  counts: Record<string, number> | null
}

/* ------------------------------------------------------------------ *
 * Transport
 * ------------------------------------------------------------------ */

const isIdempotent = (method: string) => method === "GET" || method === "HEAD"

async function requestOnce<T>(url: string, options: RequestInit): Promise<T> {
  // fetch has no native timeout; without an abort signal a stalled request hangs until the
  // platform kills the function, which surfaces as an unexplainable gateway error.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  let res: Response
  try {
    res = await fetch(url, {
      credentials: "include",
      ...options,
      headers: { ...options.headers },
      signal: options.signal ?? controller.signal,
    })
  } catch (error: any) {
    if (error?.name === "AbortError") {
      throw new AutomationRequestError("The request timed out. Please try again.", 504, { error: "REQUEST_TIMEOUT" }, true)
    }
    throw new AutomationRequestError("Network unavailable. Check your connection and try again.", 0, { error: "NETWORK_ERROR" }, true)
  } finally {
    clearTimeout(timer)
  }

  const text = await res.text()
  const data = text
    ? (() => {
        try {
          return JSON.parse(text)
        } catch {
          return text
        }
      })()
    : {}

  if (!res.ok) {
    const message = String(
      (typeof data === "object" && data ? (data as any).message : undefined) ||
        (typeof data === "object" && data ? (data as any).error : undefined) ||
        (typeof data === "string" ? data : "Request failed"),
    )
    throw new AutomationRequestError(message, res.status, data, RETRYABLE_STATUSES.has(res.status))
  }
  return data as T
}

async function request<T>(path: string, options: RequestInit = {}, base = PROXY_BASE_URL): Promise<T> {
  const method = String(options.method || "GET").toUpperCase()
  // Only reads are replayed. Retrying a mutation could approve a held message twice or start a
  // second follow-up sequence for the same lead.
  const attempts = isIdempotent(method) && !options.signal ? 2 : 1

  let lastError: unknown
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await requestOnce<T>(`${base}${path}`, options)
    } catch (error) {
      lastError = error
      const canRetry =
        attempt < attempts &&
        error instanceof AutomationRequestError &&
        error.retryable &&
        error.status !== 504
      if (!canRetry) break
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt))
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Request failed")
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
})

const patch = (body: unknown): RequestInit => ({ ...json(body), method: "PATCH" })

const qs = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return
    search.append(key, String(value))
  })
  const encoded = search.toString()
  return encoded ? `?${encoded}` : ""
}

const asArray = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

/** Mongo returns `_id`; the UI wants one stable key. */
export const entityId = (value: { _id?: string; id?: string } | null | undefined): string =>
  String(value?._id || value?.id || "")

/* ------------------------------------------------------------------ *
 * Reads
 * ------------------------------------------------------------------ */

export const fetchCatalog = (orgId: string) =>
  request<AutomationCatalog>(`/catalog${qs({ orgId })}`)

export const fetchAutomations = (orgId: string) =>
  request<Automation[]>(`/automations${qs({ orgId })}`).then(asArray<Automation>)

export const fetchRuns = (orgId: string, options: { automationId?: string; status?: string; limit?: number } = {}) =>
  request<AutomationRun[]>(`/runs${qs({ orgId, limit: options.limit ?? 100, ...options })}`).then(asArray<AutomationRun>)

export const fetchRunDetail = (orgId: string, runId: string) =>
  request<{ run: AutomationRun; steps: AutomationStepLog[] }>(
    `/runs/${encodeURIComponent(runId)}${qs({ orgId })}`,
  )

export const fetchApprovals = (orgId: string, options: { automationId?: string; limit?: number } = {}) =>
  request<AutomationApproval[]>(`/approvals${qs({ orgId, limit: options.limit ?? 100, ...options })}`).then(
    asArray<AutomationApproval>,
  )

export const fetchSequences = (orgId: string) =>
  request<AutomationSequence[]>(`/sequences${qs({ orgId })}`).then(asArray<AutomationSequence>)

export const fetchEnrollments = (orgId: string, options: { sequenceId?: string; status?: string; limit?: number } = {}) =>
  request<SequenceEnrollment[]>(`/enrollments${qs({ orgId, limit: options.limit ?? 100, ...options })}`).then(
    asArray<SequenceEnrollment>,
  )

export const fetchHealth = (orgId: string) => request<AutomationHealth>(`/health${qs({ orgId })}`)

/* ------------------------------------------------------------------ *
 * Writes
 * ------------------------------------------------------------------ */

export const createAutomation = (orgId: string, input: Partial<Automation>) =>
  request<Automation>(`/automations`, json({ ...input, orgId }))

export const updateAutomation = (orgId: string, id: string, input: Partial<Automation>) =>
  request<Automation>(`/automations/${encodeURIComponent(id)}`, patch({ ...input, orgId }))

export const toggleAutomation = (orgId: string, id: string, enabled: boolean) =>
  request<Automation>(`/automations/${encodeURIComponent(id)}/toggle`, json({ orgId, enabled }))

export const approveAction = (orgId: string, approvalId: string) =>
  request<{ id: string; status: string }>(`/approvals/${encodeURIComponent(approvalId)}/approve`, json({ orgId }))

export const rejectAction = (orgId: string, approvalId: string, reason?: string) =>
  request<{ id: string; status: string }>(
    `/approvals/${encodeURIComponent(approvalId)}/reject`,
    json({ orgId, reason }),
  )

export const createSequence = (orgId: string, input: Partial<AutomationSequence>) =>
  request<AutomationSequence>(`/sequences`, json({ ...input, orgId }))

export const updateSequence = (orgId: string, id: string, input: Partial<AutomationSequence>) =>
  request<AutomationSequence>(`/sequences/${encodeURIComponent(id)}`, patch({ ...input, orgId }))

export const enrollInSequence = (
  orgId: string,
  sequenceId: string,
  input: { contactId: string; opportunityId?: string },
) => request<SequenceEnrollment>(`/sequences/${encodeURIComponent(sequenceId)}/enroll`, json({ ...input, orgId }))

export const cancelEnrollment = (orgId: string, id: string) =>
  request<SequenceEnrollment>(`/enrollments/${encodeURIComponent(id)}/cancel`, json({ orgId }))

/* ------------------------------------------------------------------ *
 * Org settings — a different controller, same transport
 * ------------------------------------------------------------------ */

export const fetchSettings = (orgId: string) =>
  request<AutomationSettings>(`${qs({ orgId })}`, {}, ORG_SETTINGS_URL)

// `orgId` goes in the body, not the query string — the upstream DTO validates it there.
export const saveSettings = (orgId: string, input: Partial<AutomationSettings>) =>
  request<AutomationSettings>(
    "",
    { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...input, orgId }) },
    ORG_SETTINGS_URL,
  )
