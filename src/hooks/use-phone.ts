import { useQueryClient } from "@tanstack/react-query"
import { useApiQuery, useApiMutation, useCustomUrlApiMutation } from "./backend-api-query"
import type {
  PhoneNumber,
  AvailablePhoneNumber,
  SmsConversation,
  SmsMessage,
  Call,
  SendSmsPayload,
  BulkSmsPayload,
  InitiatePurchasePayload,
  InitiatePurchaseResponse,
  ConfirmPurchasePayload,
  VoiceTokenResponse,
  BulkSmsResponse,
  CreditBalanceResponse,
  InitiateTopUpPayload,
  InitiateTopUpResult,
} from "@/types/phone"

// ─── Query key factory — same shape as whatsappKeys 

export const phoneKeys = {
  all: ["phone"],
  numbers: (orgId: string) => ["phone-numbers", orgId],
  availableNumbers: (orgId: string, country: string, type: string) => [
    "phone-available-numbers",
    orgId,
    country,
    type,
  ],
  smsConversations: (orgId: string, phoneNumberId?: string, status?: string) => [
    "phone-sms-conversations",
    orgId,
    phoneNumberId || "all",
    status || "all",
  ],
  smsMessages: (orgId: string, conversationId: string) => [
    "phone-sms-messages",
    orgId,
    conversationId,
  ],
  calls: (orgId: string, phoneNumberId?: string, direction?: string) => [
    "phone-calls",
    orgId,
    phoneNumberId || "all",
    direction || "all",
  ],
  voiceToken: (orgId: string, phoneNumberId: string) => [
    "phone-voice-token",
    orgId,
    phoneNumberId,
  ],
  credits: (orgId: string) => ["phone-credits", orgId],
}

// ─── Phone numbers

export function useOrgPhoneNumbers(orgId: string | undefined) {
  return useApiQuery<{ success: boolean; numbers: PhoneNumber[] }>(
    phoneKeys.numbers(orgId || ""),
    `/phone/numbers?orgId=${encodeURIComponent(orgId || "")}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 30,
    },
  )
}

export function useAvailablePhoneNumbers(
  orgId: string | undefined,
  params: {
    country: string
    numberType: "local" | "toll-free" | "mobile" | "national"
    areaCode?: string
    contains?: string
    limit?: number
  } | null,
) {
  const query = params
    ? new URLSearchParams({
        orgId: orgId || "",
        country: params.country,
        numberType: params.numberType,
        ...(params.areaCode ? { areaCode: params.areaCode } : {}),
        ...(params.contains ? { contains: params.contains } : {}),
        ...(params.limit ? { limit: String(params.limit) } : {}),
      }).toString()
    : ""

  return useApiQuery<{ success: boolean; numbers: AvailablePhoneNumber[] }>(
    phoneKeys.availableNumbers(orgId || "", params?.country || "", params?.numberType || ""),
    `/phone/numbers/available?${query}`,
    {
      enabled: !!orgId && !!params,
      staleTime: 1000 * 60 * 2, // 2 min — availability changes but not frequently
    },
  )
}

export function useInitiatePurchase() {
  return useApiMutation<InitiatePurchaseResponse, InitiatePurchasePayload>(
    "POST",
    "/phone/numbers/purchase/initiate"
  )
}

export function useConfirmPurchase() {
  const queryClient = useQueryClient()
  return useApiMutation<{ success: boolean; phoneNumberId: string }, ConfirmPurchasePayload>(
    "POST",
    "/phone/numbers/purchase/confirm",
    {
      onSuccess: () => {
        // Invalidate all org number lists — we don't know orgId here
        queryClient.invalidateQueries({ queryKey: ["phone-numbers"] })
      },
    },
  )
}

export function useReleasePhoneNumber() {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<{ success: boolean; message: string }>("DELETE", {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["phone-numbers"] })
    },
  })

  const releaseNumber = (vars: { orgId: string; phoneNumberId: string }) =>
    mutation.mutateAsync({
      url: `/phone/numbers/${vars.phoneNumberId}?orgId=${encodeURIComponent(vars.orgId)}`,
      data: {},
    })

  return { ...mutation, releaseNumber }
}

export function useUpdateNumberLabel() {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<{ success: boolean }>("PATCH", {
    onSuccess: (_, variables) => {
      const data = (variables?.data ?? {}) as { orgId?: string }
      if (data.orgId) {
        queryClient.invalidateQueries({ queryKey: phoneKeys.numbers(data.orgId) })
      }
    },
  })

  const updateLabel = (vars: { orgId: string; phoneNumberId: string; label: string }) =>
    mutation.mutateAsync({
      url: `/phone/numbers/${vars.phoneNumberId}/label`,
      data: { orgId: vars.orgId, label: vars.label },
    })

  return { ...mutation, updateLabel }
}

// ─── SMS conversations

export function useSmsConversations(
  orgId: string | undefined,
  phoneNumberId?: string,
  status?: string,
) {
  const params = new URLSearchParams({ orgId: orgId || "" })
  if (phoneNumberId) params.set("phoneNumberId", phoneNumberId)
  if (status) params.set("status", status)

  return useApiQuery<{ success: boolean; conversations: SmsConversation[] }>(
    phoneKeys.smsConversations(orgId || "", phoneNumberId, status),
    `/phone/sms/conversations?${params.toString()}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 30,
      refetchInterval: 1000 * 5, // poll every 5 seconds
      refetchIntervalInBackground: true,
    },
  )
}

