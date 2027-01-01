import { useCompatQuery } from "@/apollo/use-compat-query"
import React, { useEffect, useMemo, useRef, useState } from "react"
import ReactTimeAgo from "react-time-ago"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { useRouter } from "next/router"
import { useQuery } from "@apollo/client"
import Link from "next/link"
import { Dropdown, Loader } from "rsuite"
import axios from "axios"
import dayjs from "dayjs"
import Cookies from "js-cookie"
import { Check, CheckCheck, ChevronDown, Paperclip, Phone, Search, SendHorizontal, Sparkles, Video, X } from "lucide-react"
import { apollo } from "apollo"
import { GET_ORGANIZATION, GET_ORGANIZATIONS } from "@/workspace/apollo/queries/orgQuery"
import CreateVictories from "@/workspace/components/modals/CreateVictories"
import Online from "@/workspace/components/Online"
import { IUser, OrgEmailAccount } from "types/Applicant.types"
import { socket } from "@/lib/app-socket"
import AppointmentModal from "./modals/AppointmentModal"
import { CallInitiator } from "./calls/callInitiator"
import { MessagingTabs } from "./messagingTab"
import { checkAccess } from "@/utils/checkAccess"
import { InboxAiButton, InboxSuggestions, AiReplyTag, useInboxAi } from "@/components/inbox/InboxAi"
import { toChatItems } from "@/components/inbox/inboxUtils"
import { StandaloneOmnichannelInbox } from "./omnichannel/StandaloneOmnichannelInbox"
import { ComposerInputWithTemplates } from "./omnichannel/ComposerInputWithTemplates"
import { ComposerActionToolbar } from "./omnichannel/ComposerActionToolbar"
import WhatsAppInitComponent from "./whatsappComponent"
import PhoneMessageComponent from "./phone/phone-messaging-component"
import WhatsappMessageComponent from "./whatsapp/whastapp-messaging-compont"
import TelegramMessageComponent from "./telegram/telegram-messaging-component"
import MessengerMessageComponent from "./messenger/messenger-messaging-component"
import TwitterDmMessageComponent from "./twitter-dm/twitter-dm-messaging-component"
import { EmailClient } from "./emailComponent"
import { useActiveProfile } from "@/hooks/use-active-profile"
import { operatesOrg } from "@/hooks/useActiveAccount"
import { HTTP_URI, TOKEN_NAME } from "@/utils/constants"
import { useWhatsAppConversations, useWhatsAppStatus } from "@/hooks/use-whatsapp"
import { useTelegramConversations, useTelegramStatus } from "@/hooks/use-telegram"
import { useMessengerConversations } from "@/hooks/use-messenger"
import { useTwitterDmConversations } from "@/hooks/use-twitter-dm"
import { useSmsConversations } from "@/hooks/use-phone"
import { useMessagingUnreadCount, useMarkNativeDmRead } from "@/hooks/use-messaging-unread"
import { FOLLOWERS, FOLLOWING } from "@/workspace/apollo/queries/generalQuery"
import { print } from "graphql"
import { SERVER_URL } from "utils/constants"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { ConvertOpportunityModal } from "@/components/crm/ConvertOpportunityModal"
import { useOrgEmailAccounts } from "@/hooks/use-email"
import { useSocialEntitlements } from "@/hooks/useSocialEntitlements"
import { LockedChannelPanel } from "@/components/social-billing/LockBadge"
import { MESSAGING_CHANNEL_TO_ID } from "@/lib/social-billing"

function EmailClientWrapper({ orgId, showTabs = false }: { orgId?: string; showTabs?: boolean }) {
	const { data: accountsData, isLoading: accountsLoading, refetch: refetchAccounts } = useOrgEmailAccounts(orgId ?? null)

	const emailAccounts: OrgEmailAccount[] = accountsData?.emailAccounts ?? []

	const handleConnectEmail = async () => {
		try {
			if (!orgId) return
			const token = Cookies.get(TOKEN_NAME)
			const response = await fetch(`${HTTP_URI}/email/auth`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					...(token ? { Authorization: `Bearer ${token}` } : {}),
				},
				body: JSON.stringify({ orgId }),
			})
			const data = await response.json()
			if (data.authUrl) {
				window.location.href = data.authUrl
			}
		} catch (error) {
			console.error("Failed to initiate email connection:", error)
		}
	}

	return (
		<EmailClient
			emailAccounts={emailAccounts}
			accountsLoading={accountsLoading}
			onConnectEmail={handleConnectEmail}
			onAccountsRefetch={refetchAccounts}
			orgId={orgId}
			showTabs={showTabs}
		/>
	)
}

type MessagingChannel = "messages" | "whatsapp" | "emails" | "sms" | "all" | "telegram" | "facebook" | "instagram" | "twitter"

const MESSAGING_CHANNELS: MessagingChannel[] = ["messages", "whatsapp", "emails", "sms", "all", "telegram", "facebook", "instagram", "twitter"]

/** Narrow a `?channel=` query value to a real channel, ignoring anything unrecognised. */
const toMessagingChannel = (value: unknown): MessagingChannel | null => {
	const candidate = Array.isArray(value) ? value[0] : value
	return MESSAGING_CHANNELS.includes(candidate as MessagingChannel) ? (candidate as MessagingChannel) : null
}

