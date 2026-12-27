"use client"
import React, { useEffect, useState } from "react"
import { useRecoilValue } from "recoil"
import { UserAtom } from "@/atoms/UserAtom"
import { Phone, MessageSquare, PhoneCall, Send, Loader2, CheckCircle2 } from "lucide-react"
import { MessagingTabs } from "@/components/messagingTab"
import { PhoneNumberList } from "./phone-number-list"
import { BuyNumberModal } from "./buy-number-modal"
import { SmsConversationList } from "./sms-conversation-list"
import { SmsChatView } from "./sms-chat-view"
import { PhoneCallUI } from "./phone-call-ui"
import { BulkSmsModal } from "./bulk-sms-modal"
import { NewSmsModal } from "./new-sms-modal"
import PhoneCreditWidget from "./phone-credit-widget"
import { useOrgPhoneNumbers, useSmsConversations, useConfirmPurchase } from "@/hooks/use-phone"
import { usePhoneSocket } from "@/hooks/use-phone-socket"
import type { PhoneNumber, SmsConversation } from "@/types/phone"
import { useRouter } from "next/router"
import { toast } from "sonner"

type PhoneTab = "sms" | "calls"

interface PhoneMessageComponentProps {
  orgId?: string
  showTabs?: boolean
  forceTab?: PhoneTab
  hideTabs?: boolean
}

