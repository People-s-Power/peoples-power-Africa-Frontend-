import React, { useEffect, useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import axios from "axios"
import type { CrmPipeline, CrmStage } from "@/types/crm"
import { ProxyRequestError } from "@/crm/crm-api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import { Trash2, ArrowUp, ArrowDown, Plus, Paperclip, Loader2, Sparkles, Workflow, GripVertical } from "lucide-react"
import {
  useCrmCreatePipeline,
  useCrmCreateContactType,
  useCrmCreateStage,
  useCrmDeletePipeline,
  useCrmDeleteStage,
  useCrmPipelines,
  useCrmUpdatePipeline,
  useCrmUpdateStage,
} from "@/hooks/use-crm"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { SmartButton, type SmartButtonStatus } from "@/components/ui/smart-button"
import { cn } from "@/lib/utils"
import { SERVER_URL } from "@/utils/constants"

type StageDraft = {
  name: string
  rule: string
}

function stagesSorted(stages: CrmStage[]) {
  return (stages || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0))
}

function appendRuleAttachment(rule: string, fileName: string, url: string) {
  const entry = `${fileName}: ${url}`
  if (!rule.trim()) return entry
  return `${rule.trim()}\n${entry}`
}

export function CrmPipelineSettings({ orgId }: { orgId: string }) {
  const queryClient = useQueryClient()
  const pipelinesQuery = useCrmPipelines(orgId)

  const createPipeline = useCrmCreatePipeline(orgId)
  const createContactType = useCrmCreateContactType(orgId)
  const updatePipeline = useCrmUpdatePipeline(orgId)
  const deletePipeline = useCrmDeletePipeline(orgId)

  const createStage = useCrmCreateStage(orgId)
  const updateStage = useCrmUpdateStage(orgId)
  const deleteStage = useCrmDeleteStage(orgId)

  const pipelines = useMemo<CrmPipeline[]>(() => {
    const list = Array.isArray(pipelinesQuery.data) ? pipelinesQuery.data : []
    return list
      .slice()
      .sort((a, b) => (a.order ?? 9_999) - (b.order ?? 9_999) || String(a.name || "").localeCompare(String(b.name || "")))
  }, [pipelinesQuery.data])

  const [selectedPipelineId, setSelectedPipelineId] = useState<string>("")
  const selectedPipeline = useMemo(() => pipelines.find((p) => p.id === selectedPipelineId) || pipelines[0], [pipelines, selectedPipelineId])

  useEffect(() => {
    if (!selectedPipelineId && pipelines.length) setSelectedPipelineId(pipelines[0].id)
  }, [pipelines, selectedPipelineId])

  const [pipelineName, setPipelineName] = useState("")
  const [stageDrafts, setStageDrafts] = useState<Record<string, StageDraft>>({})
  const [newStageName, setNewStageName] = useState("")

  const [newPipelineName, setNewPipelineName] = useState("")

  const [confirmDeletion, setConfirmDeletion] = useState<{
    type: "pipeline" | "stage"
    target: any
  } | null>(null)

  const [createPipelineStatus, setCreatePipelineStatus] = useState<SmartButtonStatus>("idle")
  const [addStageStatus, setAddStageStatus] = useState<SmartButtonStatus>("idle")
  const [savedStageIds, setSavedStageIds] = useState<Record<string, boolean>>({})
  const [uploadingRuleStageId, setUploadingRuleStageId] = useState<string | null>(null)

  useEffect(() => {
    if (!selectedPipeline) return
    setPipelineName(selectedPipeline.name || "")
    const nextDrafts: Record<string, StageDraft> = {}
    for (const s of selectedPipeline.stages || []) {
      nextDrafts[s.id] = {
        name: s.name || "",
        rule: typeof s.rule === "string" ? s.rule : "",
      }
    }
    setStageDrafts(nextDrafts)
    setNewStageName("")
  }, [selectedPipeline?.id])

  const hasPipelines = pipelines.length > 0
  const stages = useMemo(() => (selectedPipeline ? stagesSorted(selectedPipeline.stages) : []), [selectedPipeline])

  const handleCreatePipeline = async () => {
    const name = newPipelineName.trim()
    if (!name) {
      toast.error("Pipeline name is required")
      return
    }
    const key = name.toLowerCase()
    if (pipelines.some((p) => String(p?.name || "").trim().toLowerCase() === key)) {
      toast.error("A pipeline with that name already exists")
      return
    }
    setCreatePipelineStatus("loading")
    try {
      const created = await createPipeline.mutateAsync({ name })
      setCreatePipelineStatus("success")
      
      if (created?.id) {
        queryClient.setQueryData(["crm", "pipelines", orgId], (prev: any) => {
          const list = Array.isArray(prev) ? prev : []
          if (list.some((p: any) => p?.id === created.id)) return list
          return [...list, created]
        })
      }

      // Keep CRM contact types in sync with pipelines (pipelines are the canonical "contact types").
      try {
        await createContactType.mutateAsync({ name })
      } catch (e: any) {
        if (!(e instanceof ProxyRequestError && e.status === 409)) {
          toast.error(String(e?.message || "Pipeline created, but failed to sync contact type"))
        }
      }

      setNewPipelineName("")
      if (created?.id) setSelectedPipelineId(created.id)
      
      setTimeout(() => setCreatePipelineStatus("idle"), 2000)
    } catch (e: any) {
      setCreatePipelineStatus("error")
      toast.error(e?.message || "Failed to create pipeline")
      setTimeout(() => setCreatePipelineStatus("idle"), 3000)
    }
  }

  const handleRenamePipeline = async () => {
    if (!selectedPipeline) return
    const next = pipelineName.trim()
    const prev = String(selectedPipeline.name || "").trim()
    if (!next || next === prev) return
    try {
      await updatePipeline.mutateAsync({ pipelineId: selectedPipeline.id, patch: { name: next } })
      toast.success("Pipeline updated")
    } catch (e: any) {
      toast.error(e?.message || "Failed to update pipeline")
      setPipelineName(selectedPipeline.name || "")
    }
  }

  const handleDeletePipeline = () => {
    if (!selectedPipeline) return
    setConfirmDeletion({ type: "pipeline", target: selectedPipeline })
  }

  const confirmDeletePipeline = async () => {
    if (confirmDeletion?.type !== "pipeline" || !confirmDeletion.target) return
    const target = confirmDeletion.target
    try {
      await deletePipeline.mutateAsync({ pipelineId: target.id })
      toast.success("Pipeline deleted")
      setSelectedPipelineId("")
    } catch (e: any) {
      toast.error(e?.message || "Failed to delete pipeline")
    } finally {
      setConfirmDeletion(null)
    }
  }

  const handleAddStage = async () => {
    if (!selectedPipeline) return
    const name = newStageName.trim()
    if (!name) {
      toast.error("Stage name is required")
      return
    }
    const nextOrder = Math.max(0, ...(selectedPipeline.stages || []).map((s) => Number(s.order || 0))) + 1
    setAddStageStatus("loading")
    try {
      await createStage.mutateAsync({ pipelineId: selectedPipeline.id, input: { name, order: nextOrder } })
      setAddStageStatus("success")
      setNewStageName("")
      setTimeout(() => setAddStageStatus("idle"), 2000)
    } catch (e: any) {
      setAddStageStatus("error")
      toast.error(e?.message || "Failed to add stage")
      setTimeout(() => setAddStageStatus("idle"), 3000)
    }
  }

  const handleSaveStage = async (stage: CrmStage) => {
    const draft = stageDrafts[stage.id]
    if (!draft) return
    const nextName = draft.name.trim()
    if (!nextName) {
      toast.error("Stage name is required")
      setStageDrafts((prev) => ({ ...prev, [stage.id]: { ...prev[stage.id], name: stage.name || "" } }))
      return
    }

    const nextRule = draft.rule.trim()
    const patch: Partial<Pick<CrmStage, "name" | "rule">> = {}
    if (nextName !== (stage.name || "")) patch.name = nextName
    if (nextRule !== String(stage.rule || "").trim()) patch.rule = nextRule

    if (!Object.keys(patch).length) return

	    try {
	      await updateStage.mutateAsync({ stageId: stage.id, pipelineId: stage.pipelineId, patch })
	      
        // Smart Halo feedback for auto-save
        setSavedStageIds(prev => ({ ...prev, [stage.id]: true }))
        setTimeout(() => {
            setSavedStageIds(prev => {
                const next = { ...prev }
                delete next[stage.id]
                return next
            })
        }, 2000)
	    } catch (e: any) {
	      toast.error(e?.message || "Failed to update stage")
	    }
  }

  const handleRuleFileUpload = async (stage: CrmStage, file: File | null) => {
    if (!file) return
    setUploadingRuleStageId(stage.id)
    try {
      const payload = new FormData()
      payload.append("file", file)
      const res = await axios.post(`${SERVER_URL}/api/v5/crm-forms/upload`, payload, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      const uploaded = res?.data?.data
      const url = String(uploaded?.url || "").trim()
      if (!url) throw new Error("Upload failed")

      const currentDraft = stageDrafts[stage.id] || { name: stage.name || "", rule: String(stage.rule || "") }
      const nextRule = appendRuleAttachment(currentDraft.rule, String(uploaded?.name || file.name || "Attachment"), url)
      setStageDrafts((prev) => ({
        ...prev,
        [stage.id]: {
          name: currentDraft.name,
          rule: nextRule,
        },
      }))

      await updateStage.mutateAsync({
        stageId: stage.id,
        pipelineId: stage.pipelineId,
        patch: { rule: nextRule },
      })

      setSavedStageIds((prev) => ({ ...prev, [stage.id]: true }))
      setTimeout(() => {
        setSavedStageIds((prev) => {
          const next = { ...prev }
          delete next[stage.id]
          return next
        })
      }, 2000)

      toast.success("Rule file uploaded")
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || "Failed to upload rule file")
    } finally {
      setUploadingRuleStageId(null)
    }
  }

  const handleMoveStage = async (stage: CrmStage, dir: "up" | "down") => {
    if (!selectedPipeline) return
    const sorted = stagesSorted(selectedPipeline.stages || [])
    const idx = sorted.findIndex((s) => s.id === stage.id)
    if (idx < 0) return
    const swapWith = dir === "up" ? sorted[idx - 1] : sorted[idx + 1]
    if (!swapWith) return

    const a = sorted[idx]
    const b = swapWith
    const aOrder = typeof a.order === "number" ? a.order : idx + 1
    const bOrder = typeof b.order === "number" ? b.order : dir === "up" ? idx : idx + 2

	    try {
	      await Promise.all([
	        updateStage.mutateAsync({ stageId: a.id, pipelineId: a.pipelineId, patch: { order: bOrder } }),
	        updateStage.mutateAsync({ stageId: b.id, pipelineId: b.pipelineId, patch: { order: aOrder } }),
	      ])
	      toast.success("Order updated")
	    } catch (e: any) {
	      toast.error(e?.message || "Failed to reorder stages")
	    }
  }

  const handleNormalizeStageOrder = async () => {
    if (!selectedPipeline) return
    const sorted = stagesSorted(selectedPipeline.stages || [])
    const patches = sorted
      .map((s, idx) => ({ stage: s, nextOrder: idx + 1 }))
      .filter(({ stage, nextOrder }) => stage.order !== nextOrder)

    if (!patches.length) {
      toast.message("Stage order is already normalized")
      return
    }

	    try {
	      await Promise.all(
	        patches.map(({ stage, nextOrder }) => updateStage.mutateAsync({ stageId: stage.id, pipelineId: stage.pipelineId, patch: { order: nextOrder } })),
	      )
	      toast.success("Stage order normalized")
	    } catch (e: any) {
	      toast.error(e?.message || "Failed to normalize stage order")
	    }
	  }

  const handleDeleteStage = (stage: CrmStage) => {
    setConfirmDeletion({ type: "stage", target: stage })
  }

  const confirmDeleteStage = async () => {
    if (confirmDeletion?.type !== "stage" || !confirmDeletion.target) return
    const target = confirmDeletion.target
    try {
      await deleteStage.mutateAsync({ stageId: target.id, pipelineId: target.pipelineId })
      toast.success("Stage deleted")
    } catch (e: any) {
      toast.error(e?.message || "Failed to delete stage")
    } finally {
      setConfirmDeletion(null)
    }
  }

  if (!orgId) return null

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-[28px] border border-[#d8e3db] bg-[radial-gradient(circle_at_top_left,_rgba(226,244,234,0.9),_rgba(255,255,255,1)_42%)] shadow-[0_20px_60px_rgba(23,55,40,0.08)]">
        <div className="flex flex-col gap-3 p-4 md:flex-row md:items-end md:justify-between md:p-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#d7e6dc] bg-white/80 px-3 py-1 text-[11px] font-black uppercase tracking-[0.2em] text-[#00401C] shadow-sm">
              <Workflow className="h-3.5 w-3.5" />
              Pipeline Studio
            </div>
            <div>
              <div className="text-2xl font-black tracking-tight text-[#00401C]">Pipeline Settings</div>
              <div className="mt-1 max-w-2xl text-sm leading-snug text-[#5f7267]">
                Create custom pipelines, shape the journey for each stage, and keep the workflow clean as your team grows.
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 md:min-w-[240px]">
            <div className="rounded-2xl border border-white/70 bg-white/75 p-2.5 shadow-sm backdrop-blur">
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-[#7b8f84]">Pipelines</div>
              <div className="mt-0.5 text-2xl font-black text-[#00401C]">{pipelines.length}</div>
            </div>
            <div className="rounded-2xl border border-white/70 bg-white/75 p-2.5 shadow-sm backdrop-blur">
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-[#7b8f84]">Stages</div>
              <div className="mt-0.5 text-2xl font-black text-[#00401C]">{stages.length}</div>
            </div>
          </div>
        </div>
        {pipelinesQuery.isLoading ? <div className="px-5 pb-5 text-sm text-[#5f7267] md:px-6">Loading pipelines...</div> : null}
        {pipelinesQuery.isError ? (
          <div className="mx-5 mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 md:mx-6 md:mb-6">
            Failed to load pipelines: {String((pipelinesQuery.error as any)?.message || pipelinesQuery.error || "Unknown error")}
          </div>
        ) : null}
      </div>

      <div className="rounded-[28px] border border-[#d8e3db] bg-white p-4 shadow-[0_18px_40px_rgba(20,40,30,0.06)]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl space-y-1">
            <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.18em] text-[#7b8f84]">
              <Sparkles className="h-3.5 w-3.5 text-[#00401C]" />
              New Pipeline
            </div>
            <p className="text-sm text-[#5f7267]">Start a fresh pipeline with a clean name, then shape each stage below.</p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto lg:min-w-[560px]">
            <div className="flex-1">
              <Label className="text-[11px] font-black uppercase tracking-[0.18em] text-[#7b8f84]">Name</Label>
              <Input
                value={newPipelineName}
                onChange={(e) => setNewPipelineName(e.target.value)}
                placeholder="e.g., Sales Pipeline"
                className="mt-2 h-12 rounded-2xl border-[#d6e2da] bg-[#fbfdfc] px-4 shadow-sm"
              />
            </div>
            <div className="flex items-end">
              <SmartButton 
                status={createPipelineStatus} 
                onClick={handleCreatePipeline} 
                successText="Pipeline Created"
                className="h-12 rounded-2xl bg-[#00401C] px-5 font-black text-white shadow-lg shadow-emerald-950/10 hover:bg-[#095a41]"
              >
                <Plus className="mr-2 h-4 w-4" />
                Create pipeline
              </SmartButton>
            </div>
          </div>
        </div>
      </div>

      {!hasPipelines ? (
        <div className="rounded-[28px] border border-dashed border-[#d8e3db] bg-[linear-gradient(180deg,#fbfdfc_0%,#f4f9f6_100%)] p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-[#e1ece5]">
            <Workflow className="h-6 w-6 text-[#00401C]" />
          </div>
          <div className="mt-3 text-lg font-black text-[#00401C]">No pipelines yet</div>
          <div className="mt-1 text-sm text-[#5f7267]">Create your first pipeline above to begin organizing stages and rules.</div>
        </div>
      ) : null}

      {hasPipelines ? (
        <div className="rounded-[28px] border border-[#d8e3db] bg-white p-4 shadow-[0_18px_40px_rgba(20,40,30,0.06)]">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="w-full xl:max-w-[420px]">
                <Label className="text-[11px] font-black uppercase tracking-[0.18em] text-[#7b8f84]">Active Pipeline</Label>
                <Select value={selectedPipelineId || ""} onValueChange={(v) => setSelectedPipelineId(v)}>
                  <SelectTrigger className="mt-2 h-12 rounded-2xl border-[#d6e2da] bg-[#fbfdfc] px-4 shadow-sm">
                    <SelectValue placeholder="Select pipeline" />
                  </SelectTrigger>
                  <SelectContent>
                  {pipelines.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      <div className="flex w-full items-center justify-between gap-3">
                        <span className="truncate">{p.name || p.id}</span>

                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap gap-2 xl:justify-end">
              <Button type="button" variant="secondary" onClick={handleNormalizeStageOrder} disabled={updateStage.isPending} className="h-11 rounded-2xl border-[#d6e2da] bg-[#f7faf8] px-4 font-bold text-[#00401C] shadow-sm hover:bg-white">
                Normalize stage order
              </Button>
              <Button type="button" variant="destructive" onClick={handleDeletePipeline} disabled={deletePipeline.isPending} className="h-11 rounded-2xl px-4 font-black shadow-sm">
                <Trash2 className="mr-2 h-4 w-4" />
                Delete pipeline
              </Button>
            </div>
          </div>

          <Separator className="my-4" />

          {selectedPipeline ? (
            <div className="space-y-4">
              <div className="rounded-3xl border border-[#e5eee8] bg-[#f8fbf9] p-3.5">
                <div className="grid gap-2">
                <Label className="text-[11px] font-black uppercase tracking-[0.18em] text-[#7b8f84]">Pipeline name</Label>
                <Input
                  className="h-12 rounded-2xl border-[#d6e2da] bg-white px-4 shadow-sm"
                  value={pipelineName}
                  onChange={(e) => setPipelineName(e.target.value)}
                  onBlur={handleRenamePipeline}
                  placeholder="Pipeline name"
                />
              </div>
              </div>

              <div className="rounded-[28px] border border-[#e5eee8] bg-[linear-gradient(180deg,#fbfdfc_0%,#f6faf7_100%)] p-4">
                <div className="flex flex-col gap-2 border-b border-[#e5eee8] pb-3 md:flex-row md:items-end md:justify-between">
                  <div>
                    <div className="text-lg font-black tracking-tight text-[#00401C]">Stage Rules</div>
                    <div className="mt-1 text-sm text-[#5f7267]">Each stage can define its own guidance, links, and supporting files.</div>
                  </div>
                  <div className="rounded-2xl border border-[#dce8e0] bg-white px-3 py-2 text-[11px] font-black uppercase tracking-[0.18em] text-[#7b8f84] shadow-sm">
                    {stages.length} configured stages
                  </div>
                </div>

                <div className="mt-3 space-y-3">
                  {stages.map((s, idx) => {
                    const draft = stageDrafts[s.id] || { name: s.name || "", rule: "" }
                    return (
                      <div
                        key={s.id}
                        className={cn(
                          "rounded-[26px] border border-[#dde8e0] bg-white p-3.5 shadow-[0_12px_30px_rgba(18,45,31,0.05)] transition-all",
                          savedStageIds[s.id] && "animate-halo-once border-green-500/50",
                        )}
                      >
                        <div className="flex flex-col gap-3 xl:flex-row xl:items-start">
                          <div className="xl:w-[290px] xl:min-w-[290px]">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-2xl bg-[#f3f8f5] text-[#00401C] ring-1 ring-[#e1ebe4]">
                                  <GripVertical className="h-4 w-4" />
                                </div>
                                <div>
                                  <div className="text-[11px] font-black uppercase tracking-[0.18em] text-[#7b8f84]">Stage {idx + 1}</div>
                                  <div className="mt-1 text-sm font-bold text-[#00401C]">{s.name || "Untitled stage"}</div>
                                </div>
                              </div>
                              <Button type="button" variant="ghost" size="icon" onClick={() => handleDeleteStage(s)} className="h-10 w-10 rounded-2xl text-[#6c8075] hover:bg-red-50 hover:text-red-600">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>

                            <div className="mt-3 space-y-2">
                              <Label className="text-[11px] font-black uppercase tracking-[0.18em] text-[#7b8f84]">Stage name</Label>
                              <Input
                                className="h-11 rounded-2xl border-[#d6e2da] bg-[#fbfdfc] px-4 shadow-sm"
                                value={draft.name}
                                onChange={(e) => setStageDrafts((prev) => ({ ...prev, [s.id]: { ...draft, name: e.target.value } }))}
                                onBlur={() => handleSaveStage(s)}
                                placeholder="Stage name"
                              />
                            </div>

                            <div className="mt-3 flex flex-wrap gap-2">
                              <button
                                type="button"
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#d8e3db] bg-white px-3 text-[11px] font-bold text-[#00401C] shadow-sm transition hover:bg-[#f7faf8] disabled:cursor-not-allowed disabled:opacity-50"
                                onClick={() => handleMoveStage(s, "up")}
                                disabled={idx === 0}
                              >
                                <ArrowUp className="h-3.5 w-3.5" /> Move up
                              </button>
                              <button
                                type="button"
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#d8e3db] bg-white px-3 text-[11px] font-bold text-[#00401C] shadow-sm transition hover:bg-[#f7faf8] disabled:cursor-not-allowed disabled:opacity-50"
                                onClick={() => handleMoveStage(s, "down")}
                                disabled={idx === stages.length - 1}
                              >
                                <ArrowDown className="h-3.5 w-3.5" /> Move down
                              </button>
                            </div>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="space-y-2">
                              <Label className="text-[11px] font-black uppercase tracking-[0.18em] text-[#7b8f84]">Rules</Label>
                              <Textarea
                                className="min-h-[120px] rounded-3xl border-[#d6e2da] bg-[#fbfdfc] px-4 py-3 text-sm leading-relaxed shadow-sm"
                                value={draft.rule}
                                onChange={(e) => setStageDrafts((prev) => ({ ...prev, [s.id]: { ...draft, rule: e.target.value } }))}
                                onBlur={() => handleSaveStage(s)}
                                placeholder="Describe how this stage should work, what qualifies progress, and include any links or references."
                              />
                            </div>

                            <div className="mt-2.5 flex flex-col gap-2 rounded-2xl border border-[#e4ece6] bg-[#f8fbf9] p-2.5 sm:flex-row sm:items-center sm:justify-between">
                              <div className="flex items-center gap-2">
                                <input
                                  id={`stage-rule-upload-${s.id}`}
                                  type="file"
                                  className="hidden"
                                  onClick={(e) => {
                                    ;(e.currentTarget as HTMLInputElement).value = ""
                                  }}
                                  onChange={(e) => void handleRuleFileUpload(s, e.target.files?.[0] || null)}
                                />
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-10 rounded-2xl border-[#d6e2da] bg-white px-4 font-bold text-[#00401C] shadow-sm hover:bg-white"
                                  disabled={uploadingRuleStageId === s.id}
                                  onClick={() => {
                                    const input = document.getElementById(`stage-rule-upload-${s.id}`) as HTMLInputElement | null
                                    input?.click()
                                  }}
                                >
                                  {uploadingRuleStageId === s.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Paperclip className="mr-2 h-4 w-4" />}
                                  {uploadingRuleStageId === s.id ? "Uploading..." : "Attach file"}
                                </Button>
                                {savedStageIds[s.id] ? (
                                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-emerald-700">
                                    Saved
                                  </span>
                                ) : null}
                              </div>

                              <span className="text-[11px] leading-snug text-[#6c8075]">
                                Uploaded files are inserted into the rule as shareable links.
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}

                  {stages.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-[#d8e3db] bg-white p-6 text-center text-sm text-[#5f7267]">
                      No stages yet. Add one below to start building this pipeline.
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="rounded-[28px] border border-[#e5eee8] bg-[#f8fbf9] p-3.5">
                <div className="flex flex-col gap-2.5 lg:flex-row lg:items-end">
                <div className="flex-1">
                  <Label className="text-[11px] font-black uppercase tracking-[0.18em] text-[#7b8f84]">Add new stage</Label>
                  <Input className="mt-2 h-12 rounded-2xl border-[#d6e2da] bg-white px-4 shadow-sm" value={newStageName} onChange={(e) => setNewStageName(e.target.value)} placeholder="e.g., Qualified" />
                </div>
                <SmartButton 
                  status={addStageStatus} 
                  className="h-12 rounded-2xl bg-[#00401C] px-5 font-black text-white shadow-lg shadow-emerald-950/10 hover:bg-[#095a41]" 
                  onClick={handleAddStage}
                  successText="Stage Added"
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Add stage
                </SmartButton>
              </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        isOpen={!!confirmDeletion}
        onOpenChange={(open) => !open && setConfirmDeletion(null)}
        onConfirm={confirmDeletion?.type === "pipeline" ? confirmDeletePipeline : confirmDeleteStage}
        title={confirmDeletion?.type === "pipeline" ? "Delete Pipeline" : "Delete Stage"}
        description={
          confirmDeletion
            ? confirmDeletion.type === "pipeline"
              ? `Are you sure you want to delete the pipeline "${confirmDeletion.target?.name}"? This can affect existing leads.`
              : `Are you sure you want to delete the stage "${confirmDeletion.target?.name}"?`
            : ""
        }
        variant="destructive"
        confirmText="Delete"
      />
    </div>
  )
}
