import { useEffect } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import type { CrmContactMeta, CrmContactType, CrmConvertInput, CrmForm, CrmOpportunity, CrmPipeline, CrmStage, CrmTag } from "@/types/crm"
import { readCrmSnapshot, writeCrmSnapshot } from "@/crm/crm-cache"
import {
  crmAddNote,
  crmCloseOpportunity,
  crmConvert,
  crmCreateContactType,
  crmCreatePipeline,
  crmCreateStage,
  crmDeleteOpportunity,
  crmCreateTag,
  crmDeleteTag,
  crmDeletePipeline,
  crmDeleteStage,
  crmGetContactMeta,
  crmGetActivity,
  crmGetOpportunity,
  crmGetPipelines,
  crmListOpportunities,
  crmRecordActivity,
  crmPatchOpportunity,
  crmPatchContact,
  crmUpdatePipeline,
  crmUpdateStage,
  crmGetForms,
  crmSaveForm,
  crmDeleteForm,
} from "@/crm/crm-api"

/**
 * Shared read policy for the pipeline board.
 *
 * The board is a dashboard, not a ledger: showing the previous response
 * immediately and correcting it a moment later is strictly better UX than an
 * empty screen. `staleTime` keeps navigation within a session instant, while
 * refetch-on-mount/reconnect guarantees the data is refreshed in the background.
 */
const BOARD_STALE_TIME_MS = 30_000

/** Keep unused board data for a while so tab switches stay instant. */
const BOARD_GC_TIME_MS = 30 * 60 * 1000

/**
 * Reads are retried once. A second failure is surfaced so the UI can show a
 * non-blocking banner instead of spinning indefinitely; the transport layer
 * already retries transient gateway faults underneath this.
 */
const BOARD_RETRY = 1

const boardReadOptions = {
  staleTime: BOARD_STALE_TIME_MS,
  gcTime: BOARD_GC_TIME_MS,
  retry: BOARD_RETRY,
  retryDelay: (attempt: number) => Math.min(1000 * 2 ** attempt, 4000),
  // Always revalidate in the background, never block on it.
  refetchOnMount: "always" as const,
  refetchOnReconnect: "always" as const,
  refetchOnWindowFocus: false,
}

export function useCrmPipelines(orgId?: string) {
  const snapshot = orgId ? readCrmSnapshot<CrmPipeline[]>(["pipelines", orgId]) : null

  const query = useQuery({
    queryKey: ["crm", "pipelines", orgId],
    queryFn: ({ signal }) => crmGetPipelines(String(orgId), { signal }),
    enabled: !!orgId,
    ...boardReadOptions,
    // Seed from the last good response so a hard reload paints immediately.
    // `initialDataUpdatedAt` is what makes React Query treat the seed as stale
    // and kick off a background refetch rather than trusting it as fresh.
    ...(snapshot ? { initialData: snapshot.data, initialDataUpdatedAt: snapshot.updatedAt } : {}),
  })

  useEffect(() => {
    if (!orgId || !query.isSuccess || query.isPlaceholderData) return
    if (!Array.isArray(query.data)) return
    writeCrmSnapshot(["pipelines", orgId], query.data)
  }, [orgId, query.data, query.isSuccess, query.isPlaceholderData])

  return query
}

export function useCrmContactMeta(orgId?: string) {
  return useQuery<CrmContactMeta>({
    queryKey: ["crm", "contact-meta", orgId],
    queryFn: () => crmGetContactMeta(String(orgId)),
    enabled: !!orgId,
  })
}

export function useCrmCreateTag(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { name: string; color?: string }) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmCreateTag(orgId, input)
    },
    onSuccess: (_created: CrmTag) => {
      if (!orgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "contact-meta", orgId] })
    },
  })
}

export function useCrmDeleteTag(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ tagId }: { tagId: string }) => {
      if (!orgId) throw new Error("Missing orgId")
      await crmDeleteTag(orgId, tagId)
      return { orgId, tagId }
    },
    onSuccess: () => {
      if (!orgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "contact-meta", orgId] })
    },
  })
}

export function useCrmCreateContactType(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { name: string; description?: string }) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmCreateContactType(orgId, input)
    },
    onSuccess: (_created: CrmContactType) => {
      if (!orgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "contact-meta", orgId] })
    },
  })
}

