import React from "react"
import { AlertCircle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Board-level loading and error surfaces.
 *
 * The pipeline previously replaced the whole board with a text line while
 * loading and with a red card on any read failure. Both discard context the
 * user already had. These components exist so the board can keep its shape
 * while data arrives, and so a failed background refresh degrades to a banner
 * over still-valid data instead of a blank screen.
 */

const SKELETON_COLUMNS = 5
const SKELETON_CARDS_PER_COLUMN = [3, 2, 3, 1, 2]

/**
 * Placeholder block. `animate-pulse` is applied once at the container level so
 * every placeholder shimmers in phase rather than as dozens of separate
 * animations competing for paint budget.
 */
const bar = (className: string) => <div className={cn("rounded-full bg-slate-200/80", className)} />

function SkeletonCard() {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        {bar("h-3 w-3/5")}
        <div className="h-5 w-5 rounded-lg bg-slate-100" />
      </div>
      {bar("mt-3 h-2.5 w-2/5 bg-slate-100")}
      <div className="mt-4 flex items-center gap-2">
        <div className="h-5 w-16 rounded-full bg-slate-100" />
        <div className="h-5 w-12 rounded-full bg-slate-100" />
      </div>
    </div>
  )
}

/**
 * Mirrors the real board's column layout so the transition to loaded content
 * does not shift anything on screen.
 */
export function PipelineBoardSkeleton() {
  return (
    <div
      className="flex h-full min-h-0 flex-col gap-4 motion-safe:animate-pulse"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Loading your pipeline</span>

      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        {bar("h-8 w-56 rounded-xl")}
        <div className="flex items-center gap-3">
          <div className="h-11 w-64 rounded-2xl bg-slate-100" />
          <div className="h-11 w-40 rounded-2xl bg-slate-200/80" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-20 rounded-2xl border border-slate-200/70 bg-white" />
        ))}
      </div>

      <div className="grid min-h-0 flex-1 gap-3 overflow-hidden md:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: SKELETON_COLUMNS }).map((_, columnIndex) => (
          <div
            key={columnIndex}
            className={cn(
              "flex min-h-0 flex-col gap-3 rounded-2xl border border-slate-200/70 bg-slate-50/60 p-3",
              columnIndex > 2 && "hidden xl:flex",
              columnIndex === 2 && "hidden md:flex",
            )}
          >
            <div className="flex items-center justify-between">
              {bar("h-3 w-24")}
              <div className="h-5 w-6 rounded-md bg-slate-200/70" />
            </div>
            {Array.from({ length: SKELETON_CARDS_PER_COLUMN[columnIndex] ?? 2 }).map((__, cardIndex) => (
              <SkeletonCard key={cardIndex} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Non-blocking notice shown above the board. Used when a refresh fails but the
 * previously loaded leads are still on screen and still usable.
 */
export function BoardNotice({
  title,
  message,
  reference,
  onRetry,
  retrying,
  onDismiss,
}: {
  title: string
  message: string
  reference?: string
  onRetry?: () => void
  retrying?: boolean
  onDismiss?: () => void
}) {
  return (
    <div
      role="status"
      className="mb-3 flex flex-col gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-3">
        <AlertCircle className="mt-0.5 shrink-0 text-amber-600" size={16} />
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-widest text-amber-900">{title}</p>
          <p className="mt-0.5 text-sm font-medium leading-relaxed text-amber-900/80">{message}</p>
          {reference ? (
            <p className="mt-1 font-mono text-[10px] uppercase tracking-widest text-amber-700/70">Ref: {reference}</p>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
        {onDismiss ? (
          <Button
            variant="ghost"
            className="h-9 rounded-xl px-3 text-[10px] font-black uppercase tracking-widest text-amber-900/70 hover:bg-amber-100"
            onClick={onDismiss}
          >
            Dismiss
          </Button>
        ) : null}
        {onRetry ? (
          <Button
            className="h-9 gap-2 rounded-xl bg-amber-900 px-4 text-[10px] font-black uppercase tracking-widest text-white hover:bg-amber-800"
            disabled={retrying}
            onClick={onRetry}
          >
            <RefreshCw size={13} className={cn(retrying && "animate-spin")} />
            {retrying ? "Retrying" : "Retry"}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

/**
 * Subtle indicator that a background revalidation is in flight. Deliberately
 * quiet: the board stays interactive, so this must not read as a blocking state.
 */
export function BackgroundSyncIndicator({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden={!active}
      className={cn(
        "inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-[#5f7267] transition-opacity duration-300",
        active ? "opacity-100" : "opacity-0",
      )}
    >
      <RefreshCw size={11} className="animate-spin" />
      Syncing
    </span>
  )
}
