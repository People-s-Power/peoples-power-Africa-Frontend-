import React, { useMemo } from "react"
import { AnimatePresence } from "framer-motion"
import { Inbox } from "lucide-react"
import { format, isAfter, isValid, parseISO, startOfToday } from "date-fns"
import { CrmActivityEvent } from "@/types/crm"
import { ActivityNode } from "./ActivityNode"

interface PipelineActivityTimelineProps {
  activities: CrmActivityEvent[]
  isLoading?: boolean
  onAction?: (action: string) => void
  memberMap?: Record<string, string>
  title?: string
  contactName?: string
  contactPhone?: string
}

interface ActivityGroup {
  label: string
  activities: CrmActivityEvent[]
  isUpcoming?: boolean
}

export const PipelineActivityTimeline: React.FC<PipelineActivityTimelineProps> = ({
  activities,
  isLoading,
  onAction,
  memberMap,
  title,
  contactName,
  contactPhone,
}) => {
  void onAction
  void title

  const resolveActorNameFromMap = (event: CrmActivityEvent) => {
    if (!memberMap) return undefined
    const payload = (event as any)?.payload || {}
    const actorKeys = [
      (event as any)?.actorId,
      payload?.actorId,
      payload?.performedById,
      payload?.createdByUserId,
      payload?.createdById,
      payload?.authorId,
      payload?.userId,
      payload?.operatorId,
      payload?.createdBy?._id,
      payload?.createdBy?.id,
      payload?.author?._id,
      payload?.author?.id,
      payload?.user?._id,
      payload?.user?.id,
    ]
      .map((v) => String(v || "").trim())
      .filter(Boolean)

    for (const key of actorKeys) {
      if (memberMap[key]) return memberMap[key]
    }
    return undefined
  }

  const groupedActivities = useMemo(() => {
    const today = startOfToday()
    const toDate = (value: string) => {
      const parsed = parseISO(value)
      return isValid(parsed) ? parsed : null
    }
    const sorted = [...activities].sort((a, b) => {
      const ad = toDate(a.createdAt)
      const bd = toDate(b.createdAt)
      if (!ad && !bd) return 0
      if (!ad) return 1
      if (!bd) return -1
      return bd.getTime() - ad.getTime()
    })
    const groups: ActivityGroup[] = []

    const upcoming = sorted.filter((a) => {
      const dt = toDate(a.createdAt)
      return dt ? isAfter(dt, today) : false
    })
    if (upcoming.length > 0) {
      groups.push({
        label: "Upcoming",
        activities: upcoming.sort((a, b) => {
          const ad = toDate(a.createdAt)
          const bd = toDate(b.createdAt)
          if (!ad && !bd) return 0
          if (!ad) return 1
          if (!bd) return -1
          return bd.getTime() - ad.getTime()
        }),
        isUpcoming: true
      })
    }

    const past = sorted.filter((a) => {
      const dt = toDate(a.createdAt)
      return dt ? !isAfter(dt, today) : true
    })
    past.forEach((activity) => {
      const parsed = toDate(activity.createdAt)
      const monthLabel = parsed ? format(parsed, "MMMM yyyy") : "Unknown Date"
      let group = groups.find((g) => g.label === monthLabel)
      if (!group) {
        group = { label: monthLabel, activities: [] }
        groups.push(group)
      }
      group.activities.push(activity)
    })

    return groups
  }, [activities])

  return (
    <div className="space-y-6">
      <div className="rounded-2xl p-1">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-24 space-y-4">
            <div className="w-10 h-10 border-4 border-slate-100 border-t-slate-800 rounded-full animate-spin" />
            <p className="text-sm text-slate-400 font-bold uppercase tracking-widest italic animate-pulse">Retrieving history...</p>
          </div>
        ) : groupedActivities.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-20 h-20 rounded-full bg-slate-50 flex items-center justify-center mb-6">
              <Inbox className="w-10 h-10 text-slate-200" />
            </div>
            <h4 className="text-slate-900 font-bold text-lg mb-2">Clean Slate</h4>
            <p className="text-sm text-slate-500 max-w-sm">No activities have been recorded yet. Start by adding a note or changing a stage.</p>
          </div>
        ) : (
          <div className="relative pl-8 md:pl-10">
            <div className="absolute left-3 md:left-4 top-0 bottom-0 w-[1.5px] bg-slate-300/90" />

            <div className="space-y-8">
              <AnimatePresence mode="popLayout">
                {groupedActivities.map((group) => (
                  <section key={group.label} className="relative">
                    <div className="mb-3 flex items-center gap-3">
                      <div className="absolute -left-[22px] md:-left-[26px] h-4 w-4 rounded-full border-2 border-white bg-slate-300 shadow-sm" />
                      <h4 className="text-lg font-semibold text-slate-700 tracking-tight">{group.label}</h4>
                      <div className="h-px flex-1 bg-slate-200" />
                    </div>

                    <div className="space-y-2.5 md:space-y-3">
                      {group.activities.map((event) => (
                        <ActivityNode
                          key={event.id}
                          event={event}
                          actorName={resolveActorNameFromMap(event)}
                          isUpcoming={!!group.isUpcoming}
                          contactName={contactName}
                          contactPhone={contactPhone}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </AnimatePresence>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
