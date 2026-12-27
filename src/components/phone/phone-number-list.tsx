"use client"
import React, { useState } from "react"
import { Phone, Plus, MoreHorizontal, Mic, MessageSquare, AlertCircle, CheckCircle2, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { useOrgPhoneNumbers, useReleasePhoneNumber, useUpdateNumberLabel } from "@/hooks/use-phone"
import type { PhoneNumber } from "@/types/phone"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"

interface PhoneNumberListProps {
    orgId: string
    selectedNumberId: string | null
    onSelectNumber: (number: PhoneNumber) => void
    onBuyNumber: () => void
}

const statusConfig: Record<
    PhoneNumber["status"],
    { label: string; color: string; icon: React.ReactNode }
> = {
    active: {
        label: "Active",
        color: "bg-emerald-100 text-emerald-700 border-emerald-200",
        icon: <CheckCircle2 className="h-3 w-3" />,
    },
    pending: {
        label: "Pending",
        color: "bg-amber-100 text-amber-700 border-amber-200",
        icon: <AlertCircle className="h-3 w-3" />,
    },
    suspended: {
        label: "Suspended",
        color: "bg-red-100 text-red-700 border-red-200",
        icon: <AlertCircle className="h-3 w-3" />,
    },
    released: {
        label: "Released",
        color: "bg-gray-100 text-gray-500 border-gray-200",
        icon: null,
    },
}

export function PhoneNumberList({
    orgId,
    selectedNumberId,
    onSelectNumber,
    onBuyNumber,
}: PhoneNumberListProps) {
    const { data, isLoading } = useOrgPhoneNumbers(orgId)
    const { releaseNumber, isPending: isReleasing } = useReleasePhoneNumber()
    const { updateLabel } = useUpdateNumberLabel()
    const [editingLabelId, setEditingLabelId] = useState<string | null>(null)
    const [labelInput, setLabelInput] = useState("")
    const [numberIdToRelease, setNumberIdToRelease] = useState<string | null>(null)

    const numbers = data?.numbers ?? []

    const handleSaveLabel = async (numberId: string) => {
        try {
            await updateLabel({ orgId, phoneNumberId: numberId, label: labelInput })
            setEditingLabelId(null)
            toast.success("Label updated")
        } catch {
            toast.error("Failed to update label")
        }
    }

    if (isLoading) {
        return (
            <div className="space-y-2 p-3">
                {[1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-3 rounded-xl bg-[#f8fbf9] p-3">
                        <Skeleton className="h-9 w-9 rounded-lg" />
                        <div className="flex-1 space-y-2">
                            <Skeleton className="h-3 w-24" />
                            <Skeleton className="h-2 w-16" />
                        </div>
                    </div>
                ))}
            </div>
        )
    }

    return (
        <div className="flex h-full flex-col bg-white">
            <div className="shrink-0 border-b border-[#e5eee8] px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                    <div>
                        <h3 className="text-sm font-bold text-[#00401C]">Numbers</h3>
                        <p className="text-[10px] uppercase tracking-wider font-medium text-[#5f7267]">{numbers.length} Total</p>
                    </div>
                    <Button
                        size="sm"
                        onClick={onBuyNumber}
                        className="h-8 rounded-lg bg-[#00401C] px-3 text-xs font-medium text-white hover:bg-[#095a41]"
                    >
                        <Plus className="mr-1 h-3.5 w-3.5" color="white" />
                        Buy
                    </Button>
                </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
                {numbers.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#cfddd3] bg-[#fbfdfb] p-8 text-center">
                        <Phone className="mb-2 h-8 w-8 text-[#cfddd3]" />
                        <p className="text-sm font-medium text-[#00401C]">No numbers</p>
                        <Button variant="link" onClick={onBuyNumber} className="text-xs text-[#5f7267]">Buy your first one</Button>
                    </div>
                ) : (
                    <div className="space-y-1">
                        {numbers.map((number) => {
                            const isSelected = selectedNumberId === number._id
                            const status = statusConfig[number.status]

                            return (
                                <div
                                    key={number._id}
                                    onClick={() => onSelectNumber(number)}
                                    className={`group flex items-center gap-3 rounded-xl p-2.5 transition-all cursor-pointer ${isSelected ? "bg-[#00401C] text-white shadow-md" : "hover:bg-[#f5faf7]"
                                        }`}
                                >
                                    {/* Small Icon Wrapper */}
                                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${isSelected ? "bg-white/15" : "bg-[#f0f6f2]"
                                        }`}>
                                        <Phone className={`h-4 w-4 ${isSelected ? "text-white" : "text-[#00401C]"}`} />
                                    </div>

                                    {/* Middle Info: Stays flexible */}
                                    <div className="min-w-0 flex-1">
                                        {editingLabelId === number._id ? (
                                            <input
                                                autoFocus
                                                value={labelInput}
                                                onChange={(e) => setLabelInput(e.target.value)}
                                                onBlur={() => handleSaveLabel(number._id)}
                                                className="w-full rounded border-none bg-white px-1 text-sm text-[#00401C] outline-none ring-1 ring-[#00401C]"
                                            />
                                        ) : (
                                            <div className="flex items-baseline gap-2">
                                                <span className={`truncate text-sm font-semibold ${isSelected ? "text-white" : "text-[#00401C]"}`}>
                                                    {number.label || number.friendlyName || number.phoneNumber}
                                                </span>
                                            </div>
                                        )}

                                        <div className="flex items-center gap-2">
                                            <span className={`text-[11px] font-medium ${isSelected ? "text-white/70" : "text-[#5f7267]"}`}>
                                                {number.phoneNumber}
                                            </span>
                                            <div className="flex items-center gap-1 opacity-60">
                                                {number.capabilities.sms && <MessageSquare className="h-2.5 w-2.5" />}
                                                {number.capabilities.voice && <Mic className="h-2.5 w-2.5" />}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Right Side: Status & Action */}
                                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                        <span className={`hidden sm:inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-tight border ${isSelected ? "border-white/20 bg-white/10 text-white" : status.color
                                            }`}>
                                            {status.label}
                                        </span>

                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <button className={`flex h-7 w-7 items-center justify-center rounded-md transition ${isSelected ? "hover:bg-white/20 text-white" : "hover:bg-[#e8f0eb] text-[#5f7267]"
                                                    }`}>
                                                    <MoreHorizontal color="white" className="h-4 w-4" />
                                                </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="w-40">
                                                <DropdownMenuItem onClick={() => {
                                                    setEditingLabelId(number._id);
                                                    setLabelInput(number.label || "");
                                                }}>
                                                    Rename
                                                </DropdownMenuItem>
                                                {number.status === "pending" && (
                                                    <DropdownMenuItem disabled className="text-amber-600">
                                                        <Loader2 className="mr-2 h-3 w-3 animate-spin" />
                                                        Activating...
                                                    </DropdownMenuItem>
                                                )}
                                                <DropdownMenuItem
                                                    className="text-red-600"
                                                    onSelect={() => {
                                                        setNumberIdToRelease(number._id)
                                                    }}
                                                >
                                                    Release
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}
            </div>
            <ConfirmDialog
                isOpen={!!numberIdToRelease}
                onOpenChange={(open) => !open && setNumberIdToRelease(null)}
                onConfirm={() => {
                    if (numberIdToRelease) {
                        releaseNumber({ orgId, phoneNumberId: numberIdToRelease })
                        setNumberIdToRelease(null)
                    }
                }}
                title="Release Phone Number?"
                description="Are you sure you want to release this phone number? Once released, you may not be able to get it back. This action cannot be undone."
                variant="destructive"
                confirmText="Release"
            />
        </div>
    )
}