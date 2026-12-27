import type {
  CrmActivityEvent,
  CrmContact,
  CrmContactMeta,
  CrmContactType,
  CrmConvertInput,
  CrmOpportunity,
  CrmPipeline,
  CrmStage,
  CrmStakeholder,
  CrmStakeholderRole,
  CrmTag,
  CrmForm,
} from "@/types/crm"

export type CrmMode = "remote" | "local"

export const getCrmMode = (): CrmMode => {
  const mode = process.env.NEXT_PUBLIC_CRM_MODE
  return mode === "local" ? "local" : "remote"
}

const lsKey = (orgId: string) => `experthub:crm:${orgId}`

const PROXY_BASE_URL = "/api/v5"

export class ProxyRequestError extends Error {
  status: number
  data: unknown
  /** True when the same request can safely be issued again. */
  retryable: boolean
  constructor(message: string, status: number, data: unknown, retryable = false) {
    super(message)
    this.name = "ProxyRequestError"
    this.status = status
    this.data = data
    this.retryable = retryable
  }
}

/**
 * Client-side deadline for a CRM request. Sits just above the proxy's own
 * upstream budget so a genuine gateway timeout is reported by the proxy with a
 * typed payload, and this only fires when the network itself is stalled.
 */
const REQUEST_TIMEOUT_MS = 28_000

/** Statuses that represent a transient fault rather than a rejected request. */
const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504])

/** Attempts for an idempotent read before the error is surfaced to the caller. */
const MAX_READ_ATTEMPTS = 2

const isIdempotent = (method: string) => method === "GET" || method === "HEAD"

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function extractStageId(value: any): string | undefined {
  return (
    (typeof value?.id === "string" ? value.id : undefined) ||
    (typeof value?._id === "string" ? value._id : undefined) ||
    (typeof value?.stageId === "string" ? value.stageId : undefined)
  )
}

function extractPipelineId(value: any): string | undefined {
  return (
    (typeof value?.id === "string" ? value.id : undefined) ||
    (typeof value?._id === "string" ? value._id : undefined) ||
    (typeof value?.pipelineId === "string" ? value.pipelineId : undefined)
  )
}

function extractMetaId(value: any): string | undefined {
  return (typeof value?.id === "string" ? value.id : undefined) || (typeof value?._id === "string" ? value._id : undefined)
}

function unwrapSingle(raw: any): any {
  if (!raw || typeof raw !== "object") return raw
  if (raw.data && typeof raw.data === "object") return raw.data
  if (raw.pipeline && typeof raw.pipeline === "object") return raw.pipeline
  if (raw.stage && typeof raw.stage === "object") return raw.stage
  if (raw.result && typeof raw.result === "object") return raw.result
  return raw
}

function unwrapList(raw: any): any[] {
  if (Array.isArray(raw)) return raw
  if (!raw || typeof raw !== "object") return []

  if (Array.isArray((raw as any).pipelines)) return (raw as any).pipelines
  if (Array.isArray((raw as any).items)) return (raw as any).items
  if (Array.isArray((raw as any).data)) return (raw as any).data
  if (raw.data && typeof raw.data === "object") return unwrapList(raw.data)
  if (raw.result && typeof raw.result === "object") return unwrapList(raw.result)

  return []
}

function normalizeStage(raw: any, pipelineIdFallback?: string): CrmStage {
  const pipelineId = (typeof raw?.pipelineId === "string" ? raw.pipelineId : undefined) || pipelineIdFallback || ""
  return {
    id: extractStageId(raw) || "",
    pipelineId,
    name: typeof raw?.name === "string" ? raw.name : "",
    order: typeof raw?.order === "number" ? raw.order : Number(raw?.order || 0),
    ...(typeof raw?.rule === "string" ? { rule: raw.rule } : {}),
    ...(raw?.slaPolicy && typeof raw.slaPolicy === "object" ? { slaPolicy: raw.slaPolicy } : {}),
  }
}

  function normalizePipeline(raw: any, orgIdFallback?: string): CrmPipeline {
    const orgId = (typeof raw?.orgId === "string" ? raw.orgId : undefined) || orgIdFallback || ""
    const pipelineId = extractPipelineId(raw) || ""
    const stagesRaw = Array.isArray(raw?.stages) ? raw.stages : []
    const stages = stagesRaw.map((s: any) => normalizeStage(s, pipelineId))
    return {
      id: pipelineId,
    orgId,
    name: typeof raw?.name === "string" ? raw.name : "",
    ...(typeof raw?.order === "number" ? { order: raw.order } : {}),
    stages,
    ...(typeof raw?.createdAt === "string" ? { createdAt: raw.createdAt } : {}),
  }
}

function normalizeTag(raw: any, orgIdFallback?: string): CrmTag {
  const orgId = (typeof raw?.orgId === "string" ? raw.orgId : undefined) || orgIdFallback || ""
  return {
    id: extractMetaId(raw) || "",
    ...(typeof raw?._id === "string" ? { _id: raw._id } : {}),
    orgId,
    name: typeof raw?.name === "string" ? raw.name : "",
    ...(typeof raw?.key === "string" ? { key: raw.key } : {}),
    ...(typeof raw?.color === "string" ? { color: raw.color } : {}),
    ...(typeof raw?.createdByUserId === "string" ? { createdByUserId: raw.createdByUserId } : {}),
    ...(typeof raw?.createdAt === "string" ? { createdAt: raw.createdAt } : {}),
    ...(typeof raw?.updatedAt === "string" ? { updatedAt: raw.updatedAt } : {}),
  }
}

function normalizeContactType(raw: any, orgIdFallback?: string): CrmContactType {
  const orgId = (typeof raw?.orgId === "string" ? raw.orgId : undefined) || orgIdFallback || ""
  return {
    id: extractMetaId(raw) || "",
    ...(typeof raw?._id === "string" ? { _id: raw._id } : {}),
    orgId,
    name: typeof raw?.name === "string" ? raw.name : "",
    ...(typeof raw?.key === "string" ? { key: raw.key } : {}),
    ...(typeof raw?.description === "string" ? { description: raw.description } : {}),
    ...(typeof raw?.createdByUserId === "string" ? { createdByUserId: raw.createdByUserId } : {}),
    ...(typeof raw?.createdAt === "string" ? { createdAt: raw.createdAt } : {}),
    ...(typeof raw?.updatedAt === "string" ? { updatedAt: raw.updatedAt } : {}),
  }
}

