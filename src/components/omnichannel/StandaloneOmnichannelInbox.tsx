import React, { useEffect, useState, useRef, useCallback, useMemo } from "react"
import axios from "axios"
import dayjs from "dayjs"
import relativeTime from "dayjs/plugin/relativeTime"
import isToday from "dayjs/plugin/isToday"
import isYesterday from "dayjs/plugin/isYesterday"
import {
	SendHorizontal, Loader2, Mail, MessageCircle, Phone, Search,
	UserCircle2, Plus, X, ArrowLeft, AlertCircle, Paperclip, Hash, StickyNote, Send
} from "lucide-react"
import { ComposerActionToolbar } from "@/components/omnichannel/ComposerActionToolbar"
import { ComposerInputWithTemplates } from "./ComposerInputWithTemplates"
import { AiReplyTag, InboxAiButton, InboxSuggestions, useInboxAi } from "@/components/inbox/InboxAi"
import { toChatItems } from "@/components/inbox/inboxUtils"
import { AI_CHANNELS, AiChannel } from "@/components/inbox/aiSettings"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { useWhatsAppSocket } from "@/hooks/use-whatsapp-socket"
import { socket as rootSocket } from "@/lib/app-socket"
import { useQuery, useQueryClient } from "@tanstack/react-query"

dayjs.extend(relativeTime)
dayjs.extend(isToday)
dayjs.extend(isYesterday)

export interface TimelineEvent {
	id: string
	channel: "native" | "whatsapp" | "email" | "sms" | "call" | "asset" | "payment" | "internal_note"
	direction: "inbound" | "outbound" | "internal"
	timestamp: string | Date
	status: string
	sender: {
		id?: string
		name?: string
		image?: string
		identifier?: string
	}
	content: {
		text?: string
		mediaUrls?: string[]
		html?: string
		metadata?: any
	}
}

interface ConversationThread {
	contactId: string
	contactName: string
	contactEmail: string
	contactPhone: string
	lastMessageText: string
	lastMessageAt: string
	lastMessageChannel: string
	lastMessageDirection: string
}

const channelConfig: Record<string, { icon: React.ElementType; color: string; bg: string; label: string }> = {
	whatsapp: { icon: MessageCircle, color: "text-emerald-600", bg: "bg-emerald-50", label: "WhatsApp" },
	native: { icon: MessageCircle, color: "text-blue-600", bg: "bg-blue-50", label: "App" },
	email: { icon: Mail, color: "text-[#0B6E4F]", bg: "bg-[#EBFFEB]", label: "Email" },
	sms: { icon: Phone, color: "text-purple-600", bg: "bg-purple-50", label: "SMS" },
	call: { icon: Phone, color: "text-slate-600", bg: "bg-slate-50", label: "Call" },
	internal_note: { icon: StickyNote, color: "text-gray-500", bg: "bg-gray-50", label: "Note" },
	telegram: { icon: Send, color: "text-sky-600", bg: "bg-sky-50", label: "Telegram" },
	facebook: { icon: MessageCircle, color: "text-blue-700", bg: "bg-blue-50", label: "Messenger" },
	instagram: { icon: MessageCircle, color: "text-pink-600", bg: "bg-pink-50", label: "Instagram" },
	twitter: { icon: MessageCircle, color: "text-slate-900", bg: "bg-slate-100", label: "X (Twitter)" },
}