export function useSmsMessages(
  conversationId: string | undefined,
  orgId: string | undefined,
) {
  return useApiQuery<{ success: boolean; messages: SmsMessage[] }>(
    phoneKeys.smsMessages(orgId || "", conversationId || ""),
    `/phone/sms/conversations/${conversationId}/messages?orgId=${encodeURIComponent(orgId || "")}&limit=50&skip=0`,
    {
      enabled: !!conversationId && !!orgId,
      staleTime: 1000 * 10,
      refetchInterval: 1000 * 5,
      refetchIntervalInBackground: true,
    },
  )
}

export function useSendSms() {
  const queryClient = useQueryClient()
 
  return useApiMutation<any, SendSmsPayload>("POST", "/phone/sms/send", {
    onSuccess: (_, variables) => {
      // Invalidate the messages for THIS conversation — uses conversationId
      if (variables.conversationId) {
        queryClient.invalidateQueries({
          queryKey: phoneKeys.smsMessages(variables.orgId, variables.conversationId),
        })
      }
      // Also bump the conversation list so last message preview updates
      queryClient.invalidateQueries({
        queryKey: phoneKeys.smsConversations(variables.orgId),
      })
    },
  })
}

export function useSendBulkSms() {
  return useApiMutation<BulkSmsResponse, BulkSmsPayload>("POST", "/phone/sms/bulk")
}

export function useClearSmsUnread() {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<{ success: boolean }>("POST", {
    onSuccess: (_, variables) => {
      const data = (variables?.data ?? {}) as { orgId?: string }
      if (data.orgId) {
        queryClient.invalidateQueries({ queryKey: phoneKeys.smsConversations(data.orgId) })
      }
    },
  })

  const clearUnread = (vars: { orgId: string; conversationId: string }) =>
    mutation.mutateAsync({
      url: `/phone/sms/conversations/${vars.conversationId}/clear-unread`,
      data: { orgId: vars.orgId },
    })

  return { ...mutation, clearUnread }
}

export function useUpdateSmsContactName() {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<{ success: boolean }>("POST", {
    onSuccess: (_, variables) => {
      const data = (variables?.data ?? {}) as { orgId?: string }
      if (data.orgId) {
        queryClient.invalidateQueries({ queryKey: phoneKeys.smsConversations(data.orgId) })
      }
    },
  })

  const updateContactName = (vars: {
    orgId: string
    conversationId: string
    contactName: string
  }) =>
    mutation.mutateAsync({
      url: `/phone/sms/conversations/${vars.conversationId}/name`,
      data: { orgId: vars.orgId, contactName: vars.contactName },
    })

  return { ...mutation, updateContactName }
}

// ─── Voice / calls ────────────────────────────────────────────────────────────

export function useVoiceToken(orgId: string | undefined, phoneNumberId: string | undefined) {
  return useApiQuery<VoiceTokenResponse>(
    phoneKeys.voiceToken(orgId || "", phoneNumberId || ""),
    `/phone/voice/token?orgId=${encodeURIComponent(orgId || "")}&phoneNumberId=${encodeURIComponent(phoneNumberId || "")}`,
    {
      enabled: !!orgId && !!phoneNumberId,
      staleTime: 1000 * 50 * 60, // 50 min — token is valid for 1 hour
    },
  )
}

export function useCallHistory(
  orgId: string | undefined,
  phoneNumberId?: string,
  direction?: "inbound" | "outbound",
) {
  const params = new URLSearchParams({ orgId: orgId || "" })
  if (phoneNumberId) params.set("phoneNumberId", phoneNumberId)
  if (direction) params.set("direction", direction)

  return useApiQuery<{ success: boolean; calls: Call[] }>(
    phoneKeys.calls(orgId || "", phoneNumberId, direction),
    `/phone/voice/calls?${params.toString()}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 30,
      refetchInterval: 1000 * 15,
    },
  )
}

export function useUpdateCallNotes() {
  const queryClient = useQueryClient()

  const mutation = useCustomUrlApiMutation<{ success: boolean }>("PATCH", {
    onSuccess: (_, variables) => {
      const data = (variables?.data ?? {}) as { orgId?: string }
      if (data.orgId) {
        queryClient.invalidateQueries({ queryKey: phoneKeys.calls(data.orgId) })
      }
    },
  })

  const updateNotes = (vars: { orgId: string; callId: string; notes: string }) =>
    mutation.mutateAsync({
      url: `/phone/voice/calls/${vars.callId}/notes`,
      data: { orgId: vars.orgId, notes: vars.notes },
    })

  return { ...mutation, updateNotes }
}

// ─── Credit balance ───────────────────────────────────────────────────────────

export function usePhoneCredits(orgId: string | undefined) {
  return useApiQuery<CreditBalanceResponse>(
    phoneKeys.credits(orgId || ""),
    `/phone/credits?orgId=${encodeURIComponent(orgId || "")}`,
    {
      enabled: !!orgId,
      staleTime: 1000 * 30,
      refetchInterval: 1000 * 60,
    },
  )
}

export function useInitiateTopUp() {
  return useApiMutation<InitiateTopUpResult, InitiateTopUpPayload>(
    "POST",
    "/phone/credits/topup/initiate",
  )
}

export function useConfirmTopUp() {
  const queryClient = useQueryClient()
  return useApiMutation<{ success: boolean }, { reference: string; gateway: 'paystack' | 'stripe' }>(
    "POST",
    "/phone/credits/topup/confirm",
    {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["phone-credits"] })
      },
    },
  )
}