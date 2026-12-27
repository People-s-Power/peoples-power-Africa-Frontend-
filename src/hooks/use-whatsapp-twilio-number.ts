import { useQueryClient } from "@tanstack/react-query"
import { useApiQuery, useApiMutation } from "./backend-api-query"
import type {
  TwilioNumberEligibleForWhatsapp,
  ConnectTwilioNumberPayload,
  ConnectTwilioNumberResponse,
  VerifyTwilioNumberPayload,
  TwilioNumberWhatsappStatusResponse,
} from "@/types/whatsapp"
import { whatsappKeys } from "./use-whatsapp"
import { phoneKeys } from "./use-phone"

export const twilioNumberWhatsappKeys = {
  eligible: (orgId: string) => ["whatsapp-twilio-numbers", orgId],
  status: (phoneNumberId: string) => ["whatsapp-twilio-number-status", phoneNumberId],
}

export function useTwilioNumbersEligibleForWhatsapp(orgId: string | undefined) {
  return useApiQuery<{ success: boolean; numbers: TwilioNumberEligibleForWhatsapp[] }>(
    twilioNumberWhatsappKeys.eligible(orgId || ""),
    `/whatsapp/twilio-numbers/${orgId}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 15,
    },
  )
}

export function useConnectTwilioNumberForWhatsapp() {
  const queryClient = useQueryClient()

  return useApiMutation<ConnectTwilioNumberResponse, ConnectTwilioNumberPayload>(
    "POST",
    "/whatsapp/connect-twilio-number",
    {
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: twilioNumberWhatsappKeys.eligible(variables.orgId) })
        queryClient.invalidateQueries({ queryKey: whatsappKeys.status(variables.orgId) })
        queryClient.invalidateQueries({ queryKey: phoneKeys.numbers(variables.orgId) })
      },
    },
  )
}

export function useVerifyTwilioNumberForWhatsapp() {
  const queryClient = useQueryClient()

  return useApiMutation<{ success: boolean; status: string }, VerifyTwilioNumberPayload>(
    "POST",
    "/whatsapp/verify-twilio-number",
    {
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: twilioNumberWhatsappKeys.eligible(variables.orgId) })
        queryClient.invalidateQueries({ queryKey: phoneKeys.numbers(variables.orgId) })
      },
    },
  )
}

/**
 * Poll this while status is moving/registering/awaiting_voice_otp/verifying.
 * Pass `enabled: false` once status is "online" or "failed".
 */
export function useTwilioNumberWhatsappStatus(
  orgId: string | undefined,
  phoneNumberId: string | undefined,
  enabled: boolean,
) {
  return useApiQuery<TwilioNumberWhatsappStatusResponse>(
    twilioNumberWhatsappKeys.status(phoneNumberId || ""),
    `/whatsapp/twilio-number-status/${phoneNumberId}?orgId=${encodeURIComponent(orgId || "")}`,
    {
      enabled: !!orgId && !!phoneNumberId && enabled,
      refetchInterval: 4000,
      staleTime: 0,
    },
  )
}
