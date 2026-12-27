"use client"
import React, { useState } from "react"
import { Search, MessageSquare, MoreHorizontal } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useSmsConversations, useClearSmsUnread, useUpdateSmsContactName } from "@/hooks/use-phone"
import type { SmsConversation, PhoneNumber } from "@/types/phone"
import dayjs from "dayjs"
import { toast } from "sonner"
import { resolveId } from "@/lib/resolve-id"

interface SmsConversationListProps {
  orgId: string
  selectedNumber: PhoneNumber | null
  selectedConversationId: string | null
  onSelectConversation: (conv: SmsConversation) => void
}

export function SmsConversationList({
  orgId,
  selectedNumber,
  selectedConversationId,
  onSelectConversation,
}: SmsConversationListProps) {
  const [search, setSearch] = useState("")
  const { data, isLoading } = useSmsConversations(orgId, selectedNumber?._id)
  const { clearUnread } = useClearSmsUnread()
  const { updateContactName } = useUpdateSmsContactName()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [nameInput, setNameInput] = useState("")

  const conversations = (data?.conversations ?? []).filter((c) => {
    if (!search.trim()) return true
    const name = (c.contactName || c.contactPhone).toLowerCase()
    return name.includes(search.toLowerCase())
  })

  const handleClearUnread = async (conv: SmsConversation) => {
    const convId = resolveId(conv)
    if (!convId) return
    try {
      await clearUnread({ orgId, conversationId: convId })
    } catch {
      toast.error("Failed to clear unread")
    }
  }

  const handleSaveName = async (conv: SmsConversation) => {
    const convId = resolveId(conv)
    if (!convId) return
    try {
      await updateContactName({ orgId, conversationId: convId, contactName: nameInput })
      setEditingId(null)
      toast.success("Contact name updated")
    } catch {
      toast.error("Failed to update name")
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-2 p-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3 rounded-2xl bg-[#f8fbf9] p-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-2.5 w-48" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-[#e5eee8] p-3">
        <div className="flex items-center gap-2 rounded-xl border border-[#d8e3db] bg-[#f8fbf9] px-3 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-[#8faa97]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={selectedNumber ? `Search conversations` : "Select a number first"}
            className="w-full bg-transparent text-sm text-[#00401C] placeholder:text-[#8faa97] outline-none"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {conversations.length === 0 ? (
          <div className="flex min-h-[12rem] flex-col items-center justify-center rounded-2xl border border-dashed border-[#cfddd3] bg-[#fbfdfb] p-6 text-center">
            <MessageSquare className="mb-3 h-8 w-8 text-[#c0d4c8]" />
            <p className="text-sm font-medium text-[#00401C]">
              {selectedNumber ? "No conversations yet" : "Select a phone number"}
            </p>
            <p className="mt-1 text-xs text-[#5f7267]">
              {selectedNumber
                ? "Inbound messages will appear here."
                : "Pick a number from the left to see its conversations."}
            </p>
          </div>
        ) : (
          conversations.map((conv) => {
            const convId = resolveId(conv)
            const isSelected = selectedConversationId === convId
            const displayName = conv.contactName || conv.contactPhone
            const hasUnread = conv.unreadCount > 0

            return (
              <div
                key={convId}
                onClick={() => {
                  onSelectConversation(conv)
                  if (hasUnread) handleClearUnread(conv)
                }}
                className={`group flex cursor-pointer items-center gap-3 rounded-2xl p-3 transition-all ${
                  isSelected
                    ? "bg-[#00401C] shadow-sm"
                    : hasUnread
                    ? "bg-[#f1f6f2]"
                    : "hover:bg-[#f5faf7]"
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                    isSelected ? "bg-white/20 text-white" : "bg-[#e0ede4] text-[#00401C]"
                  }`}
                >
                  {displayName.charAt(0).toUpperCase()}
                </div>

                <div className="min-w-0 flex-1">
                  {editingId === convId ? (
                    <input
                      autoFocus
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      onBlur={() => handleSaveName(conv)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveName(conv)
                        if (e.key === "Escape") setEditingId(null)
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="w-full rounded-lg border border-[#d8e3db] bg-white px-2 py-0.5 text-sm text-[#00401C] outline-none"
                    />
                  ) : (
                    <div
                      className={`flex items-center gap-1.5 text-sm font-semibold ${
                        isSelected ? "text-white" : "text-[#00401C]"
                      }`}
                    >
                      {displayName}
                      {hasUnread && !isSelected && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-warning text-[10px] font-bold text-white">
                          {conv.unreadCount > 9 ? "9+" : conv.unreadCount}
                        </span>
                      )}
                    </div>
                  )}
                  <div
                    className={`truncate text-xs ${
                      isSelected ? "text-white/70" : "text-[#5f7267]"
                    }`}
                  >
                    {conv.lastMessageDirection === "outbound" ? "You: " : ""}
                    {conv.lastMessageText || "—"}
                  </div>
                </div>

                <div
                  className="flex shrink-0 flex-col items-end gap-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span
                    className={`text-[10px] ${
                      isSelected ? "text-white/60" : "text-[#8faa97]"
                    }`}
                  >
                    {dayjs(conv.lastMessageAt).isSame(dayjs(), "day")
                      ? dayjs(conv.lastMessageAt).format("h:mm A")
                      : dayjs(conv.lastMessageAt).format("MMM D")}
                  </span>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        className={`flex h-5 w-5 items-center justify-center rounded-md opacity-0 transition group-hover:opacity-100 ${
                          isSelected ? "hover:bg-white/20" : "hover:bg-[#e8f0eb]"
                        }`}
                      >
                        <MoreHorizontal
                          className={`h-3.5 w-3.5 ${
                            isSelected ? "text-white" : "text-[#5f7267]"
                          }`}
                        />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" sideOffset={4} className="z-[420]">
                      <DropdownMenuItem
                        onSelect={() => {
                          setEditingId(convId)
                          setNameInput(conv.contactName || "")
                        }}
                      >
                        Rename contact
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => handleClearUnread(conv)}>
                        Mark as read
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}