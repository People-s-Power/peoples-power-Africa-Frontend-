"use client"
import React, { useState } from "react"
import {
  Phone, PhoneOff, PhoneIncoming, PhoneMissed, PhoneCall,
  Mic, MicOff, Hash, Clock,
  Loader2, Delete,
} from "lucide-react"
import { useCallHistory } from "@/hooks/use-phone"
import type { PhoneNumber, Call } from "@/types/phone"
import dayjs from "dayjs"
import { useVoiceContext } from "@/context/VoiceContext"

type CallView = "dialpad" | "active" | "history"

interface PhoneCallUIProps {
  orgId: string
  selectedNumber: PhoneNumber
}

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

function callStatusIcon(status: Call["status"]) {
  if (status === "completed") return <PhoneCall className="h-4 w-4 text-emerald-500" />
  if (["no-answer", "busy", "canceled"].includes(status)) return <PhoneMissed className="h-4 w-4 text-red-400" />
  if (status === "failed") return <PhoneMissed className="h-4 w-4 text-red-500" />
  return <Phone className="h-4 w-4 text-[#5f7267]" />
}

export function PhoneCallUI({ orgId, selectedNumber }: PhoneCallUIProps) {
  const [view, setView] = useState<CallView>("history")
  const [showDialpadInCall, setShowDialpadInCall] = useState(false)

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
  } = useVoiceContext()

  const numberId = selectedNumber._id
  const { data: callHistoryData } = useCallHistory(orgId, numberId)
  const calls = callHistoryData?.calls ?? []

  const handleDialpadKey = (key: string) => {
    if (activeCall && showDialpadInCall) {
      sendDigits(key)
    } else {
      setDialInput(dialInput + key)
    }
  }

  const renderStatusBar = () => {
    if (deviceReady) return null
    if (deviceError) {
      return (
        <div className="flex items-center gap-2 bg-red-50 px-4 py-2 text-xs text-red-600">
          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
          {deviceError}
        </div>
      )
    }
    return (
      <div className="flex items-center gap-2 bg-amber-50 px-4 py-2 text-xs text-amber-700">
        <Loader2 className="h-3 w-3 animate-spin" /> Connecting voice device…
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      {/* Incoming call banner */}
      {incomingCall && (
        <div className="shrink-0 border-b border-[#e5eee8] bg-[#f0f9f3] px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100">
              <PhoneIncoming className="h-5 w-5 animate-pulse text-emerald-600" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold text-[#00401C]">Incoming Call</p>
              <p className="text-xs text-[#5f7267]">{incomingCall.parameters?.From || "Unknown"}</p>
            </div>
            <button onClick={rejectCall} className="flex h-9 w-9 items-center justify-center rounded-full bg-red-500 text-white hover:bg-red-600">
              <PhoneOff className="h-4 w-4" />
            </button>
            <button onClick={answerCall} className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white hover:bg-emerald-600">
              <Phone className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <div className="shrink-0 flex items-center justify-between border-b border-[#e5eee8] bg-white px-4 py-2">
        <div className="flex gap-1">
          {(["dialpad", "history"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                (view === v || (view === "active" && v === "dialpad"))
                  ? "bg-[#00401C] text-white"
                  : "text-[#5f7267] hover:bg-[#f5faf7]"
              }`}
            >
              {v === "dialpad" ? "Dialpad" : "Call History"}
            </button>
          ))}
        </div>
        {activeCall && (
          <button
            onClick={() => setView("active")}
            className={`ml-auto flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
              view === "active" ? "bg-emerald-600 text-white" : "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
            }`}
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
            Active call · {formatDuration(callDuration)}
          </button>
        )}
      </div>

      {renderStatusBar()}

      <div className="min-h-0 flex-1 overflow-y-auto">

        {view === "active" && activeCall && (
          <div className="flex h-full flex-col items-center justify-between p-6">
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#e0ede4] text-3xl font-semibold text-[#00401C]">
                {dialInput.charAt(0) || "#"}
              </div>
              <div>
                <p className="text-lg font-semibold text-[#00401C]">{dialInput || "Unknown"}</p>
                <p className={`text-sm font-medium ${callStatus === "in-progress" ? "text-emerald-600" : "text-amber-600"}`}>
                  {callStatus === "in-progress" ? formatDuration(callDuration) : callStatus}
                </p>
              </div>
            </div>

            {showDialpadInCall && (
              <div className="grid grid-cols-3 gap-2">
                {DIALPAD_KEYS.map((key) => (
                  <button key={key.label} onClick={() => handleDialpadKey(key.label)}
                    className="flex flex-col items-center justify-center rounded-2xl border border-[#d8e3db] bg-white py-3 hover:bg-[#f5faf7]">
                    <span className="text-base font-semibold text-[#00401C]">{key.label}</span>
                    {key.sub && <span className="text-[9px] text-[#8faa97]">{key.sub}</span>}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-4">
              <button onClick={toggleMute}
                className={`flex h-14 w-14 flex-col items-center justify-center gap-1 rounded-full transition ${
                  isMuted ? "bg-[#00401C] text-white" : "bg-[#f0f6f2] text-[#00401C] hover:bg-[#e0ede4]"
                }`}>
                {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </button>
              <button onClick={hangUp}
                className="flex h-16 w-16 items-center justify-center rounded-full bg-red-500 text-white shadow-lg hover:bg-red-600">
                <PhoneOff className="h-6 w-6" />
              </button>
              <button onClick={() => setShowDialpadInCall((v) => !v)}
                className={`flex h-14 w-14 flex-col items-center justify-center gap-1 rounded-full transition ${
                  showDialpadInCall ? "bg-[#00401C] text-white" : "bg-[#f0f6f2] text-[#00401C] hover:bg-[#e0ede4]"
                }`}>
                <Hash className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}

        {(view === "dialpad" || (view === "active" && !activeCall)) && (
          <div className="flex flex-col items-center px-6 py-5">
            <div className="mb-5 flex w-full items-center gap-2 rounded-2xl border border-[#d8e3db] bg-[#f8fbf9] px-4 py-3">
              <input
                type="tel"
                value={dialInput}
                onChange={(e) => setDialInput(e.target.value)}
                placeholder="Enter number"
                className="flex-1 bg-transparent text-center text-xl font-semibold text-[#00401C] tracking-widest outline-none placeholder:text-[#c0d4c8] placeholder:text-base placeholder:font-normal placeholder:tracking-normal"
              />
              {dialInput && (
                <button onClick={() => setDialInput(dialInput.slice(0, -1))}
                  className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-[#e8f0eb]">
                  <Delete className="h-4 w-4 text-[#5f7267]" />
                </button>
              )}
            </div>

            <div className="mb-5 grid w-full max-w-xs grid-cols-3 gap-3">
              {DIALPAD_KEYS.map((key) => (
                <button key={key.label} onClick={() => handleDialpadKey(key.label)}
                  className="flex flex-col items-center justify-center rounded-2xl border border-[#d8e3db] bg-white py-4 transition hover:bg-[#f5faf7] active:bg-[#edf4f0]">
                  <span className="text-xl font-semibold text-[#00401C]">{key.label}</span>
                  {key.sub && <span className="text-[10px] font-medium text-[#8faa97]">{key.sub}</span>}
                </button>
              ))}
            </div>

            <button
              onClick={() => startCall(dialInput)}
              disabled={!dialInput.trim() || !deviceReady}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Phone className="h-6 w-6" />
            </button>
            <p className="mt-2 text-xs text-[#8faa97]">
              Calling from {selectedNumber.label || selectedNumber.phoneNumber}
            </p>
          </div>
        )}

        {view === "history" && (
          <div className="p-3">
            {calls.length === 0 ? (
              <div className="flex min-h-[12rem] flex-col items-center justify-center rounded-2xl border border-dashed border-[#cfddd3] bg-[#fbfdfb] p-6 text-center">
                <Clock className="mb-3 h-8 w-8 text-[#c0d4c8]" />
                <p className="text-sm font-medium text-[#00401C]">No call history yet</p>
                <p className="mt-1 text-xs text-[#5f7267]">Calls will appear here once you start making or receiving calls.</p>
              </div>
            ) : (
              <div className="space-y-1">
                {calls.map((call) => {
                  const isInbound = call.direction === "inbound"
                  const displayNumber = isInbound ? call.from : call.to

                  return (
                    <div key={call.id} className="flex items-center gap-3 rounded-2xl p-3 hover:bg-[#f5faf7]">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f0f6f2]">
                        {callStatusIcon(call.status)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#00401C]">{displayNumber}</span>
                          <span className="text-[10px] text-[#8faa97]">{isInbound ? "↓ In" : "↑ Out"}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-[#5f7267]">
                          <span className="capitalize">{call.status.replace("-", " ")}</span>
                          {call.duration ? <><span>·</span><span>{formatDuration(call.duration)}</span></> : null}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-[10px] text-[#8faa97]">
                          {dayjs(call.startedAt).isSame(dayjs(), "day")
                            ? dayjs(call.startedAt).format("h:mm A")
                            : dayjs(call.startedAt).format("MMM D")}
                        </span>
                        <button
                          onClick={() => { setDialInput(displayNumber); setView("dialpad") }}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#f0f6f2] text-[#00401C] hover:bg-[#e0ede4]"
                        >
                          <Phone className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