const ChannelPill = ({ channel }: { channel: string }) => {
	const config = channelConfig[channel] || channelConfig.native
	const Icon = config.icon
	return (
		<span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${config.bg} ${config.color}`}>
			<Icon className="h-2.5 w-2.5" />
			{config.label}
		</span>
	)
}

/** Stable identity so the "degraded channels" memo below does not recompute every render. */
const NO_DEGRADED_CHANNELS: string[] = []

const formatSidebarTime = (dateStr: string) => {
	const d = dayjs(dateStr)
	if (d.isToday()) return d.format("h:mm A")
	if (d.isYesterday()) return "Yesterday"
	return d.format("MMM D")
}

const ContactAvatar = ({ name, className = "" }: { name: string; className?: string }) => {
	const initials = (name || "?").split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase()
	const hue = name ? Array.from(name).reduce((a, c) => a + c.charCodeAt(0), 0) % 360 : 200
	return (
		<div
			className={`flex items-center justify-center rounded-full font-semibold text-white shrink-0 ${className}`}
			style={{ background: `hsl(${hue}, 45%, 55%)` }}
		>
			{initials}
		</div>
	)
}

export function StandaloneOmnichannelInbox({ orgId }: { orgId: string }): JSX.Element {
	const author = useRecoilValue(UserAtom)
	const { socket: waSocket } = useWhatsAppSocket(author?.id, orgId)
	const queryClient = useQueryClient()

	const [timeline, setTimeline] = useState<TimelineEvent[]>([])
	const [selectedContact, setSelectedContact] = useState<string>("")
	const [selectedContactName, setSelectedContactName] = useState<string>("")
	const [contactHasAccount, setContactHasAccount] = useState<boolean>(true)

	const [conversations, setConversations] = useState<ConversationThread[]>([])
	const [sidebarSearch, setSidebarSearch] = useState("")
	const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({})

	const [showContactPicker, setShowContactPicker] = useState(false)
	const [allContacts, setAllContacts] = useState<any[]>([])
	const [contactPickerSearch, setContactPickerSearch] = useState("")
	const [contactPickerLoading, setContactPickerLoading] = useState(false)

	const [message, setMessage] = useState("")
	const [selectedChannel, setSelectedChannel] = useState<string>("whatsapp")
	const [sending, setSending] = useState(false)
	const [sendError, setSendError] = useState<string | null>(null)
	const [mobileComposerActionsOpen, setMobileComposerActionsOpen] = useState(false)

	const chatEndRef = useRef<HTMLDivElement>(null)
	const chatScrollRef = useRef<HTMLDivElement>(null)

	const conversationsRef = useRef<ConversationThread[]>([])

	const getRecency = useCallback((conv: ConversationThread) => {
		const v = conv?.lastMessageAt ? new Date(conv.lastMessageAt).getTime() : 0
		return Number.isFinite(v) ? v : 0
	}, [])

	const sortConvs = useCallback((items: ConversationThread[]) =>
		[...items].sort((a, b) => getRecency(b) - getRecency(a) || String(b.contactId).localeCompare(String(a.contactId)))
	, [getRecency])

	const sortedConversations = useMemo(() => sortConvs(conversations), [conversations, sortConvs])

	const scrollToBottom = useCallback((smooth = true) => {
		requestAnimationFrame(() => {
			chatEndRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto" })
		})
	}, [])

	useEffect(() => { if (timeline.length) scrollToBottom() }, [timeline, scrollToBottom])

	// Fetch conversations. The whole payload is kept, not just the list: the API reports
	// which channels failed to load, and a shorter list with no explanation is exactly what
	// makes this read as "my chats disappeared".
	const { data: conversationsPayload, isLoading: isConversationsLoading } = useQuery({
		queryKey: ["omnichannel-conversations", orgId],
		queryFn: async (): Promise<{ conversations: ConversationThread[]; degradedChannels: string[] }> => {
			const { data } = await axios.get(`/omnichannel/conversations?orgId=${encodeURIComponent(orgId)}`, {
				headers: { "x-acting-as": `org:${orgId}` },
			})
			return {
				conversations: Array.isArray(data?.conversations) ? data.conversations : [],
				degradedChannels: Array.isArray(data?.degradedChannels) ? data.degradedChannels : [],
			}
		},
		enabled: !!orgId,
		refetchInterval: 10000,
	})

	const fetchedConversations = conversationsPayload?.conversations
	const degradedChannels = conversationsPayload?.degradedChannels ?? NO_DEGRADED_CHANNELS

	/** Human-readable list of the channels the last refresh could not load. */
	const degradedChannelLabel = useMemo(() => {
		const labels = degradedChannels.map(channel => channelConfig[channel]?.label || channel)
		if (labels.length <= 1) return labels[0] || ""
		return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`
	}, [degradedChannels])

	const conversationsLoading = isConversationsLoading && conversations.length === 0

	useEffect(() => {
		if (fetchedConversations) {
			const sorted = sortConvs(fetchedConversations)
			setConversations(sorted)
			conversationsRef.current = sorted
		}
	}, [fetchedConversations, sortConvs])

	const fetchAllContacts = useCallback(async () => {
		if (!orgId) return
		try {
			setContactPickerLoading(true)
			const { data } = await axios.get(`/omnichannel/contacts?orgId=${encodeURIComponent(orgId)}`, {
				headers: { "x-acting-as": `org:${orgId}` },
			})
			setAllContacts(Array.isArray(data?.contacts) ? data.contacts : [])
		} catch (err) {
			console.error(err)
			setAllContacts([])
		} finally {
			setContactPickerLoading(false)
		}
	}, [orgId])

	const { data: fetchedTimelineData, isLoading: isTimelineLoading } = useQuery({
		queryKey: ["omnichannel-timeline", orgId, selectedContact],
		queryFn: async () => {
			const { data } = await axios.get(`/omnichannel/timeline/${selectedContact}?orgId=${encodeURIComponent(orgId)}`, {
				headers: { "x-acting-as": `org:${orgId}` },
			})
			return data
		},
		enabled: !!orgId && !!selectedContact,
		refetchInterval: 10000,
	})

	const loading = isTimelineLoading && timeline.length === 0

	useEffect(() => {
		if (fetchedTimelineData?.success) {
			setTimeline(fetchedTimelineData.timeline)
			const hasAccount = fetchedTimelineData.contactHasAccount ?? false
			setContactHasAccount(hasAccount)
			if (!hasAccount) {
				setSelectedChannel(curr => curr === "native" ? "whatsapp" : curr)
			}
		}
	}, [fetchedTimelineData])

	// Native DM socket listeners
	useEffect(() => {
		const handleNativeMessage = () => {
			queryClient.invalidateQueries({ queryKey: ["omnichannel-conversations", orgId] })
			if (selectedContact) {
				queryClient.invalidateQueries({ queryKey: ["omnichannel-timeline", orgId, selectedContact] })
			}
		}
		const events = ["dm", "dm_updated", "receive_dm", "message_received"]
		events.forEach(evt => rootSocket.on(evt, handleNativeMessage))
		return () => { events.forEach(evt => rootSocket.off(evt, handleNativeMessage)) }
	}, [orgId, selectedContact, queryClient])

	// WhatsApp socket listeners
	useEffect(() => {
		if (!waSocket) return

		const handleNewWaMessage = (payload: any) => {
			const msg = payload?.message
			if (msg?.direction === "inbound") {
				const senderIdentifier = msg?.from
				if (senderIdentifier) {
					const match = conversationsRef.current.find(c =>
						c.contactPhone === senderIdentifier || c.contactPhone?.includes(senderIdentifier)
					)
					if (match) {
						const next = {
							...match,
							lastMessageText: msg?.body || match.lastMessageText,
							lastMessageAt: msg?.timestamp || new Date().toISOString(),
							lastMessageChannel: "whatsapp",
							lastMessageDirection: "inbound",
						}
						setConversations(prev => {
							const without = prev.filter(item => item.contactId !== match.contactId)
							const sorted = sortConvs([next, ...without])
							conversationsRef.current = sorted
							return sorted
						})
						if (selectedContact === match.contactId) {
							queryClient.invalidateQueries({ queryKey: ["omnichannel-timeline", orgId, selectedContact] })
						} else {
							setUnreadCounts(prev => ({ ...prev, [match.contactId]: (prev[match.contactId] || 0) + 1 }))
						}
					}
				}
			} else {
				queryClient.invalidateQueries({ queryKey: ["omnichannel-timeline", orgId, selectedContact] })
			}
			queryClient.invalidateQueries({ queryKey: ["omnichannel-conversations", orgId] })
		}

		waSocket.on("new_whatsapp_message", handleNewWaMessage)
		waSocket.on("whatsapp:new_message", handleNewWaMessage)
		waSocket.on("whatsapp_message", handleNewWaMessage)
		return () => {
			waSocket.off("new_whatsapp_message", handleNewWaMessage)
			waSocket.off("whatsapp:new_message", handleNewWaMessage)
			waSocket.off("whatsapp_message", handleNewWaMessage)
		}
	}, [waSocket, selectedContact, sortConvs, queryClient, orgId])

	const handleSelectConversation = (conv: ConversationThread) => {
		setSelectedContact(conv.contactId)
		setSelectedContactName(conv.contactName)
		setUnreadCounts(prev => ({ ...prev, [conv.contactId]: 0 }))
		setMessage("")
		setSendError(null)
	}

	const handleSelectFromPicker = (contact: any) => {
		setSelectedContact(contact._id || contact.id)
		setSelectedContactName(contact.name || `${contact.firstName || ""} ${contact.surname || ""}`.trim() || "Unknown")
		setShowContactPicker(false)
		setContactPickerSearch("")
	}

	const handleSend = async () => {
		if (!message.trim() || !selectedContact || sending) return
		const text = message
		setMessage("")
		setSendError(null)

		// Optimistic: append the message to timeline immediately
		const optimisticEvent: TimelineEvent = {
			id: `optimistic-${Date.now()}`,
			channel: selectedChannel as TimelineEvent["channel"],
			direction: "outbound",
			timestamp: new Date().toISOString(),
			status: "sending",
			sender: { name: "You" },
			content: { text },
		}
		setTimeline(prev => [...prev, optimisticEvent])
		scrollToBottom()

		try {
			setSending(true)



			await axios.post("/omnichannel/send", {
				orgId, contactId: selectedContact, channel: selectedChannel, text,
			}, { headers: { "x-acting-as": `org:${orgId}` } })
			queryClient.invalidateQueries({ queryKey: ["omnichannel-timeline", orgId, selectedContact] })
			queryClient.invalidateQueries({ queryKey: ["omnichannel-conversations", orgId] })
		} catch (err: any) {
			const errorMsg = err.response?.data?.message || err.response?.data?.error || err.message || "Failed to send message."
			setSendError(errorMsg)
			// Remove the optimistic message on failure
			setTimeline(prev => prev.filter(e => e.id !== optimisticEvent.id))
			setMessage(text)
		} finally {
			setSending(false)
		}
	}

	// The one ✨ AI button: auto-reply for the channel picked under "Send via" (owner/team only) and Suggested
	// replies for the open contact's latest message, whichever channel it came in on.
	const aiChannel: AiChannel =
		selectedChannel === "internal_note" ? "native" : AI_CHANNELS.includes(selectedChannel as AiChannel) ? (selectedChannel as AiChannel) : "messenger"
	const aiItems = useMemo(
		() =>
			toChatItems(timeline, {
				id: (e) => e?.id,
				text: (e) => e?.content?.text,
				mine: (e) => e?.direction !== "inbound",
				type: (e) => (e?.channel === "internal_note" || e?.direction === "internal" ? "system" : undefined),
			}),
		[timeline],
	)
	const ai = useInboxAi({
		orgId: orgId || null,
		accountId: orgId,
		channel: aiChannel,
		noAutoReply: selectedChannel === "internal_note",
		conversationKey: selectedContact || null,
		items: aiItems,
	})

	const filteredConversations = sortedConversations.filter(c =>
		c.contactName?.toLowerCase().includes(sidebarSearch.toLowerCase()) ||
		c.contactEmail?.toLowerCase().includes(sidebarSearch.toLowerCase()) ||
		c.contactPhone?.includes(sidebarSearch)
	)

	const filteredPickerContacts = allContacts.filter((c: any) =>
		`${c.name || ""} ${c.firstName || ""} ${c.surname || ""}`.toLowerCase().includes(contactPickerSearch.toLowerCase()) ||
		c.emailAddress?.toLowerCase().includes(contactPickerSearch.toLowerCase()) ||
		c.phoneNumber?.includes(contactPickerSearch)
	)

	const openContactPicker = () => { setShowContactPicker(true); fetchAllContacts() }

	const channelOptions = [
		{ value: "whatsapp", label: "WhatsApp", icon: MessageCircle, disabled: false },
		{ value: "native", label: "Native App", icon: MessageCircle, disabled: !contactHasAccount },
		{ value: "email", label: "Email", icon: Mail, disabled: false },
		{ value: "sms", label: "SMS", icon: Phone, disabled: false },
		{ value: "telegram", label: "Telegram", icon: Send, disabled: false },
		{ value: "facebook", label: "Messenger", icon: MessageCircle, disabled: false },
		{ value: "instagram", label: "Instagram", icon: MessageCircle, disabled: false },
		{ value: "twitter", label: "X (Twitter) DM", icon: Send, disabled: false },
		{ value: "internal_note", label: "Internal Note", icon: StickyNote, disabled: false },
	]


	return (
		<div className="flex h-full w-full overflow-hidden rounded-2xl border border-[#d8e3db] bg-white shadow-sm">

			{/* ── Sidebar ── */}
			<div className={`w-full md:w-80 lg:w-[340px] shrink-0 border-r border-[#e5eee8] bg-white flex-col ${selectedContact ? "hidden md:flex" : "flex"}`}>

				{/* Sidebar header */}
				<div className="shrink-0 px-4 pt-4 pb-3">
					<div className="flex items-center justify-between mb-3">
						<div className="flex items-center gap-2.5">
							<div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#00401C] to-[#0B6E4F] shadow-sm">
								<Hash className="h-4 w-4 text-white" />
							</div>
							<div>
								<h3 className="text-sm font-bold text-[#00401C] leading-tight">Inbox</h3>
								<span className="text-[11px] text-[#7d9185]">All channels</span>
							</div>
						</div>
						<button
							onClick={openContactPicker}
							className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#d8e3db] bg-[#f8fbf9] text-[#5f7267] transition-all hover:bg-[#e8f0eb] hover:text-[#00401C] hover:border-[#b7cebe] active:scale-95"
							title="New conversation"
						>
							<Plus className="h-4 w-4" />
						</button>
					</div>
					<div className="relative">
						<Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#9aac9f]" />
						<input
							type="text"
							placeholder="Search conversations..."
							value={sidebarSearch}
							onChange={e => setSidebarSearch(e.target.value)}
							className="w-full rounded-xl border border-[#dce8e0] bg-[#f7faf8] pl-9 pr-4 py-2 text-sm outline-none placeholder:text-[#afc2b5] transition-all focus:border-[#b7cebe] focus:ring-2 focus:ring-[#d8e3db]/40"
						/>
					</div>
				</div>

				{/*
				  * A channel that failed to load is named rather than silently dropped. Without
				  * this the list is simply shorter, which reads as "my conversations disappeared".
				  * Non-blocking on purpose: the channels that did load stay usable.
				  */}
				{degradedChannelLabel ? (
					<div
						role="status"
						className="mx-4 mb-3 flex shrink-0 items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2"
					>
						<AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
						<p className="text-[11px] leading-snug text-red-800">
							Couldn&apos;t load {degradedChannelLabel} conversations, so this list may be
							incomplete. Retrying automatically.
						</p>
					</div>
				) : null}

				{/* Conversation list */}
				<div className="flex-1 overflow-y-auto">
					{conversationsLoading ? (
						<div className="space-y-3 p-4">
							{[1, 2, 3, 4].map(i => (
								<div key={i} className="flex items-center gap-3 rounded-xl p-2">
									<div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-[#e7efea]" />
									<div className="flex-1 space-y-2">
										<div className="h-3 w-2/3 animate-pulse rounded-full bg-[#e7efea]" />
										<div className="h-2.5 w-4/5 animate-pulse rounded-full bg-[#eef4f0]" />
									</div>
								</div>
							))}
						</div>
					) : filteredConversations.length === 0 ? (
						<div className="flex flex-col items-center justify-center px-6 py-16 text-center">
							<div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f2f7f4] ring-1 ring-[#d8e3db]">
								<MessageCircle className="h-6 w-6 text-[#9aac9f]" />
							</div>
							<p className="text-sm font-medium text-[#5f7267]">No conversations yet</p>
							<p className="mt-1 text-xs text-[#9aac9f]">Messages across all channels appear here</p>
							<button onClick={openContactPicker} className="mt-4 rounded-xl bg-[#0B6E4F] px-4 py-2 text-sm font-medium text-white shadow-sm transition-all hover:shadow-md active:scale-[0.98]">
								Start a conversation
							</button>
						</div>
					) : (
						filteredConversations.map(conv => {
							const isActive = selectedContact === conv.contactId
							const unread = unreadCounts[conv.contactId] || 0
							return (
								<button
									key={conv.contactId}
									onClick={() => handleSelectConversation(conv)}
									className={`group w-full text-left px-3 py-2.5 transition-all duration-150 flex items-center gap-3 border-l-2 ${
										isActive
											? "bg-[#f0f7f2] border-l-[#0B6E4F]"
											: "border-l-transparent hover:bg-[#f8fbf9]"
									}`}
								>
									<div className="relative shrink-0">
										<ContactAvatar name={conv.contactName} className="h-10 w-10 text-xs" />
										{unread > 0 && (
											<span className="absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#0B6E4F] px-1 text-[10px] font-bold text-white shadow-sm">
												{unread > 9 ? "9+" : unread}
											</span>
										)}
									</div>
									<div className="flex-1 min-w-0">
										<div className="flex items-center justify-between gap-2">
											<span className={`text-sm truncate ${unread ? "font-bold text-[#00401C]" : "font-medium text-[#2c4a3a]"}`}>
												{conv.contactName || "Unknown"}
											</span>
											<span className="shrink-0 text-[10px] text-[#9aac9f] tabular-nums">
												{formatSidebarTime(conv.lastMessageAt)}
											</span>
										</div>
										<div className="mt-0.5 flex items-center gap-1.5">
											<ChannelPill channel={conv.lastMessageChannel} />
											<span className={`text-xs truncate ${unread ? "font-medium text-[#3d5e4c]" : "text-[#7d9185]"}`}>
												{conv.lastMessageDirection === "outbound" ? "You: " : ""}
												{conv.lastMessageText || "No messages yet"}
											</span>
										</div>
									</div>
								</button>
							)
						})
					)}
				</div>
			</div>

			{/* ── Contact Picker Modal ── */}
			{showContactPicker && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm" onClick={() => setShowContactPicker(false)}>
					<div
						className="w-[420px] max-h-[520px] flex flex-col rounded-2xl bg-white shadow-2xl border border-[#d8e3db] overflow-hidden"
						onClick={e => e.stopPropagation()}
						style={{ animation: "omni-modal-in 0.2s ease-out" }}
					>
						<style>{`
							@keyframes omni-modal-in {
								from { opacity: 0; transform: translateY(12px) scale(0.97); }
								to { opacity: 1; transform: translateY(0) scale(1); }
							}
						`}</style>
						<div className="flex items-center gap-3 px-5 py-4 border-b border-[#e5eee8] bg-gradient-to-r from-[#f8fbf9] to-white">
							<div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#00401C] to-[#0B6E4F]">
								<Plus className="h-4 w-4 text-white" />
							</div>
							<div>
								<h3 className="text-sm font-bold text-[#00401C]">New Conversation</h3>
								<p className="text-[11px] text-[#7d9185]">Select a contact to start messaging</p>
							</div>
							<button onClick={() => setShowContactPicker(false)} className="ml-auto rounded-lg p-1.5 text-[#7d9185] hover:bg-[#f0f5f2] hover:text-[#00401C] transition-colors">
								<X className="h-4 w-4" />
							</button>
						</div>
						<div className="px-4 py-3 border-b border-[#e5eee8]">
							<div className="relative">
								<Search className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#9aac9f]" />
								<input
									type="text"
									placeholder="Search contacts..."
									value={contactPickerSearch}
									onChange={e => setContactPickerSearch(e.target.value)}
									className="w-full rounded-xl border border-[#dce8e0] bg-[#f7faf8] pr-9 pl-4 py-2 text-sm outline-none placeholder:text-[#afc2b5] focus:border-[#b7cebe] focus:ring-2 focus:ring-[#d8e3db]/40"
									autoFocus
								/>
							</div>
						</div>
						<div className="flex-1 overflow-y-auto">
							{contactPickerLoading ? (
								<div className="flex items-center justify-center py-12">
									<Loader2 className="h-5 w-5 animate-spin text-[#9aac9f]" />
								</div>
							) : filteredPickerContacts.length === 0 ? (
								<div className="py-12 text-center text-sm text-[#9aac9f]">No contacts found.</div>
							) : (
								filteredPickerContacts.map((c: any) => (
									<button
										key={c._id || c.id}
										onClick={() => handleSelectFromPicker(c)}
										className="w-full text-left px-4 py-3 flex items-center gap-3 transition-colors hover:bg-[#f5faf7] border-b border-[#f4f8f5] last:border-b-0"
									>
										<ContactAvatar name={c.name || `${c.firstName || ""} ${c.surname || ""}`.trim()} className="h-9 w-9 text-[11px]" />
										<div className="min-w-0 flex-1">
											<div className="text-sm font-medium text-[#00401C] truncate">
												{c.name || `${c.firstName || ""} ${c.surname || ""}`.trim() || "Unknown contact"}
											</div>
											<div className="text-xs text-[#9aac9f] truncate">{c.emailAddress || c.phoneNumber || "No contact info"}</div>
										</div>
									</button>
								))
							)}
						</div>
					</div>
				</div>
			)}

			{/* ── Chat Area ── */}
			<div className={`flex-1 flex flex-col min-w-0 bg-[#f5f8f6] ${selectedContact ? "flex" : "hidden md:flex"}`}>

				{/* Chat header */}
				<div className="shrink-0 flex items-center gap-3 border-b border-[#e5eee8] bg-white/95 px-4 py-3 backdrop-blur-sm">
					{selectedContact && (
						<button
							onClick={() => { setSelectedContact(""); setSelectedContactName(""); setTimeline([]) }}
							className="md:hidden flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[#f0f5f2] transition-colors shrink-0"
						>
							<ArrowLeft className="h-4 w-4 text-[#5f7267]" />
						</button>
					)}
					{selectedContact ? (
						<div className="flex items-center gap-3 flex-1 min-w-0">
							<ContactAvatar name={selectedContactName} className="h-10 w-10 text-xs" />
							<div className="min-w-0">
								<h3 className="text-sm font-bold text-[#00401C] truncate">{selectedContactName || "Contact"}</h3>
								<p className="text-[11px] text-[#7d9185]">Unified timeline · All channels</p>
							</div>
							<div className="ml-auto shrink-0">
								<InboxAiButton ai={ai} />
							</div>
						</div>
					) : (
						<div className="flex items-center gap-3 flex-1">
							<div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f2f7f4] ring-1 ring-[#d8e3db]">
								<Hash className="h-4.5 w-4.5 text-[#9aac9f]" />
							</div>
							<div>
								<h3 className="text-sm font-bold text-[#00401C]">Omnichannel Inbox</h3>
								<p className="text-[11px] text-[#7d9185]">Select a conversation to get started</p>
							</div>
						</div>
					)}
				</div>

				{/* Messages */}
				<div ref={chatScrollRef} className="flex-1 overflow-y-auto px-4 py-5">
					{!selectedContact ? (
						<div className="flex h-full flex-col items-center justify-center text-center px-6">
							<div className="mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-white shadow-[0_14px_34px_rgba(16,24,40,0.06)] ring-1 ring-[#d8e3db]">
								<MessageCircle className="h-9 w-9 text-[#c5d2c9]" />
							</div>
							<h4 className="text-lg font-bold text-[#00401C]">Your unified inbox</h4>
							<p className="mt-2 max-w-sm text-sm text-[#7d9185]">
								WhatsApp, Email, SMS, and in-app messages — all in one place. Pick a conversation from the left to start.
							</p>
							<button
								onClick={openContactPicker}
								className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#0B6E4F] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:shadow-md active:scale-[0.98]"
							>
								<Plus className="h-4 w-4" />
								New conversation
							</button>
						</div>
					) : loading ? (
						<div className="flex h-full items-center justify-center">
							<div className="flex flex-col items-center gap-3">
								<Loader2 className="h-6 w-6 animate-spin text-[#7d9185]" />
								<span className="text-sm text-[#9aac9f]">Loading messages...</span>
							</div>
						</div>
					) : timeline.length === 0 ? (
						<div className="flex h-full flex-col items-center justify-center text-center px-6">
							<div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white ring-1 ring-[#d8e3db] shadow-sm">
								<SendHorizontal className="h-6 w-6 text-[#c5d2c9]" />
							</div>
							<p className="text-sm font-medium text-[#5f7267]">No messages yet</p>
							<p className="mt-1 text-xs text-[#9aac9f]">Send the first message to start this conversation</p>
						</div>
					) : (
						<div className="mx-auto max-w-3xl space-y-3">
							{timeline.map(event => {
								const isOutbound = event.direction === "outbound"
								const isNote = event.channel === "internal_note"
								const config = channelConfig[event.channel] || channelConfig.native
								const Icon = config.icon
								const isSending = event.status === "sending"

								if (isNote) {
									return (
										<div key={event.id} className="flex justify-center">
											<div className="max-w-[80%] rounded-xl bg-[#F3F4F6] border border-[#E5E7EB] px-4 py-2.5 text-sm text-[#374151]">
												<div className="flex items-center gap-1.5 mb-1 text-[11px] font-medium text-[#4B5563]">
													<StickyNote className="h-3 w-3" />
													Internal Note · {dayjs(event.timestamp).format("MMM D, h:mm A")}
												</div>
												<div className="whitespace-pre-wrap">{event.content.text}</div>
											</div>
										</div>
									)
								}

								return (
									<div key={event.id} className={`flex ${isOutbound ? "justify-end" : "justify-start"}`}>
										<div className={`max-w-[78%] sm:max-w-[65%] ${isSending ? "opacity-70" : ""}`}>
											{/* Channel tag */}
											<div className={`flex items-center gap-1.5 mb-1 text-[11px] text-[#9aac9f] ${isOutbound ? "justify-end" : ""}`}>
												<Icon className={`h-3 w-3 ${config.color}`} />
												<span className="capitalize">{config.label}</span>
												<span>·</span>
												<span>{dayjs(event.timestamp).format("h:mm A")}</span>
												{isSending && <Loader2 className="h-3 w-3 animate-spin" />}
											</div>
											{/* Bubble */}
											<div className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
												isOutbound
													? "bg-gradient-to-br from-[#e7f8d8] to-[#daf1c8] text-[#00401C] rounded-br-md border border-[#d0e6bf]"
													: "bg-white text-[#00401C] rounded-bl-md border border-[#dde8e1]"
											}`}>
												<AiReplyTag msg={event} />
												<div className="whitespace-pre-wrap break-words">{event.content.text}</div>
											</div>
										</div>
									</div>
								)
							})}
							<div ref={chatEndRef} />
						</div>
					)}
				</div>

				{/* ── Composer ── */}
				{selectedContact && (
					<div className="shrink-0 border-t border-[#e5eee8] bg-white">
						{sendError && (
							<div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-600">
								<AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
								<span className="flex-1">{sendError}</span>
								<button onClick={() => setSendError(null)} className="shrink-0 text-red-400 hover:text-red-600"><X className="h-4 w-4" /></button>
							</div>
						)}

						{/* Channel selector row */}
						<div className="hidden sm:flex items-center gap-1.5 px-4 pt-3 pb-1">
							<span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9aac9f] mr-1">Send via</span>
							{channelOptions.map(opt => {
								const isActive = selectedChannel === opt.value
								const Ic = opt.icon
								return (
									<button
										key={opt.value}
										type="button"
										onClick={() => !opt.disabled && setSelectedChannel(opt.value)}
										disabled={opt.disabled}
										className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-all duration-150 ${
											isActive
												? "bg-[#00401C] text-white shadow-sm"
												: opt.disabled
													? "text-[#c5d2c9] cursor-not-allowed"
													: "text-[#5f7267] hover:bg-[#f0f5f2]"
										}`}
										title={opt.disabled ? "Contact has no account on People Power" : ""}
									>
										<Ic className="h-3 w-3" />
										{opt.label}
									</button>
								)
							})}
						</div>

						<InboxSuggestions ai={ai} onPick={(text) => setMessage(text)} className="px-4" />
						<div className="flex items-end gap-2 px-4 py-3">
							{/* Mobile channel picker */}
							<div className="relative shrink-0 sm:hidden">
								<button
									type="button"
									onClick={() => setMobileComposerActionsOpen(prev => !prev)}
									disabled={!selectedContact}
									className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-all ${
										mobileComposerActionsOpen
											? "border-[#0B6E4F] bg-[#e8f0eb] text-[#00401C]"
											: "border-[#d8e3db] bg-[#f6faf7] text-[#5f7267]"
									} disabled:opacity-50`}
								>
									<Paperclip className="h-4.5 w-4.5" />
								</button>
								<div className={`absolute bottom-full left-0 z-40 mb-2 w-[220px] rounded-2xl border border-[#d8e3db] bg-white p-3 shadow-xl transition-all ${
									mobileComposerActionsOpen ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0"
								}`}>
									<label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7d9185]">Send via</label>
									<select
										value={selectedChannel}
										onChange={e => { setSelectedChannel(e.target.value); setMobileComposerActionsOpen(false) }}
										className="w-full rounded-xl border border-[#d8e3db] bg-[#f8fbf9] px-3 py-2 text-sm text-[#00401C] outline-none"
										disabled={!selectedContact}
									>
										{channelOptions.map(opt => (
											<option key={opt.value} value={opt.value} disabled={opt.disabled}>
												{opt.label}{opt.disabled ? " (No Account)" : ""}
											</option>
										))}
									</select>
								</div>
							</div>

							<div className="relative flex-1 min-w-0 flex flex-col">
								{selectedContact && (
									<div className="mb-1">
										<ComposerActionToolbar 
											orgId={orgId} 
											onInsertText={(text) => setMessage(prev => prev ? prev + text : text)} 
										/>
									</div>
								)}
								<ComposerInputWithTemplates
									orgId={orgId}
									value={message}
									onChange={setMessage}
									onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend() } }}
									placeholder={selectedContact ? "Type a message..." : "Select a contact first"}
									className="w-full rounded-xl border border-[#dce8e0] bg-[#f7faf8] px-4 py-2.5 text-sm outline-none transition-all focus:border-[#b7cebe] focus:ring-2 focus:ring-[#d8e3db]/40 disabled:opacity-50"
									disabled={!selectedContact || (selectedChannel === "native" && !contactHasAccount)}
									isTextarea
								/>
							</div>
							<button
								onClick={handleSend}
								disabled={!message.trim() || sending || !selectedContact || (selectedChannel === "native" && !contactHasAccount)}
								className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B6E4F] text-white shadow-sm transition-all hover:shadow-md active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
							>
								{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
							</button>
						</div>
					</div>
				)}
			</div>
		</div>
	)
}
