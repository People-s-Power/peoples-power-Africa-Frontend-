import axios from "axios"
import cookie from "js-cookie"
import { print } from "graphql"
import { SERVER_URL, TOKEN_NAME } from "utils/constants"
import { CREATE_ENDORSEMENT, HAS_SIGNED_PETITION, PETITION_SIGNATURES } from "apollo/queries/petitionQuery"

/**
 * Signing a petition (= endorsing it) from the browser.
 *
 * The old "Endorse" button posted a comment and a `like`, never an endorsement, so nothing was ever
 * counted as a signature (and `like` always failed: it has no login guard, so the backend never knew
 * who was acting). This calls `createEndorsement`, which saves the signature on the petition.
 */

export type Signature = {
	id: string
	authorId: string
	authorName?: string
	authorImage?: string
	actorType?: string
	body?: string
	createdAt?: string
}

/** Read the token at call time: the shared Apollo client keeps the header from page load. */
const authHeaders = (): Record<string, string> => {
	const token = cookie.get(TOKEN_NAME)
	return token ? { Authorization: `Bearer ${token}` } : {}
}

const gql = async (query: any, variables: Record<string, any>, auth = true) => {
	const { data } = await axios.post(
		SERVER_URL + "/graphql",
		{ query: print(query), variables },
		{ headers: { "Content-Type": "application/json", ...(auth ? authHeaders() : {}) } }
	)
	if (data?.errors?.length) {
		const err: any = new Error(data.errors[0]?.message || "Something went wrong")
		err.graphQLErrors = data.errors
		throw err
	}
	return data?.data
}

/** Plain-language message for a failed signature. */
export const signErrorMessage = (e: any): string => {
	const raw = String(
		e?.graphQLErrors?.[0]?.extensions?.response?.message ||
			e?.graphQLErrors?.[0]?.message ||
			e?.response?.data?.errors?.[0]?.message ||
			e?.message ||
			""
	)
	if (/already signed/i.test(raw)) return "You have already signed this petition."
	if (/unauthori[sz]ed|log ?in/i.test(raw)) return "Please log in again to sign."
	if (/started this petition/i.test(raw)) return "You started this petition, so you can't sign it with the same account."
	if (/not collecting/i.test(raw)) return "This petition is not collecting signatures right now."
	if (/act as|acting profile|organi[sz]ation/i.test(raw)) return "You can't sign for that organisation. Switch to your own account and try again."
	if (/network/i.test(raw)) return "No connection. Check your internet and try again."
	return "We couldn't save your signature. Please try again."
}

export const signPetition = async ({
	petitionId,
	body,
	orgId,
}: {
	petitionId: string
	body?: string
	orgId?: string
}): Promise<{ signature: Signature; count: number | null }> => {
	const data = await gql(CREATE_ENDORSEMENT, {
		input: { petition: petitionId, body: (body || "").trim(), ...(orgId ? { orgId } : {}) },
	})
	const e = data?.createEndorsement
	const count = e?.petition?.endorsementCount
	return { signature: e, count: typeof count === "number" ? count : null }
}

/** Count and signers of a petition. Null when the backend can't say yet (not deployed / offline). */
export const fetchSignatures = async (slug: string): Promise<{ count: number; signatures: Signature[] } | null> => {
	try {
		const data = await gql(PETITION_SIGNATURES, { slug }, false)
		const p = data?.getPetition
		if (!p) return null
		const signatures: Signature[] = Array.isArray(p.endorsements) ? p.endorsements : []
		return { count: typeof p.endorsementCount === "number" ? p.endorsementCount : signatures.length, signatures }
	} catch (_e) {
		return null
	}
}

export const fetchHasSigned = async (petitionId: string, orgId?: string): Promise<boolean | null> => {
	try {
		const data = await gql(HAS_SIGNED_PETITION, { petitionId, ...(orgId ? { orgId } : {}) })
		return typeof data?.hasSignedPetition === "boolean" ? data.hasSignedPetition : null
	} catch (_e) {
		return null
	}
}

/**
 * Logged-out visitors press "Sign" before they have an account. Remember the petition and their
 * reason, send them to sign-up / log-in with ?next= back to the petition, and finish the signature
 * when they return.
 */
const PENDING_KEY = "pp_pending_signature"
const PENDING_TTL_MS = 6 * 60 * 60 * 1000

export const rememberPendingSignature = (slug: string, body: string): void => {
	try {
		window.localStorage.setItem(PENDING_KEY, JSON.stringify({ slug, body: (body || "").slice(0, 2000), at: Date.now() }))
	} catch (_e) {
		/* storage disabled: they will just press Sign again after logging in */
	}
}

export const takePendingSignature = (slug: string): { body: string } | null => {
	try {
		const v = JSON.parse(window.localStorage.getItem(PENDING_KEY) || "null")
		if (!v || v.slug !== slug) return null
		window.localStorage.removeItem(PENDING_KEY)
		if (Date.now() - Number(v.at || 0) > PENDING_TTL_MS) return null
		return { body: String(v.body || "") }
	} catch (_e) {
		return null
	}
}

/** Where to come back to after logging in: the petition, flagged to finish signing. */
export const returnPathFor = (slug: string): string => `/campaigns/${encodeURIComponent(slug)}?sign=1`