export function useCrmOpportunities(
  orgId?: string,
  pipelineId?: string,
  status?: string,
  options?: { enabled?: boolean },
) {
  const enabled = !!orgId && options?.enabled !== false
  const snapshot = enabled ? readCrmSnapshot<CrmOpportunity[]>(["opportunities", orgId, pipelineId, status]) : null

  const query = useQuery({
    queryKey: ["crm", "opportunities", orgId, pipelineId, status],
    queryFn: ({ signal }) => crmListOpportunities(String(orgId), pipelineId, status, { signal }),
    // Callers can defer non-critical lists (e.g. the archive drawer) so the
    // board does not issue several large reads on first paint.
    enabled,
    ...boardReadOptions,
    // Switching pipelines keeps the previous board on screen (dimmed by the
    // caller) instead of flashing an empty column set while the new one loads.
    placeholderData: keepPreviousData,
    ...(snapshot ? { initialData: snapshot.data, initialDataUpdatedAt: snapshot.updatedAt } : {}),
  })

  useEffect(() => {
    if (!enabled || !query.isSuccess || query.isPlaceholderData) return
    if (!Array.isArray(query.data)) return
    writeCrmSnapshot(["opportunities", orgId, pipelineId, status], query.data)
  }, [enabled, orgId, pipelineId, status, query.data, query.isSuccess, query.isPlaceholderData])

  return query
}

export function useCrmOpportunity(orgId?: string, id?: string) {
  return useQuery({
    queryKey: ["crm", "opportunity", orgId, id],
    queryFn: () => crmGetOpportunity(String(orgId), String(id)),
    enabled: !!orgId && !!id,
  })
}

export function useCrmActivity(orgId?: string, opportunityId?: string) {
  return useQuery({
    queryKey: ["crm", "activity", orgId, opportunityId],
    queryFn: () => crmGetActivity(String(orgId), String(opportunityId)),
    enabled: !!orgId && !!opportunityId,
  })
}

export function useCrmConvert(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Omit<CrmConvertInput, "orgId"> & { orgId?: string }) => {
      const resolvedOrgId = input.orgId || orgId
      if (!resolvedOrgId) throw new Error("Missing orgId")
      return crmConvert(resolvedOrgId, { ...input, orgId: resolvedOrgId })
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["crm", "opportunities", created.orgId] })
      queryClient.invalidateQueries({ queryKey: ["crm", "opportunities", created.orgId, created.pipelineId] })
    },
  })
}

/**
 * Applies a change to every cached opportunity list for an organization and
 * returns the previous entries so the caller can roll back.
 *
 * Stage moves are the most frequent interaction on the board. Waiting for a
 * round trip before the card moves makes dragging feel broken, so mutations
 * write through to the cache first and reconcile with the server afterwards.
 */
function patchCachedOpportunityLists(
  queryClient: QueryClient,
  orgId: string,
  apply: (list: CrmOpportunity[]) => CrmOpportunity[],
) {
  const snapshots = queryClient.getQueriesData<CrmOpportunity[]>({ queryKey: ["crm", "opportunities", orgId] })
  for (const [key, list] of snapshots) {
    if (!Array.isArray(list)) continue
    queryClient.setQueryData<CrmOpportunity[]>(key, apply(list))
  }
  return snapshots
}

function restoreCachedOpportunityLists(
  queryClient: QueryClient,
  snapshots?: Array<[readonly unknown[], CrmOpportunity[] | undefined]>,
) {
  if (!snapshots) return
  for (const [key, list] of snapshots) {
    queryClient.setQueryData(key, list)
  }
}

export function useCrmPatchOpportunity(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<CrmOpportunity> }) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmPatchOpportunity(orgId, id, patch)
    },
    onMutate: async ({ id, patch }) => {
      if (!orgId) return undefined

      // Stop in-flight refetches from overwriting the optimistic state.
      await queryClient.cancelQueries({ queryKey: ["crm", "opportunities", orgId] })

      const snapshots = patchCachedOpportunityLists(queryClient, orgId, (list) =>
        list.map((opportunity) =>
          String(opportunity?.id) === String(id) ? { ...opportunity, ...patch } : opportunity,
        ),
      )
      return { snapshots }
    },
    onError: (_error, _variables, context) => {
      restoreCachedOpportunityLists(queryClient, context?.snapshots)
    },
    onSuccess: (updated, variables) => {
      const resolvedOrgId = (typeof (updated as any)?.orgId === "string" && (updated as any).orgId) || orgId
      if (!resolvedOrgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "opportunity", resolvedOrgId, variables.id] })
    },
    onSettled: () => {
      if (!orgId) return
      // Reconcile against the server once the write has landed. Any optimistic
      // value that the backend adjusted (SLA timers, derived labels) is corrected here.
      queryClient.invalidateQueries({ queryKey: ["crm", "opportunities", orgId] })
    },
  })
}

