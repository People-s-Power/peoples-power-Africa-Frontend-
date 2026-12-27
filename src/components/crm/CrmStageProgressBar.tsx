import React from "react"
import { Check, CircleHelp } from "lucide-react"
import { CrmStage } from "@/types/crm"
import { cn } from "@/lib/utils"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

interface CrmStageProgressBarProps {
  stages: CrmStage[]
  currentStageId?: string
  onStageChange?: (stageId: string) => void
  isLoading?: boolean
  disabled?: boolean
}

export const CrmStageProgressBar: React.FC<CrmStageProgressBarProps> = ({ 
  stages, 
  currentStageId,
  onStageChange,
  isLoading,
  disabled,
}) => {
  const sortedStages = [...stages].sort((a, b) => a.order - b.order)
  const currentIndex = sortedStages.findIndex(s => s.id === currentStageId)
  const [ruleStage, setRuleStage] = React.useState<CrmStage | null>(null)

  const renderRuleContent = (rule?: string) => {
    const text = String(rule || "").trim()
    if (!text) {
      return <p className="text-sm leading-6 text-slate-500">No rule has been configured for this stage yet.</p>
    }

    const parts = text.split(/(https?:\/\/[^\s]+)/g)
    return (
      <div className="space-y-3 text-sm leading-6 text-slate-700">
        {parts.map((part, index) => {
          if (!part) return null
          const isUrl = /^https?:\/\/[^\s]+$/i.test(part)
          if (isUrl) {
            return (
              <a
                key={`${part}-${index}`}
                href={part}
                target="_blank"
                rel="noreferrer"
                className="break-all font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
              >
                {part}
              </a>
            )
          }

          return (
            <p key={`${index}-${part.slice(0, 12)}`} className="whitespace-pre-wrap">
              {part}
            </p>
          )
        })}
      </div>
    )
  }

  return (
    <>
      <div className={cn(
        "w-full bg-slate-50/50 rounded-2xl border border-slate-100 px-3 py-2 transition-opacity",
        (isLoading || disabled) && "opacity-60",
        isLoading && "pointer-events-none"
      )}>
        <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar py-0.5 px-1">
        {sortedStages.map((stage, index) => {
          const isCompleted = index < currentIndex
          const isActive = index === currentIndex

          return (
            <React.Fragment key={stage.id}>
              <div className="flex min-w-[80px] flex-col items-center gap-1">
                <button 
                  onClick={() => onStageChange?.(stage.id)}
                  disabled={isActive || isLoading || disabled}
                  className="group flex items-center gap-2 outline-none"
                >
                  <div className="flex flex-col items-center gap-1">
                    <div className={cn(
                      "w-6 h-6 rounded-full flex items-center justify-center transition-all duration-300",
                      isCompleted ? "bg-emerald-500 text-white" : 
                      isActive ? "bg-emerald-600 text-white ring-4 ring-emerald-50 shadow-sm" : 
                      "bg-white border-2 border-slate-200 text-slate-300 group-hover:border-slate-300 group-hover:text-slate-400"
                    )}>
                      {isCompleted ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <span className="text-[10px] font-black">{index + 1}</span>
                      )}
                    </div>
                    <span className={cn(
                      "text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-colors",
                      isActive ? "text-[#00401C]" : "text-slate-400 group-hover:text-slate-600"
                    )}>
                      {stage.name}
                    </span>
                  </div>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5 rounded-full text-slate-400 hover:bg-emerald-50 hover:text-emerald-700"
                  onClick={() => setRuleStage(stage)}
                  aria-label={`View ${stage.name} stage rule`}
                >
                  <CircleHelp className="h-3.5 w-3.5" />
                </Button>
              </div>
 
              {/* Connector */}
              {index < sortedStages.length - 1 && (
                <div className="flex-1 flex items-center justify-center min-w-[30px]">
                  <div className={cn(
                    "h-0.5 w-full max-w-[50px] rounded-full transition-colors duration-500",
                    isCompleted ? "bg-emerald-200" : "bg-slate-200/50"
                  )} />
                </div>
              )}
            </React.Fragment>
          )
        })}
        </div>
      </div>
      <Dialog open={!!ruleStage} onOpenChange={(open) => !open && setRuleStage(null)}>
        <DialogContent className="max-w-xl rounded-[28px] border border-[#dce8e0] bg-white p-0 shadow-[0_24px_80px_rgba(20,40,30,0.16)]">
          <DialogHeader className="border-b border-[#e4ece6] px-6 py-5 text-left">
            <DialogTitle className="text-xl font-black tracking-tight text-[#00401C]">
              {ruleStage?.name || "Stage"} Rule
            </DialogTitle>
            <DialogDescription className="text-sm text-[#5f7267]">
              Read-only guidance for this pipeline stage.
            </DialogDescription>
          </DialogHeader>
          <div className="px-6 py-5">
            <div className="rounded-[24px] border border-[#e4ece6] bg-[#f8fbf9] p-4">
              {renderRuleContent(ruleStage?.rule)}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
