import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { HTTP_URI } from '@/utils/constants'

const BASE = `${HTTP_URI}/integrations/calendly`

export type CalendlyEventType = {
  uri: string
  name: string
  scheduling_url: string
  duration: number
  active: boolean
  description_plain: string | null
  kind?: 'solo' | 'group'
}

export type CalendlyBookingSettings = {
  mode: 'online' | 'in person' | 'phone'
  onlineSettings?: {
    provider: 'custom' | 'google_conference' | 'zoom_conference' | 'microsoft_teams_conference' | 'webex_conference' | 'gotomeeting_conference'
    meetingUrl?: string
  }
  location?: string
  crmSettings: { createLead: boolean }
}

export type CalendlyAvailabilityInterval = {
  from: string
  to: string
}

export type CalendlyAvailabilityRule = {
  type: 'wday' | 'date'
  intervals: CalendlyAvailabilityInterval[]
  wday?: string
  date?: string
}

export type CalendlyEventTypeAvailability = {
  eventType: string
  availabilitySetting: string
  timezone: string
  name: string
  rules: CalendlyAvailabilityRule[]
  bookingSettings: CalendlyBookingSettings
}

export type CalendlyAvailabilityPayload = {
  bookingSettings: CalendlyBookingSettings
  timezone: string
  rules: Array<{
    type: 'wday'
    wday: string
    intervals: CalendlyAvailabilityInterval[]
  }>
}

async function getCalendlyStatus(orgId: string) {
  const res = await axios.get(`${BASE}/status`, { params: { orgId } })
  return res.data?.data as {
    connected: boolean
    ownerUri: string
    organizationUri: string
    schedulingUrl?: string
    userName?: string
    userEmail?: string
    scope?: string
    expiresAt: string | null
  }
}

async function getCalendlyEventTypes(orgId: string) {
  const res = await axios.get(`${BASE}/event-types`, { params: { orgId } })
  return (res.data?.data || []) as CalendlyEventType[]
}

async function getCalendlyEventTypeAvailability(orgId: string, eventTypeUri: string) {
  const res = await axios.get(`${BASE}/event-type-availability`, {
    params: { orgId, eventTypeUri },
  })
  return res.data?.data as CalendlyEventTypeAvailability
}

async function createCalendlyAvailability(
  orgId: string,
  payload: CalendlyAvailabilityPayload & {
    name: string
    description?: string
    duration: number
  },
) {
  const res = await axios.post(`${BASE}/availability`, { orgId, ...payload })
  return res.data?.data as {
    eventType: CalendlyEventType
    availability: unknown
  }
}

async function updateCalendlyEventTypeAvailability(
  orgId: string,
  eventTypeUri: string,
  payload: CalendlyAvailabilityPayload,
) {
  const res = await axios.patch(`${BASE}/event-type-availability`, {
    orgId,
    eventTypeUri,
    ...payload,
  })
  return res.data?.data
}

async function disconnectCalendly(orgId: string) {
  const res = await axios.post(`${BASE}/disconnect`, null, { params: { orgId } })
  return res.data
}

async function getCalendlyAuthorizeUrl(orgId: string, returnTo?: string) {
  const params = new URLSearchParams({ orgId })
  if (returnTo) params.set('returnTo', returnTo)
  const res = await axios.get(`${BASE}/authorize?${params.toString()}`)
  return res.data?.data as string
}

/** Returns the Calendly connection status for the authenticated user */
export function useCalendlyStatus(orgId?: string) {
  return useQuery({
    queryKey: ['integration', 'calendly', 'status', orgId],
    queryFn: () => getCalendlyStatus(orgId as string),
    enabled: Boolean(orgId),
    staleTime: 60_000,
    retry: 1,
  })
}

/** Returns the user's active Calendly event types (scheduling links) */
export function useCalendlyEventTypes(orgId?: string, enabled = true) {
  return useQuery({
    queryKey: ['integration', 'calendly', 'event-types', orgId],
    queryFn: () => getCalendlyEventTypes(orgId as string),
    enabled: Boolean(orgId) && enabled,
    staleTime: 5 * 60_000,
    retry: 1,
  })
}

/** Returns the schedule currently assigned to a Calendly event type */
export function useCalendlyEventTypeAvailability(
  orgId?: string,
  eventTypeUri?: string,
  enabled = true,
) {
  return useQuery({
    queryKey: ['integration', 'calendly', 'event-type-availability', orgId, eventTypeUri],
    queryFn: () => getCalendlyEventTypeAvailability(orgId as string, eventTypeUri as string),
    enabled: Boolean(orgId) && Boolean(eventTypeUri) && enabled,
    staleTime: 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  })
}

/** Creates a Calendly event type with custom weekly hours */
export function useCreateCalendlyAvailability(orgId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (
      payload: CalendlyAvailabilityPayload & {
        name: string
        description?: string
        duration: number
      },
    ) => createCalendlyAvailability(orgId, payload),
    onSuccess: (data) => {
      if (data?.eventType) {
        queryClient.setQueryData(
          ['integration', 'calendly', 'event-types', orgId],
          (old: CalendlyEventType[] | undefined) => {
            const list = Array.isArray(old) ? [...old] : []
            const exists = list.some((item) => item.uri === data.eventType.uri)
            if (!exists) {
              return [data.eventType, ...list]
            }
            return list.map((item) => (item.uri === data.eventType.uri ? data.eventType : item))
          },
        )
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['integration', 'calendly', 'event-types', orgId] })
    },
  })
}

/** Updates the weekly hours for an existing Calendly event type */
export function useUpdateCalendlyEventTypeAvailability(orgId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      eventTypeUri,
      ...payload
    }: CalendlyAvailabilityPayload & { eventTypeUri: string }) =>
      updateCalendlyEventTypeAvailability(orgId, eventTypeUri, payload),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: [
          'integration',
          'calendly',
          'event-type-availability',
          orgId,
          variables.eventTypeUri,
        ],
      })
      queryClient.invalidateQueries({ queryKey: ['integration', 'calendly', 'event-types', orgId] })
    },
  })
}

/** Opens the Calendly OAuth flow in a popup window */
export function useConnectCalendly() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ orgId, returnTo }: { orgId: string; returnTo?: string }) => {
      const url = await getCalendlyAuthorizeUrl(orgId, returnTo || window.location.pathname)
      const width = 600
      const height = 700
      const left = Math.max(0, Math.floor((window.screen.width - width) / 2))
      const top = Math.max(0, Math.floor((window.screen.height - height) / 2))
      const popup = window.open(
        url,
        'Calendly Auth',
        `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`,
      )
      if (!popup) throw new Error('Popup blocked. Please allow popups and try again.')

      // Poll for popup close, then refresh status
      return new Promise<void>((resolve) => {
        const interval = setInterval(() => {
          if (popup.closed) {
            clearInterval(interval)
            queryClient.invalidateQueries({ queryKey: ['integration', 'calendly'] })
            resolve()
          }
        }, 500)
      })
    },
  })
}

/** Disconnects Calendly from the user account */
export function useDisconnectCalendly() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (orgId: string) => disconnectCalendly(orgId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['integration', 'calendly'] })
    },
  })
}