export function useCrmPatchContact(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: any }) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmPatchContact(orgId, id, patch)
    },
    onSuccess: (updated, variables) => {
      const resolvedOrgId = (typeof (updated as any)?.orgId === "string" && (updated as any).orgId) || orgId
      if (resolvedOrgId) {
        queryClient.invalidateQueries({ queryKey: ["crm", "opportunities", resolvedOrgId] })
        queryClient.invalidateQueries({ queryKey: ["crm", "opportunity", resolvedOrgId] })
        queryClient.invalidateQueries({ queryKey: ["crm", "activity", resolvedOrgId] })
        queryClient.invalidateQueries({ queryKey: ["whatsapp-conversations", resolvedOrgId] })
      }
    },
  })
}

export function useCrmCloseOpportunity(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, outcome, reason, value, currency }: { id: string; outcome: "won" | "lost"; reason: string; value?: number; currency?: string }) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmCloseOpportunity(orgId, id, outcome, reason, { value, currency, closeDate: new Date().toISOString() })
    },
    onMutate: async ({ id, outcome }) => {
      if (!orgId) return undefined
      await queryClient.cancelQueries({ queryKey: ["crm", "opportunities", orgId] })

      // Closing removes the lead from the open board immediately; the archive
      // list is refetched on settle rather than guessed at here.
      const snapshots = patchCachedOpportunityLists(queryClient, orgId, (list) =>
        list.map((opportunity) =>
          String(opportunity?.id) === String(id)
            ? ({ ...opportunity, status: outcome } as CrmOpportunity)
            : opportunity,
        ),
      )
      return { snapshots }
    },
    onError: (_error, _variables, context) => {
      restoreCachedOpportunityLists(queryClient, context?.snapshots)
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["crm", "opportunity", updated.orgId, updated.id] })
    },
    onSettled: (updated) => {
      const resolvedOrgId = (updated as any)?.orgId || orgId
      if (!resolvedOrgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "opportunities", resolvedOrgId] })
    },
  })
}

export function useCrmDeleteOpportunity(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id }: { id: string }) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmDeleteOpportunity(orgId, id)
    },
    onMutate: async ({ id }) => {
      if (!orgId) return undefined
      await queryClient.cancelQueries({ queryKey: ["crm", "opportunities", orgId] })

      const snapshots = patchCachedOpportunityLists(queryClient, orgId, (list) =>
        list.filter((opportunity) => String(opportunity?.id) !== String(id)),
      )
      return { snapshots }
    },
    onError: (_error, _variables, context) => {
      restoreCachedOpportunityLists(queryClient, context?.snapshots)
    },
    onSuccess: (deleted) => {
      const resolvedOrgId = deleted?.orgId || orgId
      if (!resolvedOrgId) return

      queryClient.invalidateQueries({ queryKey: ["crm", "opportunity", resolvedOrgId, deleted.id] })
      queryClient.invalidateQueries({ queryKey: ["crm", "activity", resolvedOrgId, deleted.id] })
    },
    onSettled: (deleted) => {
      const resolvedOrgId = (deleted as any)?.orgId || orgId
      if (!resolvedOrgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "opportunities", resolvedOrgId] })
    },
  })
}

export function useCrmAddNote(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ opportunityId, note }: { opportunityId: string; note: string }) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmAddNote(orgId, opportunityId, note)
    },
    onSuccess: (event, variables) => {
      const resolvedOrgId = (event as any)?.orgId || orgId
      const resolvedOppId = (event as any)?.opportunityId || variables.opportunityId
      if (resolvedOrgId) {
        queryClient.invalidateQueries({ queryKey: ["crm", "activity", resolvedOrgId, resolvedOppId] })
      }
    },
  })
}

