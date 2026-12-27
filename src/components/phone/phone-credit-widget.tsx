"use client"

import React, { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/router"
import { toast } from "sonner"
import {
  usePhoneCredits,
  useInitiateTopUp,
  useConfirmTopUp,
  phoneKeys,
} from "@/hooks/use-phone"
import { useQueryClient } from "@tanstack/react-query"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { Wallet, ArrowUpCircle, Phone, MessageSquare, AlertTriangle, Loader2 } from "lucide-react"
import { format } from "date-fns"

interface PhoneCreditWidgetProps {
  orgId: string
}

const PRESET_AMOUNTS = [5, 10, 25, 50]

export default function PhoneCreditWidget({ orgId }: PhoneCreditWidgetProps) {
  const router = useRouter()
  const { query } = router
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [customAmount, setCustomAmount] = useState<string>("")
  const [selectedPreset, setSelectedPreset] = useState<number | null>(null)

  const { data: creditsData, isLoading: creditsLoading } = usePhoneCredits(orgId)
  const initiateTopUp = useInitiateTopUp()
  const confirmTopUp = useConfirmTopUp()

  const balance = creditsData?.balance
  const transactions = creditsData?.transactions ?? []

  const effectiveAmount = useMemo(() => {
    if (selectedPreset) return selectedPreset
    const val = parseFloat(customAmount)
    if (!isNaN(val) && val > 0) return val
    return 0
  }, [selectedPreset, customAmount])

  const isValid = effectiveAmount >= 5

  useEffect(() => {
    const handleReturn = async () => {
      const creditPurchase = String(query.credit_purchase || "").trim()
      const gateway = String(query.gateway || "").trim() as "stripe" | "paystack"
      const reference = String(query.reference || query.session_id || "").trim()

      if (creditPurchase !== "success" || !reference) return

      try {
        await confirmTopUp.mutateAsync({ reference, gateway: gateway || "stripe" })
        toast.success("Phone credits added successfully!")
        queryClient.invalidateQueries({ queryKey: phoneKeys.credits(orgId) })
        const { credit_purchase, gateway: _, reference: __, session_id, ...rest } = query
        router.replace({ pathname: router.pathname, query: rest }, undefined, { shallow: true })
      } catch (err: any) {
        toast.error(err?.message || "Failed to confirm credit top-up")
      }
    }

    handleReturn()
  }, [query.credit_purchase, query.gateway, query.reference, query.session_id, orgId])

  const handleTopUp = async () => {
    if (!isValid) return
    try {
      const result = await initiateTopUp.mutateAsync({
        orgId,
        amountUsd: effectiveAmount,
      })
      if (result.gateway === "stripe" && result.checkoutUrl) {
        window.location.href = result.checkoutUrl
      } else if (result.gateway === "paystack" && result.authorizationUrl) {
        window.location.href = result.authorizationUrl
      } else {
        toast.error("Payment URL not available")
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to initiate top-up")
    }
  }

  const balanceColor =
    (balance?.balanceUsd ?? 0) > 5
      ? "text-green-600"
      : (balance?.balanceUsd ?? 0) >= 1
        ? "text-amber-500"
        : "text-red-500"

  const recentTransactions = transactions.slice(0, 5)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-[#00401C] shadow-sm ring-1 ring-[#d8e3db] transition hover:bg-[#f4f8f5]">
          <Wallet className="h-3.5 w-3.5" />
          <span className={cn(balanceColor)}>
            {(balance?.balanceUsd ?? 0) >= 0
              ? `$${(balance?.balanceUsd ?? 0).toFixed(2)}`
              : "—"}
          </span>
          <span className="text-[#5f7267]">Top Up</span>
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[#00401C]">
            <Wallet className="h-5 w-5" />
            Phone Credits
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-[#f8fbf9] px-4 py-3 ring-1 ring-[#d8e3db]">
            <div>
              <p className="text-xs text-[#5f7267]">Current Balance</p>
              <p className={cn("text-2xl font-semibold", balanceColor)}>
                {creditsLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  `$${(balance?.balanceUsd ?? 0).toFixed(2)}`
                )}
              </p>
            </div>
            {(balance?.balanceUsd ?? 0) < 1 && (
              <AlertTriangle className="h-5 w-5 text-red-500" />
            )}
          </div>

          <div>
            <Label className="text-sm font-medium text-[#00401C]">Add Credits</Label>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {PRESET_AMOUNTS.map((amount) => (
                <button
                  key={amount}
                  onClick={() => {
                    setSelectedPreset(amount)
                    setCustomAmount("")
                  }}
                  className={cn(
                    "rounded-lg px-3 py-2 text-sm font-medium transition",
                    selectedPreset === amount
                      ? "bg-[#00401C] text-white"
                      : "bg-white text-[#00401C] ring-1 ring-[#d8e3db] hover:bg-[#f4f8f5]",
                  )}
                >
                  ${amount}
                </button>
              ))}
            </div>
            <div className="mt-2">
              <Input
                type="number"
                min={5}
                placeholder="Custom amount (min $5)"
                value={customAmount}
                onChange={(e) => {
                  setCustomAmount(e.target.value)
                  setSelectedPreset(null)
                }}
                className="w-full"
              />
            </div>
          </div>

          <Button
            onClick={handleTopUp}
            disabled={!isValid || initiateTopUp.isPending}
            className="w-full bg-[#00401C] text-white hover:bg-[#095a41]"
          >
            {initiateTopUp.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <ArrowUpCircle className="mr-2 h-4 w-4" />
            )}
            Proceed to Payment
          </Button>

          {recentTransactions.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5f7267]">
                Recent Transactions
              </p>
              <div className="max-h-48 overflow-auto space-y-2 pr-1">
                {recentTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between rounded-lg bg-white px-3 py-2 ring-1 ring-[#e5eee8]"
                  >
                    <div className="flex items-center gap-2">
                      {tx.type === "topup" ? (
                        <ArrowUpCircle className="h-4 w-4 text-green-600" />
                      ) : tx.type === "sms_debit" ? (
                        <MessageSquare className="h-4 w-4 text-muted-foreground" />
                      ) : tx.type === "call_debit" ? (
                        <Phone className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Wallet className="h-4 w-4 text-muted-foreground" />
                      )}
                      <div>
                        <p className="text-xs font-medium text-[#00401C]">{tx.description || tx.type}</p>
                        <p className="text-[10px] text-[#5f7267]">
                          {format(new Date(tx.createdAt), "MMM d, yyyy h:mm a")}
                        </p>
                      </div>
                    </div>
                    <p
                      className={cn(
                        "text-xs font-semibold",
                        tx.type === "topup" ? "text-green-600" : "text-muted-foreground",
                      )}
                    >
                      {tx.type === "topup"
                        ? `+$${(tx.amountCents / 100).toFixed(2)}`
                        : `-$${(Math.abs(tx.amountCents) / 100).toFixed(2)}`}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
