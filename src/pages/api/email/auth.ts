import type { NextApiRequest, NextApiResponse } from "next"
import { HTTP_URI } from "@/utils/constants"

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" })
  }

  const { orgId } = req.body ?? {}
  if (!orgId) {
    return res.status(400).json({ error: "orgId is required" })
  }

  const incomingAuth = req.headers.authorization
  if (!incomingAuth) {
    return res.status(401).json({ error: "Authorization header is required" })
  }

  try {
    const response = await fetch(`${HTTP_URI}/email/auth`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: incomingAuth,
      },
      body: JSON.stringify({ orgId }),
    })

    const data = await response.json()
    return res.status(response.status).json(data)
  } catch (error) {
    console.error("Error proxying email auth request:", error)
    return res.status(500).json({ error: "Failed to initiate email authentication" })
  }
}
