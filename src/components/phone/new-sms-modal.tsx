"use client"
import React, { useState, useEffect } from "react"
import { X, Search, Loader2, Send, Users, Phone } from "lucide-react"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useQuery } from "@apollo/client"
import { GET_CONTACTS } from "@/apollo/queries/getContacts"
import { apollo } from "@/apollo"
import { useSendSms } from "@/hooks/use-phone"
import type { PhoneNumber } from "@/types/phone"
import { toast } from "sonner"
import { ComposerInputWithTemplates } from "@/components/omnichannel/ComposerInputWithTemplates"

interface NewSmsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  orgId: string
  selectedNumber: PhoneNumber
  onSent?: (contactPhone: string) => void
}

export function NewSmsModal({
  open,
  onOpenChange,
  orgId,
  selectedNumber,
  onSent,
}: NewSmsModalProps): JSX.Element {
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedContact, setSelectedContact] = useState<any | null>(null)
  const [manualPhone, setManualPhone] = useState("")
  const [body, setBody] = useState("")

  const { data: contactsData, loading: loadingContacts } = useQuery(GET_CONTACTS, {
    variables: { organizationId: orgId },
    skip: !orgId || !open,
    client: apollo,
    fetchPolicy: "network-only",
  })

  const { mutateAsync: sendSms, isPending } = useSendSms()

  const filteredContacts = contactsData?.contacts?.filter((c: any) => 
    `${c.firstName || ""} ${c.surname || ""}`.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (c.phoneNumber && c.phoneNumber.includes(searchQuery))
  ) || []

  // Reset state when opened
  useEffect(() => {
    if (open) {
      setSearchQuery("")
      setSelectedContact(null)
      setManualPhone("")
      setBody("")
    }
  }, [open])

  const handleSend = async () => {
    const toPhone = selectedContact?.phoneNumber || manualPhone.trim()
    
    if (!toPhone) {
      toast.error("Please select a contact or enter a phone number")
      return
    }
    if (!body.trim()) {
      toast.error("Message body is required")
      return
    }

    try {
      await sendSms({
        orgId,
        phoneNumberId: selectedNumber._id,
        to: toPhone,
        body: body.trim(),
      })

      toast.success("Message sent")
      
      if (onSent) {
        onSent(toPhone)
      }

      onOpenChange(false)
    } catch (err: any) {
      toast.error(err?.message || "Failed to send SMS")
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-hidden rounded-3xl p-0">
        {/* Header */}
        <div className="border-b border-[#e5eee8] px-6 py-5">
          <h2 className="text-lg font-semibold text-[#00401C]">New Message</h2>
          <p className="mt-0.5 text-sm text-[#5f7267]">
            Send from <span className="font-medium">{selectedNumber.label || selectedNumber.phoneNumber}</span>
          </p>
        </div>

        <div className="flex flex-col h-[500px] overflow-hidden">
          {!selectedContact && !manualPhone ? (
            <div className="flex flex-col h-full">
              {/* Search */}
              <div className="p-4 border-b border-[#e5eee8]">
                <div className="relative">
                  <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8faa97]" />
                  <Input
                    type="text"
                    placeholder="Search contacts..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pr-9 pl-3 rounded-xl border-[#d8e3db] bg-[#f8fbf9] focus:border-[#00401C]"
                  />
                </div>
              </div>

              {/* Contact List */}
              <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
                {loadingContacts ? (
                  <div className="flex flex-col items-center justify-center py-12 text-[#8faa97]">
                    <Loader2 className="h-8 w-8 animate-spin mb-2" />
                    <p className="text-xs font-medium">Loading contacts...</p>
                  </div>
                ) : filteredContacts.length > 0 ? (
                  <div className="space-y-1">
                    {filteredContacts.map((contact: any) => (
                      <button
                        key={contact.id || contact._id}
                        onClick={() => {
                          if (contact.phoneNumber) {
                            setSelectedContact(contact)
                          } else {
                            toast.error("Contact has no phone number")
                          }
                        }}
                        className="group flex w-full items-center gap-3 rounded-xl p-3 text-left transition-all hover:bg-[#f0f6f2] active:scale-[0.98]"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 font-bold text-sm">
                          {contact.firstName?.charAt(0) || <Users className="h-4 w-4" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-[#00401C]">
                            {contact.firstName} {contact.surname}
                          </p>
                          <p className="truncate text-[11px] font-medium text-[#5f7267]">
                            {contact.phoneNumber || "No phone number"}
                          </p>
                        </div>
                        {contact.phoneNumber && (
                          <div className="h-6 px-3 flex items-center justify-center rounded-full bg-[#00401C] text-white text-xs font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                            Select
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="py-12 text-center">
                    <Users className="mx-auto h-12 w-12 text-[#e5eee8] mb-3" />
                    <p className="text-sm font-bold text-[#00401C]">No contacts found</p>
                    {searchQuery ? (
                      <div className="mt-4">
                        <p className="text-xs text-[#8faa97] mb-2">Or enter a phone number manually</p>
                        <Button 
                          variant="outline" 
                          size="sm"
                          onClick={() => setManualPhone(searchQuery)}
                          className="rounded-xl"
                        >
                          Use &quot;{searchQuery}&quot;
                        </Button>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col h-full p-6 space-y-5 overflow-y-auto">
              {/* Recipient Selected */}
              <div>
                <label className="text-xs font-medium text-[#5f7267] mb-2 block">To:</label>
                <div className="flex items-center justify-between rounded-xl border border-[#d8e3db] bg-[#f8fbf9] p-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00401C] text-white font-bold text-sm">
                      {selectedContact ? (selectedContact.firstName?.charAt(0) || <Users className="h-4 w-4" />) : <Phone className="h-4 w-4" />}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#00401C]">
                        {selectedContact ? `${selectedContact.firstName || ""} ${selectedContact.surname || ""}` : manualPhone}
                      </p>
                      {selectedContact && (
                        <p className="text-xs text-[#5f7267]">{selectedContact.phoneNumber}</p>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setSelectedContact(null)
                      setManualPhone("")
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[#e5eee8] text-[#5f7267] transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Message Composer */}
              <div className="flex-1 flex flex-col min-h-[150px]">
                <label className="mb-1.5 block text-xs font-medium text-[#5f7267]">
                  Message · {body.length} chars
                </label>
                <div className="flex-1">
                  <ComposerInputWithTemplates
                    orgId={orgId}
                    value={body}
                    onChange={setBody}
                    isTextarea
                    placeholder="Type your message..."
                    className="h-full min-h-[150px] w-full rounded-2xl border border-[#d8e3db] bg-white text-sm resize-none p-4 focus:border-[#00401C]"
                  />
                </div>
                <p className="mt-2 text-[10px] text-[#8faa97]">
                  160 chars = 1 SMS segment · longer messages split into multiple segments
                </p>
              </div>
            </div>
          )}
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
            
            {(selectedContact || manualPhone) && (
              <Button
                onClick={handleSend}
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-[#00401C] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#095a41]"
              >
                {isPending ? (
                  <><Loader2 className="h-4 w-4 animate-spin" />Sending...</>
                ) : (
                  <><Send color="white" className="h-4 w-4" />Send Message</>
                )}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
