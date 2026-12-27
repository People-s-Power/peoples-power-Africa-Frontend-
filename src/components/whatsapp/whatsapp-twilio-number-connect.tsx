import { useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Loader2, CheckCircle2, XCircle, Phone as PhoneIcon, Voicemail } from "lucide-react"
import { FACEBOOK_APP_ID, FACEBOOK_CONFIGURATION_ID, TWILIO_SOLUTION_ID } from "@/utils/constants"
import { useOrgPhoneNumbers } from "@/hooks/use-phone"
import { useWhatsAppStatus } from "@/hooks/use-whatsapp"
import {
  useTwilioNumbersEligibleForWhatsapp,
  useConnectTwilioNumberForWhatsapp,
  useVerifyTwilioNumberForWhatsapp,
  useTwilioNumberWhatsappStatus,
} from "@/hooks/use-whatsapp-twilio-number"

declare global {
  interface Window {
    fbAsyncInit: () => void
    FB: any
  }
}

interface Props {
  orgId: string
}

type Step = "pick" | "facebook" | "connecting" | "awaiting_voice_otp" | "verifying" | "online" | "failed"

export default function WhatsAppTwilioNumberConnect({ orgId }: Props) {
  const [step, setStep] = useState<Step>("pick")
  const [selectedPhoneNumberId, setSelectedPhoneNumberId] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [otpCode, setOtpCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [wabaId, setWabaId] = useState<string | null>(null)

  const { data: numbersData, isLoading: numbersLoading } = useTwilioNumbersEligibleForWhatsapp(orgId)
  const { data: whatsappStatus } = useWhatsAppStatus(orgId)
  const connectMutation = useConnectTwilioNumberForWhatsapp()
  const verifyMutation = useVerifyTwilioNumberForWhatsapp()

  const orgHasWaba = !!whatsappStatus?.user?.whatsappWabaId

  const statusPollEnabled =
    step === "connecting" || step === "verifying" || step === "awaiting_voice_otp"
  const { data: pollStatus } = useTwilioNumberWhatsappStatus(orgId, selectedPhoneNumberId, statusPollEnabled)

  const availableNumbers = useMemo(
    () => (numbersData?.numbers || []).filter((n) => !n.whatsappConnected),
    [numbersData],
  )

  useEffect(() => {
    if (!pollStatus) return
    if (pollStatus.status === "online") setStep("online")
    if (pollStatus.status === "failed") {
      setError("WhatsApp registration failed for this number — check Twilio's error logs.")
      setStep("failed")
    }
  }, [pollStatus])

  const initFacebookSDK = () => {
    return new Promise<void>((resolve) => {
      if (window.FB) {
        resolve()
        return
      }
      window.fbAsyncInit = function () {
        window.FB.init({ appId: FACEBOOK_APP_ID, cookie: true, xfbml: true, version: "v21.0" })
        resolve()
      }
      const script = document.createElement("script")
      script.id = "facebook-jssdk"
      script.src = "https://connect.facebook.net/en_US/sdk.js"
      script.async = true
      script.defer = true
      script.crossOrigin = "anonymous"
      document.body.appendChild(script)
    })
  }

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (!event.origin.endsWith("facebook.com")) return
      try {
        const data = JSON.parse(event.data)
        if (data.type !== "WA_EMBEDDED_SIGNUP") return
        if (data.event === "FINISH" || data.event === "FINISH_ONLY_WABA") {
          const { waba_id } = data.data
          setWabaId(waba_id)
          doConnect(waba_id)
        } else if (data.event === "CANCEL") {
          setError("Facebook step was cancelled")
          setStep("pick")
        } else if (data.event === "ERROR") {
          setError(data.data?.error_message || "An error occurred during the Facebook step")
          setStep("pick")
        }
      } catch {
        // non-JSON postMessage — ignore
      }
    }
    window.addEventListener("message", listener)
    return () => window.removeEventListener("message", listener)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPhoneNumberId, displayName])

  const doConnect = async (wabaIdForConnect?: string) => {
    setStep("connecting")
    setError(null)
    try {
      const result = await connectMutation.mutateAsync({
        orgId,
        phoneNumberId: selectedPhoneNumberId,
        displayName,
        wabaId: wabaIdForConnect,
      })
      if (result.requiresVoiceOtp) {
        setStep("awaiting_voice_otp")
      } else {
        setStep("verifying")
      }
    } catch (err: any) {
      setError(err?.message || "Failed to connect this number to WhatsApp")
      setStep("failed")
    }
  }

  const handleStart = async () => {
    if (!selectedPhoneNumberId || !displayName) {
      setError("Pick a number and enter a display name")
      return
    }
    setError(null)

    if (orgHasWaba) {
      // Org already has a WABA — register as an additional sender, no
      // Facebook popup needed at all.
      await doConnect()
      return
    }

    // No WABA yet — run Embedded Signup for WABA selection only (no phone
    // screens; Twilio's Senders API handles verification for us).
    setStep("facebook")
    try {
      await initFacebookSDK()
      window.FB.login(
        function (response: any) {
          if (!response.authResponse) {
            setError("Facebook login was cancelled or not fully authorized")
            setStep("pick")
          }
        },
        {
          config_id: FACEBOOK_CONFIGURATION_ID,
          auth_type: "rerequest",
          response_type: "code",
          override_default_response_type: true,
          extras: {
            sessionInfoVersion: 3,
            featureType: "only_waba_sharing",
            setup: { solutionID: TWILIO_SOLUTION_ID },
          },
        },
      )
    } catch (err) {
      setError("Failed to initialize the Facebook step")
      setStep("pick")
    }
  }

  const handleVerifyOtp = async () => {
    if (!otpCode) {
      setError("Enter the code from the voicemail email")
      return
    }
    setError(null)
    try {
      await verifyMutation.mutateAsync({ orgId, phoneNumberId: selectedPhoneNumberId, verificationCode: otpCode })
      setStep("verifying")
    } catch (err: any) {
      setError(err?.message || "Verification failed")
    }
  }

  if (step === "online") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-green-500" />
            WhatsApp Connected
          </CardTitle>
          <CardDescription>This Twilio number is now live on WhatsApp.</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PhoneIcon className="w-5 h-5" />
          Use a number I already own
        </CardTitle>
        <CardDescription>
          Skip typing in a number and verifying it yourself — pick a number you've already
          purchased and we'll connect it to WhatsApp for you.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {step === "pick" && (
          <>
            <div className="space-y-2">
              <Label>Phone number</Label>
              {numbersLoading ? (
                <div className="text-sm text-muted-foreground">Loading your numbers…</div>
              ) : availableNumbers.length === 0 ? (
                <div className="text-sm text-muted-foreground">
                  No eligible numbers found. Purchase one under Phone first.
                </div>
              ) : (
                <select
                  className="w-full border rounded-md h-10 px-3 text-sm bg-background"
                  value={selectedPhoneNumberId}
                  onChange={(e) => setSelectedPhoneNumberId(e.target.value)}
                >
                  <option value="">Select a number</option>
                  {availableNumbers.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.phoneNumber} {n.label ? `(${n.label})` : ""} —{" "}
                      {n.capabilities.sms ? "SMS" : "Voice only"}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="twilioDisplayName">WhatsApp Display Name</Label>
              <Input
                id="twilioDisplayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="My Business"
              />
            </div>

            {error && (
              <Alert variant="destructive">
                <XCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <Button
              onClick={handleStart}
              disabled={!selectedPhoneNumberId || !displayName || connectMutation.isPending}
              className="w-full"
            >
              {connectMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Connecting…
                </>
              ) : orgHasWaba ? (
                "Connect number"
              ) : (
                "Continue with Facebook"
              )}
            </Button>
          </>
        )}

        {(step === "facebook" || step === "connecting") && (
          <div className="flex flex-col items-center justify-center py-8 space-y-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground text-center">
              {step === "facebook"
                ? "Complete the Facebook step in the popup window…"
                : "Registering your number as a WhatsApp sender…"}
            </p>
          </div>
        )}

        {step === "awaiting_voice_otp" && (
          <div className="space-y-3">
            <Alert>
              <Voicemail className="h-4 w-4" />
              <AlertDescription>
                This number can only receive calls, so Twilio is calling it now with a
                verification code. The call will be transcribed and emailed to your account
                email shortly — enter the code from that email below.
              </AlertDescription>
            </Alert>
            <div className="space-y-2">
              <Label htmlFor="otpCode">Verification code</Label>
              <Input
                id="otpCode"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="123456"
              />
            </div>
            {error && (
              <Alert variant="destructive">
                <XCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button onClick={handleVerifyOtp} disabled={!otpCode || verifyMutation.isPending} className="w-full">
              {verifyMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Verifying…
                </>
              ) : (
                "Submit code"
              )}
            </Button>
          </div>
        )}

        {step === "verifying" && (
          <div className="flex flex-col items-center justify-center py-8 space-y-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">
              Waiting for Twilio to bring the sender online — this usually takes a few minutes…
            </p>
          </div>
        )}

        {step === "failed" && (
          <Alert variant="destructive">
            <XCircle className="h-4 w-4" />
            <AlertDescription>{error || "Something went wrong."}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}
