"use client"

import React, { useEffect, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2, ShieldCheck, AlertCircle, Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { submitTwitterXChatPin, twitterDmKeys } from "@/hooks/use-twitter-dm"

interface Props {
  orgId: string
  needsPin: boolean
}

export function TwitterDmPinPrompt({ orgId, needsPin }: Props) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [pin, setPin] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Auto-open once whenever a PIN becomes required (fresh connect, or a
  // reconnect that surfaces it again) — but don't fight the user if they've
  // deliberately closed it; the banner button below lets them reopen it.
  useEffect(() => {
    if (needsPin) setOpen(true)
  }, [needsPin, orgId])

  if (!needsPin) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pin.trim() || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const result = await submitTwitterXChatPin(orgId, pin.trim())
      if (result.success) {
        setPin("")
        setOpen(false)
        queryClient.invalidateQueries({ queryKey: ["twitter-status", orgId] })
        queryClient.invalidateQueries({ queryKey: twitterDmKeys.conversations(orgId) })
      } else {
        setError(
          result.guessesRemaining != null
            ? `Incorrect PIN — ${result.guessesRemaining} attempt${result.guessesRemaining === 1 ? "" : "s"} remaining before this account locks out.`
            : "Incorrect PIN.",
        )
      }
    } catch (err: unknown) {
      const e2 = err as { message?: string }
      setError(e2.message || "Failed to submit PIN")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
        <div className="flex items-center gap-1.5">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>Encrypted messages are locked until the X account&rsquo;s PIN is verified.</span>
        </div>
        <Button size="sm" variant="outline" className="h-6 border-amber-300 bg-white text-xs text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-zinc-900" onClick={() => setOpen(true)}>
          Enter PIN
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
              <ShieldCheck className="h-5 w-5 text-primary" />
            </div>
            <DialogTitle>Verify encrypted messaging PIN</DialogTitle>
            <DialogDescription>
              This X account already has end-to-end encrypted messages enabled, set up directly in the X app. To let
              People Power read and send messages for it, enter the PIN that was used to set that up. Your PIN is sent
              securely and never shown or stored in plain text — only People Power&rsquo;s backend uses it to unlock the
              account&rsquo;s encryption keys.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-3">
            <Input
              autoFocus
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Enter PIN"
              disabled={submitting}
            />
            {error && (
              <div className="flex items-start gap-1.5 rounded-md bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={submitting}>
                Not now
              </Button>
              <Button type="submit" disabled={!pin.trim() || submitting}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
