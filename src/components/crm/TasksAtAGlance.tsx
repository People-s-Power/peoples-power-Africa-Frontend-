import React from "react"
import { 
  Calendar, 
  Clock, 
  CheckCircle2
} from "lucide-react"
import { CrmActivityEvent, CrmOpportunity } from "@/types/crm"
import { cn } from "@/lib/utils"
import { format, isValid, parseISO } from "date-fns"

interface TasksAtAGlanceProps {
  opportunity: CrmOpportunity
  activities?: CrmActivityEvent[]
  tasks?: Array<{
    id: string
    summary: string
    dueAt?: string
    status?: string
    priority?: string
    assigneeName?: string
  }>
  onAddTask?: (summary: string) => void
  onManageQueue?: () => void
  isLoading?: boolean
}

export const TasksAtAGlance: React.FC<TasksAtAGlanceProps> = ({ 
  opportunity,
  activities = [],
  tasks = [],
  onManageQueue,
}) => {
  // Use live nextStep data
  const nextStep = opportunity.nextStep
  const handleOpenTasks = () => {
    onManageQueue?.()
  }

  const now = Date.now()
  const dueDate = nextStep?.dueAt ? parseISO(nextStep.dueAt) : null
  const hasValidDueDate = !!dueDate && isValid(dueDate)
  const dueMs = hasValidDueDate ? dueDate.getTime() - now : null
  const computedStatus = (nextStep?.status || "").toLowerCase() === "overdue"
    ? "overdue"
    : typeof dueMs === "number" && dueMs < 0
      ? "overdue"
      : (nextStep?.status || "pending")
  const severityLabel = computedStatus === "overdue" ? "Critical" : "Pending"
  const activityBlocker = activities.find((evt) => evt.type === "task" && String((evt.payload as any)?.owedBy || "").toLowerCase() === "them")
  const hasExternalBlocker = nextStep?.owedBy === "them" || !!activityBlocker
  const blockerTitle = nextStep?.owedBy === "them"
    ? (nextStep.summary || "Client Action Pending")
    : (String((activityBlocker?.payload as any)?.title || (activityBlocker?.payload as any)?.summary || "").trim() || "Client Action Pending")
  const blockerCopy = nextStep?.owedBy === "them"
    ? "Waiting on lead-side action before progress can continue."
    : (String((activityBlocker?.payload as any)?.note || (activityBlocker?.payload as any)?.body || "").trim() || "A client-side dependency is currently blocking this lead.")
  const taskOverview = React.useMemo(() => {
    const nowTs = Date.now()
    const total = tasks.length
    const completed = tasks.filter((task) => String(task.status || "").toLowerCase() === "completed").length
    const pending = tasks.filter((task) => {
      const status = String(task.status || "").toLowerCase()
      return status !== "completed"
    }).length
    const overdue = tasks.filter((task) => {
      const status = String(task.status || "").toLowerCase()
      if (status === "completed") return false
      if (!task.dueAt) return status === "overdue"
      const due = parseISO(task.dueAt)
      if (!isValid(due)) return status === "overdue"
      return due.getTime() < nowTs || status === "overdue"
    }).length
    const nextDueTask = tasks
      .filter((task) => {
        if (!task.dueAt) return false
        const due = parseISO(task.dueAt)
        return isValid(due)
      })
      .sort((a, b) => parseISO(String(a.dueAt)).getTime() - parseISO(String(b.dueAt)).getTime())[0]
    return { total, completed, pending, overdue, nextDueTask }
  }, [tasks])

  return (
    <div className="space-y-6">
      {/* Sidebar Section: Tasks */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden ring-4 ring-slate-50">
        <div className="p-4 border-b border-slate-100 bg-white">
          <h3 className="text-xs font-black uppercase tracking-widest text-[#00401C] flex items-center gap-2">
            Task at a Glance
          </h3>
        </div>

        <div className="p-4 space-y-4">
          {taskOverview.total > 0 ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleOpenTasks}
                  className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60 text-left transition-colors hover:bg-slate-100/80"
                >
                  <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Total</p>
                  <p className="text-lg font-black text-slate-900">{taskOverview.total}</p>
                </button>
                <button
                  type="button"
                  onClick={handleOpenTasks}
                  className="p-2.5 rounded-lg border border-slate-200 bg-emerald-50/40 text-left transition-colors hover:bg-emerald-100/70"
                >
                  <p className="text-[9px] font-black uppercase tracking-widest text-emerald-600">Pending</p>
                  <p className="text-lg font-black text-emerald-700">{taskOverview.pending}</p>
                </button>
                <button
                  type="button"
                  onClick={handleOpenTasks}
                  className="p-2.5 rounded-lg border border-slate-200 bg-rose-50/50 text-left transition-colors hover:bg-rose-100/70"
                >
                  <p className="text-[9px] font-black uppercase tracking-widest text-rose-600">Overdue</p>
                  <p className="text-lg font-black text-rose-700">{taskOverview.overdue}</p>
                </button>
                <button
                  type="button"
                  onClick={handleOpenTasks}
                  className="p-2.5 rounded-lg border border-slate-200 bg-indigo-50/40 text-left transition-colors hover:bg-indigo-100/70"
                >
                  <p className="text-[9px] font-black uppercase tracking-widest text-indigo-600">Completed</p>
                  <p className="text-lg font-black text-indigo-700">{taskOverview.completed}</p>
                </button>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 bg-white">
                <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">Next due</p>
                {taskOverview.nextDueTask?.dueAt ? (
                  <p className="text-[11px] font-bold text-slate-700">
                    {format(parseISO(taskOverview.nextDueTask.dueAt), "MMM d, yyyy")}
                  </p>
                ) : (
                  <p className="text-[11px] font-semibold text-slate-500">No due date set</p>
                )}
              </div>
            </div>
          ) : nextStep ? (
            <div className="p-4 rounded-xl border border-emerald-100 bg-emerald-50/20 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[9px] font-black text-emerald-600 uppercase tracking-widest block mb-1">Upcoming Task</span>
                  <h4 className="text-[13px] font-bold text-slate-800 leading-snug">{nextStep.summary}</h4>
                </div>
                <div className={cn(
                  "px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-widest shadow-sm",
                  computedStatus === "overdue" ? "bg-rose-500 text-white" : "bg-emerald-500 text-white"
                )}>
                  {computedStatus}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-bold">
                  <Calendar className="w-3 h-3 text-slate-400" />
                  {hasValidDueDate ? `Due ${format(dueDate as Date, "MMM d, yyyy")}` : "Due date missing"}
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                  <Clock className="w-3 h-3 text-slate-400" />
                  {computedStatus === "overdue" ? "Overdue" : "Active"}
                </div>
              </div>

              <div className="flex items-center gap-2 mt-2">
                <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 text-[9px] font-black rounded uppercase tracking-widest border border-indigo-100/50">
                  {nextStep.owedBy === "them" ? "Client Action" : "Owner Action"}
                </span>
                <span className="px-2 py-0.5 bg-amber-50 text-amber-700 text-[9px] font-black rounded uppercase tracking-widest border border-amber-100/50">{severityLabel}</span>
              </div>
            </div>
          ) : (
            <div className="py-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-slate-50 flex items-center justify-center mx-auto border border-slate-100 shadow-inner">
                <CheckCircle2 className="w-6 h-6 text-emerald-300" />
              </div>
              <p className="text-[10px] text-slate-400 font-black uppercase tracking-[0.2em] leading-relaxed">No Pending Actions</p>
            </div>
          )}

          <button
            type="button"
            onClick={onManageQueue}
            className="w-full py-3 bg-[#00401C] text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-[#095a41] transition-colors shadow-md shadow-emerald-900/10"
          >
            Manager Action Queue
          </button>
        </div>
      </div>

      {/* Sidebar Section: Waiting for Client */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-4 ring-4 ring-slate-50 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-slate-200/60">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
          <h3 className="text-xs font-black uppercase tracking-widest text-[#00401C]">External Blocker</h3>
        </div>
        
        {hasExternalBlocker ? (
          <div className="p-3 rounded-xl bg-amber-50/40 border border-amber-100/60">
            <h4 className="text-[11px] font-extrabold text-[#92400e] mb-1 uppercase tracking-tight">{blockerTitle}</h4>
            <p className="text-[11px] text-amber-700/80 font-medium leading-relaxed">{blockerCopy}</p>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-emerald-50/40 border border-emerald-100/60 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <p className="text-[11px] text-emerald-700 font-semibold">No external blockers at this time.</p>
          </div>
        )}
      </div>
    </div>
  )
}
