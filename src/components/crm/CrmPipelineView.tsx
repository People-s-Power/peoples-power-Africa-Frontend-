import React, { useEffect, useMemo, useState, Fragment } from "react"
import { useRouter } from "next/router"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  DropdownMenuPortal,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { motion, AnimatePresence } from "framer-motion"
import { toast } from "sonner"
import {
  ChevronRight,
  MoreHorizontal,
  Clock,
  DollarSign,
  Users,
  TrendingUp,
  AlertCircle,
  Plus,
  RefreshCw
} from "lucide-react"
import type { CrmOpportunity, CrmPipeline, CrmStage } from "@/types/crm"
import { useCrmCloseOpportunity, useCrmDeleteOpportunity, useCrmOpportunities, useCrmPatchOpportunity, useCrmPipelines } from "@/hooks/use-crm"
import { BackgroundSyncIndicator, BoardNotice, PipelineBoardSkeleton } from "@/components/crm/CrmBoardStates"
import { ConvertOpportunityModal } from "@/components/crm/ConvertOpportunityModal"
import { getLeadSourceLabel } from "@/crm/lead-source"
import { cn } from "@/lib/utils"
import { CalendlyScheduler } from "@/components/crm/CalendlyScheduler"
import { RCCallButton } from "@/components/crm/RingCentralWidget"

type ViewMode = "board" | "triage" | "archived"

function getStageLabel(stage: CrmStage) {
  const name = stage.name || "Status"
  return name
}

/**
 * Gateway/platform timeouts surface as opaque infrastructure strings
 * (e.g. "FUNCTION_INVOCATION_TIMEOUT cpt1::9z8f9-..."). Those are useful in logs
 * but meaningless to an operator, so translate them into an actionable message
 * while keeping the raw reference id available for support.
 */
function describeLoadError(error: unknown): { message: string; reference?: string; retryable: boolean } {
  const raw = String((error as any)?.message || "").trim()
  const status = Number((error as any)?.status || (error as any)?.response?.status || 0)

  const isTimeout =
    /FUNCTION_INVOCATION_TIMEOUT|ETIMEDOUT|ECONNABORTED|GATEWAY_TIMEOUT|timeout/i.test(raw) ||
    status === 504 ||
    status === 408

  if (isTimeout) {
    // Pull the deployment/request id out so support can trace the exact invocation.
    const reference = raw.match(/[a-z0-9]+::[a-z0-9-]+/i)?.[0]
    return {
      message:
        "This board took too long to load. Your data is safe — this usually clears on retry. If it keeps happening, contact support with the reference below.",
      reference,
      retryable: true,
    }
  }

  if (status === 401 || status === 403) {
    return { message: "You do not have access to this pipeline. Try switching organization or signing in again.", retryable: false }
  }

  return { message: raw || "Please try again.", retryable: true }
}

/**
 * Entrance animation budget.
 *
 * Every card used to be staggered by 100ms per index, so a five-stage board with
 * a populated column was still animating more than a second after its data had
 * arrived — the paint read as slower than the network it was waiting on. The
 * stagger is kept for texture but capped, so total entrance time stays flat
 * however large the board gets.
 */
const ENTRANCE_STEP_S = 0.03
const ENTRANCE_MAX_STEPS = 4

const entranceTransition = (index: number) => ({
  duration: 0.18,
  delay: Math.min(index, ENTRANCE_MAX_STEPS) * ENTRANCE_STEP_S,
})

/**
 * Compact "how long since anything happened" label for a lead card.
 *
 * Deliberately coarse: on a board the useful question is whether a lead has gone
 * quiet, not the exact minute. Returns null when there is no timestamp so the
 * card renders nothing rather than a misleading "just now".
 */
