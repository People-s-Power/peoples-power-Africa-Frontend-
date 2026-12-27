import type { NextApiRequest, NextApiResponse } from "next"
import { SERVER_URL } from "@/utils/constants"
import nylas from "@/lib/nylas"

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" })
  }

  const orgId = Array.isArray(req.query.orgId) ? req.query.orgId[0] : (req.query.orgId as string | undefined)
  if (!orgId) {
    return res.status(400).json({ error: "orgId is required" })
  }

  const authHeader = req.headers.authorization || ""
  if (!authHeader) {
    return res.status(401).json({ error: "Unauthorized" })
  }

  try {
    const BASE = `${SERVER_URL}/api/v5`

    // 1. Fetch Chat Summary
    const chatReq = fetch(`${BASE}/chat/summary`, {
      headers: { Authorization: authHeader, "x-acting-as": `org:${orgId}` }
    })

    // 2. Fetch WhatsApp Status
    const waReq = fetch(`${BASE}/whatsapp/status/${orgId}`, {
      headers: { Authorization: authHeader }
    })

    // 3. Fetch SMS Conversations
    const smsReq = fetch(`${BASE}/phone/sms/conversations?orgId=${orgId}`, {
      headers: { Authorization: authHeader, "x-acting-as": `org:${orgId}` }
    })

    // 4. Fetch Email Accounts
    const emailAccReq = fetch(`${BASE}/organization/details/with-credentials?orgId=${encodeURIComponent(orgId)}`, {
      headers: { Authorization: authHeader }
    })

    const [chatRes, waRes, smsRes, emailAccRes] = await Promise.allSettled([chatReq, waReq, smsReq, emailAccReq])

    let chatUnread = 0
    if (chatRes.status === "fulfilled" && chatRes.value.ok) {
      const chatData = await chatRes.value.json()
      chatUnread = Number(chatData?.unreadCount || 0)
    }

    let waUnread = 0
    if (waRes.status === "fulfilled" && waRes.value.ok) {
      const waData = await waRes.value.json()
      waUnread = Number(waData?.statistics?.unreadMessages || 0)
    }

    let smsUnread = 0
    if (smsRes.status === "fulfilled" && smsRes.value.ok) {
      const smsData = await smsRes.value.json()
      if (Array.isArray(smsData?.conversations)) {
        smsUnread = smsData.conversations.reduce((acc: number, c: any) => acc + (c.unreadCount || 0), 0)
      }
    }

    let emailUnread = 0
    if (emailAccRes.status === "fulfilled" && emailAccRes.value.ok) {
      const emailAccData = await emailAccRes.value.json()
      const accounts = emailAccData?.emailAccounts || []
      
      const emailPromises = accounts.map(async (acc: any) => {
        if (!acc.grantId) return 0
        try {
          const foldersResponse = await nylas.folders.list({ identifier: acc.grantId })
          const inbox = foldersResponse.data?.find((f: any) => f.name?.toLowerCase() === "inbox" || f.attributes?.includes("\\Inbox"))
          return Number(inbox?.unreadCount || 0)
        } catch (e) {
          console.error("Failed to fetch Nylas folders for grant:", acc.grantId, e)
          return 0
        }
      })
      
      const emailResults = await Promise.all(emailPromises)
      emailUnread = emailResults.reduce((acc: number, val: number) => acc + val, 0)
    }

    const totalUnread = chatUnread + waUnread + smsUnread + emailUnread

    return res.status(200).json({
      success: true,
      totalUnread,
      details: {
        chat: chatUnread,
        whatsapp: waUnread,
        sms: smsUnread,
        email: emailUnread
      }
    })

  } catch (error: any) {
    console.error("Error fetching messaging unread counts:", error)
    return res.status(500).json({ error: "Failed to fetch unread counts", message: error.message })
  }
}
