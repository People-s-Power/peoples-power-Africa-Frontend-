"use client"
import React, { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo } from "react"
import { useRecoilValue } from "recoil"
import { UserAtom } from "@/atoms/UserAtom"
import { useActiveProfile } from "@/hooks/use-active-profile"
import { useOrgPhoneNumbers, useVoiceToken } from "@/hooks/use-phone"
import type { PhoneNumber } from "@/types/phone"
import { toast } from "sonner"
import { useRouter } from "next/router"

interface VoiceContextType {
  deviceReady: boolean
  deviceError: string | null
  activeCall: any | null
  incomingCall: any | null
  callStatus: string
  callDuration: number
  isMuted: boolean
  selectedNumber: PhoneNumber | null
  setSelectedNumber: (num: PhoneNumber | null) => void
  dialInput: string
  setDialInput: React.Dispatch<React.SetStateAction<string>>
  startCall: (to: string) => Promise<boolean>
  hangUp: () => void
  answerCall: () => void
  rejectCall: () => void
  toggleMute: () => void
  sendDigits: (digits: string) => void
  isDialerOpen: boolean
  setIsDialerOpen: (open: boolean) => void
}

const VoiceContext = createContext<VoiceContextType | undefined>(undefined)

function normalizeVoiceError(error: any, fallback: string): string {
  if (typeof error === "string" && error.trim()) return error.trim()

  const rawMessage = typeof error?.message === "string" ? error.message.trim() : ""
  const explanation = typeof error?.explanation === "string" ? error.explanation.trim() : ""
  const name = typeof error?.name === "string" ? error.name : ""
  const code = error?.code

  if (name === "NotAllowedError") {
    return "Microphone permission was blocked. Allow mic access and retry."
  }

  if (name === "NotFoundError") {
    return "No microphone was found. Connect an input device and retry."
  }

  if (name === "NotReadableError") {
    return "Your microphone is busy or unavailable. Close other calling apps and retry."
  }

  if (name === "OverconstrainedError") {
    return "The selected microphone is unavailable. Choose another input device and retry."
  }

  const message = rawMessage || explanation || fallback
  return code ? `Twilio error ${code}: ${message}` : message
}

