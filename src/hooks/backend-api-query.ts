import { HTTP_URI, TOKEN_NAME } from "@/utils/constants"
import { useMutation, useQuery, type UseMutationOptions, type UseQueryOptions } from "@tanstack/react-query"
import Cookies from "js-cookie"

const BASE_URL = HTTP_URI

// Covers every existing channel-scoped path (whatsapp/telegram/twitter/meta/<channel>)
// plus each action verb any of them use, so a newly added channel or verb doesn't
// silently fall through un-matched — extend the alternations here, not with a new pattern.
const CHANNEL_SCOPED_PATH_PATTERN =
	/^\/(?:whatsapp|telegram|twitter|meta\/[^/?#]+)\/(?:conversations|templates|status|ready|disconnect|configure-address|broadcast|connect|sync)\/([^/?#]+)/

if (process.env.NODE_ENV !== "production") {
	const mustMatch = [
		"/whatsapp/conversations/org1",
		"/whatsapp/templates/org1",
		"/whatsapp/status/org1",
		"/whatsapp/ready/org1",
		"/whatsapp/disconnect/org1",
		"/whatsapp/configure-address/org1",
		"/whatsapp/broadcast/org1",
		"/telegram/connect/org1",
		"/telegram/status/org1",
		"/telegram/disconnect/org1",
		"/telegram/conversations/org1",
		"/meta/facebook/conversations/org1",
		"/meta/instagram/status/org1",
		"/twitter/conversations/org1",
		"/twitter/status/org1",
		"/twitter/sync/org1",
	]
	for (const path of mustMatch) {
		if (path.match(CHANNEL_SCOPED_PATH_PATTERN)?.[1] !== "org1") {
			console.error(`[backend-api-query] CHANNEL_SCOPED_PATH_PATTERN failed to match expected path: ${path}`)
		}
	}
}

function getActingAsHeader(url: string): Record<string, string> {
	const [pathPart, queryPart = ""] = url.split("?")
	const query = new URLSearchParams(queryPart)
	const orgIdFromQuery = query.get("orgId")?.trim()

	if (orgIdFromQuery) {
		return { "x-acting-as": `org:${orgIdFromQuery}` }
	}

	const match = pathPart.match(CHANNEL_SCOPED_PATH_PATTERN)
	const orgId = match?.[1]?.trim()
	if (orgId) {
		return { "x-acting-as": `org:${orgId}` }
	}

	return {}
}

export async function request<T = any>(url: string, options: RequestInit = {}): Promise<T> {
	const token = Cookies.get(TOKEN_NAME)
	const authHeaders = token ? { Authorization: `Bearer ${token}` } : {}
	const actingAsHeader = getActingAsHeader(url)
	const res = await fetch(`${BASE_URL}${url}`, {
		...options,
		headers: {
			...authHeaders,
			...actingAsHeader,
			...(options.headers || {}),
		},
		credentials: "include",
	})

	const data = await res.json()
	if (!res.ok) throw new Error(data.message || "Request failed")
	return data
}

export function useApiQuery<T>(key: string[], url: string, options?: Omit<UseQueryOptions<T, Error, T, string[]>, "queryKey" | "queryFn">) {
	return useQuery<T, Error, T, string[]>({
		queryKey: key,
		queryFn: () => request<T>(url),
		...options,
	})
}

export function useApiMutation<T, TVariables = unknown>(
	method: "POST" | "PUT" | "PATCH" | "DELETE",
	url: string,
	options?: Omit<UseMutationOptions<T, Error, TVariables>, "mutationFn">,
) {
	return useMutation<T, Error, TVariables>({
		mutationFn: (data) => {
			const isFormData = data instanceof FormData

			return request<T>(url, {
				method,
				body: isFormData ? (data as FormData) : JSON.stringify(data),
				headers: isFormData ? {} : { "Content-Type": "application/json" },
			})
		},
		...options,
	})
}

interface CustomMutationPayload {
	url: string
	data: unknown
	method?: "POST" | "PUT" | "PATCH" | "DELETE"
}

export function useCustomUrlApiMutation<T>(
	defaultMethod: "POST" | "PUT" | "PATCH" | "DELETE" = "POST",
	options?: Omit<UseMutationOptions<T, Error, CustomMutationPayload>, "mutationFn">,
) {
	return useMutation<T, Error, CustomMutationPayload>({
		mutationFn: (payload) => {
			const isFormData = payload.data instanceof FormData
			const httpMethod = payload.method || defaultMethod

			return request<T>(payload.url, {
				method: httpMethod,
				body: isFormData ? (payload.data as FormData) : JSON.stringify(payload.data),
				headers: isFormData ? {} : { "Content-Type": "application/json" },
			})
		},
		...options,
	})
}
