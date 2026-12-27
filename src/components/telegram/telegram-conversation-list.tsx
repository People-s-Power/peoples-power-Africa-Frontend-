"use client"

import React, { useMemo, useState } from "react"
import { useTelegramConversations, type TelegramConversation } from "@/hooks/use-telegram"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Input } from "@/components/ui/input"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { User, MessageSquare, Loader2, TriangleAlert } from "lucide-react"
import { formatMessageTime } from "@/utils/format-message-time"
import { cn } from "@/lib/utils"

interface TelegramConversationListProps {
	orgId: string
	selectedConversationId?: string
	onSelectConversation: (conversation: TelegramConversation) => void
}

export function TelegramConversationList({ orgId, selectedConversationId, onSelectConversation }: TelegramConversationListProps): JSX.Element {
	const [searchQuery, setSearchQuery] = useState("")
	const { data, isLoading,error } = useTelegramConversations(orgId)

	const conversations = useMemo(() => {
		const items = data || []
		return [...items].sort((left, right) => new Date(right.lastMessageAt || 0).getTime() - new Date(left.lastMessageAt || 0).getTime())
	}, [data])

	const filteredConversations = conversations.filter(
		(c) =>
			(c.customerName || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
			(c.customerUsername || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
			c.lastMessageText.toLowerCase().includes(searchQuery.toLowerCase()),
	)

	return (
		<div className="flex flex-col h-full w-full max-w-full overflow-hidden bg-white dark:bg-zinc-900 border-r">
			<div className="p-4 border-b">
				<h2 className="text-xl font-bold mb-4">Telegram</h2>
				<Input placeholder="Search chats..." className="bg-muted/50" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
			</div>

			<ScrollArea className="flex-1">
				{isLoading ? (
					<Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
				) : error ? (
					<div className="flex flex-col items-center justify-center py-20 px-4 text-center">
						<TriangleAlert className="h-8 w-8 text-destructive/60 mb-2" />
						<p className="text-sm text-destructive">Couldn't load conversations</p>
						<p className="text-xs text-muted-foreground mt-1">{error.message}</p>
					</div>
				) : filteredConversations.length === 0 ? (
					<div className="flex flex-col items-center justify-center py-20 px-4 text-center">
						<MessageSquare className="h-10 w-10 text-muted-foreground/20 mb-2" />
						<p className="text-sm text-muted-foreground">
							No conversations yet. Share your bot's link so customers can message it first — Telegram bots can't start a conversation.
						</p>
					</div>
				) : (
					<div className="divide-y divide-border">
						{filteredConversations.map((conversation) => (
							<button
								key={conversation.id}
								onClick={() => onSelectConversation(conversation)}
								className={cn(
									"w-full max-w-full flex items-start gap-3 p-4 transition-colors text-left overflow-hidden",
									selectedConversationId === conversation.id ? "bg-primary/5 dark:bg-primary/10" : "hover:bg-muted/50",
								)}
							>
								<div className="relative shrink-0">
									<Avatar className="h-12 w-12 border border-border">
										<AvatarImage src={conversation.customerProfilePicUrl || undefined} />
										<AvatarFallback className="bg-primary/10 text-primary">
											<User className="h-6 w-6" />
										</AvatarFallback>
									</Avatar>
									{conversation.unreadCount > 0 && (
										<span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
											{conversation.unreadCount}
										</span>
									)}
								</div>

								<div className="flex-1 min-w-0 overflow-hidden">
									<div className="flex justify-between items-baseline gap-2 mb-1">
										<h3 className="font-semibold text-sm line-clamp-1 flex-1 min-w-0">
											{conversation.customerName || conversation.customerUsername || "Unknown"}
										</h3>
										<span className="text-[10px] text-muted-foreground whitespace-nowrap">{formatMessageTime(conversation.lastMessageAt)}</span>
									</div>
									<p className="text-xs text-muted-foreground line-clamp-1" title={conversation.lastMessageText}>
										{conversation.lastMessageText}
									</p>
								</div>
							</button>
						))}
					</div>
				)}
			</ScrollArea>
		</div>
	)
}
