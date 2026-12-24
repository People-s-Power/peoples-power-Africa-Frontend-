/**
 * Shared, browser-safe constants for live comments and reactions (see docs/GO_LIVE.md, "Comments and reactions").
 * The backend socket namespace /live (people-powApi-v5 src/live/live-chat.gateway.ts) uses the same reaction keys.
 */

export const REACTIONS = [
	{ key: "like", emoji: "👍", label: "Like" },
	{ key: "love", emoji: "❤️", label: "Love" },
	{ key: "haha", emoji: "😂", label: "Haha" },
	{ key: "wow", emoji: "😮", label: "Wow" },
	{ key: "sad", emoji: "😢", label: "Sad" },
	{ key: "angry", emoji: "😡", label: "Angry" },
	{ key: "support", emoji: "✊", label: "Support" },
] as const

export type ReactionKey = typeof REACTIONS[number]["key"]
export type ReactionCounts = Record<ReactionKey, { taps: number; people: number }>

export const REACTION_EMOJI: Record<string, string> = REACTIONS.reduce((acc, r) => ({ ...acc, [r.key]: r.emoji }), {})

export function emptyCounts(): ReactionCounts {
	return REACTIONS.reduce((acc, r) => ({ ...acc, [r.key]: { taps: 0, people: 0 } }), {} as ReactionCounts)
}

/** A small built-in emoji grid for the comment box (no emoji library). */
export const EMOJI_GRID = [
	"😀", "😂", "🤣", "😊", "😍", "🥰", "😎", "🤔",
	"😮", "😢", "😭", "😡", "🙏", "👏", "🙌", "👍",
	"👎", "✊", "💪", "❤️", "💔", "🔥", "🎉", "💯",
	"✅", "❌", "⚠️", "📢", "🇳🇬", "🇬🇭", "🇰🇪", "🇿🇦",
	"🌍", "✌️", "👀", "🤝", "😅", "🙄", "😤", "🥳",
]

export const COMMENT_MAX = 500

export type LiveAuthor = { id: string; name: string; avatar: string }
export type LiveComment = { id: string; parentId: string | null; text: string; author: LiveAuthor; createdAt: string }

/** Compact number: 999, 1.2K, 15K, 1.1M. */
export function shortCount(n: number): string {
	if (n < 1000) return String(n)
	if (n < 10000) return `${(Math.floor(n / 100) / 10).toString()}K`
	if (n < 1000000) return `${Math.floor(n / 1000)}K`
	return `${(Math.floor(n / 100000) / 10).toString()}M`
}

/** Groups comments into top-level threads (oldest first) with their replies (oldest first). */
export function threads(comments: LiveComment[]): { comment: LiveComment; replies: LiveComment[] }[] {
	const top = comments.filter((c) => !c.parentId)
	const byParent = new Map<string, LiveComment[]>()
	for (const c of comments) {
		if (!c.parentId) continue
		const list = byParent.get(c.parentId) || []
		list.push(c)
		byParent.set(c.parentId, list)
	}
	return top.map((comment) => ({ comment, replies: byParent.get(comment.id) || [] }))
}

/** Plain messages for the backend's error codes. */
export function chatErrorMessage(code: string | undefined): string {
	switch (code) {
		case "login_required":
			return "Log in to comment and react."
		case "rate_limited":
			return "You are sending messages too fast. Please wait a moment."
		case "invalid_text":
			return `Write a comment of up to ${COMMENT_MAX} characters.`
		case "parent_not_found":
			return "That comment has been removed."
		case "forbidden":
			return "You can only delete your own comments."
		case "not_found":
			return "That comment has already been removed."
		default:
			return "Something went wrong. Please try again."
	}
}