export function useCrmRecordActivity(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      opportunityId,
      type,
      payload,
      createdAt,
    }: {
      opportunityId: string
      type: import("@/types/crm").CrmActivityEvent["type"]
      payload?: Record<string, any>
      createdAt?: string
    }) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmRecordActivity(orgId, opportunityId, { type, payload, createdAt })
    },
    onSuccess: (event) => {
      queryClient.invalidateQueries({ queryKey: ["crm", "activity", event.orgId, event.opportunityId] })
      queryClient.invalidateQueries({ queryKey: ["crm", "opportunity", event.orgId, event.opportunityId] })
    },
  })
}

export function useCrmCreatePipeline(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Pick<CrmPipeline, "name"> & Partial<Pick<CrmPipeline, "order">>) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmCreatePipeline(orgId, input)
    },
    onSuccess: (created) => {
      // Some backends return the created pipeline; others return the full pipelines list.
      // Always invalidate so Organization Settings → Pipeline refetches and the dropdown updates.
      const anyCreated: any = created as any
      const resolvedOrgId = (typeof anyCreated?.orgId === "string" && anyCreated.orgId) || orgId
      if (!resolvedOrgId) return

      if (Array.isArray(anyCreated)) {
        queryClient.setQueryData(["crm", "pipelines", resolvedOrgId], anyCreated)
      } else if (typeof anyCreated?.id === "string" && anyCreated.id) {
        queryClient.setQueryData(["crm", "pipelines", resolvedOrgId], (prev: any) => {
          const list = Array.isArray(prev) ? prev : []
          if (list.some((p: any) => p?.id === anyCreated.id)) return list
          return [...list, anyCreated]
        })
      }

      queryClient.invalidateQueries({ queryKey: ["crm", "pipelines", resolvedOrgId] })
    },
  })
}

export function useCrmUpdatePipeline(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ pipelineId, patch }: { pipelineId: string; patch: Partial<Pick<CrmPipeline, "name" | "order">> }) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmUpdatePipeline(orgId, pipelineId, patch)
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["crm", "pipelines", updated.orgId] })
    },
  })
}

export function useCrmDeletePipeline(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ pipelineId }: { pipelineId: string }) => {
      if (!orgId) throw new Error("Missing orgId")
      await crmDeletePipeline(orgId, pipelineId)
      return { orgId, pipelineId }
    },
    onSuccess: () => {
      if (!orgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "pipelines", orgId] })
      queryClient.invalidateQueries({ queryKey: ["crm", "opportunities", orgId] })
    },
  })
}

export function useCrmCreateStage(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ pipelineId, input }: { pipelineId: string; input: Pick<CrmStage, "name" | "order"> & Partial<Pick<CrmStage, "rule" | "slaPolicy">> }) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmCreateStage(orgId, pipelineId, input)
    },
    onSuccess: (_created, vars) => {
      if (!orgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "pipelines", orgId] })
      queryClient.invalidateQueries({ queryKey: ["crm", "opportunities", orgId, vars.pipelineId] })
    },
  })
}

export function useCrmDeleteStage(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ stageId, pipelineId }: { stageId: string; pipelineId: string }) => {
      if (!orgId) throw new Error("Missing orgId")
      await crmDeleteStage(orgId, stageId, pipelineId)
      return { orgId, stageId }
    },
    onSuccess: () => {
      if (!orgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "pipelines", orgId] })
      queryClient.invalidateQueries({ queryKey: ["crm", "opportunities", orgId] })
    },
  })
}

export function useCrmUpdateStage(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ stageId, pipelineId, patch }: { stageId: string; pipelineId: string; patch: Partial<Pick<CrmStage, "name" | "order" | "rule" | "slaPolicy">> }) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmUpdateStage(orgId, stageId, patch, pipelineId)
    },
    onSuccess: () => {
      if (!orgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "pipelines", orgId] })
    },
  })
}

export function useCrmForms(orgId?: string) {
  return useQuery({
    queryKey: ["crm", "forms", orgId],
    queryFn: () => crmGetForms(String(orgId)),
    enabled: !!orgId,
  })
}

export function useCrmDeleteForm(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (formId: string) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmDeleteForm(orgId, formId)
    },
    onSuccess: () => {
      if (!orgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "forms", orgId] })
    },
  })
}

export function useCrmSaveForm(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (form: Partial<CrmForm>) => {
      if (!orgId) throw new Error("Missing orgId")
      return crmSaveForm(orgId, form)
    },
    onSuccess: () => {
      if (!orgId) return
      queryClient.invalidateQueries({ queryKey: ["crm", "forms", orgId] })
    },
  })
}
