import { useQuery } from "@tanstack/react-query"
import axios from "axios"
import { print } from "graphql"
import cookie from "js-cookie"
import { SERVER_URL, TOKEN_NAME } from "utils/constants"
import { WALLET_AVAILABILITY } from "@/workspace/apollo/queries/wallet"

export interface SupportedWalletCountry {
  code: string
  name: string
  currency: string
}

export interface WalletAvailability {
  available: boolean
  country?: string | null
  countryName?: string | null
  currency?: string | null
  payoutProvider?: string | null
  reason: string
  message: string
  enforced: boolean
  supportedCountries: SupportedWalletCountry[]
}

const FALLBACK_MESSAGE =
  "We could not confirm your payout region. Please refresh or contact support."

export const summarizeSupportedCountries = (
  countries: Array<{ name: string }>,
  max = 8,
): string => {
  const names = countries.map((c) => c.name).filter(Boolean)
  if (names.length === 0) return ""
  if (names.length <= max) return names.join(", ")
  const shown = names.slice(0, max).join(", ")
  return `${shown}, and ${names.length - max} more`
}

/**
 * Resolve whether the current account may use the wallet, and on what terms.
 *
 * Every wallet surface (nav entry, balance actions, funding, withdrawal, bank
 * details) gates on the returned `availability`. Server-side is the source of
 * truth; this hook mirrors that decision for the UI so we never render a
 * money-moving control the backend would reject.
 *
 * @param ownerId  wallet owner — omit for the signed-in user, pass an org id for an org wallet
 * @param country  optional ISO country to preview availability for a specific region
 * @param enabled  extra gate on top of "is the user signed in"
 */
export const useWalletAvailability = ({
  ownerId,
  country,
  enabled = true,
}: {
  ownerId?: string
  country?: string
  enabled?: boolean
} = {}) => {
  const hasToken = Boolean(cookie.get(TOKEN_NAME))

  const query = useQuery<WalletAvailability>({
    queryKey: ["wallet-availability", ownerId || "self", country || ""],
    enabled: enabled && hasToken,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data } = await axios.post(SERVER_URL + "/graphql", {
        query: print(WALLET_AVAILABILITY),
        variables: {
          ownerId: ownerId || undefined,
          country: country || undefined,
        },
      })
      if (data?.errors?.length) {
        throw new Error(data.errors[0]?.message || FALLBACK_MESSAGE)
      }
      const availability = data?.data?.walletAvailability as WalletAvailability | undefined
      if (!availability) {
        throw new Error(FALLBACK_MESSAGE)
      }
      return availability
    },
  })

  const availability = query.data

  // Until we have a definitive answer we treat the wallet as unavailable for
  // money-moving actions, but we do not want a transient error to hide funds a
  // user already has. `blocked` is the conservative gate for actions; `resolved`
  // tells the UI whether the answer is trustworthy yet.
  const resolved = query.isSuccess
  const blocked = resolved ? !availability?.available : false

  return {
    availability,
    supportedCountries: availability?.supportedCountries || [],
    currency: availability?.currency || "USD",
    payoutProvider: availability?.payoutProvider || undefined,
    isAvailable: Boolean(availability?.available),
    isBlocked: blocked,
    isEnforced: availability?.enforced ?? true,
    reason: availability?.reason,
    message: availability?.message,
    resolved,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error as Error | undefined,
    refetch: query.refetch,
  }
}
