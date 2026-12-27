import type { NextApiRequest, NextApiResponse } from "next"
import nylas from "@/lib/nylas"
import { authorizeEmailGrant } from "@/lib/email-grant-auth"

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "40mb",
    },
  },
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" })
  }

  const grantId = String(
    (req.headers["x-grant-id"] as string) ||
      (Array.isArray(req.query.grantId) ? req.query.grantId[0] : req.query.grantId) ||
      "",
  ).trim()

  if (!grantId) {
    return res.status(400).json({ error: "Grant ID required" })
  }

  if (!(await authorizeEmailGrant(req, res, grantId))) return

  try {
    const { to, cc, bcc, subject, body, replyToMessageId, attachments } = req.body ?? {}
    if (!Array.isArray(to) || to.length === 0) {
      return res.status(400).json({ error: "At least one recipient is required" })
    }

    const normalizedAttachments = Array.isArray(attachments)
      ? attachments
          .map((attachment: any) => {
            const filename = String(attachment?.filename || attachment?.name || "").trim()
            const contentType = String(attachment?.contentType || attachment?.type || "application/octet-stream").trim()
            const content = String(attachment?.content || "").trim()
            if (!filename || !content) return null
            return {
              filename,
              contentType,
              content,
            }
          })
          .filter(Boolean)
      : undefined

    const message = await nylas.messages.send({
      identifier: grantId,
      requestBody: {
        to: to.map((recipient: { email: string; name?: string }) => ({
          email: recipient.email,
          name: recipient.name,
        })),
        cc: cc?.map((recipient: { email: string; name?: string }) => ({
          email: recipient.email,
          name: recipient.name,
        })),
        bcc: bcc?.map((recipient: { email: string; name?: string }) => ({
          email: recipient.email,
          name: recipient.name,
        })),
        subject,
        body,
        replyToMessageId,
        ...(normalizedAttachments?.length ? { attachments: normalizedAttachments } : {}),
      },
    })

    return res.status(200).json(message)
  } catch (error) {
    console.error("Error sending message:", error)
    return res.status(500).json({ error: "Failed to send message" })
  }
}
