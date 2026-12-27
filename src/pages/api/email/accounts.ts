import type { NextApiRequest, NextApiResponse } from "next"
import { HTTP_URI } from "@/utils/constants"
import { getRequestToken } from "@/lib/email-grant-auth"

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" })
  }

  const orgId = Array.isArray(req.query.orgId)
    ? req.query.orgId[0]
    : (req.query.orgId as string | undefined)

  if (!orgId) {
    return res.status(400).json({ error: "orgId is required" })
  }

  // The backend only returns an org's email accounts to its owner/operators.
  const token = getRequestToken(req)
  if (!token) {
    return res.status(401).json({ error: "Authentication required" })
  }

  try {
    const response = await fetch(
      `${HTTP_URI}/organization/details/with-credentials?orgId=${encodeURIComponent(orgId)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    const data = await response.json()
    return res.status(response.status).json(data)
  } catch (error) {
    console.error("Error fetching org email accounts:", error)
    return res.status(500).json({ error: "Failed to fetch email accounts" })
  }
}