function extractActorId(raw: any): string | undefined {
  const direct = [
    raw?.actorId,
    raw?.createdByUserId,
    raw?.performedById,
    raw?.userId,
    raw?.operatorId,
    raw?.actor?.id,
    raw?.actor?._id,
    raw?.createdBy?.id,
    raw?.createdBy?._id,
    raw?.performedBy?.id,
    raw?.performedBy?._id,
    raw?.user?.id,
    raw?.user?._id,
    raw?.operator?.id,
    raw?.operator?._id,
  ]
  const first = direct.map((v) => (typeof v === "string" ? v.trim() : "")).find(Boolean)
  return first || undefined
}

function extractActorName(raw: any): string | undefined {
  const nestedName =
    raw?.actor?.name ||
    raw?.createdBy?.name ||
    raw?.performedBy?.name ||
    raw?.user?.name ||
    raw?.operator?.name
  const nestedFullName =
    [raw?.actor?.firstName, raw?.actor?.lastName].filter(Boolean).join(" ").trim() ||
    [raw?.createdBy?.firstName, raw?.createdBy?.lastName].filter(Boolean).join(" ").trim() ||
    [raw?.performedBy?.firstName, raw?.performedBy?.lastName].filter(Boolean).join(" ").trim() ||
    [raw?.user?.firstName, raw?.user?.lastName].filter(Boolean).join(" ").trim() ||
    [raw?.operator?.firstName, raw?.operator?.lastName].filter(Boolean).join(" ").trim()

  const direct = [
    raw?.actorName,
    raw?.performedByName,
    raw?.userName,
    raw?.createdByName,
    nestedName,
    nestedFullName,
  ]
  const first = direct.map((v) => (typeof v === "string" ? v.trim() : "")).find(Boolean)
  return first || undefined
}

function normalizeActivityEvent(raw: any, orgIdFallback?: string, opportunityIdFallback?: string): CrmActivityEvent | null {
  if (!raw || typeof raw !== "object") return null
  const id =
    (typeof raw?.id === "string" ? raw.id : undefined) ||
    (typeof raw?._id === "string" ? raw._id : undefined)
  if (!id) return null

  const typeRaw = String(raw?.type || "").trim().toLowerCase()
  const type: CrmActivityEvent["type"] =
    typeRaw === "message" || typeRaw === "note" || typeRaw === "stage_change" || typeRaw === "appointment" || typeRaw === "task" || typeRaw === "file" || typeRaw === "call"
      ? (typeRaw as CrmActivityEvent["type"])
      : "note"

  const payload = raw?.payload && typeof raw.payload === "object" ? { ...raw.payload } : {}
  const actorId = extractActorId(raw) || extractActorId(payload)
  const actorName = extractActorName(raw) || extractActorName(payload)
  if (actorId && typeof payload.actorId !== "string") payload.actorId = actorId
  if (actorName && typeof payload.actorName !== "string") payload.actorName = actorName

  return {
    id,
    opportunityId:
      (typeof raw?.opportunityId === "string" ? raw.opportunityId : undefined) ||
      (typeof raw?.opportunity?.id === "string" ? raw.opportunity.id : undefined) ||
      (typeof raw?.opportunity?._id === "string" ? raw.opportunity._id : undefined) ||
      opportunityIdFallback ||
      "",
    orgId:
      (typeof raw?.orgId === "string" ? raw.orgId : undefined) ||
      (typeof raw?.org?.id === "string" ? raw.org.id : undefined) ||
      (typeof raw?.org?._id === "string" ? raw.org._id : undefined) ||
      orgIdFallback ||
      "",
    type,
    ...(Object.keys(payload).length ? { payload } : {}),
    ...(actorId ? { actorId } : {}),
    createdAt: typeof raw?.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
  }
}

async function proxyRequestOnce<T = any>(url: string, options: RequestInit): Promise<T> {
  // Node/browser fetch has no native timeout. Without an abort signal a stalled
  // request hangs until the platform kills the function, which is what produced
  // the opaque FUNCTION_INVOCATION_TIMEOUT the board could not explain.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  let res: Response
  try {
    res = await fetch(`${PROXY_BASE_URL}${url}`, {
      credentials: "include",
      ...options,
      headers: { ...options.headers },
      signal: options.signal ?? controller.signal,
    })
  } catch (error: any) {
    if (error?.name === "AbortError") {
      throw new ProxyRequestError("The request timed out. Please try again.", 504, { error: "REQUEST_TIMEOUT" }, true)
    }
    throw new ProxyRequestError(
      "Network unavailable. Check your connection and try again.",
      0,
      { error: "NETWORK_ERROR" },
      true,
    )
  } finally {
    clearTimeout(timer)
  }

  const text = await res.text()
  const data = text ? (() => {
    try {
      return JSON.parse(text)
    } catch {
      return text
    }
  })() : {}

  if (!res.ok) {
    const responseMessage = typeof data === "object" && data ? (data as any).message : undefined
    const responseError = typeof data === "object" && data ? (data as any).error : undefined
    const message = String(responseMessage || responseError || (typeof data === "string" ? data : "Request failed"))
    const detail = responseError && responseMessage && String(responseError) !== String(responseMessage) ? `: ${String(responseError)}` : ""
    const retryable =
      typeof data === "object" && data && typeof (data as any).retryable === "boolean"
        ? (data as any).retryable
        : RETRYABLE_STATUSES.has(res.status)
    throw new ProxyRequestError(`${message}${detail}`, res.status, data, retryable)
  }
  return data as T
}

async function proxyRequest<T = any>(url: string, options: RequestInit = {}): Promise<T> {
  const method = String(options.method || "GET").toUpperCase()
  // Only reads are replayed: a retried mutation could duplicate a lead or a
  // stage move. Caller-supplied signals opt out of retrying entirely so an
  // aborted query is never resurrected.
  const attempts = isIdempotent(method) && !options.signal ? MAX_READ_ATTEMPTS : 1

  let lastError: unknown
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await proxyRequestOnce<T>(url, options)
    } catch (error) {
      lastError = error
      const canRetry =
        attempt < attempts && error instanceof ProxyRequestError && error.retryable && error.status !== 504
      if (!canRetry) break
      // Short linear backoff: enough to clear a cold start or deploy blip
      // without making the user wait noticeably longer for a real failure.
      await delay(400 * attempt)
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Request failed")
}

