'use client'
import React, { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Calendar, X, CheckCircle2, ExternalLink, Loader2, Link2 } from 'lucide-react'
import { useCalendlyEventTypes, useCalendlyStatus, useConnectCalendly } from '@/hooks/use-calendly'
import { toast } from 'sonner'

import { useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { HTTP_URI } from '@/utils/constants'

interface CalendlySchedulerProps {
  /** Contact details to pre-fill the booking form */
  contactName?: string
  contactEmail?: string
  contactPhone?: string
  /** CRM opportunity ID to associate with the booking */
  opportunityId?: string
  /** Called when the user successfully books a meeting */
  onScheduled?: (payload: { eventUri: string; inviteeUri: string }) => void
  /** Called when the modal closes without a booking */
  onClose?: () => void
  className?: string
  children?: React.ReactNode
  title?: string
  orgId: string
}

/**
 * Embeds the Calendly inline widget inside a modal.
 * Pre-fills the contact's name and email so the agent doesn't have to re-type them.
 * Listens for `calendly.event_scheduled` postMessage to detect a successful booking.
 */
export function CalendlyScheduler({
  contactName = '',
  contactEmail = '',
  contactPhone = '',
  opportunityId,
  onScheduled,
  onClose,
  className = '',
  children,
  title = 'Schedule a meeting via Calendly',
  orgId,
}: CalendlySchedulerProps) {
  const queryClient = useQueryClient()
  const containerRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [booked, setBooked] = useState(false)
  const [selectedUrl, setSelectedUrl] = useState<string>('')
  const [widgetInjected, setWidgetInjected] = useState(false)

  const statusQuery = useCalendlyStatus(orgId)
  const eventTypesQuery = useCalendlyEventTypes(orgId, statusQuery.data?.connected === true)
  const connectMutation = useConnectCalendly()

  const isConnected = statusQuery.data?.connected === true

  // Listen for Calendly booking events
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (!e.data || e.origin !== 'https://calendly.com') return
      const { event, payload } = e.data || {}
      if (event === 'calendly.event_scheduled') {
        setBooked(true)
        toast.success('Meeting scheduled successfully!')

        const eventUri = payload?.event?.uri || ''
        const inviteeUri = payload?.invitee?.uri || ''

        // Automatically create and sync the CRM Appointment document
        axios
          .post(`${HTTP_URI}/integrations/calendly/record-booking`, {
            orgId,
            eventUri,
            inviteeUri,
            contactName,
            contactEmail,
            contactPhone,
            opportunityId,
          })
          .then(() => {
            queryClient.invalidateQueries({ queryKey: ['appointments'] })
            queryClient.invalidateQueries({ queryKey: ['crm'] })
          })
          .catch((err) => {
            console.error('Failed to sync Calendly booking to CRM appointments:', err)
          })

        onScheduled?.({
          eventUri,
          inviteeUri,
        })
      }
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [onScheduled, orgId, contactName, contactEmail, contactPhone, opportunityId, queryClient])

  // Load Calendly widget CSS + JS once
  useEffect(() => {
    if (widgetInjected) return

    // CSS
    if (!document.querySelector('link[href*="calendly.com/assets/external/widget.css"]')) {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = 'https://assets.calendly.com/assets/external/widget.css'
      document.head.appendChild(link)
    }

    // Script
    if (!document.querySelector('script[src*="calendly.com/assets/external/widget.js"]')) {
      const script = document.createElement('script')
      script.src = 'https://assets.calendly.com/assets/external/widget.js'
      script.async = true
      script.onload = () => setWidgetInjected(true)
      document.head.appendChild(script)
    } else {
      setWidgetInjected(true)
    }
  }, [widgetInjected])

  // Initialize inline widget when url + container ready
  useEffect(() => {
    if (!open || !selectedUrl || !widgetInjected || !containerRef.current) return
    if (booked) return

    const Calendly = (window as any).Calendly
    if (!Calendly?.initInlineWidget) return

    // Clear old widget if any
    containerRef.current.innerHTML = ''
    setLoading(true)

    Calendly.initInlineWidget({
      url: selectedUrl,
      parentElement: containerRef.current,
      prefill: {
        name: contactName || '',
        email: contactEmail || '',
        customAnswers: contactPhone ? { a1: contactPhone } : {},
      },
      utm: { campaign: 'People Power CRM', source: 'CRM-Embed' },
    })

    // Widget fires a load message; approximate with a short delay
    const t = setTimeout(() => setLoading(false), 1800)
    return () => clearTimeout(t)
  }, [open, selectedUrl, widgetInjected, booked, contactName, contactEmail, contactPhone])

  const handleOpen = () => {
    if (statusQuery.error) {
      toast.error((statusQuery.error as any)?.response?.data?.message || (statusQuery.error as any)?.message || 'Could not load Calendly for this organization.')
      return
    }
    if (!isConnected) {
      toast.error('Calendly is not connected for this organization. Connect it in Settings → Social Connect.')
      return
    }
    const eventTypes = eventTypesQuery.data || []
    if (eventTypes.length > 0) {
      setSelectedUrl(eventTypes[0].scheduling_url)
    }
    setBooked(false)
    setOpen(true)
  }

  const handleClose = () => {
    setOpen(false)
    setBooked(false)
    setSelectedUrl('')
    onClose?.()
  }

  return (
    <>
      {/* Trigger button */}
      <button
        onClick={handleOpen}
        title={title}
        className={className || "inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-500 active:scale-95 transition-all"}
      >
        {children || (
          <>
            <Calendar className="h-4 w-4" />
            <span className="hidden sm:inline">Schedule</span>
          </>
        )}
      </button>

      {/* Modal */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={(e) => { if (e.target === e.currentTarget) handleClose() }}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.92, opacity: 0, y: 20 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="relative w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden"
              style={{ maxHeight: '90vh' }}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/80">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/20">
                    <Calendar className="h-4 w-4 text-violet-400" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-white">Schedule a Meeting</h2>
                    {(contactName || contactEmail) && (
                      <p className="text-xs text-slate-400">
                        with {contactName || contactEmail}
                      </p>
                    )}
                  </div>
                </div>

                {/* Event type selector */}
                {(eventTypesQuery.data?.length ?? 0) > 1 && (
                  <select
                    value={selectedUrl}
                    onChange={(e) => setSelectedUrl(e.target.value)}
                    className="mr-2 rounded-md border border-slate-600 bg-slate-800 px-2 py-1 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-violet-500"
                  >
                    {eventTypesQuery.data!.map((et) => (
                      <option key={et.uri} value={et.scheduling_url}>
                        {et.name} ({et.duration}min)
                      </option>
                    ))}
                  </select>
                )}

                <button
                  onClick={handleClose}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Body */}
              <div className="relative" style={{ height: '620px' }}>
                {loading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 z-10">
                    <Loader2 className="h-8 w-8 text-violet-400 animate-spin mb-3" />
                    <p className="text-sm text-slate-400">Loading scheduler…</p>
                  </div>
                )}

                {booked ? (
                  <div className="flex h-full flex-col items-center justify-center gap-4 p-8">
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                      className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/20"
                    >
                      <CheckCircle2 className="h-8 w-8 text-emerald-400" />
                    </motion.div>
                    <div className="text-center">
                      <h3 className="text-lg font-semibold text-white mb-1">Meeting Scheduled!</h3>
                      <p className="text-sm text-slate-400">
                        A confirmation has been sent to {contactEmail || 'the contact'}. The
                        appointment has been logged in the CRM activity feed.
                      </p>
                    </div>
                    <button
                      onClick={handleClose}
                      className="mt-2 rounded-lg bg-slate-700 px-4 py-2 text-sm font-medium text-white hover:bg-slate-600 transition-colors"
                    >
                      Done
                    </button>
                  </div>
                ) : (
                  <div
                    ref={containerRef}
                    className="h-full w-full"
                    style={{ minHeight: '580px' }}
                  />
                )}
              </div>

              {/* Footer */}
              {!booked && (
                <div className="flex items-center justify-between px-5 py-2.5 border-t border-slate-700/80 bg-slate-900/80">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    Booking syncs automatically to CRM
                  </div>
                  {statusQuery.data?.ownerUri && (
                    <a
                      href="https://calendly.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-300 transition-colors"
                    >
                      <Link2 className="h-3 w-3" />
                      Calendly
                    </a>
                  )}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
