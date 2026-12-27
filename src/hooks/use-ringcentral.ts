import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { HTTP_URI } from '@/utils/constants'

const BASE = `${HTTP_URI}/integrations/ringcentral`

async function getRCStatus(orgId: string) {
  const res = await axios.get(`${BASE}/status`, { params: { orgId } })
  return res.data?.data as {
    connected: boolean
    accountId: string
    extensionId: string
    expiresAt: string | null
  }
}

async function getRCAuthorizeUrl(orgId: string, returnTo?: string) {
  const params = new URLSearchParams({ orgId })
  if (returnTo) params.set('returnTo', returnTo)
  const res = await axios.get(`${BASE}/authorize?${params.toString()}`)
  return res.data?.data as string
}

async function disconnectRC(orgId: string) {
  const res = await axios.post(`${BASE}/disconnect`, null, { params: { orgId } })
  return res.data
}

async function sendRCSms(orgId: string, to: string, text: string) {
  const res = await axios.post(`${BASE}/sms`, { orgId, to, text })
  return res.data
}

/** Connection status for RingCentral */
export function useRingCentralStatus(orgId?: string) {
  return useQuery({
    queryKey: ['integration', 'ringcentral', 'status', orgId],
    queryFn: () => getRCStatus(orgId as string),
    enabled: Boolean(orgId),
    staleTime: 60_000,
    retry: 1,
  })
}

/** Opens the RingCentral OAuth flow in a popup */
export function useConnectRingCentral() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ orgId, returnTo }: { orgId: string; returnTo?: string }) => {
      const url = await getRCAuthorizeUrl(orgId, returnTo || window.location.pathname)
      const width = 600
      const height = 700
      const left = Math.max(0, Math.floor((window.screen.width - width) / 2))
      const top = Math.max(0, Math.floor((window.screen.height - height) / 2))
      const popup = window.open(
        url,
        'RingCentral Auth',
        `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`,
      )
      if (!popup) throw new Error('Popup blocked. Please allow popups and try again.')

      return new Promise<void>((resolve) => {
        const interval = setInterval(() => {
          if (popup.closed) {
            clearInterval(interval)
            queryClient.invalidateQueries({ queryKey: ['integration', 'ringcentral'] })
            resolve()
          }
        }, 500)
      })
    },
  })
}

/** Disconnects RingCentral */
export function useDisconnectRingCentral() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (orgId: string) => disconnectRC(orgId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['integration', 'ringcentral'] })
    },
  })
}

/** Send an SMS via RingCentral */
export function useSendRCSms() {
  return useMutation({
    mutationFn: ({ orgId, to, text }: { orgId: string; to: string; text: string }) => sendRCSms(orgId, to, text),
  })
}

/**
 * Triggers a click-to-call via the RingCentral Embeddable widget.
 * Must be called from within a browser context where the RC widget is loaded.
 */
export function ringCentralClickToCall(phoneNumber: string, contactName = '') {
  if (typeof window === 'undefined') return
  const frame = document.querySelector<HTMLIFrameElement>('#rc-widget-adapter-frame')
  if (!frame?.contentWindow) {
    console.warn('RingCentral widget frame not found. Is the adapter script loaded?')
    return
  }
  frame.contentWindow.postMessage(
    {
      type: 'rc-adapter-control-call',
      phoneNumber,
      to: phoneNumber,
      promptText: contactName,
    },
    '*',
  )
}