export default function PhoneMessageComponent({
  orgId,
  showTabs = true,
  forceTab,
  hideTabs = false,
}: PhoneMessageComponentProps): JSX.Element {
  const user = useRecoilValue(UserAtom)
  const router = useRouter()
  const { query } = router
  const [selectedNumber, setSelectedNumber] = useState<PhoneNumber | null>(null)
  const [selectedConversation, setSelectedConversation] = useState<SmsConversation | null>(null)
  const [activeTab, setActiveTab] = useState<PhoneTab>(forceTab || (query.subtab as any) || "sms")
  const [buyModalOpen, setBuyModalOpen] = useState(false)
  const [bulkSmsOpen, setBulkSmsOpen] = useState(false)
  const [newSmsOpen, setNewSmsOpen] = useState(false)
  const [isConfirmingPurchase, setIsConfirmingPurchase] = useState(false)
  const [purchaseSuccess, setPurchaseSuccess] = useState(false)

  const confirmPurchaseMutation = useConfirmPurchase()

  // Handle purchase success redirect from payment providers
  useEffect(() => {
    const handlePurchaseCallback = async () => {
      const purchaseStatus = String(query.purchase || "").trim()
      const gateway = String(query.gateway || "").trim() as 'paystack' | 'stripe'
      const reference = String(query.reference || query.session_id || "").trim()

      if (purchaseStatus !== "success" || !gateway || !reference) return

      setIsConfirmingPurchase(true)

      try {
        // Try to confirm immediately
        const result = await confirmPurchaseMutation.mutateAsync({ reference, gateway })
        if (result.success) {
          setPurchaseSuccess(true)
          toast.success("Phone number purchased successfully!")
          // Clear query params
          const { purchase, gateway: _, reference: __, session_id, ...rest } = query
          router.replace({ pathname: router.pathname, query: rest }, undefined, { shallow: true })
        } else {
          // Payment might not be confirmed yet — start polling
          toast.info("Confirming your payment... This may take a few seconds.")
          startPollingForActivation()
        }
      } catch (error: any) {
        // If confirmation fails, start polling — webhook might be delayed
        toast.info("Confirming your payment... This may take a few seconds.")
        startPollingForActivation()
      } finally {
        setIsConfirmingPurchase(false)
      }
    }

    handlePurchaseCallback()
  }, [query.purchase, query.gateway, query.reference, query.session_id])

  // Poll for number activation when there's a pending number
  const [isPolling, setIsPolling] = useState(false)
  const { data: numbersData, refetch: refetchNumbers } = useOrgPhoneNumbers(orgId)

  const startPollingForActivation = () => {
    if (isPolling) return
    setIsPolling(true)

    let attempts = 0
    const maxAttempts = 30 // Poll for up to 5 minutes (30 * 10s)

    const pollInterval = setInterval(async () => {
      attempts++

      // Refetch numbers
      const result = await refetchNumbers()
      const currentNumbers = result?.data?.numbers || numbersData?.numbers || []

      // Check if any number is now active
      const hasActiveNumber = currentNumbers.some((n: PhoneNumber) => n.status === 'active')
      const hasPendingNumber = currentNumbers.some((n: PhoneNumber) => n.status === 'pending')

      if (hasActiveNumber) {
        clearInterval(pollInterval)
        setIsPolling(false)
        setPurchaseSuccess(true)
        toast.success("Phone number activated successfully!")
        // Clear query params
        const { purchase, gateway: _, reference: __, session_id, ...rest } = query
        router.replace({ pathname: router.pathname, query: rest }, undefined, { shallow: true })
      } else if (!hasPendingNumber || attempts >= maxAttempts) {
        clearInterval(pollInterval)
        setIsPolling(false)
        if (!hasActiveNumber) {
          toast.error("Payment confirmation is taking longer than expected. Please check your payment status or contact support.")
        }
      }
    }, 10000) // Poll every 10 seconds
  }

  // Real-time updates
  usePhoneSocket(orgId, !!orgId && !!user?.id)

  const { data: conversationsData } = useSmsConversations(orgId || "", selectedNumber?._id || "")
  const numbers = numbersData?.numbers ?? []

  useEffect(() => {
    if (query.subtab === "sms" || query.subtab === "calls") {
      setActiveTab(query.subtab as any)
    }
  }, [query.subtab])

  useEffect(() => {
    if (activeTab === "sms" && query.phone && conversationsData?.conversations && !selectedConversation) {
      const phone = String(query.phone).replace(/\D/g, "")
      const found = conversationsData.conversations.find(c =>
        c.contactPhone.replace(/\D/g, "") === phone
      )
      if (found) {
        setSelectedConversation(found)
      }
    }
  }, [activeTab, query.phone, conversationsData?.conversations])

  // Auto-select the first active number when numbers load
  useEffect(() => {
    if (!selectedNumber && numbers.length > 0) {
      const firstActive = numbers.find((n) => n.status === "active") || numbers[0]
      if (firstActive) setSelectedNumber(firstActive)
    }
  }, [numbers, selectedNumber])

  // Reset conversation when number changes
  useEffect(() => {
    setSelectedConversation(null)
  }, [selectedNumber?._id])

  // Reset conversation when switching to calls tab
  useEffect(() => {
    if (activeTab === "calls") setSelectedConversation(null)
  }, [activeTab])

  if (!user?.id || !orgId) {
    return (
      <div className={`flex items-center justify-center ${showTabs ? "h-[calc(100vh-64px)]" : "h-full min-h-0"}`}>
        <p className="text-sm text-[#5f7267]">Please select an organization to access Phone.</p>
      </div>
    )
  }

  // Show purchase confirmation overlay
  if (isConfirmingPurchase || purchaseSuccess || isPolling) {
    return (
      <div className={`flex items-center justify-center ${showTabs ? "h-[calc(100vh-64px)]" : "h-full min-h-0"}`}>
        <div className="flex flex-col items-center gap-4 p-8 text-center">
          {isConfirmingPurchase || isPolling ? (
            <>
              <Loader2 className="h-12 w-12 animate-spin text-[#00401C]" />
              <h2 className="text-xl font-semibold text-[#00401C]">
                {isConfirmingPurchase ? "Confirming your purchase..." : "Activating your phone number..."}
              </h2>
              <p className="text-sm text-[#5f7267]">
                {isConfirmingPurchase
                  ? "Please wait while we confirm your payment."
                  : "Your payment was successful. We're activating your phone number now. This usually takes a few seconds."}
              </p>
            </>
          ) : (
            <>
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
                <CheckCircle2 className="h-8 w-8 text-green-600" />
              </div>
              <h2 className="text-xl font-semibold text-[#00401C]">Purchase Successful!</h2>
              <p className="text-sm text-[#5f7267]">Your phone number has been activated.</p>
              <button
                onClick={() => setPurchaseSuccess(false)}
                className="mt-4 rounded-xl bg-[#00401C] px-6 py-2 text-sm font-medium text-white"
              >
                Continue
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className={showTabs ? "" : "h-full min-h-0"}>
      {showTabs ? (
        <MessagingTabs enableExternalChannels orgIdForExternalChannels={orgId} />
      ) : null}

      <div
        className={`flex w-full overflow-hidden bg-white ${
          showTabs ? "h-[calc(100vh-165px)]" : "h-full min-h-0"
        }`}
      >
        <div className="hidden w-[220px] shrink-0 border-r border-[#e5eee8] lg:flex lg:flex-col">
          <PhoneNumberList
            orgId={orgId}
            selectedNumberId={selectedNumber?._id ?? null}
            onSelectNumber={setSelectedNumber}
            onBuyNumber={() => setBuyModalOpen(true)}
          />
        </div>

        {selectedNumber ? (
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="lg:hidden shrink-0 border-b border-[#e5eee8] bg-white p-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-[#5f7267] uppercase tracking-wider">Active Phone Number</label>
                <select
                  value={selectedNumber?._id || ""}
                  onChange={(e) => {
                    const num = numbers.find((n) => n._id === e.target.value)
                    if (num) setSelectedNumber(num)
                  }}
                  className="w-full rounded-xl border border-[#d8e3db] bg-[#f8fbf9] px-3 py-2 text-sm font-medium text-[#00401C] outline-none transition focus:border-warning focus:ring-1 focus:ring-warning"
                >
                  {numbers.map((n) => (
                    <option key={n._id} value={n._id}>
                      {n.phoneNumber} {n.friendlyName ? `(${n.friendlyName})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {hideTabs && activeTab === "sms" && (
              <div className="shrink-0 flex items-center justify-between border-b border-[#e5eee8] bg-[#f8fbf9] px-4 py-2">
                <div>
                  <p className="text-sm font-semibold text-[#00401C]">SMS</p>
                  <p className="text-xs text-[#5f7267]">Pick a contact and start a text conversation</p>
                </div>
                <PhoneCreditWidget orgId={orgId || ""} />
                <button
                  onClick={() => setNewSmsOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#00401C] px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-[#095a41]"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-white" color="white" />
                  New SMS
                </button>
              </div>
            )}
            {!hideTabs && (
              <div className="shrink-0 flex items-center justify-between border-b border-[#e5eee8] bg-[#f8fbf9] px-4 py-2">
                <div className="flex items-center gap-3">
                  <PhoneCreditWidget orgId={orgId || ""} />
                  <div className="flex gap-1">
                    <button
                    onClick={() => setActiveTab("sms")}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                      activeTab === "sms"
                        ? "bg-white text-[#00401C] shadow-sm ring-1 ring-[#d8e3db]"
                        : "text-[#5f7267] hover:bg-white/80"
                    }`}
                  >
                    <MessageSquare className="h-4 w-4" />
                    SMS
                  </button>
                  <button
                    onClick={() => setActiveTab("calls")}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                      activeTab === "calls"
                        ? "bg-white text-[#00401C] shadow-sm ring-1 ring-[#d8e3db]"
                        : "text-[#5f7267] hover:bg-white/80"
                    }`}
                  >
                    <PhoneCall className="h-4 w-4" />
                    Calls
                  </button>
                </div>
                </div>

                {activeTab === "sms" && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setNewSmsOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#00401C] px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-[#095a41]"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-white" color="white" />
                      New SMS
                    </button>
                    <button
                      onClick={() => setBulkSmsOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#d8e3db] bg-white px-3 py-1.5 text-xs font-medium text-[#00401C] transition hover:bg-[#f4f8f5]"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Bulk SMS
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeTab === "sms" && (
              <div className="relative flex min-h-0 flex-1 overflow-hidden">
                <div className="h-full w-full shrink-0 border-r border-[#e5eee8] lg:w-[320px]">
                  <SmsConversationList
                    orgId={orgId}
                    selectedNumber={selectedNumber}
                    selectedConversationId={selectedConversation?.id ?? null}
                    onSelectConversation={setSelectedConversation}
                  />
                </div>

                <div className="relative hidden min-h-0 flex-1 lg:flex lg:flex-col">
                  {selectedConversation ? (
                    <SmsChatView
                      orgId={orgId}
                      conversation={selectedConversation}
                      selectedNumber={selectedNumber}
                      onClose={() => setSelectedConversation(null)}
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                      <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-[28px] bg-[linear-gradient(180deg,#ffffff_0%,#f2f7f4_100%)] shadow-[0_14px_34px_rgba(16,24,40,0.08)] ring-1 ring-[#d8e3db]">
                        <MessageSquare className="h-9 w-9 text-[#00401C] opacity-30" />
                      </div>
                      <h2 className="text-xl font-semibold text-[#00401C]">Select a conversation</h2>
                      <p className="mt-2 max-w-xs text-sm text-[#5f7267]">
                        Choose a conversation from the left to read and reply to SMS messages.
                      </p>
                    </div>
                  )}
                </div>

                {selectedConversation && (
                  <div className="absolute inset-0 z-10 flex flex-col bg-white lg:hidden">
                    <SmsChatView
                      orgId={orgId}
                      conversation={selectedConversation}
                      selectedNumber={selectedNumber}
                      onClose={() => setSelectedConversation(null)}
                    />
                  </div>
                )}
              </div>
            )}

            {activeTab === "calls" && (
              <div className="min-h-0 flex-1 overflow-hidden">
                <PhoneCallUI orgId={orgId} selectedNumber={selectedNumber} />
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-[28px] bg-[linear-gradient(180deg,#ffffff_0%,#f2f7f4_100%)] shadow-[0_14px_34px_rgba(16,24,40,0.08)] ring-1 ring-[#d8e3db]">
              <Phone className="h-9 w-9 text-[#00401C] opacity-30" />
            </div>
            <h2 className="text-xl font-semibold text-[#00401C]">
              {numbers.length === 0 ? "No phone numbers yet" : "Select a number"}
            </h2>
            <p className="mt-2 max-w-xs text-sm text-[#5f7267]">
              {numbers.length === 0
                ? "Buy a virtual phone number to start sending SMS and making calls."
                : "Choose a phone number from the sidebar to see its conversations and calls."}
            </p>
            {numbers.length === 0 && (
              <button
                onClick={() => setBuyModalOpen(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#00401C] px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-[#095a41]"
              >
                <Phone className="h-4 w-4" />
                Buy a Phone Number
              </button>
            )}
          </div>
        )}
      </div>

      <BuyNumberModal
        open={buyModalOpen}
        onOpenChange={setBuyModalOpen}
        orgId={orgId}
      />

      {selectedNumber && (
        <>
          <BulkSmsModal
            open={bulkSmsOpen}
            onOpenChange={setBulkSmsOpen}
            orgId={orgId}
            selectedNumber={selectedNumber}
          />
          <NewSmsModal
            open={newSmsOpen}
            onOpenChange={setNewSmsOpen}
            orgId={orgId}
            selectedNumber={selectedNumber}
            onSent={(phone) => {
              if (conversationsData?.conversations) {
                const found = conversationsData.conversations.find(c =>
                  c.contactPhone.replace(/\D/g, "") === phone.replace(/\D/g, "")
                )
                if (found) {
                  setSelectedConversation(found)
                }
              }
            }}
          />
        </>
      )}
    </div>
  )
}