function actingAs(orgId: string): Record<string, string> {
  return orgId ? { "x-acting-as": `org:${orgId}` } : {}
}

async function tryProxyRequest<T = any>(candidates: Array<{ url: string; options?: RequestInit }>): Promise<T> {
  let lastError: unknown = null
  for (const c of candidates) {
    try {
      return await proxyRequest<T>(c.url, c.options || {})
    } catch (e: any) {
      lastError = e
      if (e instanceof ProxyRequestError) {
        if (e.status === 404 || e.status === 405) continue
      }
      break
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Request failed")
}

type LocalState = {
  pipelines: CrmPipeline[]
  opportunities: CrmOpportunity[]
  activity: CrmActivityEvent[]
  contacts: CrmContact[]
  tags: CrmTag[]
  contactTypes: CrmContactType[]
}

const loadLocal = (orgId: string): LocalState => {
  if (typeof window === "undefined") return { pipelines: [], opportunities: [], activity: [], contacts: [], tags: [], contactTypes: [] }
  const raw = window.localStorage.getItem(lsKey(orgId))
  if (!raw) return { pipelines: [], opportunities: [], activity: [], contacts: [], tags: [], contactTypes: [] }
  try {
    const parsed = JSON.parse(raw)
    return {
      pipelines: Array.isArray(parsed?.pipelines) ? parsed.pipelines : [],
      opportunities: Array.isArray(parsed?.opportunities) ? parsed.opportunities : [],
      activity: Array.isArray(parsed?.activity) ? parsed.activity : [],
      contacts: Array.isArray(parsed?.contacts) ? parsed.contacts : [],
      tags: Array.isArray(parsed?.tags) ? parsed.tags : [],
      contactTypes: Array.isArray(parsed?.contactTypes) ? parsed.contactTypes : [],
    }
  } catch {
    return { pipelines: [], opportunities: [], activity: [], contacts: [], tags: [], contactTypes: [] }
  }
}

const saveLocal = (orgId: string, next: LocalState) => {
  if (typeof window === "undefined") return
  window.localStorage.setItem(lsKey(orgId), JSON.stringify(next))
}

const toIso = (d: Date) => d.toISOString()

const uid = () => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

const isObjectId = (value: string) => /^[0-9a-f]{24}$/i.test(value)

const toKey = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^\w-]/g, "")

const newObjectId = () => {
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) {
    const bytes = new Uint8Array(12)
    crypto.getRandomValues(bytes)
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  }
  // Fallback (non-cryptographic): sufficient for local/dev ids.
  return Array.from({ length: 24 })
    .map(() => Math.floor(Math.random() * 16).toString(16))
    .join("")
}

const canonicalRole = (role: unknown): CrmStakeholderRole => {
  const raw = String(role || "")
    .trim()
    .toLowerCase()
  if (!raw) return "champion"
  if (raw === "champion") return "champion"
  if (raw === "decision_maker" || raw === "decision-maker" || raw === "decision maker" || raw === "decisionmaker") return "decision_maker"
  if (raw === "influencer") return "influencer"
  if (raw === "blocker") return "blocker"
  if (raw === "other") return "other"
  return "other"
}

const normalizePhone = (value?: string) => (value || "").replace(/[^\d+]/g, "")

function extractContactId(value: any): string | undefined {
  const id =
    (typeof value?.id === "string" ? value.id : undefined) ||
    (typeof value?._id === "string" ? value._id : undefined) ||
    (typeof value?.contactId === "string" ? value.contactId : undefined) ||
    (typeof value?.contact?.id === "string" ? value.contact.id : undefined) ||
    (typeof value?.contact?._id === "string" ? value.contact._id : undefined) ||
    (typeof value?.data?.id === "string" ? value.data.id : undefined) ||
    (typeof value?.data?._id === "string" ? value.data._id : undefined)
  return id
}

async function crmFindOrCreateContactId(orgId: string, input: { name: string; email?: string; phone?: string }): Promise<string> {
  const name = String(input.name || "").trim()
  const email = input.email ? String(input.email).trim() : undefined
  const phone = input.phone ? String(input.phone).trim() : undefined

  if (!name && !email && !phone) throw new Error("Missing contact identity (name, email, or phone)")

  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const emailKey = email ? email.toLowerCase() : ""
    const phoneKey = phone ? normalizePhone(phone) : ""

    const existing = state.contacts.find((c) => {
      if (c.orgId !== orgId) return false
      if (emailKey && c.email && c.email.toLowerCase() === emailKey) return true
      if (phoneKey && c.phone && normalizePhone(c.phone) === phoneKey) return true
      if (name && c.name && c.name.trim().toLowerCase() === name.trim().toLowerCase()) return true
      return false
    })
    if (existing?.id && isObjectId(existing.id)) return existing.id

    const contact: CrmContact = {
      id: newObjectId(),
      orgId,
      kind: "external",
      name: name || email || phone || "Unknown",
      email,
      phone,
    }
    saveLocal(orgId, { ...state, contacts: [contact, ...state.contacts] })
    return contact.id
  }

  // Remote: try a few likely endpoints (backend names may vary).
  const payload = { 
    orgId, 
    kind: "external",
    name: name || email || phone || "Unknown", 
    ...(email ? { email } : {}), 
    ...(phone ? { phone } : {}) 
  }
  const endpoints = ["/crm/contacts", "/crm/contacts/find-or-create", "/crm/contacts/upsert"]

  let lastError: unknown
  for (const endpoint of endpoints) {
    try {
      const res = await proxyRequest<any>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
        headers: { 
          "Content-Type": "application/json",
          ...actingAs(orgId)
        },
      })
      const id = extractContactId(res)
      if (!id) throw new Error("CRM contact response missing id")
      if (!isObjectId(id)) throw new Error(`CRM contact id is not a 24-char hex ObjectId: ${id}`)
      return id
    } catch (e: any) {
      lastError = e
      if (e instanceof ProxyRequestError) {
        // Try fallback endpoints only when it looks like "route doesn't exist / method not allowed".
        if (e.status === 404 || e.status === 405) continue
      }
      break
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Failed to create/find CRM contact")
}

