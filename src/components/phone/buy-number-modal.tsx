"use client"
import React, { useState } from "react"
import { Search, Phone, Loader2, CheckCircle2, Mic, MessageSquare, Globe, Hash, Tag } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useAvailablePhoneNumbers, useInitiatePurchase } from "@/hooks/use-phone"
import type { AvailablePhoneNumber } from "@/types/phone"
import { toast } from "sonner"

interface BuyNumberModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    orgId: string
}

const COUNTRIES = [
    { code: "US", name: "United States" },
    { code: "GB", name: "United Kingdom" },
    { code: "CA", name: "Canada" },
    { code: "AU", name: "Australia" },
    { code: "DE", name: "Germany" },
    { code: "FR", name: "France" },
]

const NUMBER_TYPES = [
    { value: "local", label: "Local" },
    { value: "toll-free", label: "Toll-Free" },
    { value: "mobile", label: "Mobile" },
] as const

export function BuyNumberModal({ open, onOpenChange, orgId }: BuyNumberModalProps) {
    const [country, setCountry] = useState("US")
    const [numberType, setNumberType] = useState<"local" | "toll-free" | "mobile" | "national">("local")
    const [areaCode, setAreaCode] = useState("")
    const [contains, setContains] = useState("")
    const [searchParams, setSearchParams] = useState<null | {
        country: string
        numberType: "local" | "toll-free" | "mobile" | "national"
        areaCode?: string
        contains?: string
    }>(null)
    const [selectedNumber, setSelectedNumber] = useState<AvailablePhoneNumber | null>(null)
    const [label, setLabel] = useState("")
    const [purchasingNumber, setPurchasingNumber] = useState<string | null>(null)

    const { data: searchResults, isFetching: isSearching } = useAvailablePhoneNumbers(
        orgId,
        searchParams,
    )

    const { mutateAsync: initiatePurchase } = useInitiatePurchase()

    const handleSearch = () => {
        setSelectedNumber(null)
        setSearchParams({
            country,
            numberType,
            ...(areaCode.trim() ? { areaCode: areaCode.trim() } : {}),
            ...(contains.trim() ? { contains: contains.trim() } : {}),
        })
    }

    const handlePurchase = async (number: AvailablePhoneNumber) => {
        setPurchasingNumber(number.phoneNumber)
        try {
            const result = await initiatePurchase({
                orgId,
                phoneNumber: number.phoneNumber,
                label: label.trim() || undefined,
                country: number.country,
                numberType: searchParams!.numberType,
                monthlyRateUsd: number.monthlyRate,
            })
            // Redirect based on gateway
            if (result.gateway === 'stripe' && result.checkoutUrl) {
                window.location.href = result.checkoutUrl
            } else if (result.gateway === 'paystack' && result.authorizationUrl) {
                window.location.href = result.authorizationUrl
            } else {
                toast.error("No checkout URL received from payment provider")
                setPurchasingNumber(null)
            }
        } catch (err: any) {
            toast.error(err?.message || "Failed to initiate purchase")
            setPurchasingNumber(null)
        }
    }

    const numbers = searchResults?.numbers ?? []

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl p-0 border-none shadow-2xl">

                {/* Header - Fixed */}
                <div className="shrink-0 border-b border-[#e5eee8] bg-white px-6 py-5">
                    <DialogTitle className="text-xl font-bold text-[#00401C]">Get a New Number</DialogTitle>
                    <p className="mt-1 text-sm text-[#5f7267]">Find and activate a dedicated line for your team.</p>
                </div>

                {/* Scrollable Container */}
                <div className="flex flex-1 flex-col overflow-y-auto bg-[#fbfdfb]">

                    {/* Filter Section - Stays at top of scroll */}
                    <div className="p-6 pb-2">
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold uppercase tracking-wider text-[#5f7267]">Country</label>
                                <Select value={country} onValueChange={setCountry}>
                                    <SelectTrigger className="h-10 rounded-xl border-[#d8e3db] bg-white text-sm shadow-sm">
                                        <Globe className="mr-2 h-3.5 w-3.5 text-[#5f7267]" />
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {COUNTRIES.map((c) => (
                                            <SelectItem key={c.code} value={c.code}>{c.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold uppercase tracking-wider text-[#5f7267]">Type</label>
                                <Select value={numberType} onValueChange={(v) => setNumberType(v as any)}>
                                    <SelectTrigger className="h-10 rounded-xl border-[#d8e3db] bg-white text-sm shadow-sm">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {NUMBER_TYPES.map((t) => (
                                            <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            {/* Disabled Area code filters and number filters for now */}

                            {/* <div className="space-y-1.5">
                                <label className="text-[11px] font-bold uppercase tracking-wider text-[#5f7267]">Area Code</label>
                                <div className="relative">
                                    <Input
                                        value={areaCode}
                                        onChange={(e) => setAreaCode(e.target.value)}
                                        placeholder="415"
                                        className="h-10 pl-9 rounded-xl border-[#d8e3db] bg-white text-sm shadow-sm focus-visible:ring-[#00401C]"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold uppercase tracking-wider text-[#5f7267]">Match</label>
                                <Input
                                    value={contains}
                                    onChange={(e) => setContains(e.target.value)}
                                    placeholder="555"
                                    className="h-10 rounded-xl border-[#d8e3db] bg-white text-sm shadow-sm focus-visible:ring-[#00401C]"
                                />
                            </div> */}
                        </div>

                        <div className="mt-4 space-y-1.5">
                            <label className="text-[11px] font-bold uppercase tracking-wider text-[#5f7267]">Internal Label</label>
                            <div className="relative">
                                <Input
                                    value={label}
                                    onChange={(e) => setLabel(e.target.value)}
                                    placeholder="e.g. Sales Team"
                                    className="h-10 pl-9 rounded-xl border-[#d8e3db] bg-white text-sm shadow-sm"
                                />
                            </div>
                        </div>

                        <Button
                            onClick={handleSearch}
                            disabled={isSearching}
                            className="mt-6 w-full h-11 rounded-xl bg-[#00401C] font-bold text-white shadow-lg transition-transform hover:scale-[1.01] active:scale-95"
                        >
                            {isSearching ? (
                                <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Finding numbers...</>
                            ) : (
                                <><Search className="mr-2 h-4 w-4" />Search Available Numbers</>
                            )}
                        </Button>
                    </div>

                    {/* Results Area - This now scrolls perfectly */}
                    <div className="px-6 py-4">
                        {numbers.length > 0 ? (
                            <div className="space-y-3 pb-6">
                                <div className="flex items-center justify-between">
                                    <p className="text-[11px] font-bold uppercase tracking-widest text-[#5f7267]">{numbers.length} Results</p>
                                    <p className="text-[10px] text-[#5f7267]">Click to select</p>
                                </div>

                                {numbers.map((number) => {
                                    const isSelected = selectedNumber?.phoneNumber === number.phoneNumber
                                    const isPurchasing = purchasingNumber === number.phoneNumber

                                    return (
                                        <div
                                            key={number.phoneNumber}
                                            onClick={() => setSelectedNumber(isSelected ? null : number)}
                                            className={`group relative flex cursor-pointer items-center gap-4 rounded-2xl border p-4 transition-all duration-200 ${isSelected
                                                    ? "border-[#00401C] bg-white ring-2 ring-[#00401C]/10"
                                                    : "border-[#e5eee8] bg-white hover:border-[#00401C]/30 hover:shadow-md"
                                                }`}
                                        >
                                            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${isSelected ? "bg-[#00401C] text-white" : "bg-[#f0f6f2] text-[#00401C]"
                                                }`}>
                                                <Phone className="h-5 w-5" color={isSelected ? "white" : "#00401C"} />
                                            </div>

                                            <div className="flex-1">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-base font-bold text-[#00401C]">{number.friendlyName}</span>
                                                    {isSelected && <CheckCircle2 className="h-4 w-4 text-[#00401C]" />}
                                                </div>
                                                <div className="mt-0.5 flex items-center gap-3 text-[11px] font-medium text-[#5f7267]">
                                                    <span className="flex items-center gap-1"><Globe className="h-3 w-3" /> {number.locality || 'National'}</span>
                                                    <div className="flex gap-2">
                                                        {number.capabilities.sms && <MessageSquare className="h-3 w-3" />}
                                                        {number.capabilities.voice && <Mic className="h-3 w-3" />}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="text-right">
                                              <div className="text-sm font-bold text-[#00401C]">{`$${number.monthlyRate}`}<span className="text-[10px] font-normal opacity-60">/mo</span></div>
                                                {isSelected && (
                                                    <Button
                                                        size="sm"
                                                        disabled={isPurchasing}
                                                        onClick={(e) => {
                                                            e.stopPropagation()
                                                            handlePurchase(number)
                                                        }}
                                                        className="mt-2 h-7 rounded-lg bg-[#00401C] px-3 text-[10px] font-bold uppercase tracking-wider text-white"
                                                    >
                                                        {isPurchasing ? <Loader2 className="h-3 w-3 animate-spin" /> : "Confirm Buy"}
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        ) : searchParams && !isSearching && (
                            <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[#e5eee8] bg-white py-12 text-center">
                                <div className="mb-4 rounded-full bg-[#f0f6f2] p-4 text-[#00401C]">
                                    <Search className="h-6 w-6" />
                                </div>
                                <p className="text-sm font-bold text-[#00401C]">No numbers found</p>
                                <p className="mt-1 text-xs text-[#5f7267]">Adjust your filters and search again.</p>
                            </div>
                        )}
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}
