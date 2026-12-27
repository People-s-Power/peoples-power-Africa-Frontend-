"use client"
import React, { useEffect, useMemo, useState } from "react"
import { useRecoilValue } from "recoil"
import { UserAtom } from "@/atoms/UserAtom"
import { WhatsappConversationList } from "./whatsapp-conversation-list"
import { WhatsappChatView } from "./whatsapp-chat-view"
import { WhatsappTemplateManagement } from "./whatsapp-template-management"
import { WhatsappNewChat } from "./whatsapp-new-chat"
import { WhatsappBroadcast } from "./whatsapp-broadcast"
import { WhatsAppStatusHeader } from "./whatsapp-status-header"
import { MessageSquare, PhoneCall, FileText } from "lucide-react"
import type { Conversation } from "@/types/whatsapp"
import { MessagingTabs } from "../messagingTab"
import { useWhatsAppSocket } from "@/hooks/use-whatsapp-socket"
import { useWhatsAppStatus, useWhatsAppConversations, useConversationAiState, useToggleConversationAiMode } from "@/hooks/use-whatsapp"
import type { ConversationAiMode } from "@/types/whatsapp"
import { toast } from "sonner"

import { useRouter } from "next/router"

export type ViewMode = "conversations" | "templates" | "new-chat" | "broadcast"

interface WhatsappMessageComponentProps {
	orgId?: string
	showTabs?: boolean
}

