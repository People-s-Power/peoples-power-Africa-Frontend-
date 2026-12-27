import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Loader2, Send } from "lucide-react"
import { useMessagingConnect } from "@/hooks/use-messaging-connect"

interface Props {
  orgId: string
}

export default function TwitterDmConnectCard({ orgId }: Props) {
  const { connect, connecting } = useMessagingConnect("twitter", orgId)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Send className="w-5 h-5" />
          Connect X (Twitter) DM
        </CardTitle>
        <CardDescription>
          Grants DM access only — separate from (and doesn't affect) any X connection you already
          use for posting. Note: X only allows DMs between accounts with an existing follow/opt-in
          relationship, and DMs are billed per-message by X.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={connect} disabled={connecting} className="w-full" style={{ backgroundColor: "#000000" }}>
          {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Enable Messaging"}
        </Button>
      </CardContent>
    </Card>
  )
}