function relativeActivity(opportunity: CrmOpportunity): string | null {
  const stamp = opportunity.lastActivityAt || opportunity.updatedAt || opportunity.createdAt
  if (!stamp) return null

  const at = new Date(stamp).getTime()
  if (!Number.isFinite(at)) return null

  const minutes = Math.floor((Date.now() - at) / 60000)
  if (minutes < 1) return "Just now"
  if (minutes < 60) return `${minutes}m ago`

  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`

  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  if (days < 365) return `${Math.floor(days / 7)}w ago`
  return `${Math.floor(days / 365)}y ago`
}

function nextStepBadge(opportunity: CrmOpportunity) {
  if (!opportunity.nextStep) return { 
    label: "Needs Action", 
    color: "bg-rose-500", 
    text: "text-white",
    icon: AlertCircle,
    pulse: true 
  }
  const due = new Date(opportunity.nextStep.dueAt)
  const ms = due.getTime() - Date.now()
  if (!Number.isFinite(ms)) return { label: "Pending", color: "bg-slate-100", text: "text-slate-600", icon: Clock }
  
  if (ms < 0) return { 
    label: "Overdue", 
    color: "bg-rose-500", 
    text: "text-white", 
    icon: AlertCircle,
    pulse: true
  }
  
  const hours = Math.round(ms / 3600_000)
  if (hours <= 2) return { label: "Critical", color: "bg-amber-500", text: "text-white", icon: Clock, pulse: true }
  if (hours <= 24) return { label: "Due Soon", color: "bg-emerald-500", text: "text-white", icon: Clock }
  
  return { label: `In ${Math.ceil(hours/24)}d`, color: "bg-slate-100", text: "text-slate-500", icon: Clock }
}

function leadSourceLabel(opportunity: CrmOpportunity) {
  return getLeadSourceLabel(opportunity)
}

function isProbablySystemId(value: string) {
  const v = String(value || "").trim()
  if (!v) return false
  if (/^[0-9a-f]{24}$/i.test(v)) return true
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)) return true
  return false
}

function pickLeadIdentity(opportunity: CrmOpportunity) {
  const anyOpp: any = opportunity as any
  const first = (values: Array<unknown>) => values.map((v) => (typeof v === "string" ? v.trim() : "")).find(Boolean) || ""

  const name = first([
    anyOpp?.contact?.name,
    anyOpp?.primaryContact?.name,
    anyOpp?.lead?.name,
    anyOpp?.customer?.name,
    anyOpp?.leadName,
    anyOpp?.customerName,
    anyOpp?.contactName,
    anyOpp?.name,
  ])
  const email = first([anyOpp?.contact?.email, anyOpp?.email, anyOpp?.emailAddress, anyOpp?.customerEmail, anyOpp?.leadEmail])
  const phone = first([anyOpp?.contact?.phone, anyOpp?.phone, anyOpp?.phoneNumber, anyOpp?.customerPhone, anyOpp?.leadPhone])

  return name || email || phone || (!isProbablySystemId(opportunity.title) ? opportunity.title : `Lead ${opportunity.id.slice(-6)}`)
}

interface CrmPipelineViewProps {
  orgId: string
  ownerUserId?: string
}

export function CrmPipelineView({ orgId, ownerUserId }: CrmPipelineViewProps) {
  const router = useRouter()
  const [viewMode, setViewMode] = useState<ViewMode>("board")
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>("")
  const [selectedOpp, setSelectedOpp] = useState<CrmOpportunity | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [convertOpen, setConvertOpen] = useState(false)

  // Focused Action Dialogs
  const [activeDialog, setActiveDialog] = useState<"set_next" | "configure" | "close" | "relocate" | "delete" | null>(null)
  const [pendingStageId, setPendingStageId] = useState<string | null>(null)

  // Drag state. Tracked so the card being moved can recede and the column under
  // the pointer can light up — without either, a drag gives no feedback at all
  // until it is released.
  const [draggingOppId, setDraggingOppId] = useState<string | null>(null)
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null)

  // Dialog Form States
  const [nextStepSummary, setNextStepSummary] = useState("")
  const [nextStepDueAt, setNextStepDueAt] = useState("")
  const [dealValue, setDealValue] = useState("")
  const [dealCurrency, setDealCurrency] = useState("")
  const [dealProbability, setDealProbability] = useState("")
  const [closeOutcome, setCloseOutcome] = useState<"won" | "lost" | "">("")
  const [closeReason, setCloseReason] = useState("")
  const createLeadIntent = Array.isArray(router.query.createLead) ? router.query.createLead[0] : router.query.createLead

  const pipelinesQuery = useCrmPipelines(orgId)

  const pipelines = useMemo<CrmPipeline[]>(() => (Array.isArray(pipelinesQuery.data) ? pipelinesQuery.data : []), [pipelinesQuery.data])
  const selectedPipeline = useMemo(() => pipelines.find((p) => p.id === selectedPipelineId) || pipelines[0], [pipelines, selectedPipelineId])
  const stages = useMemo(() => (selectedPipeline?.stages || []).slice().sort((a, b) => a.order - b.order), [selectedPipeline?.stages])

  useEffect(() => {
    if (!selectedPipelineId && pipelines.length) setSelectedPipelineId(pipelines[0].id)
  }, [pipelines, selectedPipelineId])

  useEffect(() => {
    if (!orgId) return
    if (!createLeadIntent) return
    const intent = String(createLeadIntent).toLowerCase()
    if (intent !== "1" && intent !== "true" && intent !== "yes") return
    setConvertOpen(true)
    const nextQuery = { ...router.query }
    delete (nextQuery as any).createLead
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true })
  }, [createLeadIntent, orgId, router])

  const oppsQuery = useCrmOpportunities(orgId, selectedPipeline?.id, "open")
  // Won/lost history spans every pipeline and grows without bound, so only fetch
  // it when the Archive tab is actually open. Loading it alongside the board was
  // enough to push large organizations past the serverless function timeout.
  const archivedQuery = useCrmOpportunities(orgId, undefined, "won,lost", {
    enabled: viewMode === "archived",
  })
  
  const patchOpp = useCrmPatchOpportunity(orgId)
  const closeOppMutation = useCrmCloseOpportunity(orgId)
  const deleteOppMutation = useCrmDeleteOpportunity(orgId)

  const opportunities = useMemo<CrmOpportunity[]>(() => (Array.isArray(oppsQuery.data) ? oppsQuery.data : []), [oppsQuery.data])

  const openLeadPage = (opp: CrmOpportunity) => {
    router.push({
      pathname: "/mycamp/leads/[id]",
      query: {
        id: opp.id,
        page: orgId,
        returnTab: "pipeline",
        pipelineId: selectedPipeline?.id || opp.pipelineId,
        leadStatus: opp.status,
      },
    })
  }

  const valueStats = useMemo(() => {
    let total = 0
    let forecast = 0
    let count = 0
    for (const opp of opportunities.filter((o) => o.status === "open")) {
      const value = typeof opp.value === "number" ? opp.value : Number(opp.value)
      if (!Number.isFinite(value)) continue
      count++
      total += value
      const prob = typeof opp.probability === "number" ? opp.probability : Number(opp.probability)
      const pct = Number.isFinite(prob) ? Math.max(0, Math.min(100, prob)) : 0
      forecast += value * (pct / 100)
    }
    return { total, forecast, count }
  }, [opportunities])

  const dueStats = useMemo(() => {
    let overdue = 0
    let dueSoon = 0
    for (const opp of opportunities.filter((o) => o.status === "open")) {
      const dueAt = opp.nextStep?.dueAt
      if (!dueAt) continue
      const ms = new Date(dueAt).getTime() - Date.now()
      if (!Number.isFinite(ms)) continue
      if (ms < 0) overdue++
      else if (ms <= 60 * 60_000) dueSoon++
    }
    return { overdue, dueSoon }
  }, [opportunities])

  const stageToOpps = useMemo(() => {
    const map = new Map<string, CrmOpportunity[]>()
    for (const s of stages) map.set(s.id, [])
    for (const opp of opportunities.filter((o) => o.status === "open")) {
      const list = map.get(opp.stageId) || []
      list.push(opp)
      map.set(opp.stageId, list)
    }
    Array.from(map.entries()).forEach(([k, list]) => {
      list.sort((a, b) => (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || ""))
      map.set(k, list)
    })
    return map
  }, [opportunities, stages])

  const newInboundStage = useMemo(() => stages[0], [stages])

  const openOpp = (opp: CrmOpportunity) => {
    setSelectedOpp(opp)
    setDrawerOpen(true)
  }

  const openSetNextAction = (opp: CrmOpportunity) => {
    setSelectedOpp(opp)
    setNextStepSummary(opp.nextStep?.summary || "")
    setNextStepDueAt(opp.nextStep?.dueAt ? new Date(opp.nextStep.dueAt).toISOString().slice(0, 16) : "")
    setActiveDialog("set_next")
  }

  const openConfigureLead = (opp: CrmOpportunity) => {
    setSelectedOpp(opp)
    setDealValue(opp.value ? String(opp.value) : "")
    setDealCurrency(opp.currency || "")
    setDealProbability(typeof opp.probability === "number" ? String(opp.probability) : "")
    setActiveDialog("configure")
  }

  const openCloseLead = (opp: CrmOpportunity) => {
    setSelectedOpp(opp)
    setCloseOutcome(opp.status === "open" ? "" : opp.status)
    setCloseReason("")
    setDealValue(opp.value ? String(opp.value) : "")
    setDealCurrency(opp.currency || "")
    setActiveDialog("close")
  }

  const openRelocateStage = (opp: CrmOpportunity, stageId: string) => {
    setSelectedOpp(opp)
    setPendingStageId(stageId)
    setNextStepSummary(opp.nextStep?.summary || "")
    setNextStepDueAt(opp.nextStep?.dueAt ? new Date(opp.nextStep.dueAt).toISOString().slice(0, 16) : "")
    setActiveDialog("relocate")
  }

  /**
   * Drop behaviour shared by every column.
   *
   * Each column previously only accepted a drop on a thin strip at its bottom
   * edge, so a drag aimed anywhere sensible — over the cards, over the header —
   * silently did nothing. Hanging these handlers on the column itself makes the
   * whole column the target, which is what the gesture implies.
   */
  const columnDropHandlers = (stageId: string, disabled?: boolean) => {
    if (disabled) return {}
    return {
      onDragOver: (event: React.DragEvent) => {
        // Without preventDefault the browser refuses the drop outright.
        event.preventDefault()
        event.dataTransfer.dropEffect = "move"
        if (dragOverStageId !== stageId) setDragOverStageId(stageId)
      },
      onDragLeave: (event: React.DragEvent) => {
        // Ignore bubbling from children, or the highlight flickers on every
        // card the pointer crosses on its way down the column.
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
        setDragOverStageId((current) => (current === stageId ? null : current))
      },
      onDrop: (event: React.DragEvent) => {
        event.preventDefault()
        setDragOverStageId(null)
        const id = event.dataTransfer.getData("text/opportunityId")
        const opp = opportunities.find((o) => o.id === id)
        if (!opp) return
        // Dropping a lead back where it started is a no-op, not a stage change.
        if (opp.stageId === stageId) return
        openRelocateStage(opp, stageId)
      },
    }
  }

  /**
   * Native HTML5 drag handlers for a lead card.
   *
   * Callers spreading these onto a `motion.*` element must cast: framer-motion
   * redefines `onDragStart`/`onDragEnd` for its own pointer gestures, and it is
   * the DOM contract that carries the `dataTransfer` payload we rely on.
   */
  const dragHandlers = (opp: CrmOpportunity, disabled?: boolean) => ({
    draggable: !disabled,
    onDragStart: (event: React.DragEvent) => {
      event.dataTransfer.setData("text/opportunityId", opp.id)
      event.dataTransfer.effectAllowed = "move"
      setDraggingOppId(opp.id)
    },
    onDragEnd: () => {
      setDraggingOppId(null)
      setDragOverStageId(null)
    },
  })

  const openDeleteLead = (opp: CrmOpportunity) => {
    setSelectedOpp(opp)
    setActiveDialog("delete")
  }

  const stageOptions = useMemo(() => stages.map((s) => ({ id: s.id, name: getStageLabel(s) })), [stages])

  // A refresh happening behind data that is already on screen. Shown as a quiet
  // indicator, never as a spinner that hides the board.
  const isRevalidating = oppsQuery.isFetching || pipelinesQuery.isFetching || archivedQuery.isFetching

  // Errors are only worth interrupting for if they left the user with nothing.
  // With leads on screen the board stays usable and the failure is a banner.
  const loadError = oppsQuery.isError ? describeLoadError(oppsQuery.error) : null
  const showEmptyBoardError = Boolean(loadError) && opportunities.length === 0

  // The optimistic cache still holds the previous pipeline's leads while a new
  // one loads. Dimming makes that hand-off legible without blanking the board.
  const isSwitchingPipeline = oppsQuery.isPlaceholderData

  const handleMoveStage = async (opp: CrmOpportunity, stageId: string) => {
    if (opp.status !== "open") return
    try {
      await patchOpp.mutateAsync({ id: opp.id, patch: { stageId } })
      toast.success("Status updated")
      setActiveDialog(null)
    } catch (e: any) {
      toast.error(e?.message || "Failed to update status")
    }
  }

  // The board only blocks when there is genuinely nothing to show. Once any
  // pipeline data exists — from this session or the persisted snapshot — it is
  // rendered immediately and every subsequent read is a background concern.
  if (!pipelines.length) {
    if (pipelinesQuery.isPending || pipelinesQuery.isFetching) {
      return <PipelineBoardSkeleton />
    }

    if (pipelinesQuery.isError) {
      const details = describeLoadError(pipelinesQuery.error)
      return (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="text-base font-black tracking-tight text-[#00401C]">We could not load your pipeline</div>
          <p className="mt-2 max-w-xl text-sm font-medium leading-relaxed text-slate-600">{details.message}</p>
          {details.reference ? (
            <p className="mt-2 font-mono text-[10px] uppercase tracking-widest text-slate-400">Ref: {details.reference}</p>
          ) : null}
          {details.retryable ? (
            <Button
              className="mt-5 h-10 gap-2 rounded-xl bg-[#00401C] px-6 text-[10px] font-black uppercase tracking-widest text-white hover:bg-[#095a41]"
              disabled={pipelinesQuery.isFetching}
              onClick={() => { void pipelinesQuery.refetch() }}
            >
              <RefreshCw size={13} className={cn(pipelinesQuery.isFetching && "animate-spin")} />
              {pipelinesQuery.isFetching ? "Retrying" : "Try again"}
            </Button>
          ) : null}
        </div>
      )
    }

    return (
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-8 shadow-sm">
        <div className="text-lg font-black tracking-tight text-[#00401C]">Set up your leads board</div>
        <div className="mt-2 max-w-xl text-sm font-medium leading-relaxed text-[#5f7267]">
          No pipelines yet. Create one in Organization Settings &gt; Pipeline and your leads will appear here.
        </div>
      </div>
    )
  }

  return (
    <>
      <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as ViewMode)} className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
        <div className="shrink-0 pb-3">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <h2 className="text-3xl font-black text-[#00401C] tracking-tight">Pipeline Control</h2>
              <BackgroundSyncIndicator active={isRevalidating} />
            </div>

            <div className="flex flex-wrap items-center gap-3 md:justify-end">
              <div className="flex items-center gap-2 bg-white/60 backdrop-blur-md border border-slate-200 p-1 rounded-2xl shadow-sm ring-4 ring-slate-50/50">
                <div className="w-[180px] md:w-[220px]">
                  <Select value={selectedPipeline?.id || ""} onValueChange={(v) => setSelectedPipelineId(v)}>
                    <SelectTrigger className="h-9 border-none bg-transparent shadow-none focus:ring-0 font-bold text-[#00401C] text-xs">
                      <SelectValue placeholder="Select pipeline" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-slate-200">
                      {pipelines.map((p) => (
                        <SelectItem key={p.id} value={p.id} className="text-xs font-bold">
                          {p.name || p.id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="h-4 w-[1px] bg-slate-200 mx-1" />

                <TabsList className="bg-transparent h-9 border-none gap-1 p-0 px-1">
                  <TabsTrigger value="board" className="h-7 rounded-lg text-[10px] font-black uppercase tracking-widest data-[state=active]:bg-[#00401C] data-[state=active]:text-white">Board</TabsTrigger>
                  <TabsTrigger value="triage" className="h-7 rounded-lg text-[10px] font-black uppercase tracking-widest data-[state=active]:bg-[#00401C] data-[state=active]:text-white relative">
                    Triage
                    {dueStats.overdue > 0 && (
                      <span className="absolute -top-1 -right-1 w-2 h-2 bg-rose-500 rounded-full border border-white" />
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="archived" className="h-7 rounded-lg text-[10px] font-black uppercase tracking-widest data-[state=active]:bg-[#00401C] data-[state=active]:text-white">Archive</TabsTrigger>
                </TabsList>
              </div>

              <Button 
                className="h-11 px-6 bg-[#00401C] text-white hover:bg-[#095a41] rounded-2xl font-black uppercase text-[10px] tracking-[0.15em] shadow-lg shadow-emerald-900/10 gap-2 border-t border-white/10"
                onClick={() => setConvertOpen(true)}
              >
                <Plus size={16} /> Add New Lead
              </Button>
            </div>
          </div>

          {/* Global Live Stats Bar */}
          <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: "Active Pipeline Value", val: `$${Math.round(valueStats.total).toLocaleString()}`, icon: TrendingUp, color: "text-emerald-600", bg: "bg-emerald-50" },
              { label: "Forecasted Close", val: `$${Math.round(valueStats.forecast).toLocaleString()}`, icon: DollarSign, color: "text-indigo-600", bg: "bg-indigo-50" },
              { label: "Pipeline Velocity", val: `${opportunities.length} Leads`, icon: Users, color: "text-slate-600", bg: "bg-slate-50" },
              { label: "Critical Actions", val: dueStats.overdue, icon: AlertCircle, color: "text-rose-600", bg: "bg-rose-50", suffix: "Overdue" }
            ].map((stat, i) => (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={entranceTransition(i)}
                key={stat.label} 
                className="p-3 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center gap-3 group hover:border-emerald-200 transition-colors"
              >
                <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center shadow-inner", stat.bg)}>
                  <stat.icon size={18} className={stat.color} />
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-0.5">{stat.label}</p>
                  <h4 className="text-base font-black text-slate-800 tracking-tight flex items-baseline gap-1">
                    {stat.val}
                    {stat.suffix && <span className="text-[10px] text-slate-400">{stat.suffix}</span>}
                  </h4>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden pt-3">
          {/* A failed read is reported in place, never as a full-page takeover.
              With leads already on screen the board stays entirely usable; with
              none, the empty columns would otherwise read as "no leads" rather
              than "we could not fetch them", so the title says which it is. */}
          {loadError ? (
            <BoardNotice
              title={showEmptyBoardError ? "Unable to load leads" : "Showing your last synced leads"}
              message={loadError.message}
              reference={loadError.reference}
              retrying={oppsQuery.isFetching}
              onRetry={loadError.retryable ? () => { void oppsQuery.refetch() } : undefined}
            />
          ) : null}

          <TabsContent value="board" className="m-0 h-full min-h-0">
            <div
              className={cn(
                "h-full min-h-0 overflow-hidden transition-opacity duration-200",
                isSwitchingPipeline && "opacity-60",
              )}
            >
              {/* Mobile-first: stacked statuses + simple status selector (no drag-and-drop) */}
              <div className="h-full space-y-6 overflow-auto pb-4 md:hidden">
                {stages.map((stage) => {
                  const opps = stageToOpps.get(stage.id) || []
                  return (
                    <details key={stage.id} className="rounded-3xl border border-slate-200 bg-white shadow-sm overflow-hidden" open={stage.id === newInboundStage?.id}>
                      <summary className="cursor-pointer list-none px-4 py-3 bg-slate-50/50 border-b border-slate-100 backdrop-blur-sm">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-black text-[#00401C] uppercase tracking-wider">{getStageLabel(stage)}</div>
                            <div className="text-[10px] font-bold text-slate-400 mt-0.5">{opps.length} ACTIVE LEADS</div>
                          </div>
                          <ChevronRight size={14} className="text-slate-300 transition-transform group-open:rotate-90" />
                        </div>
                      </summary>

                      <div className="p-4 space-y-4 bg-white">
                        {opps.length === 0 ? (
                          <div className="rounded-2xl border-2 border-dashed border-slate-100 bg-slate-50/50 p-6 text-center">
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Stage Empty</p>
                          </div>
                        ) : null}

                        {opps.map((opp) => {
                          const badge = nextStepBadge(opp)
                          const identity = pickLeadIdentity(opp)
                          return (
                            <div
                              key={opp.id}
                              className="group rounded-2xl border border-slate-200 bg-white p-3 shadow-sm active:scale-[0.98] transition-all"
                              role="button"
                              tabIndex={0}
                              onClick={() => openLeadPage(opp)}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-black text-slate-800 tracking-tight">{identity}</div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <div className={cn("px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-tighter", badge.color, badge.text)}>
                                    {badge.label}
                                  </div>
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 rounded-lg"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <MoreHorizontal className="h-4 w-4" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="rounded-xl p-1" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                                      <DropdownMenuItem onSelect={(e) => { e.stopPropagation(); openLeadPage(opp); }}>View Activity</DropdownMenuItem>
                                      <DropdownMenuItem onSelect={(e) => { e.stopPropagation(); openSetNextAction(opp); }}>Set Next Action</DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem className="text-rose-600 focus:text-white" onSelect={(e) => { e.stopPropagation(); openDeleteLead(opp); }}>
                                        Delete Lead
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </div>

                              {opp.nextStep?.summary ? (
                                <div className="mt-3 text-xs font-medium text-slate-500 line-clamp-2 bg-slate-50 p-2 rounded-lg border border-slate-100">{opp.nextStep.summary}</div>
                              ) : (
                                <div className="mt-3 text-[10px] font-black text-rose-500 uppercase tracking-widest flex items-center gap-2">
                                  <AlertCircle size={10} /> Next Action Required
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </details>
                  )
                })}
              </div>

              {/* Tablet: horizontal kanban (drag-and-drop) */}
              <div className="hidden h-full md:flex md:gap-4 md:overflow-x-auto md:pb-2 md:snap-x md:snap-mandatory lg:hidden">
                {stages.map((stage) => {
                  const opps = stageToOpps.get(stage.id) || []
                  const isClosed = stage.name.toLowerCase().includes("closed")
                  return (
                    <div
                      key={stage.id}
                      {...columnDropHandlers(stage.id, isClosed)}
                      className={cn(
                        "flex h-full min-h-[520px] w-[320px] flex-col snap-start rounded-2xl border bg-white transition-colors md:w-[340px]",
                        dragOverStageId === stage.id
                          ? "border-emerald-400 bg-emerald-50/40 ring-2 ring-emerald-500/20"
                          : "border-[#d8e3db]",
                      )}
                    >
                      <div className="flex items-center justify-between border-b border-[#e5eee8] px-4 py-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[#00401C]">{getStageLabel(stage)}</div>
                          <div className="text-xs text-[#5f7267]">{opps.length} open</div>
                        </div>
                        {stage.rule ? (
                          <Badge variant="outline" className="max-w-[150px] truncate">
                            {stage.rule}
                          </Badge>
                        ) : null}
                      </div>

                      <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3">
                        {opps.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[#d8e3db] bg-[#f8fbf9] p-3 text-xs text-[#5f7267]">Drag a lead here</div>
                        ) : null}
                        {opps.map((opp) => {
                          const badge = nextStepBadge(opp)
                          const identity = pickLeadIdentity(opp)
                          return (
                            <div
                              key={opp.id}
                              className={cn(
                                "group rounded-2xl border border-[#d8e3db] bg-white p-3 shadow-sm transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]/25",
                                isClosed ? "cursor-pointer" : "cursor-grab active:cursor-grabbing",
                                draggingOppId === opp.id && "opacity-40",
                              )}
                              {...dragHandlers(opp, isClosed)}
                              role="button"
                              tabIndex={0}
                              onClick={() => openLeadPage(opp)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault()
                                  openLeadPage(opp)
                                }
                              }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-semibold text-[#00401C]">{identity}</div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <div className={cn("hidden sm:inline-flex px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-tight", badge.color, badge.text)}>
                                    {badge.label}
                                  </div>
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <MoreHorizontal className="h-4 w-4" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" side="bottom" collisionPadding={12} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                                      <DropdownMenuItem
                                        onSelect={(e) => {
                                          e.preventDefault()
                                          openLeadPage(opp)
                                        }}
                                      >
                                        View activity
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onSelect={(e) => {
                                          e.preventDefault()
                                          openSetNextAction(opp)
                                        }}
                                      >
                                        Set next action
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuSub>
                                        <DropdownMenuSubTrigger>Change stage</DropdownMenuSubTrigger>
                                        <DropdownMenuSubContent collisionPadding={12} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                                          {stageOptions.map((s) => (
                                            <DropdownMenuItem
                                              key={s.id}
                                              onSelect={(e) => {
                                                e.preventDefault()
                                                openRelocateStage(opp, s.id)
                                              }}
                                            >
                                              {s.name}
                                            </DropdownMenuItem>
                                          ))}
                                        </DropdownMenuSubContent>
                                      </DropdownMenuSub>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        className="text-rose-600 focus:text-white"
                                        onSelect={(e) => {
                                          e.preventDefault()
                                          openDeleteLead(opp)
                                        }}
                                      >
                                        Delete lead
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onSelect={(e) => {
                                          e.preventDefault()
                                          openCloseLead(opp)
                                        }}
                                      >
                                        Update / close lead
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </div>
                              {opp.nextStep?.summary ? (
                                <div className="mt-2 line-clamp-2 text-xs text-[#234535]">{opp.nextStep.summary}</div>
                              ) : (
                                <div className="mt-2 text-xs text-[#b42318]">Next action required</div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Large screens: sleek grid layout with internal scroll.
                  Gated at `lg` so it does not overlap the tablet board, which
                  runs from `md` to `lg`. */}
              <div className="hidden h-full overflow-hidden pb-1 lg:block">
                <div className="h-full overflow-x-auto overflow-y-hidden pb-3">
                  <div className="flex h-full min-h-0 items-stretch gap-4 pr-2">
                    {stages.map((stage, idx) => {
                      const opps = stageToOpps.get(stage.id) || []
                      const isClosed = stage.name.toLowerCase().includes("closed")
                      const totalStageValue = opps.reduce((acc, o) => acc + (o.value || 0), 0)
                      
                      return (
                        <Fragment key={stage.id}>
                          <motion.div
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={entranceTransition(idx)}
                            {...columnDropHandlers(stage.id, isClosed)}
                            className={cn(
                              "flex h-full min-h-0 w-[320px] flex-none flex-col rounded-3xl border shadow-sm relative group/column transition-colors",
                              dragOverStageId === stage.id
                                ? "bg-emerald-50/60 border-emerald-400 ring-2 ring-emerald-500/20"
                                : "bg-slate-50/50 border-slate-200/60 hover:bg-slate-50",
                            )}
                          >
                            <div className="flex flex-col border-b border-slate-200/60 p-3 bg-white/40 backdrop-blur-xl rounded-t-3xl sticky top-0 z-10">
                              <div className="flex items-center justify-between mb-3">
                                <h3 className="text-sm font-black text-[#00401C] uppercase tracking-wider truncate max-w-[180px]">
                                  {getStageLabel(stage)}
                                </h3>
                                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-100 rounded-full shadow-sm">
                                  <span className="text-[10px] font-black text-emerald-600">{opps.length}</span>
                                </div>
                              </div>
                              
                              {stage.rule ? (
                                <div className="text-[10px] font-semibold leading-relaxed text-slate-500 line-clamp-2">{stage.rule}</div>
                              ) : null}
                            </div>

                            <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3 custom-scrollbar">
                              {opps.length === 0 ? (
                                <div
                                  className={cn(
                                    "h-32 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center p-6 text-center space-y-2 transition-colors",
                                    dragOverStageId === stage.id
                                      ? "border-emerald-300 bg-emerald-50/60"
                                      : "border-slate-200 bg-slate-100/50",
                                  )}
                                >
                                  <div
                                    className={cn(
                                      "w-8 h-8 rounded-full flex items-center justify-center transition-colors",
                                      dragOverStageId === stage.id ? "bg-emerald-100" : "bg-slate-200/50",
                                    )}
                                  >
                                    <Plus size={14} className={dragOverStageId === stage.id ? "text-emerald-600" : "text-slate-400"} />
                                  </div>
                                  <p
                                    className={cn(
                                      "text-[10px] font-black uppercase tracking-widest leading-relaxed transition-colors",
                                      dragOverStageId === stage.id ? "text-emerald-600" : "text-slate-400",
                                    )}
                                  >
                                    {dragOverStageId === stage.id ? "Drop to move here" : "Stage Clear"}
                                  </p>
                                </div>
                              ) : null}
                              
                              <AnimatePresence mode="popLayout">
                                {opps.map((opp) => {
                                  const badge = nextStepBadge(opp)
                                  const identity = pickLeadIdentity(opp)
                                  return (
                                    <motion.div
                                      key={opp.id}
                                      layout
                                      initial={{ opacity: 0, scale: 0.95 }}
                                      animate={{ opacity: 1, scale: 1 }}
                                      exit={{ opacity: 0, scale: 0.95 }}
                                      className={cn(
                                        "group relative rounded-2xl bg-white border border-slate-200 p-3 shadow-sm transition-all hover:shadow-xl hover:-translate-y-1 hover:border-emerald-200 ring-offset-4 ring-emerald-500/0 hover:ring-2",
                                        isClosed ? "cursor-pointer" : "cursor-grab active:cursor-grabbing",
                                        badge.pulse && "ring-2 ring-rose-500/10 border-rose-100",
                                        draggingOppId === opp.id && "opacity-40 shadow-none",
                                      )}
                                      {...(dragHandlers(opp, isClosed) as any)}
                                      role="button"
                                      tabIndex={0}
                                      onClick={() => openLeadPage(opp)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                          e.preventDefault()
                                          openLeadPage(opp)
                                        }
                                      }}
                                    >
                                      <div className="flex items-start justify-between gap-3 mb-4">
                                        <div className="min-w-0">
                                          <h4 className="truncate text-[13px] font-black text-slate-800 tracking-tight group-hover:text-emerald-700 transition-colors">
                                            {identity}
                                          </h4>
                                          <div className="flex items-center gap-1.5 mt-1">
                                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Ref: {opp.id.slice(-6).toUpperCase()}</span>
                                          </div>
                                        </div>
                                        <div className="flex items-center pointer-events-auto">
                                          <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                              <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 rounded-lg hover:bg-slate-100"
                                                onPointerDown={(e) => e.stopPropagation()}
                                                onClick={(e) => e.stopPropagation()}
                                              >
                                                <MoreHorizontal className="h-4 w-4" />
                                              </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuPortal>
                                              <DropdownMenuContent align="end" side="bottom" className="z-[100] rounded-xl border-slate-200 p-1 bg-white/95 backdrop-blur-xl shadow-2xl" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                                                <DropdownMenuItem
                                                  className="rounded-lg text-xs font-bold gap-2 focus:bg-[#00401C] focus:text-white"
                                                  onSelect={(e) => {
                                                    e.preventDefault()
                                                    e.stopPropagation()
                                                    openLeadPage(opp)
                                                  }}
                                                >
                                                  View Full Profile
                                                </DropdownMenuItem>
                                                <DropdownMenuItem
                                                  className="rounded-lg text-xs font-bold gap-2 focus:bg-[#00401C] focus:text-white"
                                                  onSelect={(e) => {
                                                    e.preventDefault()
                                                    e.stopPropagation()
                                                    openConfigureLead(opp)
                                                  }}
                                                >
                                                  Configure Lead
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator className="mx-1" />
                                                <DropdownMenuSub>
                                                  <DropdownMenuSubTrigger className="rounded-lg text-xs font-bold">Relocate Stage</DropdownMenuSubTrigger>
                                                  <DropdownMenuPortal>
                                                    <DropdownMenuSubContent className="rounded-xl border-slate-200 p-1" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                                                      {stageOptions.map((s) => (
                                                        <DropdownMenuItem
                                                          key={s.id}
                                                          className="rounded-lg text-xs font-bold"
                                                          onSelect={(e) => {
                                                            e.preventDefault()
                                                            e.stopPropagation()
                                                            openRelocateStage(opp, s.id)
                                                          }}
                                                        >
                                                          {s.name}
                                                        </DropdownMenuItem>
                                                      ))}
                                                    </DropdownMenuSubContent>
                                                  </DropdownMenuPortal>
                                                </DropdownMenuSub>
                                                <DropdownMenuSeparator className="mx-1" />
                                                <DropdownMenuItem
                                                  className="rounded-lg text-xs font-black text-rose-600 focus:bg-rose-600 focus:text-white"
                                                  onSelect={(e) => {
                                                    e.preventDefault()
                                                    e.stopPropagation()
                                                    openDeleteLead(opp)
                                                  }}
                                                >
                                                  Delete Lead
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator className="mx-1" />
                                                <DropdownMenuItem
                                                  className="rounded-lg text-xs font-black text-rose-600 focus:bg-rose-600 focus:text-white"
                                                  onSelect={(e) => {
                                                    e.preventDefault()
                                                    e.stopPropagation()
                                                    openCloseLead(opp)
                                                  }}
                                                >
                                                  Archive Lead
                                                </DropdownMenuItem>
                                              </DropdownMenuContent>
                                            </DropdownMenuPortal>
                                          </DropdownMenu>
                                        </div>
                                      </div>
                                      
                                      {opp.nextStep?.summary ? (
                                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 group-hover:bg-emerald-50/50 group-hover:border-emerald-100 transition-colors">
                                          <div className="flex items-center gap-2 mb-1.5">
                                            <div className={cn("w-1.5 h-1.5 rounded-full", badge.color, badge.pulse && "animate-pulse")} />
                                            <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{opp.nextStep.type}</span>
                                          </div>
                                          <div className="text-[11px] font-bold text-slate-600 line-clamp-2 leading-relaxed tracking-tight group-hover:text-slate-900 transition-colors">
                                            {opp.nextStep.summary}
                                          </div>
                                        </div>
                                      ) : (
                                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-100 flex items-center gap-3">
                                          <div className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                                          <span className="text-[10px] font-black text-rose-600 uppercase tracking-widest">Action Required</span>
                                        </div>
                                      )}

                                      <div className="mt-4 flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5">
                                          <div className={cn(
                                            "px-2 py-0.5 rounded text-[10px] font-black tracking-tight",
                                            badge.color, badge.text
                                          )}>
                                            {badge.label}
                                          </div>
                                        </div>

                                        {/* Quick-action buttons — stop click propagation so they don't open the lead page */}
                                        <div className="flex items-center gap-1.5 pointer-events-auto" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                                          {/* Click-to-call via RingCentral */}
                                          {(() => {
                                            const anyOpp = opp as any
                                            const phone = anyOpp?.contact?.phone || anyOpp?.phone || anyOpp?.phoneNumber || ''
                                            const name = identity
                                            return phone ? <RCCallButton orgId={orgId} phoneNumber={phone} contactName={name} /> : null
                                          })()}
                                          {/* Schedule via Calendly */}
                                          {(() => {
                                            const anyOpp = opp as any
                                            const email = anyOpp?.contact?.email || anyOpp?.email || ''
                                            const name = identity
                                            const phone = anyOpp?.contact?.phone || anyOpp?.phone || ''
                                            return <CalendlyScheduler orgId={orgId} opportunityId={String((anyOpp as any)?._id || (anyOpp as any)?.id || '')} contactName={name} contactEmail={email} contactPhone={phone} />
                                          })()}
                                        </div>
                                      </div>
                                    </motion.div>
                                  )
                                })}
                              </AnimatePresence>
                            </div>

                            {/* The whole column is the drop target now, so this
                                is a hint rather than the mechanism — shown only
                                while a drag is actually in flight. */}
                            {draggingOppId && !isClosed ? (
                              <div
                                className={cn(
                                  "flex h-10 w-full items-center justify-center border-t text-[10px] font-black uppercase tracking-widest transition-colors",
                                  dragOverStageId === stage.id
                                    ? "border-emerald-200 bg-emerald-50/60 text-emerald-600"
                                    : "border-slate-100/50 text-slate-300",
                                )}
                              >
                                Drop to move here
                              </div>
                            ) : null}
                          </motion.div>
                          {idx < stages.length - 1 ? (
                            <div className="flex h-full flex-none items-center justify-center px-0 text-slate-200">
                              <ChevronRight className="h-4 w-4 opacity-20" />
                            </div>
                          ) : null}
                        </Fragment>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="triage" className="m-0 h-full min-h-0">
            <div className="h-full min-h-0 overflow-hidden flex flex-col rounded-3xl border border-slate-200 bg-white shadow-xl ring-8 ring-slate-50/50">
              <div className="shrink-0 flex flex-col gap-3 border-b border-slate-100 px-6 py-4 bg-slate-50/30 backdrop-blur-sm md:flex-row md:items-center md:justify-between">
                <div className="space-y-1">
                  <div className="text-xl font-black text-[#00401C] tracking-tight">Discovery Desk</div>
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Capture, qualify, and convert new inbound leads</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="text-[10px] font-black text-slate-600 uppercase tracking-[0.1em]">
                      {(stageToOpps.get(newInboundStage?.id || "") || []).length} New Leads
                    </span>
                  </div>
                </div>
              </div>

              <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-auto bg-white custom-scrollbar">
                {(stageToOpps.get(newInboundStage?.id || "") || []).map((opp, idx) => {
                  const badge = nextStepBadge(opp)
                  const source = leadSourceLabel(opp)
                  return (
                    <motion.div 
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={entranceTransition(idx)}
                      key={opp.id} 
                      className="group flex flex-col gap-3 px-6 py-4 hover:bg-slate-50/50 transition-colors md:flex-row md:items-center md:justify-between"
                    >
                      <div className="min-w-0 flex items-center gap-6">
                        <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center justify-center text-slate-300 group-hover:border-emerald-200 group-hover:text-emerald-500 transition-all font-black">
                          {opp.title.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="text-[15px] font-black text-slate-800 tracking-tight group-hover:text-emerald-800 transition-colors cursor-pointer" onClick={() => openLeadPage(opp)}>{opp.title}</div>
                            <div className={cn("px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-widest", badge.color, badge.text)}>
                              {badge.label}
                            </div>
                            <div className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-[9px] font-bold uppercase tracking-widest border border-slate-200">
                              {source}
                            </div>
                          </div>
                          <div className="text-xs font-medium text-slate-400">{opp.nextStep?.summary ? opp.nextStep.summary : "No initial discovery notes."}</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <Button 
                          size="sm" 
                          variant="ghost" 
                          className="rounded-xl h-9 font-black uppercase text-[10px] tracking-widest text-slate-400 hover:text-slate-600 hover:bg-slate-200"
                          onClick={() => openSetNextAction(opp)}
                        >
                          Set Next Step
                        </Button>
                        <Button
                          size="sm"
                          className="bg-[#00401C] text-white hover:bg-[#095a41] rounded-xl h-9 px-5 font-black uppercase text-[10px] tracking-widest shadow-md shadow-emerald-900/10 gap-2"
                          onClick={() => {
                            const idx = stages.findIndex((s) => s.id === (newInboundStage?.id || ""))
                            const target = idx >= 0 ? stages[idx + 1] : stages[1]
                            if (!target) {
                              toast.error("Pipeline path ends here.")
                              return
                            }
                            openRelocateStage(opp, target.id)
                          }}
                        >
                          Move to {getStageLabel(stages[1]) || "Next Stage"}
                          <ChevronRight size={12} />
                        </Button>
                      </div>
                    </motion.div>
                  )
                })}

                {(stageToOpps.get(newInboundStage?.id || "") || []).length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20 px-8 text-center space-y-4">
                    <div className="w-16 h-16 rounded-3xl bg-slate-50 flex items-center justify-center text-slate-200">
                      <TrendingUp size={32} />
                    </div>
                    <div className="space-y-1">
                      <h5 className="text-base font-black text-slate-800 tracking-tight">Zero New Leads</h5>
                      <p className="max-w-[300px] text-xs font-medium text-slate-400 leading-relaxed">Your inbound channel is clear. New prospects will appear here automatically.</p>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </TabsContent>
          <TabsContent value="archived" className="m-0 h-full min-h-0">
            <div className="h-full min-h-0 overflow-hidden flex flex-col rounded-3xl border border-slate-200 bg-white shadow-xl">
              <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/30">
                <div className="space-y-1">
                  <div className="text-xl font-black text-[#00401C] tracking-tight">Archive Vault</div>
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">History of closed leads and outcomes</p>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-auto bg-white custom-scrollbar">
                {archivedQuery.isLoading ? (
                  <div className="flex items-center justify-center py-20 text-slate-400 text-xs font-bold uppercase tracking-widest">Scanning Vault...</div>
                ) : (archivedQuery.data || []).length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-24 text-center">
                    <div className="w-20 h-20 rounded-full bg-slate-50 flex items-center justify-center mb-6">
                      <TrendingUp className="w-10 h-10 text-slate-200" />
                    </div>
                    <h4 className="text-slate-900 font-bold text-lg mb-2">Vault Empty</h4>
                    <p className="text-sm text-slate-500 max-w-sm">When you win or lose leads, they will appear here for your records.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {(archivedQuery.data || []).map(opp => (
                      <div key={opp.id} className="p-4 flex items-center justify-between hover:bg-slate-50 transition-colors">
                        <div className="flex items-center gap-4">
                          <div className={cn(
                            "w-10 h-10 rounded-xl flex items-center justify-center font-black text-xs",
                            opp.status === "won" ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
                          )}>
                            {opp.status.toUpperCase()}
                          </div>
                          <div>
                            <div className="text-sm font-black text-slate-800 tracking-tight">{pickLeadIdentity(opp)}</div>
                            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">
                              {opp.currency} {opp.value?.toLocaleString()} • {new Date(opp.updatedAt || opp.createdAt || "").toLocaleDateString()}
                            </div>
                          </div>
                        </div>
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="h-8 rounded-lg text-xs font-bold gap-2"
                          onClick={() => openLeadPage(opp)}
                        >
                          View History <ChevronRight size={14} />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </TabsContent>
        </div>
      </Tabs>

      <ConvertOpportunityModal
        open={convertOpen}
        onOpenChange={setConvertOpen}
        orgId={orgId}
        ownerUserId={ownerUserId}
      />

      {/* Relocate Confirmation Dialog */}
      <Dialog open={activeDialog === "relocate"} onOpenChange={(o) => !o && setActiveDialog(null)}>
        <DialogContent className="rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[#00401C]">Shift Pipeline Stage?</DialogTitle>
            <DialogDescription className="font-medium text-slate-500">
              Moving <span className="font-black text-[#00401C]">{selectedOpp ? pickLeadIdentity(selectedOpp) : "this lead"}</span> to <span className="font-black text-emerald-600">{stages.find(s => s.id === pendingStageId)?.name}</span>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Update Next Action</Label>
              <Textarea 
                value={nextStepSummary} 
                onChange={(e) => setNextStepSummary(e.target.value)}
                placeholder="What is the first step in this new stage?"
                className="rounded-xl border-slate-200 min-h-[80px]"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Next Action Due Date</Label>
              <Input 
                type="datetime-local" 
                value={nextStepDueAt} 
                onChange={(e) => setNextStepDueAt(e.target.value)}
                className="rounded-xl border-slate-200"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="ghost" className="rounded-xl font-bold" onClick={() => setActiveDialog(null)}>Cancel</Button>
            <Button 
              className="bg-[#00401C] text-white hover:bg-[#095a41] rounded-xl font-black uppercase text-[10px] tracking-widest h-10 px-6"
              onClick={async () => {
                if (!selectedOpp || !pendingStageId) return
                if (!nextStepSummary.trim()) {
                  toast.error("Please provide a next action summary")
                  return
                }
                try {
                  await patchOpp.mutateAsync({ 
                    id: selectedOpp.id, 
                    patch: { 
                      stageId: pendingStageId,
                      nextStep: {
                        ...(selectedOpp.nextStep || { type: "next_step", owedBy: "us", status: "pending" }),
                        summary: nextStepSummary.trim(),
                        dueAt: nextStepDueAt ? new Date(nextStepDueAt).toISOString() : new Date(Date.now() + 86400000).toISOString(),
                        status: "pending",
                      }
                    } as any 
                  })
                  toast.success("Status updated")
                  setActiveDialog(null)
                } catch (e: any) {
                  toast.error(e?.message || "Failed to update status")
                }
              }}
              disabled={patchOpp.isPending}
            >
              {patchOpp.isPending ? "Moving..." : "Confirm & Update"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Set Next Action Dialog */}
      <Dialog open={activeDialog === "set_next"} onOpenChange={(o) => !o && setActiveDialog(null)}>
        <DialogContent className="rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[#00401C]">Set Next Action</DialogTitle>
            <DialogDescription className="font-medium text-slate-500">Keep momentum by scheduling what happens next.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">What happens next?</Label>
              <Textarea 
                value={nextStepSummary} 
                onChange={(e) => setNextStepSummary(e.target.value)}
                placeholder="e.g., Follow up call to discuss proposal"
                className="rounded-xl border-slate-200 focus:ring-emerald-500 min-h-[100px]"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Due Date & Time</Label>
              <Input 
                type="datetime-local" 
                value={nextStepDueAt} 
                onChange={(e) => setNextStepDueAt(e.target.value)}
                className="rounded-xl border-slate-200 focus:ring-emerald-500"
              />
            </div>
          </div>
          <DialogFooter>
            <Button 
              className="w-full bg-[#00401C] text-white hover:bg-[#095a41] rounded-xl font-black uppercase text-[10px] tracking-widest h-11 shadow-lg shadow-emerald-900/10"
              disabled={patchOpp.isPending}
              onClick={async () => {
                if (!selectedOpp || !nextStepSummary.trim()) {
                  toast.error("Please fill in the next action summary")
                  return
                }
                try {
                  await patchOpp.mutateAsync({
                    id: selectedOpp.id,
                    patch: {
                      nextStep: {
                        ...(selectedOpp.nextStep || { type: "next_step", owedBy: "us", status: "pending" }),
                        summary: nextStepSummary.trim(),
                        dueAt: nextStepDueAt ? new Date(nextStepDueAt).toISOString() : new Date(Date.now() + 86400000).toISOString(),
                        status: "pending",
                      },
                    } as any,
                  })
                  toast.success("Next action updated")
                  setActiveDialog(null)
                } catch (e: any) {
                  toast.error(e?.message || "Failed to update")
                }
              }}
            >
              Save Action Plan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Configure Lead Dialog */}
      <Dialog open={activeDialog === "configure"} onOpenChange={(o) => !o && setActiveDialog(null)}>
        <DialogContent className="rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[#00401C]">Configure Prospect</DialogTitle>
            <DialogDescription className="font-medium text-slate-500">Update deal value and forecast metrics.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Value</Label>
              <Input 
                type="number" 
                value={dealValue} 
                onChange={(e) => setDealValue(e.target.value)}
                placeholder="0.00"
                className="rounded-xl border-slate-200"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Currency</Label>
              <Input 
                value={dealCurrency} 
                onChange={(e) => setDealCurrency(e.target.value)}
                placeholder="USD"
                className="rounded-xl border-slate-200"
              />
            </div>
            <div className="space-y-2 col-span-2">
              <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Close Probability (%)</Label>
              <Input 
                type="number" 
                min="0"
                max="100"
                value={dealProbability} 
                onChange={(e) => setDealProbability(e.target.value)}
                placeholder="50"
                className="rounded-xl border-slate-200"
              />
            </div>
          </div>
          <DialogFooter>
            <Button 
              className="w-full bg-[#00401C] text-white hover:bg-[#095a41] rounded-xl font-black uppercase text-[10px] tracking-widest h-11 shadow-lg shadow-emerald-900/10"
              disabled={patchOpp.isPending}
              onClick={async () => {
                if (!selectedOpp) return
                try {
                  await patchOpp.mutateAsync({
                    id: selectedOpp.id,
                    patch: {
                      value: Number(dealValue) || 0,
                      currency: dealCurrency.trim() || "USD",
                      probability: Number(dealProbability) || 0
                    } as any,
                  })
                  toast.success("Lead configured")
                  setActiveDialog(null)
                } catch (e: any) {
                  toast.error(e?.message || "Failed to update")
                }
              }}
            >
              Update Metrics
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Close/Archive Lead Dialog */}
      <Dialog open={activeDialog === "close"} onOpenChange={(o) => !o && setActiveDialog(null)}>
        <DialogContent className="rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[#00401C]">Archive Lead</DialogTitle>
            <DialogDescription className="font-medium text-slate-500">Record the outcome of this opportunity.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-50 rounded-2xl border border-slate-100">
              <button 
                className={cn(
                  "py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                  closeOutcome === "won" ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/20" : "text-slate-400 hover:text-slate-600"
                )}
                onClick={() => setCloseOutcome("won")}
              >
                Lead Won
              </button>
              <button 
                className={cn(
                  "py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                  closeOutcome === "lost" ? "bg-rose-500 text-white shadow-lg shadow-rose-500/20" : "text-slate-400 hover:text-slate-600"
                )}
                onClick={() => setCloseOutcome("lost")}
              >
                Lead Lost
              </button>
            </div>
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Closing Reason</Label>
              <Textarea 
                value={closeReason} 
                onChange={(e) => setCloseReason(e.target.value)}
                placeholder="Why is this lead being closed?"
                className="rounded-xl border-slate-200 min-h-[80px]"
              />
            </div>
            {closeOutcome === "won" && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Final Value</Label>
                  <Input 
                    type="number" 
                    value={dealValue} 
                    onChange={(e) => setDealValue(e.target.value)}
                    placeholder="0.00"
                    className="rounded-xl border-slate-200"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Currency</Label>
                  <Input 
                    value={dealCurrency} 
                    onChange={(e) => setDealCurrency(e.target.value)}
                    placeholder="USD"
                    className="rounded-xl border-slate-200"
                  />
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button 
              className={cn(
                "w-full text-white rounded-xl font-black uppercase text-[10px] tracking-widest h-11 shadow-lg transition-all",
                closeOutcome === "won" ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-900/10" : 
                closeOutcome === "lost" ? "bg-rose-600 hover:bg-rose-700 shadow-rose-900/10" : "bg-slate-200"
              )}
              disabled={!closeOutcome || closeOppMutation.isPending}
              onClick={async () => {
                if (!selectedOpp || !closeOutcome) return
                if (closeOutcome === "won" && !dealValue) {
                  toast.error("Please enter a final value for won leads")
                  return
                }
                try {
                  await closeOppMutation.mutateAsync({
                    id: selectedOpp.id,
                    outcome: closeOutcome,
                    reason: closeReason.trim() || "Archived",
                    value: Number(dealValue) || 0,
                    currency: dealCurrency.trim() || "USD"
                  })
                  toast.success(`Lead marked as ${closeOutcome}`)
                  setActiveDialog(null)
                  setViewMode("archived")
                } catch (e: any) {
                  toast.error(e?.message || "Failed to close")
                }
              }}
            >
              {closeOppMutation.isPending ? "Archiving..." : "Archive Prospect"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={activeDialog === "delete"} onOpenChange={(o) => !o && setActiveDialog(null)}>
        <DialogContent className="rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[#00401C]">Delete Lead Permanently?</DialogTitle>
            <DialogDescription className="font-medium text-slate-500">
              This removes <span className="font-black text-rose-600">{selectedOpp ? pickLeadIdentity(selectedOpp) : "this lead"}</span> from the CRM, including its pipeline record and lead activity history.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-xs font-bold leading-relaxed text-rose-700">
            This action cannot be undone.
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="ghost" className="rounded-xl font-bold" onClick={() => setActiveDialog(null)}>
              Cancel
            </Button>
            <Button
              className="bg-rose-600 text-white hover:bg-rose-700 rounded-xl font-black uppercase text-[10px] tracking-widest h-10 px-6"
              disabled={!selectedOpp || deleteOppMutation.isPending}
              onClick={async () => {
                if (!selectedOpp) return
                try {
                  await deleteOppMutation.mutateAsync({ id: selectedOpp.id })
                  toast.success("Lead deleted from CRM")
                  setActiveDialog(null)
                  setSelectedOpp(null)
                } catch (e: any) {
                  toast.error(e?.message || "Failed to delete lead")
                }
              }}
            >
              {deleteOppMutation.isPending ? "Deleting..." : "Delete Lead"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
