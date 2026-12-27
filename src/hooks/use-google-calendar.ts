import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { HTTP_URI } from '@/utils/constants'

const BASE = `${HTTP_URI}/integrations/google-calendar`

export interface GoogleCalendarStatus {
  connected: boolean
  expiresAt: string | null
  primaryCalendarId?: string
  accountEmail?: string
  organization?: {
    enabled: boolean
    calendarHostUserId: string
    isCurrentUserHost: boolean
    accountEmail?: string
  }
}

async function getGoogleCalendarStatus(orgId?: string) {
  const res = await axios.get(`${BASE}/status`, {
    params: orgId ? { orgId } : undefined,
    headers: orgId ? { 'x-acting-as': `org:${orgId}` } : undefined,
  })
  return res.data?.data as GoogleCalendarStatus
}

async function disconnectGoogleCalendar(orgId?: string) {
  const res = await axios.post(`${BASE}/disconnect`, null, {
    params: orgId ? { orgId } : undefined,
    headers: orgId ? { 'x-acting-as': `org:${orgId}` } : undefined,
  })
  return res.data
}

async function getGoogleCalendarAuthorizeUrl(orgId?: string, returnTo?: string, selectAccount = false) {
  const params = new URLSearchParams()
  if (orgId) params.set('orgId', orgId)
  if (returnTo) params.set('returnTo', returnTo)
  if (selectAccount) params.set('selectAccount', 'true')
  const res = await axios.get(`${BASE}/authorize?${params.toString()}`, {
    headers: orgId ? { 'x-acting-as': `org:${orgId}` } : undefined,
  })
  return res.data?.data as string
}

async function syncGoogleCalendar(orgId: string) {
  const res = await axios.post(`${BASE}/sync-posts`, null, {
    params: { authorId: orgId, orgId },
    headers: { 'x-acting-as': `org:${orgId}` },
  })
  return res.data?.data as {
    synced: number
    updated: number
    skipped: number
    failed: number
    errors: string[]
  }
}

/** Returns the Google Calendar connection status for the authenticated user and/or organization */
export function useGoogleCalendarStatus(orgId?: string) {
  return useQuery({
    queryKey: ['integration', 'google-calendar', 'status', orgId],
    queryFn: () => getGoogleCalendarStatus(orgId),
    enabled: Boolean(orgId),
    staleTime: 60_000,
    retry: 1,
  })
}

/** Connects Google Calendar by obtaining OAuth authorization URL and redirecting */
export function useConnectGoogleCalendar() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ orgId, returnTo, selectAccount = false }: { orgId: string; returnTo?: string; selectAccount?: boolean }) => {
      const url = await getGoogleCalendarAuthorizeUrl(orgId, returnTo || window.location.href, selectAccount)
      if (!url) throw new Error('Google Calendar authorization URL was not returned')
      window.location.assign(url)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['integration', 'google-calendar'] })
    },
  })
}

/** Disconnects Google Calendar from the organization */
export function useDisconnectGoogleCalendar() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (orgId: string) => disconnectGoogleCalendar(orgId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['integration', 'google-calendar'] })
    },
  })
}

/** Syncs the organization's scheduled and pending posts to its connected calendar */
export function useSyncGoogleCalendar() {
  return useMutation({
    mutationFn: (orgId: string) => syncGoogleCalendar(orgId),
  })
}
