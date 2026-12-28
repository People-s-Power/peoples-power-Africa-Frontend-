"use client" 

import type React from "react"

import { useState, useEffect, useRef, useMemo } from "react"
import {
	useWhatsAppMessages,
	useSendWhatsAppMessage,
	useUpdateConversationName,
	useClearUnreadCount,
} from "@/hooks/use-whatsapp"
import { useAppointmentLinks } from "@/hooks/use-appointment-links"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Send, Loader2, Phone, User, Clock, AlertCircle, Check, X, FileText, Zap, Search, CalendarPlus, Paperclip, Plus, Pencil } from "lucide-react"
import { formatMessageTime, formatMessageTimeFull } from "@/utils/format-message-time"
import { WhatsappTemplateSelector } from "./whatsapp-template-selector"
import { cn } from "@/lib/utils"
import type { Conversation } from "@/types/whatsapp"
import { toast } from "sonner"
import { ConvertOpportunityModal } from "@/components/crm/ConvertOpportunityModal"
import { ComposerInputWithTemplates } from "@/components/omnichannel/ComposerInputWithTemplates"
import axios from "axios"
import { SERVER_URL } from "utils/constants"
import { AiReplyTag, InboxAiButton, InboxSuggestions, useInboxAi } from "@/components/inbox/InboxAi"
import { toChatItems } from "@/components/inbox/inboxUtils"

interface QuickReply {
	_id: string
	shortcut: string
	content: string
}

interface WhatsappChatViewProps {
	orgId: string
	conversation: Conversation
	onClose?: () => void
}