async function resolveStakeholders(orgId: string, stakeholders?: CrmConvertInput["stakeholders"]): Promise<CrmStakeholder[] | undefined> {
  if (!stakeholders) return undefined
  if (!Array.isArray(stakeholders) || stakeholders.length === 0) return []

  const resolved: CrmStakeholder[] = []
  for (const s of stakeholders as any[]) {
    if (!s || typeof s !== "object") continue

    if (typeof s.contactId === "string" && s.contactId.trim()) {
      const contactId = s.contactId.trim()
      if (!isObjectId(contactId)) throw new Error(`stakeholders[].contactId must be a 24-char hex ObjectId: ${contactId}`)
      resolved.push({ contactId, role: canonicalRole(s.role), ...(typeof s.isPrimary === "boolean" ? { isPrimary: s.isPrimary } : {}) })
      continue
    }

    const name = typeof s.name === "string" ? s.name.trim() : ""
    const email = typeof s.email === "string" ? s.email.trim() : undefined
    const phone = typeof s.phone === "string" ? s.phone.trim() : undefined
    if (!name && !email && !phone) continue

    const contactId = await crmFindOrCreateContactId(orgId, { name: name || email || phone || "Unknown", email, phone })
    resolved.push({ contactId, role: canonicalRole(s.role), ...(typeof s.isPrimary === "boolean" ? { isPrimary: s.isPrimary } : {}) })
  }

  return resolved
}

export async function crmGetPipelines(orgId: string, options?: { signal?: AbortSignal }): Promise<CrmPipeline[]> {
  if (getCrmMode() === "local") return loadLocal(orgId).pipelines
  const data = await proxyRequest<any>(`/crm/pipelines?orgId=${encodeURIComponent(orgId)}`, {
    headers: { ...actingAs(orgId) },
    ...(options?.signal ? { signal: options.signal } : {}),
  })
  const list = unwrapList(data)
  return list.map((p: any) => normalizePipeline(unwrapSingle(p), orgId)).filter((p: CrmPipeline) => Boolean(p.id))
}

export async function crmInitDefaultPipelines(orgId: string, pipelines: CrmPipeline[]): Promise<CrmPipeline[]> {
  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const next = { ...state, pipelines }
    saveLocal(orgId, next)
    return pipelines
  }
  return proxyRequest<CrmPipeline[]>(`/crm/pipelines`, {
    method: "POST",
    body: JSON.stringify({ orgId }),
    headers: { "Content-Type": "application/json", ...actingAs(orgId) },
  })
}

