import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Loader2, MessageCircle } from "lucide-react"
import { useMessagingConnect, type MessagingPlatform } from "@/hooks/use-messaging-connect"

interface Props {
  orgId: string
  channel: Extract<MessagingPlatform, "facebook" | "instagram">
}

const COPY = {
  facebook: {
    title: "Connect Facebook Messenger",
    desc: "Grants messaging access only — separate from (and doesn't affect) any Facebook connection you already use for posting.",
    color: "#1877F2",
  },
  instagram: {
    title: "Connect Instagram DM",
    desc: "Grants messaging access only — separate from (and doesn't affect) any Instagram connection you already use for posting.",
    color: "#E1306C",
  },
}

export default function MessengerConnectCard({ orgId, channel }: Props) {
  const { connect, connecting } = useMessagingConnect(channel, orgId)
  const copy = COPY[channel]

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageCircle className="w-5 h-5" style={{ color: copy.color }} />
          {copy.title}
        </CardTitle>
        <CardDescription>{copy.desc}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={connect} disabled={connecting} className="w-full" style={{ backgroundColor: copy.color }}>
          {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Enable Messaging"}
        </Button>
      </CardContent>
    </Card>
  )
}