export function WhatsappChatView({ orgId, conversation, onClose }: WhatsappChatViewProps): React.ReactElement {
	const { data, isLoading } = useWhatsAppMessages(conversation.id, orgId)
	const sendMessage = useSendWhatsAppMessage()
	const updateName = useUpdateConversationName()
	const [inputText, setInputText] = useState("")
	const [templateSelectorOpen, setTemplateSelectorOpen] = useState(false)
	const [isEditingName, setIsEditingName] = useState(false)
	const [convertOpen, setConvertOpen] = useState(false)
	const clearUnread = useClearUnreadCount()
	const [displayName, setDisplayName] = useState(conversation.customerName || "")
	const [newName, setNewName] = useState(conversation.customerName || "")
	const [sendError, setSendError] = useState<{ message: string; is24hError?: boolean } | null>(null)
	const [mobileToolsOpen, setMobileToolsOpen] = useState(false)
	const scrollRef = useRef<HTMLDivElement>(null)

	// Quick reply picker state
	const [quickReplies, setQuickReplies] = useState<QuickReply[]>([])
	const [qrPickerOpen, setQrPickerOpen] = useState(false)
	const [qrSearch, setQrSearch] = useState("")
	const qrPickerRef = useRef<HTMLDivElement>(null)
	const qrButtonRef = useRef<HTMLButtonElement>(null)
	const [qrCreateOpen, setQrCreateOpen] = useState(false)
	const [qrNewShortcut, setQrNewShortcut] = useState("")
	const [qrNewContent, setQrNewContent] = useState("")
	const [qrSaving, setQrSaving] = useState(false)

	// Appointment link picker state
	const { data: appointmentLinks = [] } = useAppointmentLinks(orgId)
	const [apptPickerOpen, setApptPickerOpen] = useState(false)
	const apptPickerRef = useRef<HTMLDivElement>(null)
	const apptButtonRef = useRef<HTMLButtonElement>(null)

	const messages = useMemo(() => {
		const items = data?.messages || []
		return [...items].sort((left, right) => {
			const leftTime = new Date(left.timestamp || left.createdAt || 0).getTime()
			const rightTime = new Date(right.timestamp || right.createdAt || 0).getTime()
			if (leftTime !== rightTime) return leftTime - rightTime
			return String(left.id || "").localeCompare(String(right.id || ""))
		})
	}, [data?.messages])

	// The one ✨ AI button (WhatsApp auto-reply for this organisation + Suggested replies) and its chips.
	const aiItems = useMemo(() => toChatItems(messages, { id: (m) => m?.id, text: (m) => m?.body, mine: (m) => m?.direction === "outbound" }), [messages])
	const ai = useInboxAi({ orgId: orgId || null, accountId: orgId, channel: "whatsapp", conversationKey: conversation?.id ? String(conversation.id) : null, items: aiItems })

	useEffect(() => {
		const nextName = conversation.customerName || ""
		setDisplayName(nextName)
		if (!isEditingName) {
			setNewName(nextName)
		}
	}, [conversation.customerName, isEditingName])

	useEffect(() => {
		if (!orgId) return
		const fetchQuickReplies = async () => {
			try {
				const { data } = await axios.get(`${SERVER_URL}/api/v5/omnichannel/quick-replies?orgId=${orgId}`, {
					headers: { "x-acting-as": `org:${orgId}` }
				})
				if (data.success) setQuickReplies(data.data)
			} catch { /* silent */ }
		}
		fetchQuickReplies()
	}, [orgId])

	// Close quick reply picker on outside click
	useEffect(() => {
		if (!qrPickerOpen) return
		const handleClick = (e: MouseEvent) => {
			if (
				qrPickerRef.current && !qrPickerRef.current.contains(e.target as Node) &&
				qrButtonRef.current && !qrButtonRef.current.contains(e.target as Node)
			) {
				setQrPickerOpen(false)
				setQrSearch("")
			}
		}
		document.addEventListener("mousedown", handleClick)
		return () => document.removeEventListener("mousedown", handleClick)
	}, [qrPickerOpen])

	// Close appointment picker on outside click
	useEffect(() => {
		if (!apptPickerOpen) return
		const handleClick = (e: MouseEvent) => {
			if (
				apptPickerRef.current && !apptPickerRef.current.contains(e.target as Node) &&
				apptButtonRef.current && !apptButtonRef.current.contains(e.target as Node)
			) {
				setApptPickerOpen(false)
			}
		}
		document.addEventListener("mousedown", handleClick)
		return () => document.removeEventListener("mousedown", handleClick)
	}, [apptPickerOpen])

	const filteredQr = quickReplies.filter(r => {
		if (!qrSearch.trim()) return true
		const q = qrSearch.toLowerCase()
		return r.shortcut.toLowerCase().includes(q) || r.content.toLowerCase().includes(q)
	})

	const insertQuickReply = (content: string) => {
		setInputText(prev => prev ? prev + content : content)
		setQrPickerOpen(false)
		setQrSearch("")
		setQrCreateOpen(false)
		setMobileToolsOpen(false)
	}

	const handleCreateQuickReply = async () => {
		if (!qrNewShortcut.trim() || !qrNewContent.trim()) return
		try {
			setQrSaving(true)
			const { data } = await axios.post(`${SERVER_URL}/api/v5/omnichannel/quick-replies`, {
				orgId, shortcut: qrNewShortcut.trim().replace(/\s/g, '').toLowerCase(), content: qrNewContent.trim()
			}, { headers: { "x-acting-as": `org:${orgId}` } })
			if (data.success || data.data) {
				const refreshed = await axios.get(`${SERVER_URL}/api/v5/omnichannel/quick-replies?orgId=${orgId}`, {
					headers: { "x-acting-as": `org:${orgId}` }
				})
				if (refreshed.data.success) setQuickReplies(refreshed.data.data)
			}
			setQrCreateOpen(false)
			setQrNewShortcut("")
			setQrNewContent("")
			toast.success("Quick reply created")
		} catch (err: unknown) {
			const e = err as { response?: { data?: { message?: string } } }
			toast.error(e.response?.data?.message || "Failed to create quick reply")
		} finally {
			setQrSaving(false)
		}
	}

	const insertAppointmentLink = (slug: string) => {
		const link = `${window.location.origin}/book/${orgId}?link=${slug}`
		setInputText(prev => prev ? prev + " " + link : link)
		setApptPickerOpen(false)
		setMobileToolsOpen(false)
	}

	// Scroll to bottom on new messages
	useEffect(() => {
		if (scrollRef.current) {
			const scrollContainer = scrollRef.current.querySelector("[data-radix-scroll-area-viewport]")
			if (scrollContainer) {
				scrollContainer.scrollTop = scrollContainer.scrollHeight

				if (conversation.unreadCount > 0 && !clearUnread.isPending) {
					clearUnread.clearUnreadCount({
						orgId,
						conversationId: conversation.id,
					})
				}
			}
		}
	}, [messages])

	const handleSendMessage = async (e: React.FormEvent) => {
		e.preventDefault()
		if (!inputText.trim() || sendMessage.isPending) return

		try {
			await sendMessage.mutateAsync({
				orgId,
				conversationId: conversation.id,
				body: inputText,
			})
			setInputText("")
			setSendError(null)
		} catch (error: unknown) {
			const err = error as { message?: string; status?: number }
			if ((err.message && err.message.includes("24-hour window")) || err.status === 400) {
				setSendError({ message: "Outside 24-hour window. Please use a template message.", is24hError: true })
			} else {
				setSendError({ message: err.message || "Failed to send message" })
			}
		}
	}

	const handleUpdateName = async () => {
		if (!newName.trim() || updateName.isPending) return

		try {
			const normalizedName = newName.trim()
			await updateName.updateConversationName({
				orgId,
				conversationId: conversation.id,
				newName: normalizedName,
			})
			setDisplayName(normalizedName)
			setNewName(normalizedName)
			setIsEditingName(false)
			toast.success("Success", {
				description: "Contact name updated successfully",
			})
		} catch (error: unknown) {
			const err = error as { message?: string }
			toast.error("Error", {
				description: err.message || "Failed to update name",
			})
		}
	}

	return (
		<div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#eef4ef] dark:bg-zinc-950 lg:rounded-2xl lg:border lg:border-[#d8e3db] dark:lg:border-zinc-800">
			{/* Header */}
			<div className="z-10 flex flex-wrap items-center justify-between gap-y-2 border-b border-[#d8e3db] bg-white/95 p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
				<div className="flex min-w-[10rem] flex-1 items-center gap-3">
					<Avatar className="h-10 w-10 shrink-0 border border-border">
						<AvatarImage src={conversation.metadata.customerProfilePicUrl || "/placeholder.svg"} />
						<AvatarFallback className="bg-primary/10 text-primary">
							<User className="h-5 w-5" />
						</AvatarFallback>
					</Avatar>
					<div className="min-w-0 flex-1 space-y-1">
						{isEditingName ? (
							<div className="flex items-center gap-2 max-w-[200px] sm:max-w-[300px]">
								<Input
									value={newName}
									onChange={(e) => setNewName(e.target.value)}
									className="h-8 text-sm py-0"
									autoFocus
									onKeyDown={(e) => {
										if (e.key === "Enter") handleUpdateName()
										if (e.key === "Escape") {
											setNewName(displayName)
											setIsEditingName(false)
										}
									}}
								/>
								<Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={handleUpdateName}>
									{updateName.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
								</Button>
								<Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={() => { setNewName(displayName); setIsEditingName(false) }}>
									<X className="h-4 w-4" />
								</Button>
							</div>
						) : (
							<div className="flex items-center gap-2">
								<h3 className="font-semibold text-sm leading-tight truncate">{displayName || conversation.customerPhone}</h3>
								<Button
									variant="ghost"
									size="icon"
									className="h-7 w-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
									onClick={() => {
										setNewName(displayName || "")
										setIsEditingName(true)
									}}
									aria-label="Edit customer name"
								>
									<Pencil className="h-3.5 w-3.5" />
								</Button>
								<Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-normal capitalize">
									{conversation.status}
								</Badge>
							</div>
						)}
						{displayName ? (
							<div className="mt-0.5 flex items-center gap-1.5">
								<Phone className="h-3 w-3 text-muted-foreground" />
								<span className="text-[11px] text-muted-foreground">{conversation.customerPhone}</span>
							</div>
						) : null}
					</div>
				</div>
				<div className="ml-auto flex shrink-0 items-center gap-2">
					<InboxAiButton ai={ai} />
					<Button variant="secondary" size="sm" className="h-8" onClick={() => setConvertOpen(true)}>
						Save as lead
					</Button>
					{onClose ? (
						<Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 rounded-full" onClick={onClose}>
							<X className="h-4 w-4" />
						</Button>
					) : null}
				</div>
			</div>

			<ConvertOpportunityModal
				open={convertOpen}
				onOpenChange={setConvertOpen}
				orgId={orgId}
				source={{
					channel: "whatsapp",
					externalThreadId: String(conversation.id),
					suggestedTitle: `WhatsApp: ${displayName || conversation.customerPhone}`,
					contact: { name: displayName || undefined, phone: conversation.customerPhone || undefined },
					metadata: { conversationId: conversation.id },
				}}
			/>

			{/* Messages Area */}
			<ScrollArea className="min-h-0 flex-1 p-3 sm:p-4" ref={scrollRef}>
				<div className="mx-auto max-w-4xl space-y-4 py-3 sm:py-4">
					{isLoading ? (
						<div className="flex items-center justify-center py-20">
							<Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
						</div>
					) : messages.length === 0 ? (
						<div className="flex flex-col items-center justify-center py-20 text-center text-muted-foreground">
							<div className="bg-white/50 dark:bg-zinc-800/50 p-4 rounded-full mb-4">
								<Send className="h-8 w-8 opacity-20" />
							</div>
							<p>No messages yet. Send a template message to start the conversation.</p>
						</div>
					) : (
						messages.map((msg) => (
							<div key={msg.id} className={cn("flex w-full mb-2", msg.direction === "outbound" ? "justify-end" : "justify-start")}>
								<div
									className={cn(
										"max-w-[88%] sm:max-w-[70%] px-3 py-2 rounded-2xl shadow-sm text-sm border",
										msg.direction === "outbound"
											? "bg-[#def8ca] border-[#cfe6bf] dark:bg-emerald-900/40 dark:border-emerald-800/60 text-foreground rounded-tr-md"
											: "bg-white border-[#dce6de] dark:bg-zinc-800 dark:border-zinc-700 text-foreground rounded-tl-md",
									)}
								>
									<AiReplyTag msg={msg} />
									<p className="whitespace-pre-wrap">{msg.body}</p>
									<div className="mt-1 flex items-center justify-end gap-1">
										<span
											className="text-[10px] text-muted-foreground/70 cursor-default whitespace-nowrap"
											title={formatMessageTimeFull(msg.timestamp)}
										>
											{formatMessageTime(msg.timestamp)}
										</span>
										{msg.direction === "outbound" && (
											<span className="text-[10px]">
												{msg.status === "read" && <span className="text-blue-500">✓✓</span>}
												{msg.status === "delivered" && <span className="text-muted-foreground">✓✓</span>}
												{msg.status === "sent" && <span className="text-muted-foreground">✓</span>}
												{msg.status === "failed" && <AlertCircle className="h-3 w-3 text-destructive" />}
											</span>
										)}
									</div>
								</div>
							</div>
						))
					)}
				</div>
			</ScrollArea>

			{/* Composer Area */}
			<div className="bg-white/95 dark:bg-zinc-900 border-t border-[#d8e3db] dark:border-zinc-800 z-10">
				<div className="mx-auto max-w-4xl px-2 pt-2 pb-2 sm:px-4">
					{sendError && (
						<div className="mb-2 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-sm text-red-600">
							<AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
							<div className="flex-1">
								<span className="block">{sendError.message}</span>
								{sendError.is24hError && (
									<button 
										type="button" 
										onClick={() => { setTemplateSelectorOpen(true); setSendError(null); }}
										className="mt-1 text-xs font-medium text-red-700 hover:text-red-800 hover:underline"
									>
										Use Template
									</button>
								)}
							</div>
							<button type="button" onClick={() => setSendError(null)} className="shrink-0 text-red-400 hover:text-red-600">
								<X className="h-4 w-4" />
							</button>
						</div>
					)}
					<InboxSuggestions ai={ai} onPick={(text) => setInputText(text)} />
					<form onSubmit={handleSendMessage} className="relative flex w-full min-w-0 items-end gap-2">
						{/* Mobile action tray */}
						<div className="relative shrink-0 pb-0.5 lg:hidden">
							<button
								type="button"
								onClick={() => setMobileToolsOpen(prev => !prev)}
								className={cn(
									"flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-150 active:scale-95",
									mobileToolsOpen
										? "border-[#0B6E4F] bg-[#e8f0eb] text-[#00401C] shadow-sm"
										: "border-[#d8e3db] bg-[#f6faf7] text-[#5f7267]"
								)}
								aria-label="Open composer actions"
								aria-expanded={mobileToolsOpen}
							>
								<Paperclip className="h-4 w-4" />
							</button>

							<div
								className={cn(
									"absolute bottom-full left-0 z-40 mb-2 flex origin-bottom items-center gap-2 rounded-2xl border border-[#d8e3db] bg-white/95 p-2 shadow-[0_18px_45px_rgba(23,55,40,0.18)] backdrop-blur transition-all duration-200",
									mobileToolsOpen ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-3 scale-95 opacity-0"
								)}
							>
								<button
									type="button"
									onClick={() => { setTemplateSelectorOpen(true); setMobileToolsOpen(false) }}
									className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f6faf7] text-[#5f7267] ring-1 ring-[#d8e3db]"
									aria-label="Template message"
								>
									<FileText className="h-4 w-4" />
								</button>
								<button
									ref={qrButtonRef}
									type="button"
									onClick={() => { setQrPickerOpen(prev => !prev); setApptPickerOpen(false); setQrSearch("") }}
									className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f6faf7] text-[#5f7267] ring-1 ring-[#d8e3db]"
									aria-label="Quick replies"
								>
									<Zap className="h-4 w-4" />
								</button>
								<button
									ref={apptButtonRef}
									type="button"
									onClick={() => { setApptPickerOpen(prev => !prev); setQrPickerOpen(false) }}
									className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f6faf7] text-[#5f7267] ring-1 ring-[#d8e3db]"
									aria-label="Appointment link"
								>
									<CalendarPlus className="h-4 w-4" />
								</button>
							</div>
						</div>

						{/* Compact toolbar: icon buttons horizontally beside the textarea */}
						<TooltipProvider delayDuration={200}>
							<div className="flex items-center gap-1 shrink-0 pb-0.5">
								<Tooltip>
									<TooltipTrigger asChild>
										<button
											type="button"
											onClick={() => setTemplateSelectorOpen(true)}
											className="hidden lg:flex items-center justify-center w-8 h-8 rounded-lg border border-[#d8e3db] bg-[#f6faf7] text-[#5f7267] hover:bg-[#e8f0eb] hover:text-[#00401C] hover:border-[#b7cebe] transition-all duration-150 active:scale-95"
										>
											<FileText className="h-4 w-4" />
										</button>
									</TooltipTrigger>
									<TooltipContent side="top" className="text-xs">Template Message</TooltipContent>
								</Tooltip>

								<div className="relative">
									<Tooltip>
										<TooltipTrigger asChild>
											<button
												ref={qrButtonRef}
												type="button"
												onClick={() => { setQrPickerOpen(prev => !prev); setQrSearch("") }}
												className={cn(
													"hidden lg:flex items-center justify-center w-8 h-8 rounded-lg border transition-all duration-150 active:scale-95",
													qrPickerOpen
														? "border-[#0B6E4F] bg-[#e8f0eb] text-[#00401C] shadow-sm"
														: "border-[#d8e3db] bg-[#f6faf7] text-[#5f7267] hover:bg-[#e8f0eb] hover:text-[#00401C] hover:border-[#b7cebe]"
												)}
											>
												<Zap className="h-4 w-4" />
											</button>
										</TooltipTrigger>
										<TooltipContent side="top" className="text-xs">Quick Replies</TooltipContent>
									</Tooltip>

									{/* Quick Reply Picker Panel */}
									{qrPickerOpen && (
										<div
											ref={qrPickerRef}
											className="absolute bottom-full left-0 mb-2 w-[min(300px,calc(100vw-24px))] bg-white dark:bg-zinc-900 rounded-xl border border-[#d8e3db] dark:border-zinc-700 shadow-xl overflow-hidden z-50"
											style={{ animation: "qr-composer-pop 0.18s ease-out" }}
										>
											<style>{`
												@keyframes qr-composer-pop {
													from { opacity: 0; transform: translateY(6px) scale(0.97); }
													to { opacity: 1; transform: translateY(0) scale(1); }
												}
											`}</style>
											{/* Header */}
											<div className="flex items-center gap-2 px-3 py-2.5 border-b border-[#e8f0eb] bg-[#f8fbf9]">
												<Zap className="h-3.5 w-3.5 text-[#0B6E4F]" />
												<span className="text-xs font-semibold text-[#00401C]">Quick Replies</span>
												<span className="text-[10px] text-[#8fa398] font-medium">{quickReplies.length} saved</span>
												<button
													type="button"
													onClick={() => { setQrCreateOpen(true); setQrPickerOpen(false) }}
													className="ml-auto flex items-center justify-center h-5 w-5 rounded-md bg-[#e8f0eb] text-[#0B6E4F] hover:bg-[#0B6E4F] hover:text-white transition-all duration-150"
													aria-label="New quick reply"
													title="New quick reply"
												>
													<Plus className="h-3 w-3" />
												</button>
											</div>
											{/* Search */}
											{quickReplies.length > 3 && (
												<div className="px-3 py-2 border-b border-[#e8f0eb]">
													<div className="relative">
														<Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8fa398]" />
														<input
															type="text"
															value={qrSearch}
															onChange={e => setQrSearch(e.target.value)}
															placeholder="Search replies..."
															className="w-full rounded-lg border border-[#e3ece5] bg-white pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[#b7cebe] focus:ring-1 focus:ring-[#c8ddcf]/30 transition-all placeholder:text-[#b0c4b8]"
															autoFocus
														/>
													</div>
												</div>
											)}
											{/* List */}
											<div className="max-h-[240px] overflow-y-auto">
												{filteredQr.length > 0 ? (
													filteredQr.map(reply => (
														<button
															key={reply._id}
															type="button"
															onClick={() => insertQuickReply(reply.content)}
															className="w-full text-left px-3 py-2.5 hover:bg-[#f0f6f2] transition-colors duration-100 border-b border-[#f0f4f1] last:border-b-0 group"
														>
															<div className="flex items-center justify-between mb-0.5">
																<span className="font-mono text-[11px] font-semibold text-[#0B6E4F] bg-[#e8f0eb] px-1.5 py-0.5 rounded">
																	/{reply.shortcut}
																</span>
																<span className="text-[10px] text-[#b0c4b8] group-hover:text-[#5f7267] transition-colors">
																	click to insert
																</span>
															</div>
															<div className="text-xs text-[#5f7267] line-clamp-2 leading-relaxed mt-1">
																{reply.content}
															</div>
														</button>
													))
												) : (
													<div className="px-3 py-6 text-center">
														<div className="text-xs text-[#8fa398]">
															{quickReplies.length === 0 ? "No quick replies created yet" : `No match for "${qrSearch}"`}
														</div>
													</div>
												)}
											</div>
											{/* Footer hint */}
											<div className="px-3 py-1.5 border-t border-[#e8f0eb] bg-[#f8fbf9]">
												<span className="text-[10px] text-[#8fa398]">
													💡 Type <span className="font-mono bg-[#e8f0eb] px-1 rounded">/</span> in the composer for inline access
												</span>
											</div>
										</div>
									)}
								</div>

								<div className="relative">
									<Tooltip>
										<TooltipTrigger asChild>
											<button
												ref={apptButtonRef}
												type="button"
												onClick={() => setApptPickerOpen(prev => !prev)}
												className={cn(
													"hidden lg:flex items-center justify-center w-8 h-8 rounded-lg border transition-all duration-150 active:scale-95",
													apptPickerOpen
														? "border-[#0B6E4F] bg-[#e8f0eb] text-[#00401C] shadow-sm"
														: "border-[#d8e3db] bg-[#f6faf7] text-[#5f7267] hover:bg-[#e8f0eb] hover:text-[#00401C] hover:border-[#b7cebe]"
												)}
											>
												<CalendarPlus className="h-4 w-4" />
											</button>
										</TooltipTrigger>
										<TooltipContent side="top" className="text-xs">Appointment Link</TooltipContent>
									</Tooltip>

									{/* Appointment Link Picker Panel */}
									{apptPickerOpen && (
										<div
											ref={apptPickerRef}
											className="absolute bottom-full left-0 mb-2 w-[min(300px,calc(100vw-24px))] bg-white dark:bg-zinc-900 rounded-xl border border-[#d8e3db] dark:border-zinc-700 shadow-xl overflow-hidden z-50"
											style={{ animation: "qr-composer-pop 0.18s ease-out" }}
										>
											{/* Header */}
											<div className="flex items-center gap-2 px-3 py-2.5 border-b border-[#e8f0eb] bg-[#f8fbf9]">
												<CalendarPlus className="h-3.5 w-3.5 text-[#0B6E4F]" />
												<span className="text-xs font-semibold text-[#00401C]">Booking Links</span>
												<span className="ml-auto text-[10px] text-[#8fa398] font-medium">{appointmentLinks.length} available</span>
											</div>
											
											{/* List */}
											<div className="max-h-[240px] overflow-y-auto">
												{appointmentLinks.length > 0 ? (
													appointmentLinks.map(link => (
														<button
															key={link._id}
															type="button"
															onClick={() => insertAppointmentLink(link.slug)}
															className="w-full text-left px-3 py-2.5 hover:bg-[#f0f6f2] transition-colors duration-100 border-b border-[#f0f4f1] last:border-b-0 group"
														>
															<div className="flex items-center justify-between mb-0.5">
																<span className="font-semibold text-xs text-[#0B6E4F] truncate max-w-[180px]">
																	{link.title}
																</span>
																<span className="text-[10px] text-[#b0c4b8] group-hover:text-[#5f7267] transition-colors">
																	click to insert
																</span>
															</div>
															{link.description && (
																<div className="text-[10px] text-[#5f7267] line-clamp-1 mt-0.5">
																	{link.description}
																</div>
															)}
															<div className="flex items-center gap-2 mt-1.5">
																<span className="text-[9px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">
																	{link.duration}m
																</span>
																<span className="text-[9px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">
																	{link.paymentSettings?.requirePayment ? 'Paid' : 'Free'}
																</span>
															</div>
														</button>
													))
												) : (
													<div className="px-3 py-6 text-center">
														<div className="text-xs text-[#8fa398]">
															No booking links found. Create one in Settings.
														</div>
													</div>
												)}
											</div>
										</div>
									)}
								</div>
							</div>
						</TooltipProvider>

						{/* Textarea */}
						<ComposerInputWithTemplates
							orgId={orgId}
							value={inputText}
							onChange={setInputText}
							placeholder="Type a message..."
							className="flex-1 min-h-[40px] max-h-[120px] rounded-xl border border-[#d3dfd6] bg-muted/40 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30 focus:border-[#b7cebe] disabled:opacity-50 transition-all"
							disabled={sendMessage.isPending}
							isTextarea
						/>

						{/* Send button */}
						<div className="pb-0.5">
							<Button type="submit" size="icon" disabled={!inputText.trim() || sendMessage.isPending} className="rounded-full shrink-0 h-9 w-9 bg-primary hover:bg-primary/90 transition-all">
								{sendMessage.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" color="gray" />}
							</Button>
						</div>
					</form>
					<p className="text-[10px] text-center text-muted-foreground mt-1.5 flex items-center justify-center gap-1">
						<Clock className="h-3 w-3" />
						Standard messages are only allowed within 24 hours of the customer&apos;s last message.
					</p>
				</div>
			</div>

			<WhatsappTemplateSelector orgId={orgId} customerPhone={conversation.customerPhone} open={templateSelectorOpen} onOpenChange={setTemplateSelectorOpen} />

			{/* New Quick Reply Modal */}
			{qrCreateOpen && (
				<div
					className="fixed inset-0 z-[60] flex items-center justify-center p-4"
					style={{ animation: "qr-overlay-fade 0.15s ease-out" }}
				>
					<style>{`
						@keyframes qr-overlay-fade {
							from { opacity: 0; }
							to { opacity: 1; }
						}
						@keyframes qr-modal-pop {
							from { opacity: 0; transform: translateY(10px) scale(0.97); }
							to { opacity: 1; transform: translateY(0) scale(1); }
						}
					`}</style>
					{/* Backdrop */}
					<div
						className="absolute inset-0 bg-black/40 backdrop-blur-sm"
						onClick={() => { setQrCreateOpen(false); setQrNewShortcut(""); setQrNewContent("") }}
					/>
					{/* Dialog */}
					<div
						className="relative w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl overflow-hidden"
						style={{ animation: "qr-modal-pop 0.2s ease-out" }}
					>
						{/* Modal header */}
						<div className="flex items-center gap-3 px-5 py-4 border-b border-[#e8f0eb] bg-gradient-to-r from-[#f6faf7] to-white">
							<div className="flex items-center justify-center w-8 h-8 rounded-lg bg-gradient-to-br from-[#00401C] to-[#0B6E4F]">
								<Zap className="h-4 w-4 text-white" />
							</div>
							<div>
								<h2 className="text-sm font-semibold text-[#00401C]">New Quick Reply</h2>
								<p className="text-[11px] text-[#8fa398]">Save a message template with a shortcut</p>
							</div>
							<button
								type="button"
								onClick={() => { setQrCreateOpen(false); setQrNewShortcut(""); setQrNewContent("") }}
								className="ml-auto p-1.5 rounded-lg text-[#8fa398] hover:text-[#00401C] hover:bg-[#e8f0eb] transition-colors"
							>
								<X className="h-4 w-4" />
							</button>
						</div>
						{/* Modal body */}
						<div className="px-5 py-5 space-y-4">
							<div>
								<label className="block text-xs font-semibold uppercase tracking-wider text-[#678173] mb-1.5">Shortcut</label>
								<div className="relative">
									<span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8fa398] font-mono text-sm select-none">/</span>
									<input
										type="text"
										value={qrNewShortcut}
										onChange={e => setQrNewShortcut(e.target.value.replace(/\s/g, '').toLowerCase())}
										placeholder="greet"
										className="w-full rounded-xl border border-[#cfddd3] bg-white pl-9 pr-3 py-2.5 text-sm outline-none focus:border-[#0B6E4F] focus:ring-2 focus:ring-[#0B6E4F]/10 transition-all placeholder:text-[#b0c4b8] dark:bg-zinc-800 dark:border-zinc-600"
										autoFocus
									/>
								</div>
								<p className="text-[11px] text-[#8fa398] mt-1.5">No spaces — type this in the composer to insert the template</p>
							</div>
							<div>
								<label className="block text-xs font-semibold uppercase tracking-wider text-[#678173] mb-1.5">Message Content</label>
								<textarea
									value={qrNewContent}
									onChange={e => setQrNewContent(e.target.value)}
									placeholder="Hi there! How can I help you today?"
									rows={5}
									className="w-full rounded-xl border border-[#cfddd3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0B6E4F] focus:ring-2 focus:ring-[#0B6E4F]/10 transition-all resize-y min-h-[120px] placeholder:text-[#b0c4b8] dark:bg-zinc-800 dark:border-zinc-600"
								/>
							</div>
						</div>
						{/* Modal footer */}
						<div className="flex justify-end gap-2 px-5 py-4 border-t border-[#e8f0eb] bg-[#f8fbf9]">
							<button
								type="button"
								onClick={() => { setQrCreateOpen(false); setQrNewShortcut(""); setQrNewContent("") }}
								className="px-4 py-2.5 rounded-xl border border-[#cfddd3] text-[#5f7267] text-sm font-medium hover:bg-white transition-colors"
							>
								Cancel
							</button>
							<button
								type="button"
								onClick={handleCreateQuickReply}
								disabled={qrSaving || !qrNewShortcut.trim() || !qrNewContent.trim()}
								className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0B6E4F] to-[#00401C] text-white text-sm font-medium hover:brightness-110 transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-sm flex items-center gap-2"
							>
								{qrSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
								{qrSaving ? "Saving..." : "Create Template"}
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	)
}