export async function crmCreatePipeline(
  orgId: string,
  input: Pick<CrmPipeline, "name"> & Partial<Pick<CrmPipeline, "order">>,
): Promise<CrmPipeline> {
  const name = String(input.name || "").trim()
  if (!name) throw new Error("Pipeline name is required")

  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const id = `${orgId}:pipe:${uid()}`
    const createdAt = toIso(new Date())
    const pipeline: CrmPipeline = {
      id,
      orgId,
      name,
      ...(typeof input.order === "number" ? { order: input.order } : {}),
      stages: [],
      createdAt,
    }
    saveLocal(orgId, { ...state, pipelines: [...state.pipelines, pipeline] })
    return pipeline
  }

  const payload = { orgId, name, ...(typeof input.order === "number" ? { order: input.order } : {}) }
  const createdRaw = await tryProxyRequest<any>([
    {
      url: `/crm/pipelines`,
      options: { method: "POST", body: JSON.stringify(payload), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
    {
      url: `/crm/pipelines/custom`,
      options: { method: "POST", body: JSON.stringify(payload), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
    {
      url: `/crm/pipelines/create`,
      options: { method: "POST", body: JSON.stringify(payload), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
  ])
  const created = unwrapSingle(createdRaw)
  const pipeline = normalizePipeline(created, orgId)
  if (!pipeline.id) throw new Error("Pipeline created but backend did not return a pipeline id")
  return pipeline
}

export async function crmUpdatePipeline(
  orgId: string,
  pipelineId: string,
  patch: Partial<Pick<CrmPipeline, "name" | "order">>,
): Promise<CrmPipeline> {
  if (!pipelineId) throw new Error("Missing pipelineId")

  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const pipelines = state.pipelines.map((p) => (p.id === pipelineId ? { ...p, ...patch } : p))
    const updated = pipelines.find((p) => p.id === pipelineId)
    if (!updated) throw new Error("Pipeline not found")
    saveLocal(orgId, { ...state, pipelines })
    return updated
  }

  const updatedRaw = await tryProxyRequest<any>([
    {
      url: `/crm/pipelines/${encodeURIComponent(pipelineId)}`,
      options: { method: "PATCH", body: JSON.stringify(patch), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
    {
      url: `/crm/pipelines/${encodeURIComponent(pipelineId)}/update`,
      options: { method: "PATCH", body: JSON.stringify(patch), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
  ])
  const updated = unwrapSingle(updatedRaw)
  return normalizePipeline(updated, orgId)
}

export async function crmDeletePipeline(orgId: string, pipelineId: string): Promise<void> {
  if (!pipelineId) throw new Error("Missing pipelineId")

  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const pipelines = state.pipelines.filter((p) => p.id !== pipelineId)
    const opportunities = state.opportunities.filter((o) => o.pipelineId !== pipelineId)
    saveLocal(orgId, { ...state, pipelines, opportunities })
    return
  }

  await tryProxyRequest<void>([
    { url: `/crm/pipelines/${encodeURIComponent(pipelineId)}`, options: { method: "DELETE", headers: { ...actingAs(orgId) } } },
    { url: `/crm/pipelines/${encodeURIComponent(pipelineId)}/delete`, options: { method: "POST", headers: { ...actingAs(orgId) } } },
  ])
}

export async function crmCreateStage(
  orgId: string,
  pipelineId: string,
  input: Pick<CrmStage, "name" | "order"> & Partial<Pick<CrmStage, "rule" | "slaPolicy">>,
): Promise<CrmStage> {
  const name = String(input.name || "").trim()
  if (!pipelineId) throw new Error("Missing pipelineId")
  if (!name) throw new Error("Stage name is required")

  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const stage: CrmStage = {
      id: `${pipelineId}:${uid()}`,
      pipelineId,
      name,
      order: input.order,
      ...(typeof input.rule === "string" ? { rule: input.rule } : {}),
      ...(input.slaPolicy ? { slaPolicy: input.slaPolicy } : {}),
    }
    const pipelines = state.pipelines.map((p) => (p.id === pipelineId ? { ...p, stages: [...p.stages, stage] } : p))
    saveLocal(orgId, { ...state, pipelines })
    return stage
  }

  const payload = {
    orgId,
    pipelineId,
    name,
    order: input.order,
    ...(typeof input.rule === "string" ? { rule: input.rule } : {}),
    ...(input.slaPolicy ? { slaPolicy: input.slaPolicy } : {}),
  }
  const createdRaw = await tryProxyRequest<any>([
    {
      url: `/crm/pipelines/${encodeURIComponent(pipelineId)}/stages`,
      options: { method: "POST", body: JSON.stringify(payload), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
    {
      url: `/crm/stages`,
      options: { method: "POST", body: JSON.stringify(payload), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
    {
      url: `/crm/stages/create`,
      options: { method: "POST", body: JSON.stringify(payload), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
  ])
  const created = unwrapSingle(createdRaw)
  const stage = normalizeStage(created, pipelineId)
  if (!stage.id) throw new Error("Stage created but backend did not return a stage id")
  return stage
}

export async function crmDeleteStage(orgId: string, stageId: string, pipelineId: string): Promise<void> {
  if (!stageId) throw new Error("Missing stageId")

  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const pipelines = state.pipelines.map((p) => {
      const nextStages = p.stages.filter((s) => s.id !== stageId)
      return nextStages.length !== p.stages.length ? { ...p, stages: nextStages } : p
    })

    const nextPipelinesById = new Map(pipelines.map((p) => [p.id, p]))
    const opportunities = state.opportunities.map((o) => {
      if (o.stageId !== stageId) return o
      const pipeline = nextPipelinesById.get(o.pipelineId)
      const fallbackStage = pipeline?.stages.slice().sort((a, b) => a.order - b.order)[0]
      return { ...o, stageId: fallbackStage?.id || o.stageId }
    })

    saveLocal(orgId, { ...state, pipelines, opportunities })
    return
  }

  if (!pipelineId) throw new Error("Missing pipelineId")

  await proxyRequest<void>(`/crm/pipelines/${encodeURIComponent(pipelineId)}/stages/${encodeURIComponent(stageId)}`, {
    method: "DELETE",
    headers: { ...actingAs(orgId) },
  })
}

export async function crmUpdateStage(
  orgId: string,
  stageId: string,
  patch: Partial<Pick<CrmStage, "name" | "order" | "rule" | "slaPolicy">>,
  pipelineId: string,
) {
  if (!stageId) throw new Error("Missing stageId")
  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const pipelines = state.pipelines.map((p) => ({
      ...p,
      stages: p.stages.map((s) => (s.id === stageId ? { ...s, ...patch } : s)),
    }))
    saveLocal(orgId, { ...state, pipelines })
    return
  }

  if (!pipelineId) throw new Error("Missing pipelineId")

  const cleanPatch: any = { ...patch }
  for (const key of Object.keys(cleanPatch)) {
    if (cleanPatch[key] === undefined) delete cleanPatch[key]
  }

  const patchKeys = Object.keys(cleanPatch)
  const isOrderOnlyPatch = patchKeys.length === 1 && patchKeys[0] === "order"
  if (isOrderOnlyPatch) {
    const order = cleanPatch.order
    if (typeof order !== "number" || !Number.isFinite(order)) throw new Error("Invalid stage order")
    await proxyRequest<void>(`/crm/pipelines/${encodeURIComponent(pipelineId)}/stages/${encodeURIComponent(stageId)}`, {
      method: "PATCH",
      body: JSON.stringify({ order }),
      headers: { "Content-Type": "application/json", ...actingAs(orgId) },
    })
    return
  }

  await tryProxyRequest<void>([
    {
      url: `/crm/stages/${encodeURIComponent(stageId)}`,
      options: { method: "PATCH", body: JSON.stringify(patch), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
    {
      url: `/crm/stages/${encodeURIComponent(stageId)}/update`,
      options: { method: "POST", body: JSON.stringify(patch), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
    {
      url: `/crm/pipelines/${encodeURIComponent(pipelineId)}/stages/${encodeURIComponent(stageId)}`,
      options: { method: "PATCH", body: JSON.stringify(patch), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
    {
      url: `/crm/pipelines/${encodeURIComponent(pipelineId)}/stages/${encodeURIComponent(stageId)}/update`,
      options: { method: "POST", body: JSON.stringify(patch), headers: { "Content-Type": "application/json", ...actingAs(orgId) } },
    },
  ])
}

/**
 * How many opportunities the board requests in one page. The API defaults to a
 * larger ceiling; asking for the amount the board can actually render keeps the
 * response small and the request comfortably inside its time budget.
 */
export const CRM_OPPORTUNITY_PAGE_SIZE = 400

export async function crmListOpportunities(
  orgId: string,
  pipelineId?: string,
  status?: string,
  options?: { limit?: number; signal?: AbortSignal },
): Promise<CrmOpportunity[]> {
  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    let all = state.opportunities.filter((o) => o.orgId === orgId)
    if (status && status !== "all") {
      all = all.filter((o) => o.status === status)
    }
    return pipelineId ? all.filter((o) => o.pipelineId === pipelineId) : all
  }
  const qs = new URLSearchParams({ orgId })
  if (pipelineId) qs.set("pipelineId", pipelineId)
  if (status) qs.set("status", status)
  qs.set("limit", String(Math.max(1, Math.floor(options?.limit || CRM_OPPORTUNITY_PAGE_SIZE))))
  const raw = await proxyRequest<any>(`/crm/opportunities?${qs.toString()}`, {
    headers: { ...actingAs(orgId) },
    ...(options?.signal ? { signal: options.signal } : {}),
  })
  const list = unwrapList(raw)

  // Keep the board compatible with both the current API response and older
  // deployments that returned `{ data: [...] }` or Mongo-style `_id` fields.
  return list
    .map((item: any) => {
      const opportunity = unwrapSingle(item) || {}
      const id = extractMetaId(opportunity) || ""
      const resolvedOrgId = String(opportunity?.orgId || opportunity?.organizationId || orgId)
      const pipelineId = String(opportunity?.pipelineId || opportunity?.pipeline?._id || opportunity?.pipeline?.id || "")
      const stageId = String(opportunity?.stageId || opportunity?.stage?._id || opportunity?.stage?.id || "")
      return {
        ...opportunity,
        id,
        orgId: resolvedOrgId,
        pipelineId,
        stageId,
      } as CrmOpportunity
    })
    .filter((opportunity) => Boolean(opportunity.id))
}

export async function crmGetOpportunity(orgId: string, id: string): Promise<CrmOpportunity> {
  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const opp = state.opportunities.find((o) => o.id === id && o.orgId === orgId)
    if (!opp) throw new Error("Opportunity not found")
    return opp
  }
  return proxyRequest<CrmOpportunity>(`/crm/opportunities/${encodeURIComponent(id)}`, { headers: { ...actingAs(orgId) } })
}

export async function crmPatchOpportunity(orgId: string, id: string, patch: Partial<CrmOpportunity>): Promise<CrmOpportunity> {
  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const now = toIso(new Date())
    const opportunities = state.opportunities.map((o) => (o.id === id ? { ...o, ...patch, updatedAt: now } : o))
    const updated = opportunities.find((o) => o.id === id)
    if (!updated) throw new Error("Opportunity not found")
    saveLocal(orgId, { ...state, opportunities })
    return updated
  }

  // Backend rejects explicit nulls for certain fields (e.g., probability). Omit instead.
  const cleanPatch: any = { ...patch }
  if ("probability" in cleanPatch && cleanPatch.probability == null) delete cleanPatch.probability
  return proxyRequest<CrmOpportunity>(`/crm/opportunities/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(cleanPatch),
    headers: { "Content-Type": "application/json", ...actingAs(orgId) },
  })
}

export async function crmDeleteOpportunity(
  orgId: string,
  id: string,
): Promise<{ deleted: true; id: string; orgId: string; pipelineId?: string }> {
  if (!id) throw new Error("Missing opportunity id")

  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const opportunity = state.opportunities.find((o) => o.id === id && o.orgId === orgId)
    if (!opportunity) throw new Error("Opportunity not found")

    const opportunities = state.opportunities.filter((o) => !(o.id === id && o.orgId === orgId))
    const activity = state.activity.filter((event) => !(event.opportunityId === id && event.orgId === orgId))
    saveLocal(orgId, { ...state, opportunities, activity })
    return { deleted: true, id, orgId, pipelineId: opportunity.pipelineId }
  }

  return tryProxyRequest<{ deleted: true; id: string; orgId: string; pipelineId?: string }>([
    {
      url: `/crm/opportunities/${encodeURIComponent(id)}?orgId=${encodeURIComponent(orgId)}`,
      options: { method: "DELETE", headers: { ...actingAs(orgId) } },
    },
    {
      url: `/crm/opportunities/${encodeURIComponent(id)}/delete?orgId=${encodeURIComponent(orgId)}`,
      options: { method: "POST", headers: { ...actingAs(orgId) } },
    },
  ])
}

export async function crmPatchContact(orgId: string, id: string, patch: any): Promise<any> {
  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const contact = state.contacts.find((c) => c.id === id && c.orgId === orgId)
    if (!contact) throw new Error("Contact not found")

    const previousName = String(contact.name || "").trim()
    const nextName = patch?.name !== undefined ? String(patch.name || "").trim() : previousName

    const updatedContacts = state.contacts.map((c) =>
      c.id === id && c.orgId === orgId
        ? {
            ...c,
            ...(patch?.name !== undefined ? { name: nextName } : {}),
            ...(patch?.email !== undefined ? { email: patch.email ? String(patch.email).trim().toLowerCase() : "" } : {}),
            ...(patch?.phone !== undefined ? { phone: patch.phone ? String(patch.phone).trim() : "" } : {}),
            ...(patch?.phones !== undefined ? { phones: Array.isArray(patch.phones) ? patch.phones : [] } : {}),
            ...(patch?.companyName !== undefined ? { companyName: patch.companyName ? String(patch.companyName).trim() : "" } : {}),
            ...(patch?.socials !== undefined ? { socials: patch.socials || {} } : {}),
            ...(patch?.customFields !== undefined
              ? {
                  customFields:
                    patch.customFields && typeof patch.customFields === "object" && !Array.isArray(patch.customFields)
                      ? {
                          ...((c as any).customFields && typeof (c as any).customFields === "object" ? (c as any).customFields : {}),
                          ...patch.customFields,
                        }
                      : ((c as any).customFields && typeof (c as any).customFields === "object" ? (c as any).customFields : {}),
                }
              : {}),
          }
        : c,
    )

    const escapedPreviousName = previousName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const updatedOpportunities = nextName && nextName !== previousName
      ? state.opportunities.map((o) => {
          if (o.orgId !== orgId) return o
          const title = String(o.title || "").trim()
          if (!title) return o

          const replacements: Array<[RegExp, string]> = [
            [new RegExp(`^Lead:\\s*${escapedPreviousName}$`, "i"), `Lead: ${nextName}`],
            [new RegExp(`^WhatsApp:\\s*${escapedPreviousName}$`, "i"), `WhatsApp: ${nextName}`],
            [new RegExp(`^${escapedPreviousName}$`, "i"), nextName],
          ]

          const nextTitle = replacements.reduce((current, [pattern, replacement]) => {
            if (pattern.test(current)) return replacement
            return current
          }, title)

          return nextTitle !== title ? { ...o, title: nextTitle } : o
        })
      : state.opportunities

    saveLocal(orgId, { ...state, contacts: updatedContacts, opportunities: updatedOpportunities })
    return { ...contact, ...patch, name: nextName }
  }
  return proxyRequest<any>(`/crm/contacts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
    headers: { "Content-Type": "application/json", ...actingAs(orgId) },
  })
}

export async function crmCloseOpportunity(orgId: string, id: string, outcome: "won" | "lost", reason: string, closeMeta?: { value?: number; currency?: string; closeDate?: string }): Promise<CrmOpportunity> {
  if (getCrmMode() === "local") {
    return crmPatchOpportunity(orgId, id, {
      status: outcome,
      ...(closeMeta?.value ? { value: closeMeta.value } : {}),
      ...(closeMeta?.currency ? { currency: closeMeta.currency } : {}),
      updatedAt: toIso(new Date()),
    })
  }
  return proxyRequest<CrmOpportunity>(`/crm/opportunities/${encodeURIComponent(id)}/close`, {
    method: "POST",
    body: JSON.stringify({ outcome, reason, ...closeMeta }),
    headers: { "Content-Type": "application/json", ...actingAs(orgId) },
  })
}

export async function crmAddNote(orgId: string, opportunityId: string, note: string): Promise<CrmActivityEvent> {
  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const event: CrmActivityEvent = {
      id: uid(),
      opportunityId,
      orgId,
      type: "note",
      payload: { note },
      createdAt: toIso(new Date()),
    }
    const activity = [event, ...state.activity]
    saveLocal(orgId, { ...state, activity })
    return event
  }
  return proxyRequest<CrmActivityEvent>(`/crm/opportunities/${encodeURIComponent(opportunityId)}/note`, {
    method: "POST",
    body: JSON.stringify({ body: note, note }),
    headers: { "Content-Type": "application/json", ...actingAs(orgId) },
  })
}

export async function crmRecordActivity(
  orgId: string,
  opportunityId: string,
  input: {
    type: CrmActivityEvent["type"]
    payload?: Record<string, any>
    createdAt?: string
  },
): Promise<CrmActivityEvent> {
  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const event: CrmActivityEvent = {
      id: uid(),
      opportunityId,
      orgId,
      type: input.type,
      ...(input.payload ? { payload: input.payload } : {}),
      createdAt: input.createdAt || toIso(new Date()),
    }
    saveLocal(orgId, { ...state, activity: [event, ...state.activity] })
    return event
  }
  return proxyRequest<CrmActivityEvent>(`/crm/opportunities/${encodeURIComponent(opportunityId)}/activity`, {
    method: "POST",
    body: JSON.stringify(input),
    headers: { "Content-Type": "application/json", ...actingAs(orgId) },
  })
}

export async function crmGetContactMeta(orgId: string): Promise<CrmContactMeta> {
  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    return { tags: state.tags || [], contactTypes: state.contactTypes || [] }
  }

  const res = await proxyRequest<any>(`/crm/contact-meta?orgId=${encodeURIComponent(orgId)}`, {
    headers: { ...actingAs(orgId) },
  })

  const tagsRaw = Array.isArray(res?.tags) ? res.tags : Array.isArray(res?.data?.tags) ? res.data.tags : []
  const contactTypesRaw = Array.isArray(res?.contactTypes) ? res.contactTypes : Array.isArray(res?.data?.contactTypes) ? res.data.contactTypes : []

  return {
    tags: tagsRaw.map((t: any) => normalizeTag(t, orgId)).filter((t: CrmTag) => !!t.id),
    contactTypes: contactTypesRaw.map((t: any) => normalizeContactType(t, orgId)).filter((t: CrmContactType) => !!t.id),
  }
}

export async function crmCreateTag(orgId: string, input: { name: string; color?: string }): Promise<CrmTag> {
  const name = String(input?.name || "").trim()
  const color = typeof input?.color === "string" ? input.color.trim() : undefined
  if (!name) throw new Error("Tag name is required")

  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const key = toKey(name)
    if (state.tags.some((t) => toKey(String(t?.name || "")) === key)) {
      throw new ProxyRequestError("Tag already exists", 409, { key })
    }
    const now = toIso(new Date())
    const tag: CrmTag = {
      id: newObjectId(),
      _id: newObjectId(),
      orgId,
      name,
      key,
      ...(color ? { color } : {}),
      createdAt: now,
      updatedAt: now,
    }
    saveLocal(orgId, { ...state, tags: [...state.tags, tag] })
    return tag
  }

  const created = await proxyRequest<any>(`/crm/tags`, {
    method: "POST",
    body: JSON.stringify({ orgId, name, ...(color ? { color } : {}) }),
    headers: { "Content-Type": "application/json", ...actingAs(orgId) },
  })
  return normalizeTag(created, orgId)
}

export async function crmDeleteTag(orgId: string, tagId: string): Promise<void> {
  if (!tagId) throw new Error("Missing tagId")

  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const tags = (state.tags || []).filter((t) => t.id !== tagId)
    saveLocal(orgId, { ...state, tags })
    return
  }

  await tryProxyRequest<void>([
    { url: `/crm/tags/${encodeURIComponent(tagId)}`, options: { method: "DELETE", headers: { ...actingAs(orgId) } } },
    { url: `/crm/tags/${encodeURIComponent(tagId)}/delete`, options: { method: "POST", headers: { ...actingAs(orgId) } } },
  ])
}

export async function crmCreateContactType(orgId: string, input: { name: string; description?: string }): Promise<CrmContactType> {
  const name = String(input?.name || "").trim()
  const description = typeof input?.description === "string" ? input.description.trim() : undefined
  if (!name) throw new Error("Contact type name is required")

  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const key = toKey(name)
    if (state.contactTypes.some((t) => toKey(String(t?.name || "")) === key)) {
      throw new ProxyRequestError("Contact type already exists", 409, { key })
    }
    const now = toIso(new Date())
    const contactType: CrmContactType = {
      id: newObjectId(),
      _id: newObjectId(),
      orgId,
      name,
      key,
      ...(description ? { description } : {}),
      createdAt: now,
      updatedAt: now,
    }
    saveLocal(orgId, { ...state, contactTypes: [...state.contactTypes, contactType] })
    return contactType
  }

  const created = await proxyRequest<any>(`/crm/contact-types`, {
    method: "POST",
    body: JSON.stringify({ orgId, name, ...(description ? { description } : {}) }),
    headers: { "Content-Type": "application/json", ...actingAs(orgId) },
  })
  return normalizeContactType(created, orgId)
}

export async function crmGetActivity(orgId: string, opportunityId: string): Promise<CrmActivityEvent[]> {
  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    return state.activity.filter((e) => e.opportunityId === opportunityId && e.orgId === orgId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  }
  const res = await proxyRequest<any>(`/crm/opportunities/${encodeURIComponent(opportunityId)}/activity`, { headers: { ...actingAs(orgId) } })
  return unwrapList(res)
    .map((raw) => normalizeActivityEvent(raw, orgId, opportunityId))
    .filter((e): e is CrmActivityEvent => !!e)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

export async function crmConvert(orgId: string, input: CrmConvertInput): Promise<CrmOpportunity> {
  const stakeholders = await resolveStakeholders(orgId, input.stakeholders)
  if (getCrmMode() === "local") {
    const state = loadLocal(orgId)
    const now = new Date()
    const pipelineById = input.pipelineId ? state.pipelines.find((p) => p.orgId === orgId && p.id === input.pipelineId) : undefined
    const pipelinesForOrg = state.pipelines
      .filter((p) => p.orgId === orgId)
      .slice()
      .sort(
        (a, b) =>
          (a.order ?? 9_999) - (b.order ?? 9_999) ||
          String(a.createdAt || "").localeCompare(String(b.createdAt || "")) ||
          String(a.name || "").localeCompare(String(b.name || "")),
      )
    const defaultPipeline = pipelineById || pipelinesForOrg[0]
    if (!defaultPipeline) throw new Error("Pipelines not initialized for this organization")
    const newInboundStage = defaultPipeline.stages.find((s) => s.name.toLowerCase() === "new inbound") || defaultPipeline.stages.sort((a, b) => a.order - b.order)[0]
    const id = uid()
    const dueAt = input.nextStep?.dueAt || toIso(new Date(now.getTime() + 24 * 60 * 60_000))
    const opp: CrmOpportunity = {
      id,
      orgId,
      pipelineId: defaultPipeline.id,
      stageId: newInboundStage?.id || `${defaultPipeline.id}:1`,
      title: input.title || "New opportunity",
      status: "open",
      ownerUserId: input.ownerUserId,
      ...(stakeholders && stakeholders.length ? { stakeholders } : {}),
      nextStep: {
        type: input.nextStep?.type || "next_step",
        summary: input.nextStep?.summary || "Follow up",
        owedBy: input.nextStep?.owedBy || "us",
        assigneeUserId: input.nextStep?.assigneeUserId || input.ownerUserId,
        dueAt,
        status: "pending",
      },
      lastActivityAt: toIso(now),
      createdAt: toIso(now),
      updatedAt: toIso(now),
    }
    const opportunities = [opp, ...state.opportunities]
    const activityEvent: CrmActivityEvent | null = input.conversationLink
      ? {
          id: uid(),
          opportunityId: opp.id,
          orgId,
          type: input.conversationLink.channel === "appointment" ? "appointment" : "message",
          payload: {
            channel: input.conversationLink.channel,
            externalThreadId: input.conversationLink.externalThreadId,
            metadata: input.conversationLink.metadata || {},
          },
          createdAt: toIso(now),
        }
      : null
    const activity = activityEvent ? [activityEvent, ...state.activity] : state.activity
    saveLocal(orgId, { ...state, opportunities, activity })
    return opp
  }
  const payload = {
    orgId,
    ...(input.pipelineId ? { pipelineId: input.pipelineId } : {}),
    ...(input.ownerUserId ? { ownerUserId: input.ownerUserId } : {}),
    ...(input.title ? { title: input.title } : {}),
    ...(input.nextStep ? { nextStep: input.nextStep } : {}),
    ...(typeof stakeholders !== "undefined" ? { stakeholders } : {}),
    ...(input.conversationLink ? { conversationLink: input.conversationLink } : {}),
  }
  return proxyRequest<CrmOpportunity>(`/crm/convert`, {
    method: "POST",
    body: JSON.stringify(payload),
    headers: { "Content-Type": "application/json", ...actingAs(orgId) },
  })
}

export async function crmGetForms(orgId: string): Promise<CrmForm[]> {
  if (getCrmMode() === "local") return []
  try {
    const res = await proxyRequest<any>(`/crm-forms/org/${encodeURIComponent(orgId)}`, {
      headers: { ...actingAs(orgId) },
    })
    return Array.isArray(res) ? res : []
  } catch (e) {
    if (e instanceof ProxyRequestError && e.status === 404) return []
    throw e
  }
}

export async function crmSaveForm(orgId: string, form: Partial<CrmForm>): Promise<CrmForm> {
  if (getCrmMode() === "local") throw new Error("Local mode not supported for forms")
  return proxyRequest<CrmForm>(`/crm-forms`, {
    method: "POST",
    body: JSON.stringify({ ...form, orgId }),
    headers: { "Content-Type": "application/json", ...actingAs(orgId) },
  })
}

export async function crmDeleteForm(orgId: string, formId: string): Promise<{ success: boolean }> {
  if (getCrmMode() === "local") throw new Error("Local mode not supported for forms")
  return proxyRequest<{ success: boolean }>(`/crm-forms/${encodeURIComponent(formId)}/org/${encodeURIComponent(orgId)}`, {
    method: "DELETE",
    headers: { ...actingAs(orgId) },
  })
}

export async function crmGetPublicForm(slug: string, country = ""): Promise<CrmForm> {
  return proxyRequest<CrmForm>(`/crm-forms/public/${encodeURIComponent(slug)}?country=${encodeURIComponent(country)}`)
}

export async function crmSubmitForm(
  slug: string,
  data: Record<string, any>,
  opportunityId?: string,
): Promise<{
  success: boolean;
  message: string;
  orgId?: string;
  opportunityId?: string;
  contactId?: string;
}> {
  return proxyRequest<{
    success: boolean;
    message: string;
    orgId?: string;
    opportunityId?: string;
    contactId?: string;
  }>(`/crm-forms/submit`, {
    method: "POST",
    body: JSON.stringify({ slug, data, opportunityId }),
    headers: { "Content-Type": "application/json" },
  })
}

export async function crmMigrateContacts(orgId: string): Promise<{ migratedCrm: number; migratedLegacy: number }> {
  if (getCrmMode() === "local") return { migratedCrm: 0, migratedLegacy: 0 }
  const raw = await proxyRequest<any>(
    `/crm/migrate-contacts?orgId=${encodeURIComponent(orgId)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", ...actingAs(orgId) },
    }
  )
  return {
    migratedCrm: raw?.crmOpportunitiesCreatedOrVerified || raw?.migratedCrm || 0,
    migratedLegacy: raw?.legacyOpportunitiesCreatedOrVerified || raw?.migratedLegacy || 0,
  }
}
