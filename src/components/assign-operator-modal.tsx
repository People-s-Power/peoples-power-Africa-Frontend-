import React, { useEffect, useMemo, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog"
import { useRouter } from "next/router"
import { Operator } from "@/types/messages"
import { useApiQuery } from "@/hooks/backend-api-query"
import { request } from "@/hooks/backend-api-query"
import { Loader2 } from "lucide-react"

type AssignmentBanner = {
  type: "success" | "info" | "error"
  message: string
}

export default function AssignOperatorModal({
  open,
  setOpen,
  socket,
  dmId,
  orgId,
  channel = "native",
  conversationId,
  assignedOperatorId,
  conversationLabel,
  onAssignmentChange,
}: {
  open: boolean
  setOpen: (open: boolean) => void
  socket?: any
  dmId?: string
  orgId: string | null
  channel?: "native" | "whatsapp" | "sms" | "email" | "telegram" | "facebook" | "instagram" | "twitter"
  conversationId?: string
  assignedOperatorId?: string | null
  conversationLabel?: string
  onAssignmentChange?: (operatorId: string | null) => void
}) {
  const router = useRouter()
  const [pendingOperatorId, setPendingOperatorId] = useState<string | null>(null)
  const [banner, setBanner] = useState<AssignmentBanner | null>(null)
  const [localAssignedOperatorId, setLocalAssignedOperatorId] = useState<string | null>(assignedOperatorId || null)

  useEffect(() => {
    if (open) {
      setLocalAssignedOperatorId(assignedOperatorId || null)
      setBanner(null)
    }
  }, [open, assignedOperatorId])

  const {
    data: operators,
    isLoading: loadingOrgs,
    error,
  } = useApiQuery<Operator[]>(
    orgId ? [orgId, "organization", "operators"] : null,
    orgId ? `/organization/${orgId}/operators` : null
  )

  const assignedOperatorName = useMemo(() => {
    return operators?.find((operator) => operator._id === localAssignedOperatorId)?.name || ""
  }, [localAssignedOperatorId, operators])

  const updateAssignmentState = (nextOperatorId: string | null) => {
    setLocalAssignedOperatorId(nextOperatorId)
    onAssignmentChange?.(nextOperatorId)
  }

  const handleToggle = async (operatorId: string) => {
    if (!operatorId) return
    if (!orgId) {
      setBanner({ type: "error", message: "Missing organization context." })
      return
    }

    const isUnassign = String(localAssignedOperatorId || "") === String(operatorId)
    setPendingOperatorId(operatorId)
    setBanner(null)

    const action = isUnassign ? "unassign" : "assign"

    const applySuccess = (assignmentStatus?: string) => {
      setPendingOperatorId(null)
      updateAssignmentState(isUnassign ? null : operatorId)
      setBanner({
        type: "success",
        message:
          action === "unassign"
            ? `${assignedOperatorName || "The operator"} unassigned successfully. The auto-created task was archived as cancelled.`
            : `Task assigned successfully to ${operators?.find((o) => o._id === operatorId)?.name || "the operator"}.`
      })
      if (assignmentStatus && assignmentStatus !== "assigned" && assignmentStatus !== "unassigned") {
        setBanner({
          type: "info",
          message: "Assignment state already matched the selected operator."
        })
      }
    }

    try {
      if (channel === "native") {
        if (!dmId || !socket) {
          throw new Error("Missing conversation or socket connection")
        }

        socket.emit(
          isUnassign ? "unassign_from_operator" : "assign_to_operator",
          {
            dmId,
            operatorId,
            orgId,
          },
          (response: any) => {
            if (response?.error) {
              setBanner({ type: "error", message: response.error || "Failed to update assignment." })
              setPendingOperatorId(null)
              return
            }
            applySuccess(response?.assignmentStatus)
          }
        )
      } else {
        if (!conversationId) {
          throw new Error("Missing conversation information")
        }

        const response = await request(`/omnichannel/assign?orgId=${orgId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orgId,
            channel,
            conversationId,
            operatorId,
            action,
          }),
        })
        applySuccess(response?.assignmentStatus)
      }
    } catch (err: unknown) {
      const e = err as { message?: string }
      setBanner({ type: "error", message: e.message || "Failed to update assignment." })
      setPendingOperatorId(null)
    }
  }

  const bannerClassName =
    banner?.type === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : banner?.type === "info"
        ? "border-blue-200 bg-blue-50 text-blue-800"
        : "border-rose-200 bg-rose-50 text-rose-800"

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Assign Conversation to Operator</DialogTitle>
          <DialogDescription className="pt-2">
            Assigning creates a task, notifies the operator in-app, and sends them a detailed email.
            {conversationLabel ? <span className="block pt-1 text-xs text-slate-500">Conversation: {conversationLabel}</span> : null}
          </DialogDescription>
        </DialogHeader>

        {banner ? (
          <div className={`rounded-2xl border px-4 py-3 text-sm ${bannerClassName}`}>
            {banner.message}
          </div>
        ) : null}

        <div className="grid gap-4 py-2">
          {!router.isReady || !orgId ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
              Loading organization...
            </div>
          ) : loadingOrgs ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-[#0B6E4F]" />
            </div>
          ) : !error && operators && operators.length > 0 ? (
            <div className="max-h-[320px] overflow-y-auto space-y-2 pr-1">
              {operators.map((operator) => {
                const isAssigned = String(localAssignedOperatorId || "") === String(operator._id)
                const isPending = pendingOperatorId === operator._id

                return (
                  <div
                    key={operator._id}
                    className={`flex items-center justify-between gap-3 rounded-2xl border px-3 py-3 transition ${
                      isAssigned ? "border-rose-200 bg-rose-50/80" : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">{operator.name}</div>
                      <div className="truncate text-xs text-slate-500">
                        {isAssigned ? "Currently assigned" : "Available for assignment"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggle(operator._id)}
                      disabled={Boolean(pendingOperatorId)}
                      className={`inline-flex min-w-[96px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-70 ${
                        isAssigned
                          ? "bg-rose-600 text-white hover:bg-rose-700"
                          : "bg-[#18C73E] text-[#00401C] hover:bg-[#095a41]"
                      }`}
                    >
                      {isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : null}
                      {isAssigned ? "Unassign" : "Assign"}
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
              No operators available.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
