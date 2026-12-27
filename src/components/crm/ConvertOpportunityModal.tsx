import React, { useEffect, useMemo, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "sonner"
import type { CrmChannel, CrmConvertInput, CrmPipeline } from "@/types/crm"
import { useCrmConvert, useCrmPipelines } from "@/hooks/use-crm"

type ConvertSource = {
  channel: CrmChannel
  externalThreadId: string
  metadata?: Record<string, any>
  suggestedTitle?: string
  contact?: { name?: string; email?: string; phone?: string }
}

interface ConvertOpportunityModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  orgId: string
  ownerUserId?: string
  source?: ConvertSource
  onCreated?: (opportunityId: string) => void
}

export function ConvertOpportunityModal({ open, onOpenChange, orgId, ownerUserId, source, onCreated }: ConvertOpportunityModalProps) {
  const { data: pipelines } = useCrmPipelines(orgId)
  const convert = useCrmConvert(orgId)

  const defaultTitle = source?.suggestedTitle || (source?.contact?.name ? `Lead: ${source.contact.name}` : "New lead")

  const pipelinesList = useMemo<CrmPipeline[]>(() => (Array.isArray(pipelines) ? pipelines : []), [pipelines])
  const [pipelineId, setPipelineId] = useState<string>("")
  const [title, setTitle] = useState(defaultTitle)
  const [nextStepSummary, setNextStepSummary] = useState("Follow up")
  const [nextStepDueAt, setNextStepDueAt] = useState(() => new Date(Date.now() + 24 * 60 * 60_000).toISOString().slice(0, 16))
  const [dueTouched, setDueTouched] = useState(false)
  const [owedBy, setOwedBy] = useState<"us" | "them">("us")
  const [stakeholderEmail, setStakeholderEmail] = useState(source?.contact?.email || "")
  const [stakeholderPhone, setStakeholderPhone] = useState(source?.contact?.phone || "")

  const hasPipelines = useMemo(() => pipelinesList.length > 0, [pipelinesList.length])
  const selectedPipeline = useMemo(() => pipelinesList.find((p) => p.id === pipelineId) || pipelinesList[0], [pipelineId, pipelinesList])

  useEffect(() => {
    if (!pipelineId && pipelinesList.length) setPipelineId(pipelinesList[0].id)
  }, [pipelineId, pipelinesList])

  useEffect(() => {
    if (!open) return
    if (dueTouched) return
    const d = new Date(Date.now() + 24 * 60 * 60_000)
    setNextStepDueAt(d.toISOString().slice(0, 16))
  }, [open, dueTouched])

  const handleSubmit = async () => {
    if (!orgId) return
    if (!title.trim()) {
      toast.error("Lead name is required")
      return
    }
    if (!nextStepSummary.trim()) {
      toast.error("Next action is required")
      return
    }
    if (!nextStepDueAt) {
      toast.error("Next action due date/time is required")
      return
    }
    if (!hasPipelines) {
      toast.error("Leads board is not set up for this organization yet.")
      return
    }
    const input: CrmConvertInput = {
      orgId,
      pipelineId: selectedPipeline?.id,
      ownerUserId,
      title: title.trim(),
      nextStep: {
        type: "next_step",
        summary: nextStepSummary.trim(),
        owedBy,
        assigneeUserId: ownerUserId,
        dueAt: new Date(nextStepDueAt).toISOString(),
      },
      stakeholders: title.trim() || stakeholderEmail.trim() || stakeholderPhone.trim()
        ? [
            {
              name: title.trim() || "Unknown",
              email: stakeholderEmail.trim() || undefined,
              phone: stakeholderPhone.trim() || undefined,
              role: "champion",
              isPrimary: true,
            },
          ]
        : [],
      conversationLink: source
        ? {
            channel: source.channel,
            externalThreadId: source.externalThreadId,
            metadata: source.metadata || {},
          }
        : undefined,
    }

    try {
      const created = await convert.mutateAsync(input)
      toast.success("Lead saved")
      onOpenChange(false)
      if (onCreated) onCreated(created.id)
    } catch (e: any) {
      toast.error(e?.message || "Failed to save lead")
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-24px)] max-h-[85dvh] max-w-[500px] gap-0 overflow-hidden rounded-3xl sm:rounded-[32px] border border-slate-200 shadow-2xl bg-[#f8f9fa] flex flex-col p-0">
        <div className="bg-white px-5 py-4 border-b border-slate-100 flex flex-col justify-center shrink-0 z-10">
          <DialogTitle className="text-lg font-black text-[#00401C] tracking-tight">Add New Lead</DialogTitle>
          <DialogDescription className="text-[10px] font-bold text-slate-400 mt-0.5 uppercase tracking-widest hidden sm:block">
            Capture lead details and set the initial discovery action
          </DialogDescription>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 grid gap-3">
          <div className="grid gap-1">
            <Label className="text-[9px] font-black uppercase tracking-widest text-[#00401C]/70 ml-1">Pipeline Board</Label>
            <Select value={selectedPipeline?.id || ""} onValueChange={(v) => setPipelineId(v)}>
              <SelectTrigger className="h-9 rounded-xl bg-white border-slate-200 shadow-sm font-bold text-xs ring-offset-0 focus:ring-0">
                <SelectValue placeholder="Select pipeline" />
              </SelectTrigger>
              <SelectContent className="rounded-xl border-slate-200">
                {pipelinesList.map((p) => (
                  <SelectItem key={p.id} value={p.id} className="font-bold text-xs">
                    {p.name || p.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2.5 bg-white p-3.5 rounded-2xl border border-slate-100 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-emerald-400" />
            <div className="text-[10px] font-black text-[#00401C] uppercase tracking-wider mb-0">Lead Identity</div>
            <div className="grid gap-1">
              <Label className="text-[9px] font-black uppercase tracking-widest text-[#00401C]/70 ml-1">Lead Name (Person/Company)</Label>
              <Input
                className="h-9 rounded-xl bg-slate-50 border-slate-200 focus-visible:ring-[#00401C]/20 font-bold text-xs px-3"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Sarah Jenkins or Acme Corp"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="grid gap-1">
                <Label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Email Address</Label>
                <Input className="h-9 rounded-xl bg-slate-50 border-slate-200 font-medium text-xs px-3 placeholder:font-medium placeholder:text-slate-300" type="email" value={stakeholderEmail} onChange={(e) => setStakeholderEmail(e.target.value)} placeholder="contact@example.com" />
              </div>
              <div className="grid gap-1">
                <Label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Phone Number</Label>
                <Input className="h-9 rounded-xl bg-slate-50 border-slate-200 font-medium text-xs px-3 placeholder:font-medium placeholder:text-slate-300" type="tel" value={stakeholderPhone} onChange={(e) => setStakeholderPhone(e.target.value)} placeholder="+1 555 0192" />
              </div>
            </div>
          </div>

          <div className="grid gap-2.5 bg-white p-3.5 rounded-2xl border border-slate-100 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-rose-400" />
            <div className="text-[10px] font-black text-[#00401C] uppercase tracking-wider mb-0">Required Next Action</div>
            
            <div className="grid gap-1">
              <Label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">What to do next</Label>
              <Textarea className="min-h-[50px] rounded-xl bg-slate-50 border-slate-200 focus-visible:ring-[#00401C]/20 font-medium text-xs resize-none p-3" value={nextStepSummary} onChange={(e) => setNextStepSummary(e.target.value)} placeholder="Detail the next step..." />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="grid gap-1">
                <Label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Who takes action?</Label>
                <Select value={owedBy} onValueChange={(v) => setOwedBy(v as any)}>
                  <SelectTrigger className="h-9 rounded-xl bg-slate-50 border-slate-200 font-bold text-xs ring-offset-0 focus:ring-0">
                    <SelectValue placeholder="Select who" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-slate-200">
                    <SelectItem value="us" className="font-bold text-xs">Our Team (We)</SelectItem>
                    <SelectItem value="them" className="font-bold text-xs">Client (They)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1">
                <Label className="text-[9px] font-black uppercase tracking-widest text-rose-500 ml-1 flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" /> Due Date</Label>
                <Input
                  className="h-9 rounded-xl bg-rose-50 border-rose-100 font-bold text-rose-800 text-xs px-3 focus-visible:ring-rose-500/20"
                  type="datetime-local"
                  value={nextStepDueAt}
                  onChange={(e) => {
                    setDueTouched(true)
                    setNextStepDueAt(e.target.value)
                  }}
                />
              </div>
            </div>
          </div>

        </div>

        <div className="bg-slate-50 px-4 py-3 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0 z-10">
          <Button variant="ghost" className="h-9 rounded-xl font-black uppercase text-[9px] tracking-widest text-slate-500 hover:bg-slate-200 hover:text-slate-800" onClick={() => onOpenChange(false)}>
            Discard
          </Button>
          <Button 
            className="h-9 px-6 rounded-xl bg-[#00401C] text-white hover:bg-[#095a41] font-black uppercase text-[10px] tracking-widest shadow-md shadow-[#00401C]/10" 
            onClick={handleSubmit} 
            disabled={convert.isPending}
          >
            {convert.isPending ? "Creating..." : "Create Lead"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