export function VoiceProvider({ children }: { children: React.ReactNode }) {
  const user = useRecoilValue(UserAtom)
  const { activeProfile } = useActiveProfile()
  const router = useRouter()
  const routeOrgId =
    typeof router.query.page === "string"
      ? router.query.page
      : Array.isArray(router.query.page)
        ? router.query.page[0]
        : undefined

  // Keep phone usable on legacy org routes that identify org by ?page=... without
  // necessarily updating activeProfile to org context first.
  const orgId =
    (activeProfile?.type === "org" ? String(activeProfile.id) : undefined) ||
    routeOrgId ||
    (typeof window !== "undefined" ? localStorage.getItem("page") || undefined : undefined)

  const [selectedNumber, setSelectedNumber] = useState<PhoneNumber | null>(null)
  const [deviceReady, setDeviceReady] = useState(false)
  const [deviceError, setDeviceError] = useState<string | null>(null)
  const [activeCall, setActiveCall] = useState<any>(null)
  const [incomingCall, setIncomingCall] = useState<any>(null)
  const [callStatus, setCallStatus] = useState<string>("")
  const [isMuted, setIsMuted] = useState(false)
  const [callDuration, setCallDuration] = useState(0)
  const [dialInput, setDialInput] = useState("")
  const [isDialerOpen, setIsDialerOpen] = useState(false)

  const deviceRef = useRef<any>(null)
  const durationInterval = useRef<ReturnType<typeof setInterval> | null>(null)
  const previousOrgIdRef = useRef<string | undefined>(orgId)

  const { data: numbersData, isLoading: numbersLoading } = useOrgPhoneNumbers(orgId)
  const numbers = numbersData?.numbers ?? []

  const effectiveSelectedNumber = useMemo(() => {
    if (!selectedNumber) return null
    return numbers.find((num) => String(num._id) === String(selectedNumber._id)) || null
  }, [numbers, selectedNumber])

  useEffect(() => {
    if (previousOrgIdRef.current === orgId) return
    previousOrgIdRef.current = orgId
    setSelectedNumber(null)
    setDeviceError(null)
    setDeviceReady(false)
  }, [orgId])

  useEffect(() => {
    if (!selectedNumber || numbersLoading) return
    if (!effectiveSelectedNumber) {
      setSelectedNumber(null)
    }
  }, [effectiveSelectedNumber, numbersLoading, selectedNumber])

  // Auto-select first active number if none selected
  useEffect(() => {
    if (orgId && !effectiveSelectedNumber && numbers.length > 0) {
      const firstActive = numbers.find((n) => n.status === "active") || numbers[0]
      if (firstActive) setSelectedNumber(firstActive)
    }
  }, [effectiveSelectedNumber, orgId, numbers])

  const {
    data: tokenData,
    error: tokenError,
  } = useVoiceToken(orgId, effectiveSelectedNumber?._id)

  useEffect(() => {
    if (!tokenError) return
    setDeviceError(tokenError.message || "Failed to get voice token")
    setDeviceReady(false)
  }, [tokenError])

  useEffect(() => {
    if (!tokenData?.token || typeof window === "undefined") return

    let device: any

    const init = async () => {
      try {
        const { Device, Call } = await import("@twilio/voice-sdk")

        device = new Device(tokenData.token, {
          logLevel: 1,
          codecPreferences: [Call.Codec.Opus, Call.Codec.PCMU],
        })

        device.on("registered", () => {
          setDeviceReady(true)
          setDeviceError(null)
        })

        device.on("unregistered", () => {
          setDeviceReady(false)
        })

        device.on("error", (twilioError: any) => {
          const message = normalizeVoiceError(twilioError, "Device error")
          console.error("Twilio voice device error", twilioError)
          setDeviceError(message)
          setDeviceReady(false)
        })

        device.on("incoming", (call: any) => {
          setIncomingCall(call)
          setIsDialerOpen(true) // Open dialer on incoming call

          call.on("cancel", () => setIncomingCall(null))
          call.on("disconnect", () => {
            setIncomingCall(null)
            setActiveCall(null)
            setCallStatus("")
          })
        })

        await device.register()
        deviceRef.current = device
      } catch (err: any) {
        const message = normalizeVoiceError(err, "Failed to initialize voice device")
        console.error("Failed to initialize Twilio voice device", err)
        setDeviceError(message)
      }
    }

    init()

    return () => {
      if (device) {
        try { device.destroy() } catch { /* ignore */ }
      }
      deviceRef.current = null
      setDeviceReady(false)
    }
  }, [tokenData?.token])

  useEffect(() => {
    if (callStatus === "open" || callStatus === "in-progress") {
      durationInterval.current = setInterval(() => setCallDuration((d) => d + 1), 1000)
    } else {
      if (durationInterval.current) clearInterval(durationInterval.current)
      setCallDuration(0)
    }
    return () => { if (durationInterval.current) clearInterval(durationInterval.current) }
  }, [callStatus])

  const startCall = useCallback(async (to: string) => {
    if (!to.trim()) return false
    if (!deviceRef.current) {
      toast.error(deviceError || "Voice device unavailable.")
      return false
    }
    if (!deviceReady) {
      toast.error(deviceError || "Voice device not ready.")
      return false
    }

    try {
      const call = await deviceRef.current.connect({
        params: {
          To: to.trim(),
          OrgId: orgId,
          PhoneNumberId: effectiveSelectedNumber?._id,
        },
      })

      call.on("ringing", () => setCallStatus("ringing"))
      call.on("accept", () => setCallStatus("in-progress"))
      call.on("disconnect", () => {
        setActiveCall(null)
        setCallStatus("")
        setIsMuted(false)
      })
      call.on("cancel", () => {
        setActiveCall(null)
        setCallStatus("")
      })
      call.on("error", (err: any) => {
        toast.error(err?.message || "Call error")
        setActiveCall(null)
        setCallStatus("")
      })

      setActiveCall(call)
      setCallStatus("ringing")
      setDialInput(to)
      return true
    } catch (err: any) {
      toast.error(err?.message || "Failed to place call")
      return false
    }
  }, [deviceError, deviceReady, effectiveSelectedNumber, orgId])

  const hangUp = useCallback(() => {
    if (activeCall) {
      try { activeCall.disconnect() } catch { /* ignore */ }
    }
    if (deviceRef.current) {
      try { deviceRef.current.disconnectAll() } catch { /* ignore */ }
    }
    setActiveCall(null)
    setCallStatus("")
  }, [activeCall])

  const answerCall = useCallback(() => {
    if (!incomingCall) return
    incomingCall.accept()
    setActiveCall(incomingCall)
    setCallStatus("in-progress")
    setIncomingCall(null)

    incomingCall.on("disconnect", () => {
      setActiveCall(null)
      setCallStatus("")
    })
  }, [incomingCall])

  const rejectCall = useCallback(() => {
    if (incomingCall) {
      try { incomingCall.reject() } catch { /* ignore */ }
    }
    setIncomingCall(null)
  }, [incomingCall])

  const toggleMute = () => {
    if (!activeCall) return
    activeCall.mute(!isMuted)
    setIsMuted((m) => !m)
  }

  const sendDigits = (digits: string) => {
    if (activeCall) {
      activeCall.sendDigits(digits)
    }
  }

  const value = {
    deviceReady,
    deviceError,
    activeCall,
    incomingCall,
    callStatus,
    callDuration,
    isMuted,
    selectedNumber: effectiveSelectedNumber,
    setSelectedNumber,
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
  }

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>
}

export function useVoiceContext() {
  const context = useContext(VoiceContext)
  if (context === undefined) {
    throw new Error("useVoiceContext must be used within a VoiceProvider")
  }
  return context
}
