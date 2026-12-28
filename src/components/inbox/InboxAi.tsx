/* eslint-disable react/react-in-jsx-scope */
/**
 * The People Power AI control for every inbox outside /messages (organisation workspace: People Power chat,
 * WhatsApp, SMS, email, Telegram, Messenger, Instagram, X, the unified "All" inbox; a member's service-request
 * thread). Same pieces as Messages, composed once so no inbox forks them:
 *
 *   const ai = useInboxAi({ orgId, accountId, channel: "whatsapp", conversationKey, items })
 *   <InboxAiButton ai={ai} />                       // in the open conversation's header (one ✨ AI button)
 *   <InboxSuggestions ai={ai} onPick={setText} />   // directly above the composer
 *   <AiReplyTag msg={m} />                          // on messages the organisation's AI sent (metadata.fromAI)
 *
 * The panel shows AI auto-reply for THIS inbox's channel (owner/team only; writes aiAssistant.channels.<channel>
 * through PUT /organization/ai-config), Taking requests where asked for (People Power chat only), and Suggested
 * replies (everyone; saved per account in this browser, shared by every inbox of that account).
 */
import { useMemo } from "react"
import { gql, useQuery } from "@apollo/client"
import { useRecoilValue } from "recoil"
import { apollo } from "apollo"
import { UserAtom } from "atoms/UserAtom"
import styles from "./Inbox.module.scss"
import AiControl, { Spark, useAutoReply, useSuggestPref, useTakingRequests } from "./AiControl"
import SuggestedReplies, { useSuggestedReplies } from "./SuggestedReplies"
import { AiChannel, isAiReply } from "./aiSettings"
import { ChatItem, suggestPlan } from "./inboxUtils"

// Own small query (name + category for the AI's voice); Apollo serves it from cache after the first load.
const INBOX_AI_ORG = gql`
	query inboxAiOrg($ID: ID!) {
		getOrganzation(id: $ID) {
			_id
			name
			category
		}
	}
`

export type InboxAiOptions = {
	/** Organisation whose inbox this is (null = a member's own inbox). */
	orgId: string | null
	/** Suggestions in the organisation's voice (default when orgId is set) or the member's own. */
	asOrg?: boolean
	/** Account the Suggested replies switch is saved for: the organisation's id, or the member's. */
	accountId: string
	channel: AiChannel
	/** Show "Taking requests" (the organisation's People Power chat inbox, where Find NGO/Lawyer requests land). */
	takingRequests?: boolean
	/** No auto-reply switch on this surface (e.g. a member's own thread with the People Power team). */
	noAutoReply?: boolean
	orgName?: string
	orgCategory?: string
	/** Id of the open conversation (null = none open: no suggestions). */
	conversationKey: string | null
	/** The open conversation's messages, oldest first (see toChatItems). */
	items: ChatItem[]
	/** Place for the AI (country/city); default: the signed-in member's profile. */
	profile?: { country?: string; city?: string }
}

export function useInboxAi(o: InboxAiOptions) {
	const me: any = useRecoilValue(UserAtom)
	const asOrg = o.asOrg ?? !!o.orgId
	const needOrg = !!o.orgId && (!o.orgName || (asOrg && !o.orgCategory))
	const { data } = useQuery(INBOX_AI_ORG, { client: apollo, variables: { ID: o.orgId }, skip: !needOrg, fetchPolicy: "cache-first", errorPolicy: "ignore" })
	const org = data?.getOrganzation
	const orgName = String(o.orgName || org?.name || "").trim()
	const rawCategory: any = o.orgCategory || org?.category
	const orgCategory = Array.isArray(rawCategory) ? rawCategory.filter(Boolean).join(", ") : String(rawCategory || "")

	const auto = useAutoReply(o.noAutoReply ? null : o.orgId, o.channel)
	const requests = useTakingRequests(o.takingRequests && !o.noAutoReply ? o.orgId : null)
	const pref = useSuggestPref(asOrg, o.accountId)
	const plan = useMemo(
		() => suggestPlan(o.items || [], o.conversationKey ? `${o.channel}:${o.accountId}:${o.conversationKey}` : null),
		[o.items, o.conversationKey, o.channel, o.accountId],
	)
	const suggest = useSuggestedReplies({
		cacheKey: pref.on ? plan.key : null,
		lines: plan.lines,
		account: asOrg ? { type: "organisation", name: orgName, category: orgCategory } : { type: "member" },
		profile: o.profile || { country: me?.country, city: me?.city },
		channel: o.channel,
	})
	return { channel: o.channel, orgName, isOrg: !!o.orgId && !o.noAutoReply, takingRequests: !!o.takingRequests, auto, requests, pref, suggest }
}

export type InboxAi = ReturnType<typeof useInboxAi>

/** The one ✨ AI button (and its panel) for the open conversation's header. */
export function InboxAiButton({ ai }: { ai: InboxAi }): JSX.Element {
	return (
		<AiControl
			orgName={ai.orgName}
			isOrg={ai.isOrg}
			auto={ai.auto.state}
			onAuto={ai.auto.toggle}
			suggestOn={ai.pref.on}
			onSuggest={ai.pref.set}
			requests={ai.requests.state}
			onRequests={ai.takingRequests ? ai.requests.toggle : undefined}
			channel={ai.channel}
			floating
		/>
	)
}

/** Suggested-reply chips; tapping one only puts its text into the box. Renders nothing when there are none. */
export function InboxSuggestions({ ai, onPick, className }: { ai: InboxAi; onPick: (text: string) => void; className?: string }): JSX.Element | null {
	if (!ai.suggest.visible) return null
	return (
		<div className={`${styles.suggestScope} ${className || ""}`}>
			<SuggestedReplies state={ai.suggest} onPick={onPick} />
		</div>
	)
}

/** "AI reply" label on a message the organisation's AI sent automatically. */
export function AiReplyTag({ msg }: { msg: any }): JSX.Element | null {
	if (!isAiReply(msg)) return null
	return (
		<span className={styles.aiLabel} title="Sent automatically by the organisation's AI">
			<Spark size={12} /> AI reply
		</span>
	)
}
