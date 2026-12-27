import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Loader2, CheckCircle2, XCircle, Send, Trash2 } from "lucide-react"
import { useTelegramStatus, useConnectTelegramBot, useDisconnectTelegram, telegramKeys } from "@/hooks/use-telegram"

interface Props {
  orgId: string
}

type Step = "input" | "connecting"

export default function TelegramBotConnect({ orgId }: Props) {
  const [step, setStep] = useState<Step>("input")
  const [botToken, setBotToken] = useState("")
  const [error, setError] = useState<string | null>(null)
  const queryClient = useQueryClient()

  const { data: status, isLoading: statusLoading } = useTelegramStatus(orgId)
  const connectMutation = useConnectTelegramBot()
  const disconnectMutation = useDisconnectTelegram()

  const isConnected = status?.status === "connected"

  const handleConnect = async () => {
    if (!botToken.trim()) {
      setError("Paste the bot token you got from @BotFather")
      return
    }
    setError(null)
    setStep("connecting")
    try {
      const result = await connectMutation.connectTelegramBot({ orgId, botToken: botToken.trim() })
      setBotToken("")
      setStep("input")
      toast.success(result?.botUsername ? `Telegram bot @${result.botUsername} connected` : "Telegram connected")
      // Belt-and-suspenders beyond the mutation's own invalidation: forces an
      // immediate refetch so the parent swaps off this card without needing
      // a manual page refresh.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: telegramKeys.status(orgId) }),
        queryClient.refetchQueries({ queryKey: telegramKeys.status(orgId) }),
      ])
    } catch (err: any) {
      setError(err?.message || "Failed to connect this bot — check the token and try again")
      setStep("input")
    }
  }

  const handleDisconnect = async () => {
    try {
      await disconnectMutation.disconnectTelegram({ orgId })
    } catch (err: any) {
      setError(err?.message || "Failed to disconnect")
    }
  }

  if (statusLoading) {
    return (
      <Card>
        <CardContent className="py-8 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    )
  }

  if (isConnected) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-green-500" />
            Telegram Connected
          </CardTitle>
          <CardDescription>
            {status?.botUsername ? (
              <>
                Customers can message your bot at{" "}
                <a
                  href={`https://t.me/${status.botUsername}`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  t.me/{status.botUsername}
                </a>
                . Share this link, or its QR code, wherever customers look for you — this bot
                identity has no existing audience of its own.
              </>
            ) : (
              "Your bot is live."
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="outline"
            onClick={handleDisconnect}
            disabled={disconnectMutation.isPending}
            className="text-destructive"
          >
            {disconnectMutation.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="mr-2 h-4 w-4" />
            )}
            Disconnect bot
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Send className="w-5 h-5" />
          Connect a Telegram bot
        </CardTitle>
        <CardDescription>
          This creates a new bot identity for your organization to message customers on — it's
          separate from any personal Telegram account, and starts with no audience of its own.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
          Message{" "}
          <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="underline font-medium">
            @BotFather
          </a>{" "}
          on Telegram, send <code className="bg-background px-1 rounded">/newbot</code>, follow the prompts, then
          paste the token it gives you below.
        </div>

        <div className="space-y-2">
          <Label htmlFor="botToken">Bot token</Label>
          <Input
            id="botToken"
            type="password"
            value={botToken}
            onChange={(e) => setBotToken(e.target.value)}
            placeholder="123456789:AA...your-bot-token"
            autoComplete="off"
          />
        </div>

        {error && (
          <Alert variant="destructive">
            <XCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Button onClick={handleConnect} disabled={!botToken.trim() || step === "connecting"} className="w-full">
          {step === "connecting" ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Connecting…
            </>
          ) : (
            "Connect bot"
          )}
        </Button>
      </CardContent>
    </Card>
  )
}
