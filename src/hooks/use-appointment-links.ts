import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import axios from "axios"
import { SERVER_URL } from "utils/constants"

export interface AppointmentLink {
  _id: string
  orgId: string
  title: string
  description: string
  slug: string
  isActive: boolean
  duration: number
  slotsPerTime: number
  mode: Array<{ name: string; checked: boolean }>
  onlineSettings: {
    enabled?: boolean
    linkType?: string
    meetingLink?: string
    meetingProvider?: string
    allowedProviders?: string[]
    allowAttendeeToHost?: boolean
    meetingDuration?: number
    meetingBuffer?: number
    noticePeriod?: number
  }
  paymentSettings: {
    requirePayment?: boolean
    paymentAmount?: number
    paymentCurrency?: string
    paymentDescription?: string
  }
  crmSettings?: {
    createLead?: boolean
    pipelineId?: string | null
    stageId?: string | null
    contactTypeId?: string | null
  }
  location: string
  room: string
  days: Array<{
    day: string
    checked: boolean
    startTime?: string
    endTime?: string
  }>
  createdAt?: string
  updatedAt?: string
}

const actingAsHeaders = (orgId: string) => ({
  "x-acting-as": `org:${orgId}`,
})

export function useAppointmentLinks(orgId?: string) {
  return useQuery<AppointmentLink[]>({
    queryKey: ["appointment-links", orgId],
    queryFn: async () => {
      const { data } = await axios.get(
        `${SERVER_URL}/api/v5/appointments/links/org/${orgId}`,
        { headers: actingAsHeaders(orgId!) },
      )
      return Array.isArray(data) ? data : []
    },
    enabled: !!orgId,
  })
}

export function useSaveAppointmentLink(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (link: Partial<AppointmentLink>) => {
      if (!orgId) throw new Error("Missing orgId")
      const { data } = await axios.post(
        `${SERVER_URL}/api/v5/appointments/links`,
        { ...link, orgId },
        { headers: { ...actingAsHeaders(orgId) } },
      )
      return data
    },
    onSuccess: () => {
      if (!orgId) return
      queryClient.invalidateQueries({ queryKey: ["appointment-links", orgId] })
    },
  })
}

export function useDeleteAppointmentLink(orgId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (linkId: string) => {
      if (!orgId) throw new Error("Missing orgId")
      await axios.delete(
        `${SERVER_URL}/api/v5/appointments/links/${linkId}/org/${orgId}`,
        { headers: actingAsHeaders(orgId) },
      )
    },
    onSuccess: () => {
      if (!orgId) return
      queryClient.invalidateQueries({ queryKey: ["appointment-links", orgId] })
    },
  })
}
