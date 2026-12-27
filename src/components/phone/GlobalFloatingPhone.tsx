"use client"
import React, { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import {
  Phone, PhoneOff, PhoneIncoming, PhoneCall,
  Mic, MicOff, Hash, X, Minus,
  Loader2, Delete, Search, Users
} from "lucide-react"
import { useVoiceContext } from "@/context/VoiceContext"
import { motion, AnimatePresence } from "framer-motion"
import { useRouter } from "next/router"
import { useQuery } from "@apollo/client"
import { GET_CONTACTS } from "@/apollo/queries/getContacts"
import { apollo } from "apollo"

const DIALPAD_KEYS = [
  { label: "1", sub: "" }, { label: "2", sub: "ABC" }, { label: "3", sub: "DEF" },
  { label: "4", sub: "GHI" }, { label: "5", sub: "JKL" }, { label: "6", sub: "MNO" },
  { label: "7", sub: "PQRS" }, { label: "8", sub: "TUV" }, { label: "9", sub: "WXYZ" },
  { label: "*", sub: "" }, { label: "0", sub: "+" }, { label: "#", sub: "" },
]

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60).toString().padStart(2, "0")
  const s = (seconds % 60).toString().padStart(2, "0")
  return `${m}:${s}`
}

export function GlobalFloatingPhone(): JSX.Element | null {
  const router = useRouter()
  const [isVisible, setIsVisible] = useState(false)
  const [activeTab, setActiveTab] = useState<"dialer" | "contacts">("dialer")
  const [searchQuery, setSearchQuery] = useState("")

  const orgId = typeof router.query.page === "string" ? router.query.page : Array.isArray(router.query.page) ? router.query.page[0] : undefined

  const { data: contactsData, loading: loadingContacts } = useQuery(GET_CONTACTS, {
    variables: { organizationId: orgId },
    skip: !orgId || !isVisible,
    client: apollo,
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
  })

  const filteredContacts = contactsData?.contacts?.filter((c: any) => 
    `${c.firstName} ${c.surname}`.toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.phoneNumber?.includes(searchQuery)
  ) || []

  const {
    deviceReady,
    deviceError,
    activeCall,
    incomingCall,
    callStatus,
    callDuration,
    isMuted,
    dialInput,
    setDialInput,
    startCall,
    hangUp,
    answerCall,
    rejectCall,
    toggleMute,
    sendDigits,
    isDialerOpen,
    setIsDialerOpen,
    selectedNumber
  } = useVoiceContext()

  const [showInCallDialpad, setShowInCallDialpad] = useState(false)

  useEffect(() => {
    if (isDialerOpen && dialInput.trim() && !activeCall && !incomingCall) {
      setActiveTab("dialer")
    }
  }, [activeCall, dialInput, incomingCall, isDialerOpen])

  // Reset the local filter when the organization changes. Apollo serves the
  // cached contact list immediately and revalidation is mutation-driven.
  useEffect(() => {
    setSearchQuery("");
  }, [orgId]);
 
  // Show across org routes and MyCamp pages, including lead detail screens.
  useEffect(() => {
    if (router.pathname.startsWith("/org") || router.pathname.startsWith("/mycamp")) {
      setIsVisible(true)
    } else {
      setIsVisible(false)
      setIsDialerOpen(false)
    }
  }, [router.pathname, setIsDialerOpen])

  if (!isVisible && !activeCall && !incomingCall) return null

  const floating = (
    <div className="fixed bottom-6 right-6 z-[9999] flex flex-col items-end gap-3">
      <AnimatePresence>
        {isDialerOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="mb-2 w-80 overflow-hidden rounded-3xl border border-[#d8e3db] bg-white shadow-[0_20px_50px_rgba(0,0,0,0.15)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between bg-[#00401C] px-4 py-4 text-white">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/20">
                  <Phone color="white" className="h-4 w-4 text-white" />
                </div>
                <span className="text-sm font-bold text-white tracking-wide">Web Phone</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setIsDialerOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/10 text-white transition-colors"
                >
                  <Minus color="white" className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Incoming Call View */}
            {incomingCall && (
              <div className="flex flex-col items-center gap-4 p-8 text-center bg-emerald-50/50">
                <div className="relative">
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 shadow-sm">
                    <PhoneIncoming className="h-10 w-10 animate-pulse" />
                  </div>
                  <div className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full bg-emerald-500 ring-4 ring-white" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#00401C]">Incoming Call</h3>
                  <p className="text-sm text-[#5f7267] font-medium">{incomingCall.parameters?.From || "Unknown"}</p>
                </div>
                <div className="flex w-full gap-3 mt-2">
                  <button
                    onClick={rejectCall}
                    className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-red-500 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-red-600 active:scale-95"
                  >
                    <PhoneOff className="h-4 w-4" />
                    Decline
                  </button>
                  <button
                    onClick={answerCall}
                    className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-emerald-600 active:scale-95"
                  >
                    <Phone className="h-4 w-4" />
                    Answer
                  </button>
                </div>
              </div>
            )}

            {/* Active Call View */}
            {!incomingCall && activeCall && (
              <div className="flex flex-col items-center p-6 bg-white">
                <div className="mb-6 flex flex-col items-center gap-3">
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#f0f6f2] text-3xl font-bold text-[#00401C] shadow-inner">
                    {dialInput.charAt(0) || "#"}
                  </div>
                  <div className="text-center">
                    <p className="text-xl font-bold text-[#00401C] tracking-tight">{dialInput || "Unknown"}</p>
                    <div className="flex items-center justify-center gap-2 mt-1">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                      <p className="text-sm font-semibold text-emerald-600 tabular-nums">
                        {callStatus === "in-progress" ? formatDuration(callDuration) : callStatus || "Connecting..."}
                      </p>
                    </div>
                  </div>
                </div>

                {showInCallDialpad ? (
                  <div className="mb-6 grid grid-cols-3 gap-2 w-full">
                    {DIALPAD_KEYS.map((key) => (
                      <button
                        key={key.label}
                        onClick={() => sendDigits(key.label)}
                        className="flex flex-col items-center justify-center rounded-2xl border border-[#e5eee8] bg-white py-3 hover:bg-[#f5faf7] active:scale-95 transition-all"
                      >
                        <span className="text-lg font-bold text-[#00401C]">{key.label}</span>
                        {key.sub && <span className="text-[10px] text-[#8faa97]">{key.sub}</span>}
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="flex items-center gap-4 w-full justify-center">
                  <button
                    onClick={toggleMute}
                    className={`flex h-12 w-12 items-center justify-center rounded-full transition-all ${
                      isMuted ? "bg-[#00401C] text-white" : "bg-[#f0f6f2] text-[#00401C] hover:bg-[#e0ede4]"
                    }`}
                  >
                    {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                  </button>
                  <button
                    onClick={hangUp}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-red-500 text-white shadow-[0_8px_20px_rgba(239,68,68,0.3)] hover:bg-red-600 hover:scale-105 active:scale-95 transition-all"
                  >
                    <PhoneOff className="h-7 w-7" />
                  </button>
                  <button
                    onClick={() => setShowInCallDialpad(!showInCallDialpad)}
                    className={`flex h-12 w-12 items-center justify-center rounded-full transition-all ${
                      showInCallDialpad ? "bg-[#00401C] text-white" : "bg-[#f0f6f2] text-[#00401C] hover:bg-[#e0ede4]"
                    }`}
                  >
                    <Hash className="h-5 w-5" />
                  </button>
                </div>
              </div>
            )}

            {/* Dialer/Contacts View */}
            {!incomingCall && !activeCall && (
              <div className="flex flex-col h-[420px]">
                {/* Tabs */}
                <div className="flex border-b border-[#e5eee8]">
                  <button
                    onClick={() => setActiveTab("dialer")}
                    className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider transition-colors ${
                      activeTab === "dialer" ? "text-[#00401C] border-b-2 border-[#00401C]" : "text-[#8faa97] hover:text-[#5f7267]"
                    }`}
                  >
                    Dialpad
                  </button>
                  <button
                    onClick={() => setActiveTab("contacts")}
                    className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider transition-colors ${
                      activeTab === "contacts" ? "text-[#00401C] border-b-2 border-[#00401C]" : "text-[#8faa97] hover:text-[#5f7267]"
                    }`}
                  >
                    Contacts
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto custom-scrollbar">
                  {activeTab === "dialer" ? (
                    <div className="px-6 py-2">
                      <div className="mb-3 flex w-full items-center gap-2 rounded-2xl border border-[#d8e3db] bg-[#f8fbf9] px-3 py-1.5 overflow-hidden">
                        <input
                          type="tel"
                          value={dialInput}
                          onChange={(e) => setDialInput(e.target.value)}
                          placeholder="Enter number"
                          className="min-w-0 flex-1 bg-transparent text-center text-xl font-bold text-[#00401C] tracking-widest outline-none placeholder:text-[#c0d4c8] placeholder:text-sm placeholder:font-normal placeholder:tracking-normal"
                        />
                        {dialInput && (
                          <button
                            onClick={() => setDialInput((d) => d.slice(0, -1))}
                            className="shrink-0 flex h-8 w-8 items-center justify-center rounded-full hover:bg-[#00401C]/10 text-[#5f7267] transition-colors"
                          >
                            <Delete className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <div className="mb-3 grid grid-cols-3 gap-y-1.5 gap-x-4">
                        {DIALPAD_KEYS.map((key) => (
                          <button
                            key={key.label}
                            onClick={() => setDialInput((d) => d + key.label)}
                            className="group flex flex-col items-center justify-center rounded-full h-11 w-11 mx-auto bg-[#f8fbf9] transition-all hover:bg-[#00401C] active:scale-90"
                          >
                            <span className="text-xl font-bold text-[#00401C] group-hover:text-white transition-colors">{key.label}</span>
                            {key.sub && <span className="text-[8px] font-bold text-[#8faa97] group-hover:text-[#a0c2af] transition-colors tracking-tighter uppercase">{key.sub}</span>}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-col items-center gap-1">
                        <button
                          onClick={() => {
                            void startCall(dialInput)
                          }}
                          disabled={!dialInput.trim() || !selectedNumber}
                          className="flex h-12 w-12 items-center justify-center rounded-full bg-[#00401C] text-white shadow-[0_8px_20px_rgba(23,55,40,0.3)] transition-all hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 disabled:shadow-none"
                        >
                          <Phone className="h-5 w-5 fill-current" />
                        </button>
                        <div className="text-center mt-1">
                          {selectedNumber ? (
                            <div className="inline-flex flex-col items-center gap-1">
                              <p className="text-[10px] font-medium text-[#8faa97] uppercase tracking-wider">Calling from</p>
                              <p className="text-xs font-bold text-[#00401C] bg-[#f0f6f2] px-3 py-1 rounded-full border border-[#d8e3db]">
                                {selectedNumber.label || selectedNumber.phoneNumber}
                              </p>
                              {deviceError ? (
                                <p className="max-w-[220px] text-[10px] font-medium text-red-600 text-center">
                                  {deviceError}
                                </p>
                              ) : !deviceReady ? (
                                <p className="text-[10px] font-medium text-amber-600">
                                  Connecting phone...
                                </p>
                              ) : null}
                            </div>
                          ) : (
                            <p className="inline-flex items-center gap-2 text-[11px] font-bold text-[#c2410c] bg-[#ffedd5] px-4 py-2 rounded-full">
                              No number configured
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 space-y-4">
                      {/* Search */}
                      <div className="relative">
                        <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8faa97]" />
                        <input
                          type="text"
                          placeholder="Search contacts..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="w-full rounded-xl border border-[#d8e3db] bg-[#f8fbf9] py-2 pr-9 pl-3 text-sm outline-none focus:border-[#00401C] transition-colors"
                        />
                      </div>

                      {/* Contact List */}
                      <div className="space-y-1">
                        {!orgId ? (
                          <div className="py-12 text-center px-4">
                            <Users className="mx-auto h-12 w-12 text-[#e5eee8] mb-3" />
                            <p className="text-sm font-bold text-[#00401C]">Organization not found</p>
                            <p className="text-xs text-[#8faa97] mt-1">Select an organization to view your contacts.</p>
                          </div>
                        ) : loadingContacts ? (
                          <div className="flex flex-col items-center justify-center py-12 text-[#8faa97]">
                            <Loader2 className="h-8 w-8 animate-spin mb-2" />
                            <p className="text-xs font-medium">Loading contacts...</p>
                          </div>
                        ) : filteredContacts.length > 0 ? (
                          filteredContacts.map((contact: any) => (
                            <button
                              key={contact.id || contact._id}
                              onClick={() => {
                                if (contact.phoneNumber) {
                                  setDialInput(contact.phoneNumber)
                                  setActiveTab("dialer")
                                }
                              }}
                              className="group flex w-full items-center gap-3 rounded-xl p-3 text-left transition-all hover:bg-[#f0f6f2] active:scale-[0.98]"
                            >
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 font-bold text-sm group-hover:bg-emerald-200 transition-colors">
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
                                <Phone className="h-4 w-4 text-emerald-600 opacity-0 group-hover:opacity-100 transition-all transform translate-x-2 group-hover:translate-x-0" />
                              )}
                            </button>
                          ))
                        ) : (
                          <div className="py-12 text-center">
                            <Users className="mx-auto h-12 w-12 text-[#e5eee8] mb-3" />
                            <p className="text-sm font-bold text-[#00401C]">No contacts found</p>
                            <p className="text-xs text-[#8faa97] mt-1">Try a different search term</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Button - Draggable */}
      <motion.div
        drag
        dragMomentum={false}
        dragElastic={0.1}
        className="relative pointer-events-auto"
        whileDrag={{ scale: 1.1 }}
      >
        <button
          onClick={() => setIsDialerOpen(!isDialerOpen)}
          className={`relative flex h-[68px] w-[68px] items-center justify-center rounded-full shadow-[0_12px_40px_rgba(0,0,0,0.2)] transition-all active:scale-90 ${
            activeCall || incomingCall
              ? "bg-emerald-600 animate-pulse"
              : "bg-[#00401C]"
          }`}
        >
          {activeCall || incomingCall ? (
            <PhoneCall color="white" className="h-8 w-8 text-white fill-white/10" />
          ) : (
            <Phone color="white" className="h-8 w-8 text-white fill-white/10" />
          )}
          
          {(activeCall || incomingCall) && (
            <span className="absolute -top-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold border-2 border-white text-white">
              !
            </span>
          )}
          {deviceError ? (
            <div className="absolute -top-1 -right-1 h-5 min-w-[20px] rounded-full bg-red-500 border-2 border-white flex items-center justify-center px-1">
              <span className="text-[10px] font-bold text-white">!</span>
            </div>
          ) : !deviceReady && selectedNumber ? (
            <div className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-amber-400 border-2 border-white flex items-center justify-center">
              <Loader2 className="h-3 w-3 animate-spin text-white" />
            </div>
          ) : null}
        </button>
      </motion.div>
    </div>
  )

  // Render on <body> so the fixed button is always placed against the viewport and can
  // never widen the page, even when a workspace ancestor is transformed or overflows
  // (the Team page measured 557px wide on a 390px phone).
  if (typeof document === "undefined") return floating
  return createPortal(<div className="pp-workspace">{floating}</div>, document.body)
}
