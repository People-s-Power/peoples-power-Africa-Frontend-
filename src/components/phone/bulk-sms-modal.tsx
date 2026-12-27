"use client"
import React, { useState, useEffect } from "react"
import { X, Plus, Loader2, Send } from "lucide-react"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useSendBulkSms } from "@/hooks/use-phone"
import type { BulkSmsResponse, PhoneNumber } from "@/types/phone"
import { toast } from "sonner"
import { ComposerInputWithTemplates } from "@/components/omnichannel/ComposerInputWithTemplates"

interface BulkSmsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  orgId: string
  selectedNumber: PhoneNumber
  recipients?: string[]
  title?: string
  onSent?: (payload: {
    recipients: string[]
    body: string
    result: BulkSmsResponse
  }) => Promise<void> | void
}

export function BulkSmsModal({
  open,
  onOpenChange,
  orgId,
  selectedNumber,
  recipients: initialRecipients = [""],
  title = "Bulk SMS",
  onSent,
}: BulkSmsModalProps) {
  const [recipients, setRecipients] = useState<string[]>(initialRecipients)
  const [body, setBody] = useState("")
  const [scheduleAt, setScheduleAt] = useState("")
  const initialRecipientsKey = initialRecipients.join("|")

  const { mutateAsync: sendBulk, isPending } = useSendBulkSms()

  // Update recipients when the modal opens with new recipients
  useEffect(() => {
    if (open && initialRecipients.length > 0) {
      setRecipients([...initialRecipients])
    }
  }, [open, initialRecipientsKey])

  const addRecipient = () => setRecipients((r) => [...r, ""])
  const removeRecipient = (i: number) => setRecipients((r) => r.filter((_, idx) => idx !== i))
  const updateRecipient = (i: number, value: string) =>
    setRecipients((r) => r.map((v, idx) => (idx === i ? value : v)))

  const handleSend = async () => {
    const validRecipients = recipients.map((r) => r.trim()).filter(Boolean)
    if (validRecipients.length === 0) {
      toast.error("Add at least one recipient")
      return
    }
    if (!body.trim()) {
      toast.error("Message body is required")
      return
    }

    try {
      const result = await sendBulk({
        orgId,
        phoneNumberId: selectedNumber._id,
        recipients: validRecipients,
        body: body.trim(),
        ...(scheduleAt ? { scheduleAt } : {}),
      })

      if (result.scheduled) {
        toast.success(`Bulk SMS scheduled for ${validRecipients.length} recipients`)
      } else {
        toast.success(`Sent: ${result.sent} · Failed: ${result.failed}`)
      }

      if (onSent) {
        try {
          await onSent({ recipients: validRecipients, body: body.trim(), result })
        } catch (callbackError) {
          console.error("Bulk SMS success handler failed:", callbackError)
        }
      }

      // Reset
      setRecipients([""])
      setBody("")
      setScheduleAt("")
      onOpenChange(false)
    } catch (err: any) {
      toast.error(err?.message || "Failed to send bulk SMS")
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-hidden rounded-3xl p-0">
        {/* Header */}
        <div className="border-b border-[#e5eee8] px-6 py-5">
          <h2 className="text-lg font-semibold text-[#00401C]">{title}</h2>
          <p className="mt-0.5 text-sm text-[#5f7267]">
            Send from <span className="font-medium">{selectedNumber.label || selectedNumber.phoneNumber}</span>
          </p>
        </div>

        <div className="overflow-y-auto p-6 space-y-5">
          {/* Recipients */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-medium text-[#5f7267]">
                Recipients ({recipients.filter(Boolean).length})
              </label>
              <button
                type="button"
                onClick={addRecipient}
                className="flex items-center gap-1 text-xs font-medium text-[#00401C] hover:underline"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
            <div className="flex gap-2 rounded-2xl border border-[#d8e3db] bg-[#f8fbf9] p-3 overflow-x-auto">
              {recipients.map((r, i) => (
                <div key={i} className="flex items-center gap-0 flex-shrink-0 rounded-xl border border-[#d8e3db] bg-white overflow-hidden">
                  <Input
                    type="tel"
                    value={r}
                    onChange={(e) => updateRecipient(i, e.target.value)}
                    placeholder="+14155552671"
                    className="flex-1 border-0 bg-white text-sm rounded-none"
                  />
                  {recipients.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRecipient(i)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center hover:bg-red-50 hover:text-red-500 border-l border-[#d8e3db]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Message */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#5f7267]">
              Message · {body.length} chars
            </label>
            <ComposerInputWithTemplates
              orgId={orgId}
              value={body}
              onChange={setBody}
              isTextarea
              placeholder="Type your message..."
              className="min-h-[100px] w-full rounded-2xl border border-[#d8e3db] bg-[#f8fbf9] text-sm resize-none p-3"
            />
            <p className="mt-1 text-[10px] text-[#8faa97]">
              160 chars = 1 SMS segment · longer messages split into multiple segments
            </p>
          </div>

          {/* Schedule */}
          {/* <div>
            <label className="mb-1.5 block text-xs font-medium text-[#5f7267]">
              Schedule for (optional)
            </label>
            <Input
              type="datetime-local"
              value={scheduleAt}
              onChange={(e) => setScheduleAt(e.target.value)}
              className="rounded-xl border-[#d8e3db] bg-[#f8fbf9] text-sm"
            />
          </div> */}
        </div>

        {/* Footer */}
        <div className="border-t border-[#e5eee8] bg-white px-6 py-4">
          <div className="flex items-center justify-between">
            <Button
              variant="ghost"
              onClick={() => onOpenChange(false)}
              className="rounded-xl text-sm text-[#5f7267]"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSend}
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-[#00401C] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#095a41]"
            >
              {isPending ? (
                <><Loader2 className="h-4 w-4 animate-spin" />Sending...</>
              ) : (
                <><Send color="white" className="h-4 w-4" />{scheduleAt ? "Schedule" : "Send Now"}</>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
