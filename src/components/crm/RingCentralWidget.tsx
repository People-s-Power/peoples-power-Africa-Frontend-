'use client'
import React, { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/router'
import { motion, AnimatePresence } from 'framer-motion'
import { Phone, PhoneOff, PhoneMissed, UserPlus, ExternalLink } from 'lucide-react'
import { ringCentralClickToCall } from '@/hooks/use-ringcentral'
import { useRingCentralStatus } from '@/hooks/use-ringcentral'
import { toast } from 'sonner'

interface RCCallEvent {
  type: string
  session?: {
    id: string
    from?: string
    fromName?: string
    to?: string
    direction?: 'Inbound' | 'Outbound'
    status?: string
    startTime?: number
  }
}

interface ScreenPopContact {
  phoneNumber: string
  name?: string
  company?: string
  opportunityId?: string
}

/**
 * Injects the RingCentral Embeddable adapter script once on mount.
 * This creates the floating RC softphone widget automatically.
 * Uses the NEXT_PUBLIC_RINGCENTRAL_CLIENT_ID env var.
 */
export function RingCentralAdapter() {
  const router = useRouter()
  const orgId = typeof router.query.page === 'string' ? router.query.page : undefined
  const statusQuery = useRingCentralStatus(orgId)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!mounted) return
    if (typeof window === 'undefined') return

    const clientId = process.env.NEXT_PUBLIC_RINGCENTRAL_CLIENT_ID
    if (!clientId) return // RC not configured — skip silently

    // Avoid double-injecting if script is already present
    if (document.getElementById('rc-embeddable-adapter')) return

    const script = document.createElement('script')
    script.id = 'rc-embeddable-adapter'
    const serverUrl = process.env.NEXT_PUBLIC_RINGCENTRAL_SERVER_URL || ''
    const serverParam = serverUrl ? `&appServer=${encodeURIComponent(serverUrl)}` : ''
    script.src = `https://apps.ringcentral.com/integration/ringcentral-embeddable/latest/adapter.js?clientId=${clientId}${serverParam}`
    script.async = true
    document.body.appendChild(script)

    return () => {
      // On unmount (e.g. HMR) remove the script tag
      const existing = document.getElementById('rc-embeddable-adapter')
      if (existing) existing.remove()
    }
  }, [mounted])

  // RC widget is self-rendering — this component has no visible DOM output
  return null
}

/**
 * Screen Pop component — listens for RingCentral `rc-call-ring-notify` messages
 * and shows a floating banner with the caller's name and CRM actions.
 */
export function RingCentralScreenPop() {
  const router = useRouter()
  const [call, setCall] = useState<RCCallEvent['session'] | null>(null)
  const [screenPopVisible, setScreenPopVisible] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const dismissPop = useCallback(() => {
    setScreenPopVisible(false)
    if (timerRef.current) clearTimeout(timerRef.current)
  }, [])

  useEffect(() => {
    const handleRCMessage = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== 'object') return
      const { type, session } = e.data as RCCallEvent

      if (type === 'rc-call-ring-notify' && session?.direction === 'Inbound') {
        setCall(session)
        setScreenPopVisible(true)

        // Auto-dismiss after 30 seconds
        if (timerRef.current) clearTimeout(timerRef.current)
        timerRef.current = setTimeout(() => {
          setScreenPopVisible(false)
        }, 30_000)
      }

      if (
        type === 'rc-call-answer-notify' ||
        type === 'rc-call-end-notify' ||
        type === 'rc-call-reject-notify'
      ) {
        setScreenPopVisible(false)
      }
    }

    window.addEventListener('message', handleRCMessage)
    return () => {
      window.removeEventListener('message', handleRCMessage)
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  if (!call) return null

  const callerDisplay = call.fromName && call.fromName !== call.from
    ? call.fromName
    : call.from || 'Unknown Caller'

  return (
    <AnimatePresence>
      {screenPopVisible && (
        <motion.div
          initial={{ x: 120, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 120, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 28 }}
          className="fixed top-5 right-5 z-[9999] w-80 rounded-2xl border border-emerald-500/40 bg-slate-900 shadow-2xl shadow-emerald-900/30 overflow-hidden"
          style={{ boxShadow: '0 0 0 1px rgba(16,185,129,0.25), 0 20px 60px rgba(0,0,0,0.6)' }}
        >
          {/* Pulsing top bar */}
          <div className="h-1 w-full bg-gradient-to-r from-emerald-400 to-teal-400 animate-pulse" />

          <div className="p-4">
            {/* Header */}
            <div className="flex items-center gap-3 mb-3">
              <span className="relative flex h-10 w-10 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-30" />
                <span className="relative flex h-10 w-10 rounded-full bg-emerald-500/20 items-center justify-center">
                  <Phone className="h-5 w-5 text-emerald-400" />
                </span>
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-emerald-400 uppercase tracking-wider">
                  Incoming Call
                </p>
                <p className="text-base font-semibold text-white truncate">{callerDisplay}</p>
                {call.from && call.fromName && call.fromName !== call.from && (
                  <p className="text-xs text-slate-400 font-mono">{call.from}</p>
                )}
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex gap-2">
              <button
                onClick={dismissPop}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-slate-700 px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-600 transition-colors"
              >
                <PhoneOff className="h-4 w-4" />
                Dismiss
              </button>
              <button
                onClick={() => {
                  dismissPop()
                  // Navigate to contact search with the phone number
                  const q = encodeURIComponent(call.from || '')
                  router.push(`/crm?q=${q}&tab=contacts`)
                }}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 transition-colors"
              >
                <ExternalLink className="h-4 w-4" />
                View Contact
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/**
 * Click-to-Call button — renders a phone icon button that triggers an outbound
 * call via the RingCentral widget when clicked.
 */
export function RCCallButton({
  phoneNumber,
  orgId,
  contactName = '',
  className = '',
  title,
  children,
}: {
  phoneNumber: string
  orgId: string
  contactName?: string
  className?: string
  title?: string
  children?: React.ReactNode
}) {
  const statusQuery = useRingCentralStatus(orgId)
  const isConnected = statusQuery.data?.connected === true

  const handleCall = () => {
    if (statusQuery.error) {
      toast.error((statusQuery.error as any)?.response?.data?.message || (statusQuery.error as any)?.message || 'Could not load RingCentral for this organization.')
      return
    }
    if (!isConnected) {
      toast.error('RingCentral is not connected for this organization. Connect it in Settings → Social Connect.')
      return
    }
    ringCentralClickToCall(phoneNumber, contactName)
  }

  if (!phoneNumber) return null

  return (
    <button
      onClick={handleCall}
      title={title || `Call ${contactName || phoneNumber} via RingCentral`}
      className={className || `inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500 active:scale-95 transition-all`}
    >
      {children || (
        <>
          <Phone className="h-4 w-4" />
          <span className="hidden sm:inline">Call</span>
        </>
      )}
    </button>
  )
}
