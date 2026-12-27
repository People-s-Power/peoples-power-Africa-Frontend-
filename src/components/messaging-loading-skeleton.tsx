import React from "react"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * Shown while a channel's connection status is still being fetched — replaces
 * the old behavior of flashing the "Connect this platform" card first (status
 * defaults to falsy while loading) and only switching to the real, already-
 * connected chat UI a moment later.
 */
export function MessagingLoadingSkeleton({ showTabs = true }: { showTabs?: boolean }) {
  return (
    <div className={`flex w-full overflow-hidden bg-background ${showTabs ? "h-[calc(100vh-165px)]" : "h-full min-h-0"}`}>
      <div className="hidden h-full w-[380px] shrink-0 flex-col gap-px overflow-hidden border-r p-4 lg:flex">
        <Skeleton className="mb-4 h-6 w-32" />
        <Skeleton className="mb-4 h-9 w-full" />
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 py-3">
            <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden flex-1 items-center justify-center lg:flex">
        <Skeleton className="h-16 w-16 rounded-full" />
      </div>
      <div className="flex w-full flex-col gap-px overflow-hidden p-4 lg:hidden">
        <Skeleton className="mb-4 h-6 w-32" />
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 py-3">
            <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