export default function WhatsappMessageComponent({ orgId, showTabs = true }: WhatsappMessageComponentProps): JSX.Element {
	const user = useRecoilValue(UserAtom)
	const router = useRouter()
	const { query } = router
	const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null)
	const [viewMode, setViewMode] = useState<ViewMode>("conversations")
	const [sidebarWidth, setSidebarWidth] = useState(380)
	const [isResizing, setIsResizing] = useState(false)
	const { data: statusData } = useWhatsAppStatus(orgId)
	const { data: conversationsData } = useWhatsAppConversations(orgId || "")
	const isConnected = useMemo(() => Boolean(statusData?.connected), [statusData?.connected])

	// Global AI toggle state
	const toggleAiMode = useToggleConversationAiMode()
	const [isApplyingGlobalAi, setIsApplyingGlobalAi] = useState(false)
	const [globalAiOverride, setGlobalAiOverride] = useState<boolean | null>(null)
	const liveConversations = conversationsData?.conversations || []
	const firstConversationId = liveConversations[0]?.id
	const { data: firstConversationAiState } = useConversationAiState(firstConversationId, orgId)
	const isModeAiEnabled = (mode: ConversationAiMode) => mode === "AI_ACTIVE" || mode === "AUTO"
	const allConversationsAiEnabled =
		liveConversations.length > 0
			? liveConversations.every((c) => {
					const mode = c.aiMode ?? c.metadata?.aiMode
					return mode ? isModeAiEnabled(mode) : Boolean(c.aiModeEnabled ?? c.metadata?.aiModeEnabled)
				})
			: false
	const fallbackGlobalAiState = firstConversationAiState?.mode
		? isModeAiEnabled(firstConversationAiState.mode)
		: allConversationsAiEnabled
	const isGlobalAiEnabled = globalAiOverride ?? fallbackGlobalAiState

	const handleToggleAllAi = async () => {
		if (liveConversations.length === 0) {
			toast.error("No conversations found to update.")
			return
		}
		const nextEnabled = !isGlobalAiEnabled
		const nextMode: ConversationAiMode = nextEnabled ? "AI_ACTIVE" : "HUMAN_ONLY"
		setGlobalAiOverride(nextEnabled)
		setIsApplyingGlobalAi(true)
		const results = await Promise.allSettled(
			liveConversations.map((c) =>
				toggleAiMode.toggleConversationAiMode({ orgId: orgId!, conversationId: c.id, mode: nextMode })
			)
		)
		setIsApplyingGlobalAi(false)
		setGlobalAiOverride(null)
		const failed = results.filter((r) => r.status === "rejected").length
		const succeeded = results.length - failed
		if (failed === 0) {
			toast.success(nextEnabled ? "AI auto-reply enabled for all conversations." : "AI auto-reply disabled for all conversations.")
		} else if (succeeded === 0) {
			toast.error("Failed to update AI mode for conversations.")
		} else {
			toast.warning(`Updated ${succeeded} conversations. ${failed} failed.`)
		}
	}

	useWhatsAppSocket(user?.id, orgId, !!user?.id && !!orgId)

	useEffect(() => {
		if (query.chat && conversationsData?.conversations && !selectedConversation) {
			const chatId = String(query.chat)
			const found = conversationsData.conversations.find((conversation: any) =>
				String(conversation.id || conversation._id || "") === chatId
			)
			if (found) {
				setSelectedConversation(found)
				setViewMode("conversations")
			}
		}
	}, [query.chat, conversationsData?.conversations, selectedConversation])

	useEffect(() => {
		if (query.phone && conversationsData?.conversations && !selectedConversation) {
			const phone = String(query.phone).replace(/\D/g, "")
			const found = conversationsData.conversations.find(c =>
				c.customerPhone.replace(/\D/g, "") === phone
			)
			if (found) {
				setSelectedConversation(found)
				setViewMode("conversations")
			}
		}
	}, [query.phone, conversationsData?.conversations, selectedConversation])

	useEffect(() => {
		if (!selectedConversation?.id || !conversationsData?.conversations) return
		const latestConversation = conversationsData.conversations.find(
			(conversation) => conversation.id === selectedConversation.id,
		)
		if (!latestConversation) {
			setSelectedConversation(null)
			return
		}
		const hasConversationChanged =
			latestConversation.customerName !== selectedConversation.customerName ||
			latestConversation.lastMessageText !== selectedConversation.lastMessageText ||
			latestConversation.lastMessageAt !== selectedConversation.lastMessageAt ||
			latestConversation.unreadCount !== selectedConversation.unreadCount ||
			latestConversation.status !== selectedConversation.status ||
			latestConversation.updatedAt !== selectedConversation.updatedAt ||
			latestConversation.aiMode !== selectedConversation.aiMode
		if (hasConversationChanged) {
			setSelectedConversation(latestConversation)
		}
	}, [conversationsData?.conversations, selectedConversation])

	useEffect(() => {
		setSelectedConversation(null)
		setViewMode("conversations")
	}, [orgId])

	useEffect(() => {
		if (!isConnected) {
			setSelectedConversation(null)
			setViewMode("conversations")
		}
	}, [isConnected])

	useEffect(() => {
		if (!isResizing) return

		const handleMouseMove = (event: MouseEvent) => {
			const nextWidth = Math.min(Math.max(event.clientX - 180, 300), 520)
			setSidebarWidth(nextWidth)
		}

		const handleMouseUp = () => setIsResizing(false)

		window.addEventListener("mousemove", handleMouseMove)
		window.addEventListener("mouseup", handleMouseUp)

		return () => {
			window.removeEventListener("mousemove", handleMouseMove)
			window.removeEventListener("mouseup", handleMouseUp)
		}
	}, [isResizing])

	const handleViewChange = (mode: ViewMode) => {
		setViewMode(mode)
		setSelectedConversation(null)
	}

	const handleChatStarted = () => {
		setViewMode("conversations")
	}

	useEffect(() => {
		if (!isResizing) return
		const previousUserSelect = document.body.style.userSelect
		const previousCursor = document.body.style.cursor
		document.body.style.userSelect = "none"
		document.body.style.cursor = "col-resize"

		return () => {
			document.body.style.userSelect = previousUserSelect
			document.body.style.cursor = previousCursor
		}
	}, [isResizing])

	if (!user?.id || !orgId) {
		return (
			<div className={`flex items-center justify-center ${showTabs ? "h-[calc(100vh-64px)]" : "h-full min-h-0"}`}>
				<p className="text-muted-foreground">Please select an organization to access WhatsApp.</p>
			</div>
		)
	}

	if (!isConnected) {
		return (
			<div>
				{showTabs ? <MessagingTabs enableExternalChannels orgIdForExternalChannels={orgId} /> : null}
				<div className={`flex items-center justify-center p-6 text-center ${showTabs ? "h-[calc(100vh-165px)]" : "h-full min-h-0"}`}>
					<div>
						<h2 className="text-xl font-bold mb-2">Connect WhatsApp to continue</h2>
						<p className="text-muted-foreground">This organization does not have an active WhatsApp channel yet.</p>
					</div>
				</div>
			</div>
		)
	}

	return (
		<div className={showTabs ? "" : "h-full min-h-0"}>
			{showTabs ? <MessagingTabs enableExternalChannels orgIdForExternalChannels={orgId} /> : null}
			<div className={`flex w-full flex-col overflow-hidden bg-background ${showTabs ? "h-[calc(100vh-165px)]" : "h-full min-h-0"}`}>
				<div className="hidden lg:block">
					<WhatsAppStatusHeader orgId={orgId} />
				</div>

				<div className="relative flex min-h-0 flex-1 overflow-hidden">
					{/* Sidebar - hide on mobile when a conversation is selected */}
					{viewMode === "conversations" && (
						<div
							className={`h-full shrink-0 overflow-hidden border-r lg:block ${selectedConversation ? "hidden" : "block w-full lg:w-auto"}`}
							style={
								typeof window !== "undefined"
									? window.innerWidth >= 1024
										? { width: `${sidebarWidth}px`, maxWidth: `${sidebarWidth}px`, minWidth: 0 }
										: undefined
									: { width: `${sidebarWidth}px`, maxWidth: `${sidebarWidth}px`, minWidth: 0 }
							}
						>
							<WhatsappConversationList
								orgId={orgId}
								selectedConversationId={selectedConversation?.id}
								onSelectConversation={setSelectedConversation}
								onViewTemplates={() => handleViewChange("templates")}
								onStartNewChat={() => handleViewChange("new-chat")}
								onStartBroadcast={() => handleViewChange("broadcast")}
								onToggleAi={handleToggleAllAi}
								isAiEnabled={isGlobalAiEnabled}
								isAiPending={isApplyingGlobalAi || toggleAiMode.isPending}
							/>
						</div>
					)}
					{viewMode === "conversations" ? (
						<div
							role="separator"
							aria-orientation="vertical"
							aria-label="Resize conversation list"
							onMouseDown={() => setIsResizing(true)}
							className="relative hidden w-2 shrink-0 cursor-col-resize bg-transparent lg:block"
						>
							<div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[#d8e3db]" />
						</div>
					) : null}

					{/* Main Content - show on mobile when conversation selected, always on desktop */}
					<div className={`relative flex-1 min-w-0 h-full min-h-0 overflow-hidden ${viewMode === "conversations" && !selectedConversation ? "hidden lg:block" : "block"}`}>
						{viewMode === "templates" && (
							<div className="h-full flex flex-col">
								<WhatsappTemplateManagement orgId={orgId} onBack={() => handleViewChange("conversations")} />
								<button
									onClick={() => handleViewChange("conversations")}
									className="sm:hidden fixed bottom-4 left-4 bg-primary text-primary-foreground px-4 py-2 rounded-full shadow-lg font-medium text-sm"
								>
									← Back to Chats
								</button>
							</div>
						)}

						{viewMode === "new-chat" && (
							<div className="h-full flex flex-col">
								<WhatsappNewChat orgId={orgId} onChatStarted={handleChatStarted} />
								<button
									onClick={() => handleViewChange("conversations")}
									className="sm:hidden fixed bottom-4 left-4 bg-primary text-primary-foreground px-4 py-2 rounded-full shadow-lg font-medium text-sm"
								>
									← Back to Chats
								</button>
							</div>
						)}

						{viewMode === "broadcast" && (
							<div className="h-full flex flex-col">
								<WhatsappBroadcast orgId={orgId} onBack={() => handleViewChange("conversations")} />
								<button
									onClick={() => handleViewChange("conversations")}
									className="sm:hidden fixed bottom-4 left-4 bg-primary text-primary-foreground px-4 py-2 rounded-full shadow-lg font-medium text-sm"
								>
									← Back to Chats
								</button>
							</div>
						)}

						{viewMode === "conversations" && (
							<div className="h-full min-h-0">
								<div className="flex h-full min-h-0 flex-col items-center justify-center p-8 text-center">
									<div className="mb-6 rounded-full bg-primary/5 p-8 dark:bg-zinc-800">
										<MessageSquare className="h-16 w-16 text-primary opacity-20" />
									</div>
									<h2 className="mb-2 text-2xl font-bold">Your WhatsApp Messages</h2>
									<p className="mx-auto max-w-md text-muted-foreground">
										Select a conversation from the list to view messages and reply to your customers.
									</p>
									<div className="mx-auto mt-8 grid max-w-lg grid-cols-2 gap-4 text-left">
										<div className="rounded-xl border bg-card p-4">
											<div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/30">
												<PhoneCall className="h-4 w-4 text-emerald-600" />
											</div>
											<h4 className="mb-1 text-sm font-semibold">Direct Chat</h4>
											<p className="text-xs text-muted-foreground">Standard messages work within a 24-hour window.</p>
										</div>
										<div className="rounded-xl border bg-card p-4">
											<div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-900/30">
												<FileText className="h-4 w-4 text-blue-600" />
											</div>
											<h4 className="mb-1 text-sm font-semibold">Meta Templates</h4>
											<p className="text-xs text-muted-foreground">Use approved templates for proactive outreach.</p>
										</div>
									</div>
								</div>
								{selectedConversation ? (
									<div className="absolute inset-0 z-20 flex min-h-0 flex-col overflow-hidden bg-white lg:inset-3 lg:rounded-2xl lg:border lg:border-[#d8e3db] lg:bg-white/70 lg:shadow-2xl lg:backdrop-blur-sm">
										<WhatsappChatView orgId={orgId} conversation={selectedConversation} onClose={() => setSelectedConversation(null)} />
									</div>
								) : null}
							</div>
						)}
					</div>
				</div>
			</div>
		</div>
	)
}