const MessagesComponent = ({
	adminUserAccess,
	personalOnlyNative = false,
	accessResolved = true,
}: {
	adminUserAccess?: any
	/** Personal inbox only: no organization channels, no permission gating. */
	personalOnlyNative?: boolean
	/**
	 * Whether `adminUserAccess` is the real answer yet. Pass `false` while the operator
	 * lookup is in flight so the inbox waits instead of rendering a permission verdict it
	 * cannot support — an in-flight `null` reads as *full access* to `checkAccess`, and an
	 * in-flight `[]` reads as *no access*. Defaults to `true` for callers that resolve
	 * permissions before mounting.
	 */
	accessResolved?: boolean
}): JSX.Element => {
	const user = useRecoilValue(UserAtom)
	const { query } = useRouter()
	const router = useRouter()
	const { activeProfile, setActiveProfileEntity, resolveEntityFromState } = useActiveProfile()

	const [message, setMessage] = useState<any>("")
	const [messages, setMessages] = useState<any[]>([])
	const [active, setActive] = useState<any>(user)
	const [show, setShow] = useState<any>(null)
	const [rating, setRating] = useState<any>(0)
	const [star, setStar] = useState<any>(false)
	const [orgs, setOrgs] = useState<any>(null)
	const [queriedOrg, setQueriedOrg] = useState<any>(null)
	const [orgId, setOrgId] = useState("")
	const [filesPreview, setFilePreview] = useState<any>([])
	const [loading, setLoading] = useState(false)
	const [victory, setVictory] = useState<any>(false)
	const [sigUser, setUser] = useState<IUser>()
	const [typing, setTypingData] = useState("")
	const [aiTyping, setAiTyping] = useState<boolean>(false)
	const [open, setOpen] = useState(false)
	const [to, setTo] = useState<any>(null)
	const { markDmRead } = useMarkNativeDmRead()

	// ── Organization context and channel permissions ───────────────────────────────────
	// Derived up here because the channel selection below has to know what is readable.
	const queryPageParam = useMemo(() => {
		if (typeof query.page === "string" && query.page) return query.page
		if (Array.isArray(query.page) && query.page[0]) return query.page[0]
		return null
	}, [query.page])
	const queryPageOrg = useMemo(() => {
		if (queryPageParam && queriedOrg?._id === queryPageParam) return queriedOrg
		if (!queryPageParam || !Array.isArray(orgs)) return null
		return orgs.find((org: any) => org?._id === queryPageParam) || null
	}, [orgs, queriedOrg, queryPageParam])
	const resolvedOrgContextId = useMemo(() => {
		if (queryPageParam) return queryPageParam
		if (queryPageOrg?._id) return queryPageOrg._id
		if (activeProfile?.type === "org" && activeProfile?.id) return activeProfile.id
		return null
	}, [queryPageParam, queryPageOrg, activeProfile?.type, activeProfile?.id])
	/**
	 * The organization the signed-in user owns in the current context, if any.
	 *
	 * Ownership used to additionally require the *absence* of `?page=`, so an owner
	 * following a `?page=<orgId>` deep link — the link format the backend itself generates
	 * — was gated as if they were staff. That is one of the ways the inbox "sometimes"
	 * appeared and sometimes did not, owners included. When the URL names an organization,
	 * only that organization may match.
	 */
	const ownedOrgId = useMemo(() => {
		const userId = String(user?.id || "")
		if (!userId) return null
		const candidates = queryPageParam ? [queryPageOrg, queriedOrg] : [active, queriedOrg]
		for (const candidate of candidates) {
			const candidateId = String(candidate?._id || "")
			if (!candidateId) continue
			if (queryPageParam && candidateId !== queryPageParam) continue
			if (String(candidate?.author || "") === userId) return candidateId
		}
		return null
	}, [active, queriedOrg, queryPageOrg, queryPageParam, user?.id])
	const isOrgOwnerContext = Boolean(ownedOrgId)
	// Ownership is decided locally, so owners never wait on the operator lookup. For
	// everyone else an unresolved lookup grants nothing — and denies nothing either:
	// `isAwaitingAccess` below renders a loading state rather than a refusal.
	const grantsChannel = (permission: string) => accessResolved && checkAccess(adminUserAccess, permission)
	const canViewNativeMessages = Boolean(personalOnlyNative || !resolvedOrgContextId || isOrgOwnerContext || grantsChannel("View Messages"))
	const canViewWhatsApp = Boolean(isOrgOwnerContext || grantsChannel("View WhatsApp"))
	const canViewEmail = Boolean(isOrgOwnerContext || grantsChannel("View Email"))
	const canViewSms = Boolean(isOrgOwnerContext || grantsChannel("View Phone"))
	const canViewTelegram = Boolean(isOrgOwnerContext || grantsChannel("View Telegram"))
	const canViewFacebook = Boolean(isOrgOwnerContext || grantsChannel("View Facebook Messenger"))
	const canViewInstagram = Boolean(isOrgOwnerContext || grantsChannel("View Instagram DM"))
	const canViewTwitter = Boolean(isOrgOwnerContext || grantsChannel("View Twitter DM"))
	const hasExternalChannelAccess = Boolean(
		canViewWhatsApp || canViewEmail || canViewSms || canViewTelegram || canViewFacebook || canViewInstagram || canViewTwitter,
	)
	const externalChannelsOrgId = resolvedOrgContextId || (hasExternalChannelAccess ? ownedOrgId : null)
	// Per-channel subscription gating. People Power Chat ("messages") and "all" are never gated;
	// nothing is locked unless the server reports enforcement on.
	const socialEntitlements = useSocialEntitlements(externalChannelsOrgId || null)
	const lockedChannels: MessagingChannel[] = personalOnlyNative
		? []
		: MESSAGING_CHANNELS.filter((channel) => channel !== "messages" && channel !== "all" && socialEntitlements.isMessagingLocked(channel))

	/**
	 * Whether a channel can be opened at all. The external channels additionally need a
	 * resolved organization — without one their inboxes have nothing to query.
	 */
	const isChannelReadable = (channel: MessagingChannel) => {
		if (personalOnlyNative) return channel === "messages"
		if (channel === "messages") return canViewNativeMessages
		if (!externalChannelsOrgId) return false
		if (channel === "all") return hasExternalChannelAccess
		if (channel === "whatsapp") return canViewWhatsApp
		if (channel === "emails") return canViewEmail
		if (channel === "sms") return canViewSms
		if (channel === "telegram") return canViewTelegram
		if (channel === "facebook") return canViewFacebook
		if (channel === "instagram") return canViewInstagram
		if (channel === "twitter") return canViewTwitter
		return false
	}
	/**
	 * Channel to land on. This used to be computed once inside a `useState` initializer,
	 * from the permissions of the very first render — before the operator lookup had
	 * returned — so a staffer granted a single channel could land on a tab that is not
	 * rendered for them. It is derived now, so it follows permissions as they resolve.
	 */
	const defaultChannel = useMemo<MessagingChannel>(() => {
		const readable = (["messages", "whatsapp", "emails", "sms"] as const).filter(isChannelReadable)
		// The unified inbox is only a better landing spot than a single channel when there
		// is in fact more than one channel to unify.
		if (readable.length > 1 && isChannelReadable("all")) return "all"
		return readable[0] || "messages"
	}, [canViewNativeMessages, canViewWhatsApp, canViewEmail, canViewSms, hasExternalChannelAccess, externalChannelsOrgId, personalOnlyNative])

	const [selectedChannel, setSelectedChannel] = useState<MessagingChannel | null>(toMessagingChannel(query.channel))
	// A channel the user picked wins until it stops being readable, at which point the
	// default takes over. Deriving this instead of correcting it from effects means the
	// inbox never renders a channel the viewer cannot see, not even for one frame.
	const activeChannel: MessagingChannel = selectedChannel && isChannelReadable(selectedChannel) ? selectedChannel : defaultChannel
	const [isClient, setIsClient] = useState(false)
	const [connections, setConnections] = useState<IUser[]>([])
	const [connectionsLoading, setConnectionsLoading] = useState(false)
	const [isMessagesLoading, setIsMessagesLoading] = useState(false)
	const [isResolvingPageOrg, setIsResolvingPageOrg] = useState(false)
	const [hasLoadedMessages, setHasLoadedMessages] = useState(false)
	const [messageSearch, setMessageSearch] = useState("")
	const [connectionSearch, setConnectionSearch] = useState("")
	const [isNewChatPickerOpen, setIsNewChatPickerOpen] = useState(false)
	const [draftRecipient, setDraftRecipient] = useState<IUser | null>(null)
	const [convertOpen, setConvertOpen] = useState(false)

	const uploadRef = useRef<HTMLInputElement>(null)
	const bottomRef = useRef<HTMLDivElement | null>(null)
	const threadScrollRef = useRef<HTMLDivElement | null>(null)
	const latestDmRequestRef = useRef(0)
	const hasLoadedMessagesRef = useRef(false)
	const previousThreadIdRef = useRef<string | null>(null)
	const previousThreadMessageCountRef = useRef(0)

	const makeTestimony = () => setVictory(!victory)

	const activeThread = show || draftRecipient
	const requestedPageId = typeof query.page === "string" ? query.page : Array.isArray(query.page) ? query.page[0] : null
	const explicitOrgActor = requestedPageId && queriedOrg?._id === requestedPageId && operatesOrg(user, queriedOrg) ? queriedOrg : null
	const activeEntitySource = explicitOrgActor || active
	const activeEntityId = String(activeEntitySource?.id || activeEntitySource?._id || "")
	const activeEntityType = explicitOrgActor ? "org" : activeEntitySource?._id ? "org" : "user"
	const actingContextPayload = activeEntityId
		? {
				actingAsType: activeEntityType,
				actingAsId: activeEntityId,
			}
		: {}
	const getConversationId = (conversation: any) => String(conversation?.id || conversation?._id || "")
	const getLastMessage = (conversation: any) => {
		if (!Array.isArray(conversation?.messages) || conversation.messages.length === 0) return null
		return conversation.messages[conversation.messages.length - 1]
	}
	const getConversationDisplayUser = (conversation: any) => {
		if (!Array.isArray(conversation?.users) || conversation.users.length === 0) return null
		if (conversation.users.length === 1) return conversation.users[0]
		const [firstUser, secondUser] = conversation.users
		return String(firstUser?._id || "") === activeEntityId ? secondUser : firstUser
	}
	const hasUnreadMessages = (conversation: any) => {
		const lastMessage = getLastMessage(conversation)
		const toId = typeof lastMessage?.to === "string" ? lastMessage.to : lastMessage?.to?._id || lastMessage?.to?.id || ""
		return Boolean(conversation?.unread || (lastMessage?.received === false && String(toId) === activeEntityId))
	}
	const getConversationUnreadCount = (conversation: any) => {
		if (!Array.isArray(conversation?.messages)) return 0
		return conversation.messages.reduce((count: number, msg: any) => {
			const toId = typeof msg?.to === "string" ? msg.to : msg?.to?._id || msg?.to?.id || ""
			if (String(toId) === activeEntityId && msg?.received === false) {
				return count + 1
			}
			return count
		}, 0)
	}
	const getConversationDisplayName = (conversation: any) => String(getConversationDisplayUser(conversation)?.name || "").trim() || "Conversation"
	const getConversationDisplayEmail = (conversation: any) => String(getConversationDisplayUser(conversation)?.email || "").trim()
	const getTimestampValue = (value: any) => {
		const timestamp = new Date(value || 0).getTime()
		return Number.isFinite(timestamp) ? timestamp : 0
	}
	const getConversationActivityTimestamp = (conversation: any) => {
		const lastMessage = getLastMessage(conversation)
		return getTimestampValue(lastMessage?.createdAt || conversation?.updatedAt)
	}
	const getConversationActivityDate = (conversation: any) => new Date(getConversationActivityTimestamp(conversation))
	const getMessageKey = (messageItem: any, index: number) =>
		String(messageItem?._id || messageItem?.id || `${messageItem?.createdAt || "message"}-${messageItem?.from || "unknown"}-${index}`)
	const getConversationRevision = (conversation: any) => {
		const lastMessage = getLastMessage(conversation)
		return [
			getConversationId(conversation),
			String(getConversationActivityTimestamp(conversation)),
			String(Boolean(conversation?.unread)),
			String(getConversationUnreadCount(conversation)),
			String(Boolean(conversation?.blocked)),
			String(conversation?.blockedBy || ""),
			String(Array.isArray(conversation?.messages) ? conversation.messages.length : 0),
			String(lastMessage?._id || lastMessage?.id || ""),
			String(lastMessage?.received ?? ""),
			String(lastMessage?.delivered ?? ""),
		].join("|")
	}
	const areConversationCollectionsEqual = (currentItems: any[], nextItems: any[]) =>
		currentItems.length === nextItems.length &&
		currentItems.every((conversation, index) => getConversationRevision(conversation) === getConversationRevision(nextItems[index]))
	const sortConversations = (items: any[]) => [...items].sort((left, right) => getConversationActivityTimestamp(right) - getConversationActivityTimestamp(left))
	const orgIdForCrm =
		activeProfile?.type === "org" ? activeProfile.id : typeof query.page === "string" ? query.page : Array.isArray(query.page) ? query.page[0] : ""

	useEffect(() => {
		setIsClient(true)
	}, [])

	const handleImage = (e: React.ChangeEvent<HTMLInputElement>) => {
		if (filesPreview.length >= 1) return
		const files = e.target.files
		const reader = new FileReader()

		if (files && files.length > 0) {
			reader.readAsDataURL(files[0])
			reader.onloadend = () => {
				if (reader.result) {
					setFilePreview([...filesPreview, reader.result as string])
				}
			}
		}
	}

	useCompatQuery(GET_ORGANIZATIONS, {
		variables: { ID: String(user?.id ?? "") },
		client: apollo,
		skip: !user?.id,
		onCompleted: (data) => {
			setOrgs(data.getUserOrganizations)
		},
		// `orgs === null` means "not loaded yet" and defers both the conversation fetch and
		// ownership detection. A failed lookup has to resolve to an empty list, or the inbox
		// waits forever — one of the ways it silently rendered nothing.
		onError: (err) => {
			console.log(err.message)
			setOrgs([])
		},
	})

	const { refetch } = useCompatQuery(GET_ORGANIZATION, {
		variables: { ID: String(orgId ?? "") },
		client: apollo,
		onCompleted: (data) => {
			setOrgs([...(orgs || []), data.getOrganzation])
		},
		onError: (err) => {
			console.log(err.message)
		},
	})

	const getSingle = () => {
		try {
			axios.get(`/user/single/${user?.id}`).then(function (response) {
				response.data.user.orgOperating.map((operating: any) => {
					setOrgId(operating)
					refetch()
				})
			})
		} catch (error) {
			console.log(error)
		}
	}

	const getDm = ({ background = false }: { background?: boolean } = {}) => {
		if (!socket.connected || !activeEntityId) {
			setIsMessagesLoading(false)
			return
		}

		const requestId = latestDmRequestRef.current + 1
		const requestScope = `${activeEntityType}:${activeEntityId}`
		latestDmRequestRef.current = requestId

		if (!background || !hasLoadedMessagesRef.current) {
			setIsMessagesLoading(true)
		}

		const loadingTimeout = setTimeout(() => {
			if (latestDmRequestRef.current === requestId) {
				setIsMessagesLoading(false)
			}
		}, 10000)

		socket.emit(
			"get_dms",
			{
				userId: user?.id,
				orgId: activeEntityType === "org" ? activeEntityId : undefined,
				noDelegated: false,
				...actingContextPayload,
			},
			(response) => {
				clearTimeout(loadingTimeout)
				const latestScope = `${activeEntityType}:${activeEntityId}`
				if (latestDmRequestRef.current !== requestId || latestScope !== requestScope) {
					return
				}
				if (!Array.isArray(response)) {
					setIsMessagesLoading(false)
					return
				}

				setMessages((current) => {
					const nextMessages = sortConversations(response).map((nextConv: any) => {
						const currentConv = current.find((c: any) => getConversationId(c) === getConversationId(nextConv))
						if (currentConv) {
							const localLastMsg = getLastMessage(currentConv)
							const nextLastMsg = getLastMessage(nextConv)
							const localMsgId = localLastMsg?._id || localLastMsg?.id
							const nextMsgId = nextLastMsg?._id || nextLastMsg?.id
							const isSameLastMessage =
								(localMsgId && localMsgId === nextMsgId) ||
								(!localMsgId && !nextMsgId) ||
								getConversationActivityTimestamp(currentConv) === getConversationActivityTimestamp(nextConv)

							const hasLocalUnread = hasUnreadMessages(currentConv) || getConversationUnreadCount(currentConv) > 0
							const hasNextUnread = hasUnreadMessages(nextConv) || getConversationUnreadCount(nextConv) > 0

							if (isSameLastMessage && !hasLocalUnread && hasNextUnread) {
								return {
									...nextConv,
									unread: false,
									messages: Array.isArray(nextConv.messages)
										? nextConv.messages.map((m: any) => {
												const mToId = typeof m.to === "string" ? m.to : m.to?._id || m.to?.id || ""
												if (String(mToId) === activeEntityId && m.received === false) {
													return { ...m, received: true }
												}
												return m
											})
										: [],
								}
							}
						}
						return nextConv
					})
					return areConversationCollectionsEqual(current, nextMessages) ? current : nextMessages
				})
				hasLoadedMessagesRef.current = true
				setHasLoadedMessages(true)
				setShow((current) => {
					if (!current) return current
					const nextConversation = sortConversations(response).find((item: any) => getConversationId(item) === getConversationId(current))
					if (!nextConversation) return current

					// Also preserve read state for show
					let patchedNext = nextConversation
					const localLastMsg = getLastMessage(current)
					const nextLastMsg = getLastMessage(nextConversation)
					const isSameLastMessage =
						localLastMsg?._id === nextLastMsg?._id || getConversationActivityTimestamp(current) === getConversationActivityTimestamp(nextConversation)
					const hasLocalUnread = hasUnreadMessages(current) || getConversationUnreadCount(current) > 0
					const hasNextUnread = hasUnreadMessages(nextConversation) || getConversationUnreadCount(nextConversation) > 0

					if (isSameLastMessage && !hasLocalUnread && hasNextUnread) {
						patchedNext = {
							...nextConversation,
							unread: false,
							messages: Array.isArray(nextConversation.messages)
								? nextConversation.messages.map((m: any) => {
										if (String(m.to || "") === activeEntityId && m.received === false) {
											return { ...m, received: true }
										}
										return m
									})
								: [],
						}
					}

					return getConversationRevision(current) === getConversationRevision(patchedNext) ? current : patchedNext
				})
				setIsMessagesLoading(false)
			},
		)
	}

	const deleteChat = (id) => {
		if (socket.connected) {
			socket.emit("delete_dm", { dmId: id, userId: activeEntityId, ...actingContextPayload }, () => getDm({ background: true }))
		}
	}

	const blockUser = (id) => {
		if (socket.connected) {
			socket.emit("block_message", { messageId: id, userId: activeEntityId, ...actingContextPayload }, () => {
				setShow(null)
				getDm({ background: true })
			})
		}
	}

	const unblockUser = (id) => {
		if (socket.connected) {
			socket.emit("unblock_message", { messageId: id, userId: activeEntityId, ...actingContextPayload }, () => {
				setShow(null)
				getDm({ background: true })
			})
		}
	}

	const markConversationAsReadOptimistically = (id: string) => {
		setMessages((current) => {
			const hasChanges = current.some((c) => getConversationId(c) === id && (c.unread || getConversationUnreadCount(c) > 0))
			if (!hasChanges) return current

			return current.map((c) => {
				if (getConversationId(c) === id) {
					return {
						...c,
						unread: false,
						messages: Array.isArray(c.messages)
							? c.messages.map((m) => {
									const mToId = typeof m.to === "string" ? m.to : m.to?._id || m.to?.id || ""
									if (String(mToId) === activeEntityId && m.received === false) {
										return { ...m, received: true }
									}
									return m
								})
							: [],
					}
				}
				return c
			})
		})
	}

	const readMessage = (id, msg) => {
		markConversationAsReadOptimistically(id)
		if (socket.connected) {
			socket.emit("read_message", { messageId: msg, dmId: id, userId: activeEntityId, ...actingContextPayload })
		}
	}

	const deleteDm = (id, msg) => {
		if (socket.connected) {
			socket.emit("delete_message", { messageId: msg, dmId: id, userId: activeEntityId, ...actingContextPayload }, () => getDm({ background: true }))
		}
	}

	const markUnRead = (id) => {
		if (socket.connected) {
			socket.emit("mark_as_unread", { dmId: id, userId: activeEntityId, ...actingContextPayload }, () => getDm({ background: true }))
		}
	}

	const markRead = (id, msg) => {
		markConversationAsReadOptimistically(id)
		markDmRead(id)
		if (socket.connected) {
			socket.emit("mark_as_read", { dmId: id, userId: activeEntityId, ...actingContextPayload })
		}
	}

	const resolve = (id) => {
		if (star === false) {
			setStar(true)
			return
		}

		socket.emit("send_reviews", { authorId: activeEntityId, messageId: id, rating, ...actingContextPayload }, () => {
			// no-op
		})
		setStar(false)
	}

	const sendTyping = (dmId: string) => {
		if (socket.connected && dmId) {
			socket.emit("typing", { dmId, userName: active?.name, ...actingContextPayload }, () => {
				// no-op
			})
		}
	}

	const sendFile = (id) => {
		if (filesPreview.length > 0 && id) {
			setLoading(true)
			const payload = {
				to: id,
				from: activeEntityId,
				type: "file",
				file: filesPreview[0],
				dmType: active?.__typename === undefined ? "consumer-to-consumer" : "consumer-to-org",
				...actingContextPayload,
			}
			socket.emit("send_dm", payload, (response) => {
				setFilePreview([])
				setShow(response)
				setDraftRecipient(null)
				setLoading(false)
				getDm({ background: true })
			})
		}
	}

	const sendDm = (id, from = activeEntityId) => {
		if (message !== "" && id && from) {
			setLoading(true)
			const payload = {
				to: id,
				from,
				type: "text",
				text: message,
				dmType: active?.__typename === undefined ? "consumer-to-consumer" : "consumer-to-org",
				delegateData: {
					senderId: user?.id,
					senderName: user?.name,
					isDelegate: false,
				},
				...actingContextPayload,
			}
			socket.emit("send_dm", payload, (response) => {
				setMessage("")
				setShow(response)
				setDraftRecipient(null)
				setLoading(false)
				getDm({ background: true })
			})
		}
	}

	const loadConnections = async () => {
		if (!currentUserId) return
		setConnectionsLoading(true)
		try {
			const [followersResponse, followingResponse] = await Promise.all([
				axios.post(SERVER_URL + "/graphql", {
					query: print(FOLLOWERS),
					variables: {
						userId: currentUserId,
					},
				}),
				axios.post(SERVER_URL + "/graphql", {
					query: print(FOLLOWING),
					variables: {
						userId: currentUserId,
					},
				}),
			])

			const combinedConnections = [...(followersResponse?.data?.data?.getUserFollowers || []), ...(followingResponse?.data?.data?.getUserFollowing || [])]

			const uniqueConnections = combinedConnections.filter(
				(connection, index, array) => connection?._id && array.findIndex((candidate) => candidate?._id === connection._id) === index,
			)

			setConnections(uniqueConnections)
		} catch (error) {
			console.log(error)
		} finally {
			setConnectionsLoading(false)
		}
	}

	const handleStartNewChat = async () => {
		setIsNewChatPickerOpen(true)
		if (connections.length === 0 && !connectionsLoading) {
			await loadConnections()
		}
	}

	const handleSelectConnection = (connection: IUser) => {
		setDraftRecipient(connection)
		setShow(null)
		setMessage("")
		setFilePreview([])
		setIsNewChatPickerOpen(false)
	}

	const closeThread = () => {
		setShow(null)
		setDraftRecipient(null)
		setMessage("")
		setFilePreview([])
		setIsNewChatPickerOpen(false)
	}

	useEffect(() => {
		const queryPage = typeof query.page === "string" ? query.page : Array.isArray(query.page) ? query.page[0] : null
		if (!queryPage) {
			setQueriedOrg(null)
			setIsResolvingPageOrg(false)
			return
		}

		let cancelled = false
		setIsResolvingPageOrg(true)

		apollo
			.query({
				query: GET_ORGANIZATION,
				variables: { ID: String(queryPage) },
				fetchPolicy: "no-cache",
			})
			.then(({ data }) => {
				if (cancelled) return
				const org = data?.getOrganzation ?? null
				setQueriedOrg(org)
			})
			.catch(() => {
				if (cancelled) return
				setQueriedOrg(null)
			})
			.finally(() => {
				if (!cancelled) setIsResolvingPageOrg(false)
			})

		return () => {
			cancelled = true
		}
	}, [query.page])

	useEffect(() => {
		const queryPage = typeof query.page === "string" ? query.page : Array.isArray(query.page) ? query.page[0] : null
		const foundOrg =
			// Only an organisation the member runs: opening a chat with someone else's must not switch to it.
			(queriedOrg && queryPage && queriedOrg?._id === queryPage && operatesOrg(user, queriedOrg) ? queriedOrg : null) ||
			(queryPage && Array.isArray(orgs) ? orgs.find((org) => org._id === queryPage) : null)

		if (foundOrg) {
			setActive(foundOrg)
			setActiveProfileEntity(foundOrg, "org")
		} else {
			const resolved = resolveEntityFromState(user, Array.isArray(orgs) ? orgs : [], null)
			setActive(resolved || user)
		}
	}, [user, orgs, queriedOrg, query.page, query.channel])

	useEffect(() => {
		if (user?.id) {
			getSingle()
		}
	}, [user?.id])

	useEffect(() => {
		const requested = toMessagingChannel(query.sub_tab) || toMessagingChannel(query.channel)
		if (requested) setSelectedChannel(requested)
	}, [query.sub_tab, query.channel])

	useEffect(() => {
		if (query.page) {
			try {
				axios.get(`/user/single/${query.page}`).then(function (response) {
					setUser(response.data.user)
				})
			} catch (error) {
				console.log(error)
			}
		}
	}, [])

	useEffect(() => {
		if (activeChannel === "messages" && query.thread && messages && !show) {
			const threadId = String(query.thread)
			const found = messages.find((m: any) => m.id === threadId || m.participants?.includes(threadId))
			if (found) {
				setShow(found)
				setDraftRecipient(null)
			}
		}
	}, [activeChannel, query.thread, messages])

	useEffect(() => {
		if (activeChannel !== "messages" || !query.thread || !messages || show) return
		const threadId = String(query.thread)
		const found = messages.find((m: any) => m.id === threadId || m.participants?.includes(threadId))
		if (found) return

		let cancelled = false
		axios
			.get(`/user/single/${threadId}`)
			.then((response) => {
				if (cancelled) return
				const recipient = response?.data?.user
				if (recipient?._id || recipient?.id) {
					setDraftRecipient(recipient)
				}
			})
			.catch(() => {
				if (!cancelled) setDraftRecipient(null)
			})

		return () => {
			cancelled = true
		}
	}, [activeChannel, query.thread, messages, show])

	useEffect(() => {
		if (!show || !threadScrollRef.current) {
			previousThreadIdRef.current = null
			previousThreadMessageCountRef.current = 0
			return
		}

		const currentThreadId = getConversationId(show)
		const currentMessageCount = Array.isArray(show?.messages) ? show.messages.length : 0
		const lastMessage = currentMessageCount > 0 ? show.messages[currentMessageCount - 1] : null
		const selectedThreadChanged = currentThreadId !== previousThreadIdRef.current
		const messagesAddedToActiveThread = currentThreadId === previousThreadIdRef.current && currentMessageCount > previousThreadMessageCountRef.current
		const scrollNode = threadScrollRef.current
		const distanceFromBottom = scrollNode.scrollHeight - scrollNode.scrollTop - scrollNode.clientHeight
		const isNearBottom = distanceFromBottom < 120
		const sentByActiveEntity = String(lastMessage?.from || "") === activeEntityId
		const shouldScrollToBottom = selectedThreadChanged || (messagesAddedToActiveThread && (isNearBottom || sentByActiveEntity))

		previousThreadIdRef.current = currentThreadId
		previousThreadMessageCountRef.current = currentMessageCount

		if (!shouldScrollToBottom) return

		window.requestAnimationFrame(() => {
			threadScrollRef.current?.scrollTo({
				top: threadScrollRef.current.scrollHeight,
				behavior: selectedThreadChanged ? "auto" : "smooth",
			})
		})
	}, [show, activeEntityId])

	useEffect(() => {
		hasLoadedMessagesRef.current = hasLoadedMessages
	}, [hasLoadedMessages])

	useEffect(() => {
		const handleTyping = (data) => {
			setTypingData(data)
			setTimeout(() => setTypingData(""), 4000)
		}

		const handleAiTyping = (data: { dmId: string; isTyping: boolean }) => {
			setAiTyping(Boolean(data?.isTyping))
		}

		socket.on("typing", handleTyping)
		socket.on("ai_typing", handleAiTyping)

		return () => {
			socket.off("typing", handleTyping)
			socket.off("ai_typing", handleAiTyping)
		}
	}, [])

	useEffect(() => {
		latestDmRequestRef.current += 1
		hasLoadedMessagesRef.current = false
		setMessages([])
		setHasLoadedMessages(false)
		setShow(null)
		setDraftRecipient(null)
		setMessageSearch("")
	}, [activeEntityId, activeEntityType])

	useEffect(() => {
		if (!show?.id) return
		const nextConversation = messages.find((item) => getConversationId(item) === getConversationId(show))
		if (nextConversation && nextConversation !== show) {
			setShow(nextConversation)
		}
	}, [messages, show])

	const { data: whatsappConversationsData } = useWhatsAppConversations(externalChannelsOrgId || undefined)
	const { data: whatsappStatus } = useWhatsAppStatus(externalChannelsOrgId || undefined)
	const { data: smsConversationsData } = useSmsConversations(externalChannelsOrgId || undefined)
	const { data: unreadCountsData } = useMessagingUnreadCount(externalChannelsOrgId || undefined)
	const { data: telegramStatus } = useTelegramStatus(externalChannelsOrgId || undefined)
	const { data: telegramConversationsData } = useTelegramConversations(externalChannelsOrgId || undefined)
	const { data: facebookConversationsData } = useMessengerConversations("facebook", externalChannelsOrgId || undefined)
	const { data: instagramConversationsData } = useMessengerConversations("instagram", externalChannelsOrgId || undefined)
	const { data: twitterConversationsData } = useTwitterDmConversations(externalChannelsOrgId || undefined)
	const getDefaultActiveChannel = () => {
		const hasMessageAccess = checkAccess(adminUserAccess, "View Messages")
		const hasWhatsAppAccess = checkAccess(adminUserAccess, "View WhatsApp")
		const hasEmailAccess = checkAccess(adminUserAccess, "View Email")
		const hasSmsAccess = checkAccess(adminUserAccess, "View Phone")
		const hasTelegramAccess = checkAccess(adminUserAccess, "View Telegram")

		if (hasWhatsAppAccess || hasEmailAccess || hasSmsAccess || hasTelegramAccess || typeof adminUserAccess === "undefined") {
			return "all"
		}

		// Priority order: Messages > WhatsApp > Email > SMS > Telegram
		if (hasMessageAccess) return "messages"
		if (hasWhatsAppAccess) return "whatsapp"
		if (hasEmailAccess) return "emails"
		if (hasSmsAccess) return "sms"
		if (hasTelegramAccess) return "telegram"

		// Fallback to all if no access defined (full access)
		return "all"
	}

	const whatsappUnreadCount = useMemo(() => {
		const conversations = Array.isArray(whatsappConversationsData?.conversations) ? whatsappConversationsData.conversations : []
		return conversations.reduce((total, conversation) => total + Number(conversation?.unreadCount || 0), 0)
	}, [whatsappConversationsData?.conversations])

	const telegramUnreadCount = useMemo(() => {
		const conversations = Array.isArray(telegramConversationsData) ? telegramConversationsData : []
		return conversations.reduce((total, conversation) => total + Number(conversation?.unreadCount || 0), 0)
	}, [telegramConversationsData])

	const facebookUnreadCount = useMemo(() => {
		const conversations = Array.isArray(facebookConversationsData) ? facebookConversationsData : []
		return conversations.reduce((total, conversation) => total + Number(conversation?.unreadCount || 0), 0)
	}, [facebookConversationsData])

	const instagramUnreadCount = useMemo(() => {
		const conversations = Array.isArray(instagramConversationsData) ? instagramConversationsData : []
		return conversations.reduce((total, conversation) => total + Number(conversation?.unreadCount || 0), 0)
	}, [instagramConversationsData])

	const twitterUnreadCount = useMemo(() => {
		const conversations = Array.isArray(twitterConversationsData) ? twitterConversationsData : []
		return conversations.reduce((total, conversation) => total + Number(conversation?.unreadCount || 0), 0)
	}, [twitterConversationsData])

	const nativeUnreadCount = useMemo(() => {
		if (!Array.isArray(messages)) return 0
		return messages.reduce((count, item) => count + getConversationUnreadCount(item), 0)
	}, [messages, activeEntityId])

	const smsUnreadCount = useMemo(() => {
		const conversations = Array.isArray(smsConversationsData?.conversations) ? smsConversationsData.conversations : []
		return conversations.reduce((total, c) => total + Number(c?.unreadCount || 0), 0)
	}, [smsConversationsData?.conversations])

	const emailUnreadCount = unreadCountsData?.details?.email || 0

	const omnichannelUnreadCount =
		whatsappUnreadCount +
		nativeUnreadCount +
		smsUnreadCount +
		emailUnreadCount +
		telegramUnreadCount +
		facebookUnreadCount +
		instagramUnreadCount +
		twitterUnreadCount

	const hasAnyMessagingAccess = Boolean(
		canViewNativeMessages || canViewWhatsApp || canViewEmail || canViewSms || canViewTelegram || canViewFacebook || canViewInstagram || canViewTwitter,
	)
	const showChannelHeader = !personalOnlyNative && (Boolean(externalChannelsOrgId) || hasExternalChannelAccess)
	const currentUserId = user?.id || ""
	/**
	 * Ownership can only be established once the organization behind the current context
	 * has loaded, so treat that window as "answer not in yet" rather than as staff with no
	 * permissions. Without this an owner briefly sees the access-restricted notice on every
	 * load, which is the other half of the "sometimes it doesn't show" report.
	 */
	const isResolvingOrgContext = Boolean(
		resolvedOrgContextId && !isOrgOwnerContext && (orgs === null || (queryPageParam && !queryPageOrg && isResolvingPageOrg)),
	)
	const isAwaitingAccess = Boolean(
		!personalOnlyNative && currentUserId && resolvedOrgContextId && !isOrgOwnerContext && (isResolvingOrgContext || !accessResolved),
	)
	const shouldDeferMessagesFetch = Boolean(activeChannel === "messages" && queryPageParam && (isResolvingPageOrg || (orgs === null && !queryPageOrg)))
	const visibleMessages = useMemo(() => {
		const searchValue = messageSearch.trim().toLowerCase()
		if (!searchValue) return messages
		return messages.filter((conversation) => {
			const conversationUser = getConversationDisplayUser(conversation)
			return String(conversationUser?.name || "")
				.toLowerCase()
				.includes(searchValue)
		})
	}, [messages, messageSearch, activeEntityId])
	const connectionsTargetId =
		typeof query.id === "string" ? query.id : Array.isArray(query.id) ? query.id[0] : user?.id || active?.author || active?.id || active?._id
	const shouldShowConversationListEmptyState = hasLoadedMessages && !isMessagesLoading && visibleMessages.length === 0
	const filteredConnections = useMemo(
		() => connections.filter((connection) => connection?.name?.toLowerCase().includes(connectionSearch.toLowerCase())),
		[connections, connectionSearch],
	)
	const activeConversationUser = useMemo(() => (show ? getConversationDisplayUser(show) : null), [show, activeEntityId])

	// One ✨ AI button for this inbox (same as People Power Messages): the organisation's chat auto-reply and
	// Taking requests (owner/team only), and Suggested replies above the composer for everyone.
	const aiIsOrg = activeEntityType === "org" && !!activeEntityId && activeEntityId !== String(user?.id || "")
	const aiOrgId = aiIsOrg ? activeEntityId : externalChannelsOrgId || null
	const aiItems = useMemo(
		() =>
			toChatItems(show?.messages, {
				text: (m) => (m?.type === "audio_call" || m?.type === "video_call" ? "" : m?.text),
				mine: (m) => String(m?.from || "") === activeEntityId || (!!active?.id && m?.from === active.id) || (!!active?._id && m?.from === active._id),
				type: (m) => m?.type,
			}),
		[show, activeEntityId, active],
	)
	const onNativeTab = activeChannel === "messages"
	const inboxAi = useInboxAi({
		// Only while the People Power chat tab is open (the other tabs have their own AI button).
		orgId: onNativeTab ? aiOrgId : null,
		asOrg: aiIsOrg,
		accountId: activeEntityId,
		channel: "native",
		takingRequests: true,
		orgName: aiIsOrg ? activeEntitySource?.name : undefined,
		orgCategory: aiIsOrg ? activeEntitySource?.category : undefined,
		conversationKey: onNativeTab && show ? getConversationId(show) || null : null,
		items: aiItems,
		profile: { country: user?.country, city: (user as any)?.city },
	})

	useEffect(() => {
		if (!currentUserId || !activeEntityId || shouldDeferMessagesFetch) return

		getDm()

		const interval = window.setInterval(() => {
			getDm({ background: true })
		}, 15000)

		const refreshEvents = ["connect", "dm", "dm_updated", "receive_dm", "message_received"]
		const handleRefresh = () => getDm({ background: true })

		refreshEvents.forEach((eventName) => socket.on(eventName, handleRefresh))

		return () => {
			window.clearInterval(interval)
			refreshEvents.forEach((eventName) => socket.off(eventName, handleRefresh))
		}
	}, [currentUserId, activeEntityId, activeEntityType, queryPageParam, queryPageOrg, shouldDeferMessagesFetch])

	// The channel is derived from what is readable (see `activeChannel` above), so the three
	// effects that used to correct it after the fact — reset to messages in personal mode,
	// reset when the org context disappears, reset when the current channel loses access —
	// are gone along with the frame of wrong content each of them let through.

	if (isAwaitingAccess) {
		return (
			<div className="mx-auto flex h-full w-full max-w-[1280px] min-h-0 flex-col overflow-hidden p-2 lg:p-3">
				<div className="animate-pulse space-y-3">
					<div className="h-10 w-64 rounded-2xl bg-[#eaf2ec]" />
					<div className="flex flex-col gap-3 lg:flex-row">
						<div className="h-[60vh] rounded-2xl bg-[#f1f6f2] lg:w-[34%]" />
						<div className="h-[60vh] flex-1 rounded-2xl bg-[#f1f6f2]" />
					</div>
				</div>
				<span className="sr-only">Loading your messaging permissions…</span>
			</div>
		)
	}

	if (!hasAnyMessagingAccess) {
		return (
			<div className="mx-auto flex h-full w-full max-w-[1280px] min-h-0 flex-col overflow-hidden p-2 lg:p-3">
				<div className="rounded-2xl border border-[#f2d2d2] bg-[#fff8f8] p-5 text-sm text-[#7a2f2f]">
					<div className="font-semibold">Messaging access is restricted</div>
					<div className="mt-1">
						You do not currently have permission to view any messaging channels. Ask your organization owner or admin to grant one of: View Messages, View
						WhatsApp, View Email, or View Phone.
					</div>
				</div>
			</div>
		)
	}

	return (
		<div className={`mx-auto flex h-full w-full max-w-[1280px] min-h-0 flex-col overflow-hidden p-0 lg:p-3 ${showChannelHeader ? "gap-2" : "gap-0"}`}>
			{showChannelHeader ? (
				<div className="shrink-0 border-b border-[#d8e3db] bg-gradient-to-r from-[#f2f9f4] to-[#fbfdfb] px-2 py-2 lg:rounded-2xl lg:border lg:px-5">
					<div className="flex items-start justify-start">
						<div className="min-w-0 lg:max-w-max">
							<MessagingTabs
								enableExternalChannels={Boolean(externalChannelsOrgId)}
								orgIdForExternalChannels={externalChannelsOrgId || undefined}
								activeTab={activeChannel}
								onTabChange={(tabId) => {
									setSelectedChannel(tabId)
									const nextQuery = { ...query, tab: "message", sub_tab: tabId }
									router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true })
								}}
								disableRouting
								whatsappUnreadCount={whatsappUnreadCount}
								omnichannelUnreadCount={omnichannelUnreadCount}
								nativeUnreadCount={nativeUnreadCount}
								smsUnreadCount={smsUnreadCount}
								emailUnreadCount={emailUnreadCount}
								telegramUnreadCount={telegramUnreadCount}
								facebookUnreadCount={facebookUnreadCount}
								instagramUnreadCount={instagramUnreadCount}
								twitterUnreadCount={twitterUnreadCount}
								showSms={canViewSms}
								showEmail={canViewEmail}
								showWhatsApp={canViewWhatsApp}
								showTelegram={canViewTelegram}
								showFacebook={canViewFacebook}
								showInstagram={canViewInstagram}
								showTwitter={canViewTwitter}
								showMessaging={canViewNativeMessages}
								showOmnichannel={hasExternalChannelAccess}
								lockedTabs={lockedChannels}
							/>
						</div>
					</div>
				</div>
			) : null}

			{lockedChannels.includes(activeChannel) ? (
				<LockedChannelPanel channelId={MESSAGING_CHANNEL_TO_ID[activeChannel]} orgId={externalChannelsOrgId} />
			) : activeChannel === "all" ? (
				<div className="flex-1 min-h-0 py-0 lg:py-2">
					<StandaloneOmnichannelInbox orgId={externalChannelsOrgId || ""} />
				</div>
			) : activeChannel === "messages" ? (
				<div className={`flex min-h-0 w-full flex-1 flex-col gap-3 overflow-hidden lg:flex-row ${showChannelHeader ? "" : "pt-0"}`}>
					<div
						className={`h-full min-h-0 overflow-y-auto rounded-2xl border border-[#d8e3db] bg-white p-3 shadow-sm lg:w-[34%] ${show ? "hidden lg:block" : "block"}`}
					>
						<div className="mb-3 rounded-2xl border border-[#d8e3db] bg-[#f8fbf9] px-3 py-2.5">
							<div className="flex items-center gap-3">
								<img src={active?.image} className="h-11 w-11 rounded-2xl object-cover ring-1 ring-[#d7e3db]" alt="" />
								<div className="min-w-0">
									<div className="truncate text-sm font-semibold text-[#00401C]">{active?.name}</div>
									<div className="truncate text-xs text-[#5f7267]">{externalChannelsOrgId ? "Organization inbox" : "Personal inbox"}</div>
								</div>
							</div>
						</div>
						<input
							type="text"
							value={messageSearch}
							className="mb-3 w-full rounded-xl border border-[#cfddd3] bg-[#fbfdfb] p-3"
							onChange={(e) => setMessageSearch(e.target.value)}
							placeholder="Search messages"
						/>
						{isMessagesLoading ? (
							<div className="space-y-3 rounded-2xl border border-dashed border-[#cfddd3] bg-[#fbfdfb] p-3">
								{[1, 2, 3, 4].map((item) => (
									<div key={item} className="flex items-center gap-3 rounded-2xl bg-white/80 p-3">
										<div className="h-10 w-10 animate-pulse rounded-full bg-[#e7efea]" />
										<div className="flex-1 space-y-2">
											<div className="h-3 w-1/2 animate-pulse rounded-full bg-[#e7efea]" />
											<div className="h-2.5 w-3/4 animate-pulse rounded-full bg-[#eef4f0]" />
										</div>
										<div className="h-2.5 w-10 animate-pulse rounded-full bg-[#eef4f0]" />
									</div>
								))}
								<p className="pt-1 text-center text-sm font-medium text-[#5f7267]">Loading conversations...</p>
							</div>
						) : shouldShowConversationListEmptyState ? (
							<div className="flex min-h-[12rem] items-center justify-center rounded-2xl border border-dashed border-[#cfddd3] bg-[#fbfdfb] p-6 text-center">
								<p className="text-sm font-medium text-[#5f7267]">Your conversation list shows here.</p>
							</div>
						) : (
							visibleMessages.map((item, index) => {
								const lastMessage = getLastMessage(item)
								const conversationUser = getConversationDisplayUser(item)
								const unreadCount = getConversationUnreadCount(item)
								const isUnread = unreadCount > 0 || hasUnreadMessages(item)

								if (!lastMessage || !conversationUser) return null

								return (
									<div
										key={getConversationId(item) || index}
										className={isUnread ? "flex cursor-pointer rounded-xl bg-[#f1f6f2] p-3" : "flex w-full cursor-pointer rounded-xl p-3 hover:bg-[#f6f9f7]"}
									>
										<div
											onClick={() => {
												setShow(item)
												markRead(getConversationId(item), lastMessage._id)
											}}
											className="flex min-w-0 flex-1"
										>
											<div className="relative shrink-0 my-auto">
												<img src={conversationUser.image} className="h-10 w-10 rounded-full object-cover" alt="" />
												{unreadCount > 0 ? (
													<span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground ring-2 ring-white">
														{unreadCount > 99 ? "99+" : unreadCount}
													</span>
												) : isUnread ? (
													<div className="absolute -top-0 -right-0 h-3 w-3 rounded-full bg-warning ring-2 ring-white"></div>
												) : null}
											</div>
											<div className="ml-4 w-[80%]">
												<div className="flex">
													<Online id={conversationUser._id} />
													<div className="text-base font-bold">{conversationUser.name}</div>
												</div>
												<div>
													<div className="text-sm">
														<strong>{lastMessage.type === "sponsored" ? "Expert Needed" : lastMessage.type === "advert" ? "Promoted" : null} </strong>
														{lastMessage.text?.substring(0, 50)} {lastMessage.file ? "file" : ""}
													</div>
													<ReactTimeAgo date={getConversationActivityDate(item)} />
												</div>
											</div>
										</div>
										<div className="shrink-0">
											<DropdownMenu>
												<DropdownMenuTrigger asChild>
													<button
														type="button"
														className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition hover:bg-black/5"
														aria-label="Open chat actions"
														onClick={(event) => event.stopPropagation()}
														onPointerDown={(event) => event.stopPropagation()}
													>
														<img className="h-6 w-6" src="/images/edit.svg" alt="" />
													</button>
												</DropdownMenuTrigger>
												<DropdownMenuContent side="bottom" align="end" sideOffset={6} collisionPadding={12} className="z-[420] max-h-none">
													{typeof adminUserAccess === "undefined" || checkAccess(adminUserAccess, "Delete Message") ? (
														<DropdownMenuItem onSelect={() => deleteChat(getConversationId(item))}>Delete</DropdownMenuItem>
													) : null}
													{typeof adminUserAccess === "undefined" || checkAccess(adminUserAccess, "Mark Messages Read/Unread") ? (
														<DropdownMenuItem onSelect={() => markUnRead(getConversationId(item))}>Mark Unread</DropdownMenuItem>
													) : null}
													{typeof adminUserAccess === "undefined" || checkAccess(adminUserAccess, "Mark Messages Read/Unread") ? (
														<DropdownMenuItem onSelect={() => markRead(getConversationId(item), lastMessage._id)}>Mark Read</DropdownMenuItem>
													) : null}
													<DropdownMenuItem
														onSelect={() => {
															const pageId = typeof query.page === "string" ? query.page : Array.isArray(query.page) ? query.page[0] : undefined
															const currentId = pageId || active?.id || active?._id
															let recipient = undefined
															if (Array.isArray(item?.participants) && item.participants.length >= 2) {
																recipient = item.participants.find((p) => String(p) !== String(currentId))
															}
															if (!recipient && Array.isArray(item?.users) && item.users.length >= 2) {
																if (item.users[0]?._id === currentId) recipient = item.users[1]?._id
																else if (item.users[1]?._id === currentId) recipient = item.users[0]?._id
																else recipient = item.users[0]?._id
															}
															if (!recipient) recipient = item?.users?.[0]?._id
															setTo(recipient)
															setOpen(true)
														}}
													>
														Book Appointment
													</DropdownMenuItem>
												</DropdownMenuContent>
											</DropdownMenu>
										</div>
									</div>
								)
							})
						)}
					</div>

					<div
						className={`h-full min-h-[20rem] overflow-hidden rounded-2xl border border-[#d8e3db] bg-white shadow-sm lg:min-h-0 lg:w-[66%] xl:w-[68%] ${show ? "block" : "hidden lg:block"}`}
					>
						<div className="flex h-full min-h-0 flex-col">
							<div
								className="cursor-pointer p-4 lg:hidden border-b border-[#e5eee8] bg-[#f8fbf9]"
								onClick={() => {
									setShow(null)
								}}
							>
								<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" className="bi bi-arrow-left-circle-fill" viewBox="0 0 16 16">
									<path d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm3.5 7.5a.5.5 0 0 1 0 1H5.707l2.147 2.146a.5.5 0 0 1-.708.708l-3-3a.5.5 0 0 1 0-.708l3-3a.5.5 0 1 1 .708.708L5.707 7.5H11.5z" />
								</svg>
							</div>

							{shouldShowConversationListEmptyState ? (
								<div className="flex flex-1 items-center justify-center p-6 text-center">
									<div className="max-w-md">
										<div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[28px] bg-[linear-gradient(180deg,#ffffff_0%,#f2f7f4_100%)] shadow-[0_14px_34px_rgba(16,24,40,0.08)] ring-1 ring-[#d8e3db]">
											<img className="h-12 w-12 rounded-2xl object-cover" src={active?.image || "/images/logo.svg"} alt={active?.name || "Profile"} />
										</div>
										<h5 className="mt-4 text-lg font-semibold text-[#00401C]">No conversation yet.</h5>
										<p className="mt-2 text-sm text-[#5f7267]">Start chatting with your connections.</p>
										<div className="mt-5 flex items-center justify-center gap-3">
											<button
												type="button"
												onClick={handleStartNewChat}
												className="inline-flex items-center gap-2 rounded-xl bg-warning px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:opacity-90"
											>
												<SendHorizontal className="h-4 w-4" />
												Start a new chat
											</button>
											<Link href={`/connection?page=followers&uId=${connectionsTargetId}`}>
												<button className="rounded-xl border border-[#d8e3db] bg-white px-4 py-2.5 text-sm font-medium text-[#00401C] transition hover:bg-[#f4f8f5]">
													View connections
												</button>
											</Link>
										</div>
									</div>
								</div>
							) : isNewChatPickerOpen ? (
								<div className="flex min-h-0 flex-1 flex-col p-4">
									<div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col rounded-3xl border border-[#d8e3db] bg-[#f8fbf9] p-4 shadow-sm">
										<div className="mb-4 flex items-center justify-between gap-3">
											<div>
												<h5 className="text-lg font-semibold text-[#00401C]">Start a new chat</h5>
												<p className="text-sm text-[#5f7267]">Choose a connection to begin a conversation.</p>
											</div>
											<button
												type="button"
												onClick={() => setIsNewChatPickerOpen(false)}
												className="rounded-xl border border-[#d8e3db] bg-white px-3 py-2 text-sm font-medium text-[#00401C] transition hover:bg-[#f2f7f3]"
											>
												Cancel
											</button>
										</div>
										<input
											type="text"
											value={connectionSearch}
											onChange={(e) => setConnectionSearch(e.target.value)}
											placeholder="Search connections"
											className="mb-4 w-full rounded-2xl border border-[#cfddd3] bg-white px-4 py-3 text-sm outline-none"
										/>
										<div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-[#d8e3db] bg-white p-2">
											{connectionsLoading ? (
												<div className="flex h-full min-h-[14rem] items-center justify-center text-sm text-[#5f7267]">Loading connections...</div>
											) : filteredConnections.length > 0 ? (
												filteredConnections.map((connection) => (
													<button
														key={connection._id}
														type="button"
														onClick={() => handleSelectConnection(connection)}
														className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition hover:bg-[#f5faf7]"
													>
														<img
															src={connection.image || "/images/user.png"}
															alt={connection.name}
															className="h-11 w-11 rounded-2xl object-cover ring-1 ring-[#d7e3db]"
														/>
														<div className="min-w-0 flex-1">
															<div className="truncate text-sm font-semibold text-[#00401C]">{connection.name}</div>
															<div className="truncate text-xs text-[#5f7267]">{connection.description || "Start a new conversation"}</div>
														</div>
													</button>
												))
											) : (
												<div className="flex h-full min-h-[14rem] items-center justify-center text-center">
													<div>
														<p className="text-sm font-medium text-[#00401C]">No connections found.</p>
														<p className="mt-1 text-xs text-[#5f7267]">Try another search or explore your connections.</p>
													</div>
												</div>
											)}
										</div>
									</div>
								</div>
							) : activeThread ? (
								<div className="flex h-full min-h-0 flex-col">
									<div className="shrink-0 border-b border-[#e5eee8] bg-white/95 px-4 py-3 backdrop-blur">
										<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
											<div className="min-w-0 flex flex-1 items-center">
												{show ? (
													<img
														src={activeConversationUser?.image || "/images/user.png"}
														className="h-12 w-12 rounded-2xl object-cover ring-1 ring-[#d7e3db]"
														alt=""
													/>
												) : (
													<img src={draftRecipient?.image || "/images/user.png"} className="h-12 w-12 rounded-2xl object-cover ring-1 ring-[#d7e3db]" alt="" />
												)}
												<div className="ml-4 min-w-0">
													{show ? (
														<div className="truncate text-base font-semibold text-[#00401C]">{getConversationDisplayName(show)}</div>
													) : (
														<div className="truncate text-base font-semibold text-[#00401C]">{draftRecipient?.name}</div>
													)}
													<p className="truncate pt-0.5 text-sm text-[#0B6E4F]">
														{aiTyping ? "Typing..." : typing || (draftRecipient ? "Ready to start a new conversation" : "")}
													</p>
													{show ? (
														<div className="text-xs text-[#6c8074]">
															<ReactTimeAgo date={getConversationActivityDate(show)} />
														</div>
													) : (
														<div className="text-xs text-[#5f7267]">New chat</div>
													)}
												</div>
											</div>
											<div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
												{(aiOrgId || activeEntityId) && <InboxAiButton ai={inboxAi} />}
												{isClient && show?.users?.[0]?._id && (active?.id || active?._id) && (
													<CallInitiator
														targetUserName={getConversationDisplayName(show)}
														targetUserId={String(activeConversationUser?._id || "")}
														callInitiatorName={active?.name || user?.name || "Unknown"}
														callInitiatorImage={active?.image || user?.image}
													/>
												)}
												{Boolean(orgIdForCrm) && Boolean(show?.id) ? (
													<button
														type="button"
														onClick={() => setConvertOpen(true)}
														className="inline-flex items-center gap-2 rounded-xl border border-[#d8e3db] bg-white px-3 py-2 text-sm font-medium text-[#00401C] shadow-sm transition hover:bg-[#f4f8f5]"
													>
														Save as lead
													</button>
												) : null}
												<button
													type="button"
													onClick={closeThread}
													aria-label="Close chat"
													className="inline-flex items-center justify-center rounded-xl border border-[#d8e3db] bg-white p-2 text-sm font-medium text-[#00401C] shadow-sm transition hover:bg-[#f4f8f5]"
												>
													<X className="h-5 w-5" />
												</button>
											</div>
										</div>
									</div>

									<div ref={threadScrollRef} className="min-h-0 flex-1 overflow-y-auto bg-[linear-gradient(180deg,#f7faf8_0%,#f2f7f4_100%)] px-4 py-5">
										{show ? (
											show.messages.map((item, index) =>
												item.from === active.id || item.from === active._id ? (
													<div key={getMessageKey(item, index)} className="group mb-4 flex items-start justify-end">
														<div className="flex max-w-[78%] flex-col break-words rounded-[20px] rounded-br-md border border-[#d7ebc7] bg-[linear-gradient(180deg,#e7f8d8_0%,#daf1c8_100%)] p-3.5 text-sm text-[#00401C] shadow-[0_8px_24px_rgba(109,154,84,0.12)] md:max-w-[62%]">
															<AiReplyTag msg={item} />
															<div className="flex justify-between gap-x-4">
																{item.type === "audio_call" && (
																	<div className="flex gap-x-4 rounded bg-black/20 p-2">
																		<Phone />
																		<div>
																			<div className="font-bold">Audio Call</div>
																			<div className="text-sm">{item.text}</div>
																		</div>
																	</div>
																)}
																{item.type === "video_call" && (
																	<div className="flex gap-x-4 rounded bg-black/20 p-2">
																		<Video />
																		<div>
																			<div className="font-bold">Video Call</div>
																			<div className="text-sm">{item.text}</div>
																		</div>
																	</div>
																)}
																{item.type !== "audio_call" && item.type !== "video_call" && <div className="mb-1 leading-6">{item.text}</div>}
																{item.type !== "audio_call" && item.type !== "video_call" && (
																	<Dropdown
																		placement="leftStart"
																		title={<ChevronDown size={14} className="rounded-full bg-[#daf1c8]" />}
																		noCaret
																		className="custom-trigger -mr-2 !bg-transparent"
																	>
																		<Dropdown.Item onClick={() => deleteDm(show.id, item._id)} className="text-red-500 hover:bg-red-50">
																			<span>Delete</span>
																		</Dropdown.Item>
																	</Dropdown>
																)}
															</div>
															{item?.file && (
																<div className="mt-1 max-w-full overflow-hidden rounded-lg">
																	<img src={item.file} alt="Attached file" className="h-auto w-full object-cover" />
																</div>
															)}
															<div className="mt-1 flex items-end justify-between gap-3">
																<div className="self-end text-[11px] text-[#6c8074]">
																	{dayjs(item.createdAt).isSame(dayjs(), "day")
																		? dayjs(item.createdAt).format("h:mm A")
																		: dayjs(item.createdAt).isSame(dayjs(), "year")
																			? dayjs(item.createdAt).format("MMM D, h:mm A")
																			: dayjs(item.createdAt).format("MMM D, YYYY, h:mm A")}
																</div>
																<div className="flex items-center self-end text-xs opacity-70">
																	{item.delivered === true && item.received === false ? (
																		<Check size={14} />
																	) : item.delivered === true && item.received === true ? (
																		<CheckCheck size={14} />
																	) : null}
																</div>
															</div>
														</div>
													</div>
												) : (
													<div key={getMessageKey(item, index)} className="mb-4 flex items-start justify-start">
														<div className="flex max-w-[78%] flex-col break-words rounded-[20px] rounded-bl-md border border-[#dde8e1] bg-white p-3.5 text-sm text-[#00401C] shadow-[0_8px_24px_rgba(16,24,40,0.06)] md:max-w-[62%]">
															<AiReplyTag msg={item} />
															{item.type === "audio_call" && (
																<div className="flex gap-x-4 rounded bg-black/10 p-2">
																	<Phone color="#4b5563" />
																	<div>
																		<div className="font-bold text-gray-600">Audio Call</div>
																		<div className="text-sm text-gray-600">{item.text}</div>
																	</div>
																</div>
															)}
															{item.type === "video_call" && (
																<div className="flex gap-x-4 rounded bg-black/10 p-2">
																	<Video color="#4b5563" />
																	<div>
																		<div className="font-bold text-gray-600">Video Call</div>
																		<div className="text-sm text-gray-600">{item.text}</div>
																	</div>
																</div>
															)}
															{item.type !== "audio_call" && item.type !== "video_call" && <div className="mb-1 leading-6">{item.text}</div>}
															{item?.file && (
																<div className="mt-1 max-w-full overflow-hidden rounded-lg">
																	<img src={item.file} alt="Attached file" className="h-auto w-full object-cover" />
																</div>
															)}
															<div className="mt-1 self-end text-[11px] text-[#6c8074]">
																{dayjs(item.createdAt).isSame(dayjs(), "day")
																	? dayjs(item.createdAt).format("h:mm A")
																	: dayjs(item.createdAt).isSame(dayjs(), "year")
																		? dayjs(item.createdAt).format("MMM D, h:mm A")
																		: dayjs(item.createdAt).format("MMM D, YYYY, h:mm A")}
															</div>
														</div>
													</div>
												),
											)
										) : (
											<div className="flex h-full min-h-[16rem] items-center justify-center text-center">
												<div className="max-w-sm">
													<div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-white shadow-sm ring-1 ring-[#d8e3db]">
														<img
															src={draftRecipient?.image || "/images/user.png"}
															alt={draftRecipient?.name || "Connection"}
															className="h-12 w-12 rounded-2xl object-cover"
														/>
													</div>
													<h5 className="mt-4 text-lg font-semibold text-[#00401C]">Start chatting with {draftRecipient?.name}</h5>
													<p className="mt-2 text-sm text-[#5f7267]">Send your first message to begin this conversation.</p>
												</div>
											</div>
										)}
										{(aiTyping || typing) && (
											<div className="mb-4 flex items-start justify-start">
												<div className="flex max-w-[78%] items-center gap-1.5 rounded-[20px] rounded-bl-md border border-[#dde8e1] bg-white px-4 py-3.5 shadow-[0_8px_24px_rgba(16,24,40,0.06)] md:max-w-[62%]">
													<div className="h-2 w-2 animate-bounce rounded-full bg-[#9ca3af] [animation-delay:-0.3s]"></div>
													<div className="h-2 w-2 animate-bounce rounded-full bg-[#9ca3af] [animation-delay:-0.15s]"></div>
													<div className="h-2 w-2 animate-bounce rounded-full bg-[#9ca3af]"></div>
												</div>
											</div>
										)}
										<div ref={bottomRef} />
									</div>

									{show?.messages?.[show.messages.length - 1]?.type === "advert" ? (
										<div className="shrink-0 border-t border-[#d8e3db] bg-white px-4 py-3 text-center">
											<a href={show.messages[show.messages.length - 1].link}>
												<button className="rounded-md bg-warning px-5 py-2 text-white">Learn More</button>
											</a>
										</div>
									) : show?.blocked === true ? (
										<div className="shrink-0 border-t border-[#d8e3db] bg-white px-4 py-4 text-center text-gray-400">
											This user has been blocked{" "}
											{show.blockedBy === active.id || show.blockedBy === active._id ? (
												<span className="cursor-pointer text-warning" onClick={() => unblockUser(show?.id)}>
													Unblock
												</span>
											) : null}
										</div>
									) : (
										<div className="shrink-0 border-t border-[#d8e3db] bg-white/95 backdrop-blur">
											<div className="relative bg-white px-4 py-3">
												{star === true && (
													<div className="absolute inset-0 z-10 flex h-full w-full flex-col items-center justify-center bg-white px-4 text-center">
														<p className="text-xl">Rate the performance of this Organization</p>
														<div className="my-2 flex cursor-pointer justify-center">
															{[1, 2, 3, 4, 5].map((value) => (
																<div key={value} onClick={() => setRating(value)} className="mx-2">
																	<svg
																		xmlns="http://www.w3.org/2000/svg"
																		width="20"
																		height="20"
																		fill={rating >= value ? "#18C73E" : "#D9D9D9"}
																		className="bi bi-star-fill"
																		viewBox="0 0 16 16"
																	>
																		<path d="M3.612 15.443c-.386.198-.824-.149-.746-.592l.83-4.73L.173 6.765c-.329-.314-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.636.282.95l-3.522 3.356.83 4.73c.078.443-.36.79-.746.592L8 13.187l-4.389 2.256z" />
																	</svg>
																</div>
															))}
														</div>
														<p className="text-xm">Give reasons why you are rating</p>
														<div onClick={() => resolve(show.id)} className="mt-4 cursor-pointer px-3 text-sm text-warning">
															Send
														</div>
													</div>
												)}
												<input type="file" ref={uploadRef} className="d-none" onChange={handleImage} />
												{filesPreview.length > 0 ? (
													<div className="mb-3 flex justify-center">
														{filesPreview.map((file, index) => (
															<div key={index} className="relative mx-1 h-20 w-20 overflow-hidden rounded-2xl ring-1 ring-[#d8e3db]">
																<img src={file} className="h-full w-full object-cover" alt="" />
															</div>
														))}
													</div>
												) : null}
												{star === false && <InboxSuggestions ai={inboxAi} onPick={(text) => setMessage(text)} />}
												{star === false ? (
													<div className="flex items-end gap-3">
														<button
															type="button"
															onClick={() => uploadRef.current?.click()}
															className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#d8e3db] bg-[#f7faf8] text-[#00401C] transition hover:bg-white"
														>
															<Paperclip className="h-4 w-4" />
														</button>
														<div className="relative flex-1 flex flex-col min-w-0">
															<div className="mb-1">
																<ComposerActionToolbar
																	orgId={externalChannelsOrgId || ""}
																	onInsertText={(text) => {
																		setMessage((prev) => (prev ? prev + text : text))
																		if (show?.id) {
																			sendTyping(show.id)
																		}
																	}}
																/>
															</div>
															<ComposerInputWithTemplates
																orgId={externalChannelsOrgId || ""}
																value={message}
																onChange={(val) => {
																	setMessage(val)
																	if (show?.id) {
																		sendTyping(show.id)
																	}
																}}
																className="h-12 min-h-[3rem] w-full resize-none rounded-2xl border border-[#dce8e0] bg-[#f7faf8] px-4 py-3 pr-14 text-sm outline-none"
																placeholder={draftRecipient ? `Write a message to ${draftRecipient.name}` : "Write a message"}
																isTextarea
															/>
															<div className="absolute right-3 top-1/2 -translate-y-1/2">
																<Dropdown
																	placement="topEnd"
																	title={
																		<div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#d8e3db] bg-white shadow-sm">
																			<ChevronDown className="h-4 w-4 text-[#00401C]" />
																		</div>
																	}
																	noCaret
																>
																	{show?.type === "customer-org" && (
																		<Dropdown.Item>
																			<span onClick={() => resolve(activeEntityId)}>Resolve</span>
																		</Dropdown.Item>
																	)}
																	<Dropdown.Item>
																		<span onClick={() => makeTestimony()}>Make a Testimony</span>
																	</Dropdown.Item>
																	<Link href={`/report?page=${show?.participants[0] || query.page}`}>
																		<Dropdown.Item>Report User/Ad</Dropdown.Item>
																	</Link>
																	<Dropdown.Item>
																		<span onClick={() => blockUser(show?.id)}>Block User</span>
																	</Dropdown.Item>
																</Dropdown>
															</div>
														</div>
														{filesPreview.length >= 1 ? (
															<button
																onClick={() =>
																	sendFile(
																		show
																			? show?.participants[0] === activeEntityId
																				? show.participants[1] || query.page
																				: show?.participants[0] || query.page
																			: draftRecipient?._id,
																	)
																}
																className="inline-flex h-12 shrink-0 items-center gap-2 rounded-2xl bg-warning px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:opacity-90"
															>
																{loading ? (
																	<Loader />
																) : (
																	<>
																		<SendHorizontal className="h-4 w-4" />
																		Send
																	</>
																)}
															</button>
														) : (
															<button
																onClick={() =>
																	sendDm(
																		show
																			? show?.participants[0] === activeEntityId
																				? show.participants[1] || query.page
																				: show?.participants[0] || query.page
																			: draftRecipient?._id,
																		show
																			? show?.participants[1] === activeEntityId
																				? show.participants[1]
																				: show?.participants[0] === activeEntityId
																					? show?.participants[0]
																					: ""
																			: activeEntityId,
																	)
																}
																className="inline-flex h-12 shrink-0 items-center gap-2 rounded-2xl bg-warning px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:opacity-90 disabled:opacity-60"
																disabled={!message?.trim() && filesPreview.length === 0}
															>
																{loading ? (
																	<Loader />
																) : (
																	<>
																		<SendHorizontal className="h-4 w-4" />
																		Send
																	</>
																)}
															</button>
														)}
													</div>
												) : null}
											</div>
										</div>
									)}
								</div>
							) : (
								<div className="flex flex-1 items-center justify-center p-6 text-center">
									<div className="max-w-md">
										<div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[28px] bg-[linear-gradient(180deg,#ffffff_0%,#f2f7f4_100%)] shadow-[0_14px_34px_rgba(16,24,40,0.08)] ring-1 ring-[#d8e3db]">
											<Search className="h-9 w-9 text-[#00401C]" />
										</div>
										<h5 className="mt-5 text-xl font-semibold text-[#00401C]">Select a conversation or start a new chat.</h5>
										<p className="mt-2 text-sm text-[#5f7267]">
											Choose an existing conversation from the left, or start a fresh chat with one of your connections.
										</p>
										<div className="mt-5 flex items-center justify-center gap-3">
											<button
												type="button"
												onClick={handleStartNewChat}
												className="inline-flex items-center gap-2 rounded-xl bg-warning px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:opacity-90"
											>
												<SendHorizontal className="h-4 w-4" />
												Start a new chat
											</button>
											<Link
												href={`/connection?page=followers&uId=${
													typeof query.id === "string" ? query.id : Array.isArray(query.id) ? query.id[0] : active?.id || active?._id
												}`}
											>
												<button className="rounded-xl border border-[#d8e3db] bg-white px-4 py-2.5 text-sm font-medium text-[#00401C] transition hover:bg-[#f4f8f5]">
													View connections
												</button>
											</Link>
										</div>
									</div>
								</div>
							)}
						</div>
					</div>
				</div>
			) : activeChannel === "whatsapp" ? (
				<div className="min-h-0 flex-1 bg-white lg:rounded-2xl lg:border lg:border-[#d8e3db] lg:p-3 lg:shadow-sm">
					{whatsappStatus?.connected ? (
						<WhatsappMessageComponent orgId={externalChannelsOrgId || undefined} showTabs={false} />
					) : (
						<WhatsAppInitComponent orgId={externalChannelsOrgId || undefined} showTabs={false} />
					)}
				</div>
			) : activeChannel === "emails" ? (
				<div className="min-h-0 flex-1 rounded-2xl border border-[#d8e3db] bg-white p-3 shadow-sm">
					<EmailClientWrapper orgId={externalChannelsOrgId || undefined} showTabs={false} />
				</div>
			) : activeChannel === "telegram" ? (
				<div className="min-h-0 flex-1 bg-white lg:rounded-2xl lg:border lg:border-[#d8e3db] lg:p-3 lg:shadow-sm">
					<TelegramMessageComponent orgId={externalChannelsOrgId || undefined} showTabs={false} />
				</div>
			) : activeChannel === "facebook" ? (
				<div className="min-h-0 flex-1 bg-white lg:rounded-2xl lg:border lg:border-[#d8e3db] lg:p-3 lg:shadow-sm">
					<MessengerMessageComponent orgId={externalChannelsOrgId || undefined} channel="facebook" showTabs={false} />
				</div>
			) : activeChannel === "instagram" ? (
				<div className="min-h-0 flex-1 bg-white lg:rounded-2xl lg:border lg:border-[#d8e3db] lg:p-3 lg:shadow-sm">
					<MessengerMessageComponent orgId={externalChannelsOrgId || undefined} channel="instagram" showTabs={false} />
				</div>
			) : activeChannel === "twitter" ? (
				<div className="min-h-0 flex-1 bg-white lg:rounded-2xl lg:border lg:border-[#d8e3db] lg:p-3 lg:shadow-sm">
					<TwitterDmMessageComponent orgId={externalChannelsOrgId || undefined} showTabs={false} />
				</div>
			) : (
				<div className="min-h-0 flex-1 rounded-2xl border border-[#d8e3db] bg-white p-3 shadow-sm">
					<PhoneMessageComponent orgId={externalChannelsOrgId || undefined} showTabs={false} forceTab="sms" hideTabs={true} />
				</div>
			)}

			{Boolean(orgIdForCrm) && Boolean(show?.id) ? (
				<ConvertOpportunityModal
					open={convertOpen}
					onOpenChange={setConvertOpen}
					orgId={String(orgIdForCrm)}
					ownerUserId={String(active?.id || active?._id || user?.id || "")}
					source={{
						channel: "dm",
						externalThreadId: String(show.id),
						suggestedTitle: `Conversation with ${getConversationDisplayName(show)}`,
						contact: {
							name: getConversationDisplayName(show),
							email: getConversationDisplayEmail(show),
						},
						metadata: { dmType: show?.type },
					}}
				/>
			) : null}

			<CreateVictories open={victory} handelClick={makeTestimony} victory={null} />
			<AppointmentModal open={open} handleClick={() => setOpen(false)} to={to} data={null} />
		</div>
	)
}

export default MessagesComponent
