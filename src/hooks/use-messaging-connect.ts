import { useEffect, useRef, useState } from "react"
import axios from "axios"
import { toast } from "sonner"
import { useRouter } from "next/router"
import { useQuery } from "@tanstack/react-query"
import { HTTP_URI } from "utils/constants"

export type MessagingPlatform = "facebook" | "instagram" | "twitter"

const activationUrl = (platform: MessagingPlatform, connectionId: string) =>
  platform === "twitter"
    ? `${HTTP_URI}/twitter/connections/${connectionId}/messaging`
    : `${HTTP_URI}/social/connections/${connectionId}/messaging`

const platformLabel = (platform: MessagingPlatform) =>
  platform === "facebook" ? "Facebook Messenger" : platform === "instagram" ? "Instagram DM" : "X (Twitter) DM"

/**
 * Kicks off the messaging-only OAuth grant (never requests posting scopes).
 * `connecting` stays true until the browser actually navigates away to the
 * OAuth provider (or the request fails) — callers use it to show a spinner
 * on the trigger button instead of leaving it looking inert while the
 * connect-URL request is in flight.
 */
export function useMessagingConnect(platform: MessagingPlatform, orgId?: string) {
  const [connecting, setConnecting] = useState(false)

  const connect = async () => {
    if (!orgId) {
      toast.error("Messaging can only be enabled for an organization")
      return
    }
    setConnecting(true)
    try {
      const { data } = await axios.get(`${HTTP_URI}/social/connect/${platform}?orgId=${orgId}&intent=messaging`)
      if (data?.data) {
        window.location.href = data.data
        return // leave connecting=true — the page is navigating away
      }
      toast.error("Failed to generate connection URL")
      setConnecting(false)
    } catch {
      toast.error(`Failed to initiate ${platformLabel(platform)} connection`)
      setConnecting(false)
    }
  }
  return { connect, connecting }
}

/**
 * Finds this org's active (canMessage) connection id for a platform, so a
 * disconnect action has something to call — the messaging status endpoints
 * don't return a connection id directly.
 */
export function useMessagingConnectionId(platform: MessagingPlatform, orgId: string | undefined) {
  return useQuery({
    queryKey: ["messaging-connection-id", platform, orgId],
    queryFn: async () => {
      const { data } = await axios.get(`${HTTP_URI}/social/connections?orgId=${orgId}`)
      const match = (data?.data || []).find((c: any) => c.platform === platform && c.capabilities?.canMessage)
      return match?.id as string | undefined
    },
    enabled: !!orgId,
  })
}

/**
 * After the OAuth redirect lands back on this channel's dedicated page with
 * ?success=true&intent=messaging, wires up webhook delivery for whichever
 * connections actually ended up with canMessage true (Meta may have multiple
 * Pages; the user could approve some and not others).
 */
export function useMessagingOAuthReturn(platform: MessagingPlatform, orgId: string | undefined, onActivated: () => void) {
  const router = useRouter()
  const processedRef = useRef(false)

  useEffect(() => {
    const { success, error, platform: qPlatform } = router.query
    if (!router.isReady || processedRef.current) return
    if (qPlatform !== platform || success === undefined) return
    processedRef.current = true

    const cleanUrl = () => {
      const query = { ...router.query }
      delete query.success
      delete query.error
      delete query.platform
      delete query.intent
      router.replace({ pathname: router.pathname, query }, undefined, { shallow: true })
    }

    if (success !== "true") {
      const message = error ? decodeURIComponent(error as string) : "Connection was cancelled"
      toast.error(`${platformLabel(platform)}: ${message}`)
      cleanUrl()
      return
    }

    (async () => {
      try {
        const { data } = await axios.get(`${HTTP_URI}/social/connections?orgId=${orgId}`)
        const candidates = (data?.data || []).filter(
          (c: any) => c.platform === platform && c.capabilities?.canMessage,
        )
        if (candidates.length === 0) {
          toast.error(`${platformLabel(platform)} did not grant the messaging permission — try again and approve it.`)
          cleanUrl()
          return
        }
        let activated = 0
        for (const conn of candidates) {
          try {
            await axios.patch(activationUrl(platform, conn.id), { orgId, enable: true, channel: platform })
            activated += 1
          } catch (err: any) {
            toast.error(err?.response?.data?.message || `Failed to activate messaging for ${conn.pageName || platform}`)
          }
        }
        if (activated > 0) {
          toast.success(`${platformLabel(platform)} connected for messaging`)
          onActivated()
        }
      } catch {
        toast.error(`Failed to finish connecting ${platformLabel(platform)}`)
      } finally {
        cleanUrl()
      }
    })()
  }, [router.isReady, router.query, platform, orgId])
}

export function useDisableMessaging(platform: MessagingPlatform) {
  const disable = async (connectionId: string, orgId: string) => {
    await axios.patch(activationUrl(platform, connectionId), { orgId, enable: false, channel: platform })
  }
  return { disable }
}
