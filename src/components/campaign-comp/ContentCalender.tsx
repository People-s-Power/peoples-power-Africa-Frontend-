import { useCompatQuery } from "@/apollo/use-compat-query"
import React, { useState, useEffect, useCallback } from "react"
import axios from "axios"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { SERVER_URL, TOKEN_NAME } from "utils/constants"
import { print } from "graphql"
import { gql } from "@apollo/client"
import dayjs from "dayjs"
import { GET_ORGANIZATIONS } from "@/workspace/apollo/queries/orgQuery"
import { useQuery } from "@apollo/client"
import { apollo } from "apollo"
import { IOrg } from "types/Applicant.types"
import CreatePost from "@/workspace/components/modals/CreatePost"
import { format } from "date-fns"
import type { DateRange } from "react-day-picker"
import jscookie from "js-cookie"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import { Calendar as ShadCalendar } from "@/components/ui/calendar"
import { AlertTriangle, CalendarDays, X, Calendar as CalendarIcon, ListTodo, ChevronLeft, ChevronRight, LayoutGrid, Plus, RefreshCw, Search, SlidersHorizontal, Table2, Eye, Pencil } from "lucide-react"
import { checkAccess } from "@/utils/checkAccess"
import { hashtagFor, labelFor } from "@/utils/taxonomy"
import CampaignTable from "@/workspace/components/campaign-comp/CampaignTable"
import ScheduledPostsTable from "./ScheduledPostsTable"
import ScheduledPostPreview, { EDITABLE_POST_STATUSES } from "./ScheduledPostPreview"
import PostPlatformTargets from "./PostPlatformTargets"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { toast } from "react-toastify"

// ─── GraphQL ──────────────────────────────────────────────────────────────────

const GET_SCHEDULED_POSTS = gql`
	query GetScheduledPosts($input: GetScheduledPostsInput!) {
		getScheduledPosts(input: $input) {
			posts {
				_id
				body
				asset {
					url
					type
				}
				scheduledAt
				createdAt
				status
				autoPostEnabled
				categories
				orgId
				targetPlatforms
				author {
					_id
					name
					email
					image
				}
			}
			total
			page
			totalPages
		}
	}
`

const DELETE_POST = gql`
	mutation DeletePost($postId: ID!, $authorId: ID!) {
		deletePost(postId: $postId, authorId: $authorId) {
			_id
		}
	}
`

const UPDATE_POST = gql`
	mutation UpdatePost($postId: ID!, $authorId: ID!, $body: String!, $assets: [AssetInput!]!, $categories: [String!]!, $scheduledAt: String, $status: String) {
		updatePost(postId: $postId, authorId: $authorId, body: $body, assets: $assets, categories: $categories, scheduledAt: $scheduledAt, status: $status) {
			_id
			scheduledAt
			status
		}
	}
`

const REVIEW_POST = gql`
	mutation ReviewPost($postId: ID!, $decision: String!, $note: String) {
		reviewPost(postId: $postId, decision: $decision, note: $note) {
			_id
			status
			scheduledAt
		}
	}
`

// ─── Types ─────────────────────────────────────────────────────────────────

interface ScheduledPost {
	_id: string
	body: string
	asset: { url: string; type: string }[]
	scheduledAt?: string | null
	createdAt?: string
	status: string
	autoPostEnabled: boolean
	categories: string[]
	orgId?: string | null
	author?: any
	targetPlatforms?: string[] | null
}

/** Every view the calendar can render. `table` is the only one Published content supports. */
type ViewMode = "month" | "week" | "day" | "agenda" | "table"

/** Views that are scoped to a period, and so need the prev/next/today controls. */
const PERIOD_SCOPED_VIEWS = new Set<ViewMode>(["month", "week", "day", "agenda"])

const PAGE_SIZE = 20

interface CalendarProps {
	orgId?: string
	adminUserAccess: any
	petition?: any[]
	post?: any[]
	events?: any[]
	adverts?: any[]
	victories?: any[]
	all?: any[]
	/**
	 * Refetches the published content. The five lists arrive here as props, so a row
	 * action performed in the table cannot refresh them from inside this component —
	 * only the owner of those queries can. Without it, pausing a petition leaves the
	 * row showing its old state until the page is reloaded.
	 */
	onContentChanged?: () => void
	/**
	 * The profile whose dashboard this is. Forwarded to the edit modals so that saving an
	 * organisation's content keeps it attributed to the organisation rather than to the
	 * operator who happened to open the form.
	 */
	activeProfile?: any
}

// ─── Constants ─────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, { pill: string; event: string; header: string }> = {
	Calendar: {
		pill: "bg-violet-50 text-violet-700 border border-violet-100",
		event: "bg-violet-500",
		header: "bg-violet-500",
	},
	Scheduled: {
		pill: "bg-primary/10 text-primary border border-primary/20",
		event: "bg-primary",
		header: "bg-primary",
	},
	Active: {
		pill: "bg-emerald-50 text-emerald-700 border border-emerald-100",
		event: "bg-emerald-500",
		header: "bg-emerald-500",
	},
	Draft: {
		pill: "bg-zinc-100 text-zinc-500 border border-zinc-200",
		event: "bg-zinc-400",
		header: "bg-zinc-400",
	},
	Pending: {
		pill: "bg-amber-50 text-amber-600 border border-amber-100",
		event: "bg-amber-400",
		header: "bg-amber-400",
	},
	Blocked: {
		pill: "bg-red-50 text-red-600 border border-red-100",
		event: "bg-red-500",
		header: "bg-red-500",
	},
}

function truncate(text: string, max = 60): string {
	return text.length <= max ? text : text.slice(0, max) + "…"
}

// ─── Post Event Popover ───────────────────────────────────────────────────

const PostEventChip: React.FC<{
	post: ScheduledPost
	canEdit: boolean
	canDelete: boolean
	onPreview: () => void
	onEdit: () => void
	onDelete: () => void
}> = ({ post, canEdit, canDelete, onPreview, onEdit, onDelete }) => {
	const colors = STATUS_COLORS[post.status] ?? STATUS_COLORS.Draft
	const image = post.asset?.find((a) => a.type === "image")
	const canEditPost = canEdit && EDITABLE_POST_STATUSES.includes(post.status)

	return (
		<Popover>
			<PopoverTrigger asChild>
				<div
					className={`text-[11px] text-white rounded-[6px] px-2 py-1 mb-1 truncate cursor-pointer
						hover:brightness-95 transition-all select-none font-bold leading-tight shadow-sm ${colors.event}`}
					title={post.body}
				>
					<span className="opacity-80 font-medium">{dayjs(post.scheduledAt).format("h:mm")}</span>
					<span className="mx-1">·</span>
					{truncate(post.body, 20)}
				</div>
			</PopoverTrigger>
			<PopoverContent side="right" align="start" className="w-64 p-0 rounded-xl overflow-hidden shadow-lg border border-zinc-200 z-[9999]" sideOffset={8}>
				<div className={`px-5 py-4 ${colors.header} text-white`}>
					<div className="text-[10px] font-black uppercase tracking-[0.15em] opacity-80 mb-1">{post.status}</div>
					<div className="text-base font-bold leading-tight tracking-tight">{truncate(post.body, 100)}</div>
				</div>

				<div className="p-4 space-y-3 bg-white">
					{image && <img src={image.url} alt="" className="w-full h-32 object-cover rounded-xl shadow-inner bg-zinc-50" />}
					<div className="flex items-center gap-2.5 text-xs font-bold text-zinc-500">
						<CalendarDays className="w-4 h-4 text-zinc-400" />
						{dayjs(post.scheduledAt).format("ddd, MMM D · h:mm A")}
					</div>
					{post.categories?.length > 0 && (
						<div className="flex flex-wrap gap-1">
							{post.categories.map((cat) => (
								<span key={cat} title={labelFor(cat)} className="text-[10px] bg-zinc-100 text-zinc-500 px-2 py-0.5 rounded-full">
									#{hashtagFor(cat)}
								</span>
							))}
						</div>
					)}
					<PostPlatformTargets platforms={post.targetPlatforms} autoPostEnabled={post.autoPostEnabled} compact />
				</div>

				<div className="px-3 pb-3 flex gap-2">
					<button type="button" onClick={onPreview} className="flex-1 inline-flex items-center justify-center gap-1 text-xs py-1.5 rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-50 transition">
						<Eye className="h-3.5 w-3.5" aria-hidden="true" />
						Preview
					</button>
					{canEditPost && (
						<button type="button" onClick={onEdit} className="flex-1 inline-flex items-center justify-center gap-1 text-xs py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition">
							<Pencil className="h-3.5 w-3.5" aria-hidden="true" />
							Edit
						</button>
					)}
					{canDelete && (
						<button type="button" onClick={onDelete} className="flex-1 text-xs py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition">
							Cancel
						</button>
					)}
				</div>
			</PopoverContent>
		</Popover>
	)
}

// ─── Post Card (list) ────────────────────────────────────────────────────

const PostCard: React.FC<{
	post: ScheduledPost
	canEdit: boolean
	canDelete: boolean
	onPreview: () => void
	onEdit: () => void
	onDelete: () => void
}> = ({ post, canEdit, canDelete, onPreview, onEdit, onDelete }) => {
	const image = post.asset?.find((a) => a.type === "image")
	const video = post.asset?.find((a) => a.type === "video")
	const isScheduled = post.status === "Scheduled"
	const isPast = post.scheduledAt && dayjs(post.scheduledAt).isBefore(dayjs())
	const colors = STATUS_COLORS[post.status] ?? STATUS_COLORS.Draft
	const canEditPost = canEdit && EDITABLE_POST_STATUSES.includes(post.status)

	return (
		<div
			className={`bg-white rounded-2xl border-2 ${isPast && isScheduled ? "border-red-200" : "border-zinc-100"} p-5 flex gap-5 hover:shadow-md hover:border-zinc-300 transition-all group`}
		>
			<div className="relative shrink-0">
				{image ? (
					<img src={image.url} alt="" className="w-16 h-16 rounded-xl object-cover shadow-sm" />
				) : video ? (
					<div className="w-16 h-16 rounded-xl bg-zinc-900 flex items-center justify-center text-2xl shadow-sm">▶️</div>
				) : (
					<div className="w-16 h-16 rounded-xl bg-zinc-50 border border-zinc-100 flex items-center justify-center text-2xl shadow-sm">📝</div>
				)}
				<div className={`absolute -top-2 -right-2 w-5 h-5 rounded-full border-2 border-white flex items-center justify-center ${colors.event}`}>
					{post.status === "Scheduled" ? <span className="text-[8px] text-white">⏳</span> : <span className="text-[8px] text-white">✓</span>}
				</div>
			</div>

			<div className="flex-1 min-w-0 flex flex-col justify-center">
				<div className="flex items-start justify-between gap-3 mb-2">
					<p className="text-base font-bold text-zinc-900 line-clamp-2 leading-snug tracking-tight">{post.body}</p>
					<span className={`text-[10px] h-fit px-2.5 py-1 rounded-lg font-black uppercase tracking-wider border transition-all ${colors.pill}`}>
						{post.status}
					</span>
				</div>
				<div className="flex flex-wrap items-center gap-4 text-xs font-bold text-zinc-400">
					{post.scheduledAt && (
						<span className={`flex items-center gap-1.5 ${isPast && isScheduled ? "text-red-500" : "text-zinc-500"}`}>
							<CalendarDays className="w-3.5 h-3.5" />
							{dayjs(post.scheduledAt).format("MMM D, YYYY · h:mm A")}
							{isPast && isScheduled && " · Overdue"}
						</span>
					)}
					{post.categories?.length > 0 && (
						<div className="flex gap-2">
							{post.categories.slice(0, 2).map((cat) => (
								<span key={cat} title={labelFor(cat)} className="bg-zinc-100 px-2 py-0.5 rounded-lg text-zinc-600">
									#{hashtagFor(cat)}
								</span>
							))}
						</div>
					)}
				</div>
				<div className="mt-3">
					<PostPlatformTargets platforms={post.targetPlatforms} autoPostEnabled={post.autoPostEnabled} compact />
				</div>
			</div>

			<div className="flex shrink-0 items-center gap-2 self-center">
				<button
					type="button"
					onClick={onPreview}
					className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 px-3 text-sm font-bold text-zinc-700 hover:bg-zinc-50 transition"
				>
					<Eye className="h-4 w-4" aria-hidden="true" />
					Preview
				</button>
				{canEditPost && (
					<button
						type="button"
						onClick={onEdit}
						className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#00401C] px-3 text-sm font-bold text-white hover:bg-[#083a20] transition"
					>
						<Pencil className="h-4 w-4" aria-hidden="true" />
						Edit
					</button>
				)}
				{canDelete && (
					<button
						type="button"
						onClick={onDelete}
						aria-label="Delete post"
						className="h-9 w-9 flex items-center justify-center rounded-xl border-2 border-red-50 text-red-500 hover:bg-red-50 transition"
					>
						<X className="w-4 h-4" />
					</button>
				)}
			</div>
		</div>
	)
}

// ─── Date Range Picker ────────────────────────────────────────────────────

const DateRangePicker: React.FC<{
	value: DateRange | undefined
	onChange: (range: DateRange | undefined) => void
	onClear: () => void
}> = ({ value, onChange, onClear }) => {
	const [open, setOpen] = useState(false)

	const label = value?.from
		? value.to
			? `${format(value.from, "MMM d")} – ${format(value.to, "MMM d, yyyy")}`
			: format(value.from, "MMM d, yyyy")
		: "Filter by date"

	return (
		<div className="relative">
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger asChild>
					<Button
						variant="outline"
						className={`h-9 gap-2 rounded-lg border-[#dbe5de] px-3 text-xs font-normal ${value?.from ? "border-[#bdd0c2] bg-[#edf5ef] pr-8 text-[#174a2d]" : "text-[#69786f]"}`}
					>
						<CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
						{label}
					</Button>
				</PopoverTrigger>
				<PopoverContent className="z-[9999] w-auto p-0" align="end">
					<ShadCalendar
						mode="range"
						selected={value}
						onSelect={(range) => {
							onChange(range)
							if (range?.from && range?.to) setOpen(false)
						}}
						numberOfMonths={1}
						initialFocus
					/>
				</PopoverContent>
			</Popover>
			{value?.from && (
				<button
					type="button"
					onClick={onClear}
					aria-label="Clear date filter"
					className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[#69786f] transition hover:bg-white/70 hover:text-[#00401C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]"
				>
					<X className="h-3 w-3" aria-hidden="true" />
				</button>
			)}
		</div>
	)
}

// ─── Main Component ───────────────────────────────────────────────────────

const ContentCalendar: React.FC<CalendarProps> = ({
	orgId,
	adminUserAccess,
	petition = [],
	post = [],
	events = [],
	adverts = [],
	victories = [],
	all = [],
	onContentChanged,
	activeProfile,
}) => {
	const author = useRecoilValue(UserAtom)

	const [viewDate, setViewDate] = useState(dayjs().startOf("day"))
	/**
	 * The view the user last picked. Published content only has a table, so the
	 * effective view is derived rather than stored — that way switching status
	 * never silently discards the user's choice, and no tab can dead-end.
	 */
	const [preferredView, setPreferredView] = useState<ViewMode>("table")
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState("Calendar")
	const [activeContentType, setActiveContentType] = useState("all")
	const [page, setPage] = useState(1)
	const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined)
	const [filtersOpen, setFiltersOpen] = useState(false)

	const isPublished = statusFilter === "Active"
	const viewMode: ViewMode = isPublished ? "table" : preferredView

	const canMakePosts = checkAccess(adminUserAccess, "Make Posts")
	const canEditPosts = checkAccess(adminUserAccess, "Edit Posts")
	const canDeletePosts = checkAccess(adminUserAccess, "Delete Posts")
	const currentOperator = (activeProfile?.operators || []).find(
		(operator: any) => String(operator?.userId?._id || operator?.userId || "") === String(author?.id || ""),
	)
	const isOrganizationAdmin =
		String(currentOperator?.status || "").toLowerCase() === "accepted" &&
		String(currentOperator?.role || "").toLowerCase() === "admin"
	const isOrganizationOwner = Boolean(
		orgId &&
		author?.id &&
		String(activeProfile?.author?._id || activeProfile?.author || "") === String(author.id),
	)
	const canReviewPosts = Boolean(orgId && (isOrganizationOwner || isOrganizationAdmin))
	// Reviewers must be able to fix a post before approving it, even without the "Edit Posts" privilege.
	const canEditContent = canEditPosts || canReviewPosts

	const [posts, setPosts] = useState<ScheduledPost[]>([])
	const [total, setTotal] = useState(0)
	const [totalPages, setTotalPages] = useState(1)
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState<string | null>(null)

	const [reschedulePost, setReschedulePost] = useState<ScheduledPost | null>(null)
	const [newScheduledAt, setNewScheduledAt] = useState("")
	const [rescheduling, setRescheduling] = useState(false)

	const [openCreatePost, setOpenCreatePost] = useState(false)
	const [editPost, setEditPost] = useState<ScheduledPost | null>(null)
	const [previewPost, setPreviewPost] = useState<ScheduledPost | null>(null)
	/** When a post is edited from the preview, reopen its preview after saving so it can be approved straight away. */
	const [reopenPreviewId, setReopenPreviewId] = useState<string | null>(null)
	const [orgs, setOrgs] = useState<IOrg[]>([])
	const [postIdToDelete, setPostIdToDelete] = useState<string | null>(null)
	const [reviewingPostId, setReviewingPostId] = useState<string | null>(null)

	useCompatQuery(GET_ORGANIZATIONS, {
		variables: { ID: author?.id },
		client: apollo,
		onCompleted: (data) => setOrgs(data.getUserOrganizations),
		onError: () => undefined,
	})

	const authorId = orgId || author?.id
	const actingHeaders: Record<string, string> = orgId ? { "x-acting-as": `org:${orgId}` } : {}

	// ─── Fetch ──────────────────────────────────────────────────────────────

	/** Returns the JWT from cookies or axios defaults for direct graphql calls */
	const getAuthToken = (): string | undefined => {
		try {
			// Try js-cookie first (used after login)
			const cookie = jscookie.get(TOKEN_NAME)
			if (cookie) return cookie
		} catch { /* noop */ }
		// Fall back to the Authorization header already set on axios defaults
		const auth = axios.defaults.headers.common["Authorization"] as string | undefined
		if (auth?.startsWith("Bearer ")) return auth.slice(7)
		return undefined
	}

	const fetchPosts = useCallback(async () => {
		// Published content is rendered from the campaign props, not from this query.
		// Fetching it anyway would be a request whose result nothing reads.
		if (!authorId || isPublished) {
			setPosts([])
			setTotal(0)
			setTotalPages(1)
			setError(null)
			return
		}
		setLoading(true)
		setError(null)
		try {
			const input: any = {
				authorId,
				...(orgId ? { orgId } : {}),
				status: statusFilter,
				page,
				limit: PAGE_SIZE,
			}
			if (search.trim()) input.search = search.trim()

			if (dateRange?.from) {
				input.startDate = dayjs(dateRange.from).startOf("day").toISOString()
				input.endDate = dayjs(dateRange.to ?? dateRange.from).endOf("day").toISOString()
			} else {
				// The table lists everything matching the status, so it stays unwindowed —
				// only the period-scoped views narrow the query to what they can display.
				if (viewMode === "month") {
					input.startDate = viewDate.startOf("month").toISOString()
					input.endDate = viewDate.endOf("month").toISOString()
				} else if (viewMode === "week") {
					input.startDate = viewDate.startOf("week").toISOString()
					input.endDate = viewDate.endOf("week").toISOString()
				} else if (viewMode === "day") {
					input.startDate = viewDate.startOf("day").toISOString()
					input.endDate = viewDate.endOf("day").toISOString()
				} else if (viewMode === "agenda") {
					input.startDate = viewDate.startOf("day").toISOString()
					input.endDate = viewDate.add(1, "month").endOf("day").toISOString()
				}
			}

			// Build headers — the direct graphql URL bypasses the axios baseURL
			// interceptor, so we must attach the auth token ourselves.
			const headers: Record<string, string> = { "Content-Type": "application/json" }
			const token = getAuthToken()
			if (token) headers["Authorization"] = `Bearer ${token}`
			if (orgId) headers["x-acting-as"] = `org:${orgId}`

			const { data } = await axios.post(`${SERVER_URL}/graphql`, {
				query: print(GET_SCHEDULED_POSTS),
				variables: { input },
			}, { headers })
			// GraphQL reports failures in a 200 body, so axios does not throw. Without
			// this check a failed query renders as "Nothing scheduled yet" — an empty
			// state that reads as a fact about the account rather than as an error.
			if (data?.errors?.length) throw new Error(data.errors[0]?.message ?? "GraphQL error")
			const result = data.data?.getScheduledPosts
			setPosts(result?.posts ?? [])
			setTotal(result?.total ?? 0)
			setTotalPages(result?.totalPages ?? 1)
		} catch (err: any) {
			setPosts([])
			setTotal(0)
			setTotalPages(1)
			const msg = err?.response?.data?.errors?.[0]?.message || err?.message || "Unknown error"
			setError(`We couldn't load your content. ${msg}`)
		} finally {
			setLoading(false)
		}
	}, [authorId, orgId, isPublished, statusFilter, page, search, viewDate, dateRange, viewMode])

	useEffect(() => {
		fetchPosts()
	}, [fetchPosts])

	const getActiveCampaigns = () => {
		switch (activeContentType) {
			case "petition": return petition
			case "post": return post
			case "events": return events
			case "adverts": return adverts
			case "victories": return victories
			default: return all
		}
	}

	const hasSearchFilter = search.trim().length > 0
	const hasDateFilter = Boolean(dateRange?.from)
	const activeFilterCount = Number(hasSearchFilter) + Number(hasDateFilter)
	const clearFilters = () => {
		setSearch("")
		setDateRange(undefined)
		setPage(1)
	}
	const handleStatusChange = (nextStatus: string) => {
		setStatusFilter(nextStatus)
		setPage(1)
	}
	/** Switching view always restarts paging — page 3 of an agenda is not page 3 of a table. */
	const selectView = (nextView: ViewMode) => {
		setPreferredView(nextView)
		setPage(1)
	}
	const openReschedule = (target: ScheduledPost) => {
		setReschedulePost(target)
		setNewScheduledAt(
			target.scheduledAt && dayjs(target.scheduledAt).isValid()
				? dayjs(target.scheduledAt).format("YYYY-MM-DDTHH:mm")
				: ""
		)
	}
	const openPostCreator = () => {
		setEditPost(null)
		setOpenCreatePost(true)
	}
	const openPostEditor = (target: ScheduledPost) => {
		setPreviewPost(null)
		setOpenCreatePost(false)
		setEditPost(target)
	}
	const editFromPreview = (target: ScheduledPost) => {
		setReopenPreviewId(target._id)
		openPostEditor(target)
	}
	useEffect(() => {
		if (!reopenPreviewId || editPost || loading) return
		const fresh = posts.find((p) => p._id === reopenPreviewId)
		if (fresh) setPreviewPost(fresh)
		setReopenPreviewId(null)
	}, [posts, reopenPreviewId, editPost, loading])
	const moveViewDate = (direction: -1 | 1) => {
		const unit: "month" | "week" | "day" = viewMode === "week" || viewMode === "day" ? viewMode : "month"
		setViewDate(direction < 0 ? viewDate.subtract(1, unit) : viewDate.add(1, unit))
	}
	const viewDateLabel = viewMode === "day"
		? viewDate.format("MMM D, YYYY")
		: viewMode === "week"
			? `${viewDate.startOf("week").format("MMM D")} - ${viewDate.endOf("week").format("MMM D")}`
			: viewDate.format("MMMM YYYY")

	/** Row range for the paging readout. Derived from what actually arrived, not from PAGE_SIZE alone. */
	const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
	const rangeEnd = (page - 1) * PAGE_SIZE + posts.length

	// ─── Calendar Grid ───────────────────────────────────────────────────────

	/**
	 * Posts bucketed by calendar day.
	 *
	 * Undated content (drafts, posts awaiting review) goes into an `unscheduled`
	 * bucket rather than being keyed by `dayjs(undefined).format(...)`, which
	 * returns the literal string "Invalid Date" and used to surface as an
	 * "INVALID DATE" group header. The sentinel sorts after every ISO date, so it
	 * lands at the end of the agenda without a special case in the sort.
	 */
	const UNSCHEDULED_KEY = "unscheduled"

	const postsByDay = posts.reduce<Record<string, ScheduledPost[]>>((acc, post) => {
		const parsed = post.scheduledAt ? dayjs(post.scheduledAt) : null
		const day = parsed?.isValid() ? parsed.format("YYYY-MM-DD") : UNSCHEDULED_KEY
		if (!acc[day]) acc[day] = []
		acc[day].push(post)
		return acc
	}, {})

	const monthStart = viewDate.startOf("month")
	const monthEnd = viewDate.endOf("month")
	const startPad = monthStart.day()
	const daysInMonth = monthEnd.date()

	const calendarCells: (dayjs.Dayjs | null)[] = [...Array(startPad).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => monthStart.add(i, "day"))]
	while (calendarCells.length % 7 !== 0) calendarCells.push(null)

	// ─── Actions ────────────────────────────────────────────────────────────

	const handleDelete = (postId: string) => {
		setPostIdToDelete(postId)
	}

	const confirmDelete = async () => {
		if (!postIdToDelete) return
		try {
			const headers: Record<string, string> = { "Content-Type": "application/json" }
			const token = getAuthToken()
			if (token) headers["Authorization"] = `Bearer ${token}`
			Object.assign(headers, actingHeaders)
			const { data } = await axios.post(`${SERVER_URL}/graphql`, {
				query: print(DELETE_POST),
				variables: { postId: postIdToDelete, authorId },
			}, { headers })
			// A 200 with an `errors` array is the normal shape of a failed GraphQL call.
			const failure = data?.errors?.[0]?.message
			if (failure) throw new Error(failure)
			toast.success("Post deleted")
			fetchPosts()
		} catch (error: any) {
			toast.error(error?.message || "Failed to delete post")
		} finally {
			setPostIdToDelete(null)
		}
	}

	const handleReschedule = async () => {
		if (!reschedulePost || !newScheduledAt) return
		setRescheduling(true)
		try {
			const headers: Record<string, string> = { "Content-Type": "application/json" }
			const token = getAuthToken()
			if (token) headers["Authorization"] = `Bearer ${token}`
			Object.assign(headers, actingHeaders)
			const { data } = await axios.post(`${SERVER_URL}/graphql`, {
				query: print(UPDATE_POST),
				variables: {
					postId: reschedulePost._id,
					authorId,
					body: reschedulePost.body,
					assets: reschedulePost.asset,
					categories: reschedulePost.categories,
					scheduledAt: new Date(newScheduledAt).toISOString(),
					status: orgId ? "Pending" : "Scheduled",
				},
			}, { headers })
			const failure = data?.errors?.[0]?.message
			if (failure) throw new Error(failure)
			toast.success("Post rescheduled successfully")
			setReschedulePost(null)
			setNewScheduledAt("")
			fetchPosts()
		} catch (err: any) {
			toast.error(err?.message || "Failed to reschedule post")
		} finally {
			setRescheduling(false)
		}
	}

	const handleReview = async (postId: string, decision: "approve" | "reject") => {
		if (reviewingPostId) return
		setReviewingPostId(postId)
		try {
			const headers: Record<string, string> = { "Content-Type": "application/json" }
			const token = getAuthToken()
			if (token) headers.Authorization = `Bearer ${token}`
			Object.assign(headers, actingHeaders)
			const { data } = await axios.post(
				`${SERVER_URL}/graphql`,
				{
					query: print(REVIEW_POST),
					variables: { postId, decision, note: null },
				},
				{ headers },
			)
			const failure = data?.errors?.[0]?.message
			if (failure) throw new Error(failure)
			toast.success(decision === "approve" ? "Post approved" : "Post returned to draft")
			fetchPosts()
		} catch (error: any) {
			toast.error(error?.message || "Could not review post")
		} finally {
			setReviewingPostId(null)
		}
	}

	// ─── Render ──────────────────────────────────────────────────────────────

	return (
		<div className="w-full space-y-4">
			{/* ── Toolbar ── */}
			<section aria-labelledby="content-calendar-title" className="rounded-xl border border-[#dbe5de] bg-white p-3 shadow-sm md:p-4">
				<div className="flex flex-wrap items-start justify-between gap-3">
					<div className="flex min-w-0 items-center gap-2.5">
						<div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#00401C] text-white">
							<CalendarDays className="h-4 w-4" aria-hidden="true" />
						</div>
						<div className="min-w-0">
							<h2 id="content-calendar-title" className="text-lg font-bold leading-tight tracking-tight text-[#00401C] md:text-xl">Content calendar</h2>
							<p className="mt-0.5 text-xs text-[#69786f]">Plan, review and publish your content.</p>
						</div>
					</div>

					{canMakePosts && (
						<button
							type="button"
							onClick={openPostCreator}
							className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#18C73E] px-3 text-sm font-semibold text-[#00401C] shadow-sm transition hover:bg-[#edb51f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C] focus-visible:ring-offset-2 active:translate-y-px"
						>
							<Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
							Create post
						</button>
					)}
				</div>

				<div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#edf1ee] pt-3">
					<Select value={statusFilter} onValueChange={handleStatusChange}>
						<SelectTrigger aria-label="Content status" className="h-9 w-[148px] rounded-lg border-[#dbe5de] text-xs font-semibold text-[#344b3e] focus:ring-[#00401C]/20">
							<div className="flex items-center gap-2">
								<span className={`h-2 w-2 rounded-full ${STATUS_COLORS[statusFilter]?.event || "bg-zinc-400"}`} aria-hidden="true" />
								<SelectValue />
							</div>
						</SelectTrigger>
						<SelectContent className="z-[9999] rounded-lg p-1">
							{checkAccess(adminUserAccess, "View Published Content") && <SelectItem value="Active">Published</SelectItem>}
							<SelectItem value="Calendar">Calendar (scheduled + pending)</SelectItem>
							{checkAccess(adminUserAccess, "View Scheduled Content") && <SelectItem value="Scheduled">Scheduled</SelectItem>}
							<SelectItem value="Draft">Drafts</SelectItem>
							<SelectItem value="Pending">Pending review</SelectItem>
							<SelectItem value="Blocked">Blocked</SelectItem>
						</SelectContent>
					</Select>

					{isPublished ? (
						<Select value={activeContentType} onValueChange={setActiveContentType}>
							<SelectTrigger aria-label="Published content type" className="h-9 w-[150px] rounded-lg border-[#dbe5de] text-xs font-semibold text-[#53675b] focus:ring-[#00401C]/20">
								<SelectValue placeholder="All content" />
							</SelectTrigger>
							<SelectContent className="z-[9999] rounded-lg p-1">
								<SelectItem value="all">All content</SelectItem>
								<SelectItem value="petition">Petitions</SelectItem>
								<SelectItem value="post">Posts</SelectItem>
								<SelectItem value="events">Events</SelectItem>
								<SelectItem value="adverts">Adverts</SelectItem>
								<SelectItem value="victories">Victories</SelectItem>
							</SelectContent>
						</Select>
					) : (
						<>
							{/* Period controls belong to the period-scoped views only — the table lists
							    every matching post, so stepping through months would change nothing. */}
							{PERIOD_SCOPED_VIEWS.has(viewMode) && (
								<>
									<div className="flex h-9 items-center rounded-lg border border-[#dbe5de] bg-white">
										<button type="button" onClick={() => moveViewDate(-1)} aria-label="Previous period" className="flex h-8 w-8 items-center justify-center rounded-l-lg text-[#63746a] transition hover:bg-[#f2f6f3] hover:text-[#00401C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00401C]">
											<ChevronLeft className="h-4 w-4" aria-hidden="true" />
										</button>
										<span className="min-w-[116px] border-x border-[#edf1ee] px-2 text-center text-xs font-semibold text-[#344b3e]">{viewDateLabel}</span>
										<button type="button" onClick={() => moveViewDate(1)} aria-label="Next period" className="flex h-8 w-8 items-center justify-center rounded-r-lg text-[#63746a] transition hover:bg-[#f2f6f3] hover:text-[#00401C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00401C]">
											<ChevronRight className="h-4 w-4" aria-hidden="true" />
										</button>
									</div>
									<button type="button" onClick={() => setViewDate(dayjs().startOf("day"))} className="h-9 rounded-lg border border-[#dbe5de] px-2.5 text-xs font-semibold text-[#53675b] transition hover:bg-[#f7faf8] hover:text-[#00401C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]">Today</button>
								</>
							)}

							<div className="order-last w-full overflow-x-auto pt-0.5 md:order-none md:w-auto md:pt-0">
								<div className="inline-flex h-9 rounded-lg bg-[#f1f5f2] p-1" role="group" aria-label="Content view">
									{([
										{ id: "table", label: "Table", icon: Table2 },
										{ id: "month", label: "Month", icon: LayoutGrid },
										{ id: "week", label: "Week", icon: CalendarDays },
										{ id: "day", label: "Day", icon: CalendarIcon },
										{ id: "agenda", label: "Agenda", icon: ListTodo },
									] as const).map((tab) => (
										<button
											type="button"
											key={tab.id}
											onClick={() => selectView(tab.id)}
											aria-pressed={viewMode === tab.id}
											className={`inline-flex items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C] ${viewMode === tab.id ? "bg-white text-[#00401C] shadow-sm" : "text-[#6b7c72] hover:text-[#00401C]"}`}
										>
											<tab.icon className="h-3.5 w-3.5" aria-hidden="true" />
											{tab.label}
										</button>
									))}
								</div>
							</div>

							<button
								type="button"
								onClick={() => setFiltersOpen((open) => !open)}
								aria-expanded={filtersOpen}
								aria-controls="content-calendar-filters"
								className={`ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C] ${filtersOpen || activeFilterCount > 0 ? "border-[#bdd0c2] bg-[#edf5ef] text-[#174a2d]" : "border-[#dbe5de] text-[#53675b] hover:bg-[#f7faf8]"}`}
							>
								<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
								Filters
								{activeFilterCount > 0 && <span className="min-w-[17px] rounded-full bg-[#00401C] px-1 text-center text-[10px] leading-[17px] text-white">{activeFilterCount}</span>}
							</button>
						</>
					)}
				</div>

				{!isPublished && filtersOpen && (
					<div id="content-calendar-filters" className="mt-2 grid gap-2 border-t border-[#edf1ee] pt-2 sm:grid-cols-[minmax(180px,1fr)_auto_auto] sm:items-center">
						<div className="relative min-w-0">
							<Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#849188]" aria-hidden="true" />
							<input
								type="search"
								aria-label="Search scheduled content"
								placeholder="Search title or caption"
								value={search}
								onChange={(event) => {
									setSearch(event.target.value)
									setPage(1)
								}}
								className="h-9 w-full rounded-lg border border-[#dbe5de] bg-[#fbfcfb] pl-8 pr-3 text-xs text-[#00401C] outline-none transition placeholder:text-[#8b978f] focus:border-[#72927e] focus:bg-white focus:ring-2 focus:ring-[#00401C]/10"
							/>
						</div>
						<DateRangePicker value={dateRange} onChange={(range) => { setDateRange(range); setPage(1) }} onClear={() => { setDateRange(undefined); setPage(1) }} />
						{activeFilterCount > 0 && (
							<button type="button" onClick={clearFilters} className="inline-flex h-9 items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#5f7267] transition hover:bg-[#f2f6f3] hover:text-[#00401C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]">
								<X className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
							</button>
						)}
					</div>
				)}
			</section>

			{/*
			  * A failed fetch replaces the views rather than sitting beside them. Shown
			  * alongside, the empty table would read "Nothing scheduled yet" — a claim
			  * about the account — while the banner said the load failed.
			  */}
			{error ? (
				<div className="rounded-xl border border-[#f0dada] bg-[#fdf6f6] px-4 py-10 text-center">
					<div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#fbeaea] text-[#a4272b]">
						<AlertTriangle className="h-5 w-5" aria-hidden="true" />
					</div>
					<h3 className="text-sm font-semibold text-[#00401C]">Couldn&apos;t load your content</h3>
					<p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[#6b7c72]">{error}</p>
					<button
						type="button"
						onClick={() => fetchPosts()}
						className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#d8e3db] bg-white px-3 text-sm font-semibold text-[#344b3e] transition hover:bg-[#f2f6f3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]"
					>
						<RefreshCw className="h-4 w-4" aria-hidden="true" />
						Try again
					</button>
				</div>
			) : (
			<div className="relative">
				{loading && viewMode !== "table" && (
					<div className="absolute inset-0 z-10 bg-white/60 backdrop-blur-[1px] flex items-center justify-center rounded-3xl transition-all duration-300">
						<div className="flex flex-col items-center gap-3">
							<div className="w-10 h-10 border-[3px] border-zinc-200 border-t-primary rounded-full animate-spin" />
							<p className="text-sm font-bold text-zinc-950 animate-pulse">Loading {viewMode}...</p>
						</div>
					</div>
				)}

				{viewMode === "table" && (isPublished ? (
					<div className="bg-white rounded-3xl border-2 border-zinc-100 shadow-sm overflow-hidden">
						<div className="p-2 overflow-x-auto min-h-[400px]">
							<CampaignTable
									campaigns={getActiveCampaigns()}
									canEdit={canEditContent}
									canDelete={canDeletePosts}
									onChanged={onContentChanged}
									orgs={orgs}
									activeProfile={activeProfile}
								/>
						</div>
					</div>
				) : (
					<ScheduledPostsTable
						posts={posts}
						status={statusFilter}
						loading={loading}
						canEdit={canEditContent}
						canDelete={canDeletePosts}
						canCreate={canMakePosts}
						onSchedule={openReschedule}
						onEdit={openPostEditor}
						onPreview={(target) => setPreviewPost(target as ScheduledPost)}
						canReview={canReviewPosts && !reviewingPostId}
						onApprove={(postId) => handleReview(postId, "approve")}
						onReject={(postId) => handleReview(postId, "reject")}
						onDelete={handleDelete}
						onCreate={openPostCreator}
					/>
				))}

				{(viewMode === "month" || viewMode === "week") && (
					<div className="bg-white rounded-3xl border-2 border-zinc-200 shadow-sm overflow-hidden transition-all duration-500 hover:border-zinc-300">
						{/* Day Labels */}
						<div className="grid grid-cols-7 bg-zinc-50/50 border-b-2 border-zinc-200">
							{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
								<div key={d} className="py-4 text-center text-[11px] font-black text-zinc-950 uppercase tracking-[0.2em]">
									{d}
								</div>
							))}
						</div>

						{/* Grid Cells */}
						<div className={`grid grid-cols-7 ${viewMode === "week" ? "min-h-[400px]" : ""}`}>
							{(viewMode === "month" ? calendarCells : Array.from({ length: 7 }, (_, i) => viewDate.startOf("week").add(i, "day"))).map((day, idx) => {
								const dayStr = day?.format("YYYY-MM-DD") ?? ""
								const dayPosts = dayStr ? (postsByDay[dayStr] ?? []) : []
								const isToday = day?.isSame(dayjs(), "day")
								const isCurrentMonth = day?.isSame(viewDate, "month")
								const isPast = day ? day.isBefore(dayjs(), "day") : false
								const isLastCol = (idx + 1) % 7 === 0

								return (
									<div
										key={idx}
										className={`
											relative min-h-[120px] p-2 border-b-2 border-zinc-100 transition-all duration-200
											${!isLastCol ? "border-r-2" : ""}
											${!day ? "bg-zinc-50/30" : "hover:bg-zinc-50/80"}
											${!isCurrentMonth && viewMode === "month" ? "opacity-30 grayscale" : ""}
											${isToday ? "bg-primary/5 ring-inset ring-2 ring-primary/20" : ""}
										`}
									>
										{day && (
											<div className="flex flex-col h-full">
												<div className="flex items-center justify-between mb-2">
													<span
														className={`text-xs w-7 h-7 flex items-center justify-center rounded-xl transition-all duration-300
														${isToday ? "bg-primary text-black font-black shadow-lg shadow-primary/30 scale-110" : "font-bold text-zinc-900"}`}
													>
														{day.date()}
													</span>
													{dayPosts.length > 0 && (
														<span className="text-[10px] font-black text-zinc-400 bg-zinc-100 px-1.5 py-0.5 rounded-md">
															{dayPosts.length}
														</span>
													)}
												</div>

												<div className="flex-1 space-y-1 overflow-y-auto no-scrollbar scroll-smooth">
													{dayPosts.slice(0, 4).map((p) => (
												<PostEventChip
													key={p._id}
													post={p}
													canEdit={canEditContent}
													canDelete={canDeletePosts}
													onPreview={() => setPreviewPost(p)}
													onEdit={() => openPostEditor(p)}
													onDelete={() => handleDelete(p._id)}
														/>
													))}
													{dayPosts.length > 4 && (
														<button
															onClick={() => {
																setViewDate(day)
																selectView("day")
															}}
															className="w-full text-[10px] font-black text-primary hover:bg-primary/10 rounded px-1 py-0.5 text-left transition-colors"
														>
															+{dayPosts.length - 4} more
														</button>
													)}
												</div>
											</div>
										)}
									</div>
								)
							})}
						</div>
					</div>
				)}

				{viewMode === "day" && (
					<div className="bg-white rounded-3xl border-2 border-zinc-200 shadow-sm p-8 space-y-6 min-h-[500px]">
						<div className="flex items-center justify-between">
							<div className="space-y-1">
								<h3 className="text-2xl font-black text-zinc-950">{viewDate.format("dddd, MMMM D")}</h3>
								<p className="text-sm font-bold text-zinc-500">{posts.length} posts scheduled for today</p>
							</div>
							<button
								onClick={() => selectView("month")}
								className="text-sm font-bold text-zinc-500 hover:text-zinc-950 transition-colors"
							>
								Back to Calendar
							</button>
						</div>

						<div className="space-y-4">
							{posts.length > 0 ? (
								posts.map((post) => (
									<PostCard
										key={post._id}
										post={post}
										canEdit={canEditContent}
										canDelete={canDeletePosts}
										onPreview={() => setPreviewPost(post)}
										onEdit={() => openPostEditor(post)}
										onDelete={() => handleDelete(post._id)}
									/>
								))
							) : (
								<div className="text-center py-20 bg-zinc-50 rounded-2xl border-2 border-dashed border-zinc-200">
									<p className="text-base font-bold text-zinc-400">No posts for this day.</p>
								</div>
							)}
						</div>
					</div>
				)}

				{/*
				  * Agenda only. This used to also render whenever `posts.length > 0` and the
				  * view was not day/month/week — which meant it fell through under the Table
				  * view and stacked a card list beneath the Published table. Those cards now
				  * live in ScheduledPostsTable, reached from the Table tab.
				  */}
				{viewMode === "agenda" && (
					<div className="space-y-8">
						{posts.length > 0 ? (
							Object.entries(postsByDay).sort(([a], [b]) => a.localeCompare(b)).map(([day, dayPosts]) => (
								<div key={day} className="space-y-4">
									<div className="flex items-center gap-4 sticky top-0 z-2 bg-zinc-50/80 backdrop-blur-md py-2 -mx-2 px-2 rounded-xl">
										<div className="w-12 h-12 bg-white rounded-2xl border-2 border-zinc-200 flex flex-col items-center justify-center shadow-sm">
											{day === UNSCHEDULED_KEY ? (
												<CalendarDays className="h-5 w-5 text-zinc-400" aria-hidden="true" />
											) : (
												<>
													<span className="text-[10px] font-black text-zinc-400 uppercase leading-none">{dayjs(day).format("MMM")}</span>
													<span className="text-lg font-black text-zinc-950 leading-tight">{dayjs(day).format("DD")}</span>
												</>
											)}
										</div>
										<div className="flex flex-col">
											<span className="text-xs font-black text-primary uppercase tracking-widest">
												{day === UNSCHEDULED_KEY ? "No date yet" : dayjs(day).format("dddd")}
											</span>
											<span className="text-sm font-bold text-zinc-950">
												{dayPosts.length} {dayPosts.length === 1 ? "post" : "posts"}
												{day === UNSCHEDULED_KEY ? " waiting for a date" : " scheduled"}
											</span>
										</div>
										<div className="flex-1 h-[2px] bg-zinc-200/50 rounded-full ml-2" />
									</div>
									<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-4">
										{dayPosts.map((post) => (
											<PostCard
												key={post._id}
												post={post}
												canEdit={canEditContent}
												canDelete={canDeletePosts}
												onPreview={() => setPreviewPost(post)}
												onEdit={() => openPostEditor(post)}
												onDelete={() => handleDelete(post._id)}
											/>
										))}
									</div>
								</div>
							))
						) : !loading && (
							<div className="text-center py-32 bg-white rounded-3xl border-2 border-zinc-200 border-dashed">
								<div className="text-5xl mb-6 animate-bounce">📅</div>
								<h3 className="text-xl font-black text-zinc-950 mb-2">Build your content strategy</h3>
								<p className="text-zinc-500 font-medium mb-8 max-w-sm mx-auto">Start scheduling posts to see them in your calendar and agenda views.</p>
								{canMakePosts && (
									<button
									onClick={openPostCreator}
										className="px-8 py-3 bg-primary text-black font-black rounded-2xl shadow-xl shadow-primary/20 hover:scale-105 transition-all active:scale-95"
									>
										Schedule first post
									</button>
								)}
							</div>
						)}
					</div>
				)}
			</div>
			)}

			{/*
			  * Paging footer for the two paged views (table, agenda). The calendar views
			  * are scoped by period rather than by page, so paging them would be
			  * meaningless. The row-range readout is shown even on a single page — it is
			  * what answers "is this all of it?", which a bare page number does not.
			  */}
			{!error && !isPublished && (viewMode === "table" || viewMode === "agenda") && posts.length > 0 && (
				<div className="mt-3 flex flex-col items-center justify-between gap-3 sm:flex-row">
					<p className="text-xs text-[#6b7c72]" aria-live="polite">
						Showing <span className="font-semibold text-[#00401C]">{rangeStart}–{rangeEnd}</span> of{" "}
						<span className="font-semibold text-[#00401C]">{total}</span> {total === 1 ? "post" : "posts"}
					</p>
					{totalPages > 1 && (
						<div className="flex items-center gap-2">
							<button
								type="button"
								onClick={() => setPage(Math.max(1, page - 1))}
								disabled={page === 1}
								className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#d8e3db] bg-white px-2.5 text-xs font-semibold text-[#344b3e] transition hover:bg-[#f2f6f3] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]"
							>
								<ChevronLeft className="h-4 w-4" aria-hidden="true" />
								Previous
							</button>
							<span className="text-xs text-[#6b7c72]">
								Page {page} of {totalPages}
							</span>
							<button
								type="button"
								onClick={() => setPage(Math.min(totalPages, page + 1))}
								disabled={page === totalPages}
								className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#d8e3db] bg-white px-2.5 text-xs font-semibold text-[#344b3e] transition hover:bg-[#f2f6f3] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]"
							>
								Next
								<ChevronRight className="h-4 w-4" aria-hidden="true" />
							</button>
						</div>
					)}
				</div>
			)}

			{/* ── Reschedule Modal ── */}
			{reschedulePost && (
				<div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4">
					<div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
						<h3 className="text-base font-semibold text-zinc-800 mb-1">Reschedule Post</h3>
						<p className="text-sm text-zinc-400 mb-4 line-clamp-2">{reschedulePost.body}</p>
						<label className="block text-xs text-zinc-500 uppercase tracking-wider mb-2">New date & time</label>
						<input
							type="datetime-local"
							value={newScheduledAt}
							min={dayjs().format("YYYY-MM-DDTHH:mm")}
							onChange={(e) => setNewScheduledAt(e.target.value)}
							className="w-full border border-zinc-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-primary/40 mb-4"
						/>
						<div className="flex gap-2">
							<button
								onClick={() => {
									setReschedulePost(null)
									setNewScheduledAt("")
								}}
								className="flex-1 py-2.5 rounded-xl border border-zinc-200 text-sm text-zinc-600 hover:bg-zinc-50 transition"
							>
								Cancel
							</button>
							<button
								onClick={handleReschedule}
								disabled={!newScheduledAt || rescheduling}
								className="flex-1 py-2.5 rounded-xl bg-primary text-black text-sm disabled:opacity-50 hover:opacity-90 transition"
							>
								{rescheduling ? "Saving…" : "Save"}
							</button>
						</div>
					</div>
				</div>
			)}

			<CreatePost
				open={openCreatePost}
				handelClick={() => {
					setOpenCreatePost(false)
					void fetchPosts()
				}}
				post={null}
				handelPetition={() => setOpenCreatePost(false)}
				orgs={orgs}
				activeProfile={activeProfile}
			/>

			<CreatePost
				open={!!editPost}
				handelClick={() => {
					setEditPost(null)
					void fetchPosts()
				}}
				post={editPost}
				handelPetition={() => setEditPost(null)}
				orgs={orgs}
				activeProfile={activeProfile}
			/>

			<ScheduledPostPreview
				post={previewPost}
				onClose={() => setPreviewPost(null)}
				onEdit={canEditContent ? (target) => editFromPreview(target as ScheduledPost) : undefined}
				canReview={canReviewPosts}
				reviewing={Boolean(previewPost && reviewingPostId === previewPost._id)}
				onApprove={async (postId) => {
					await handleReview(postId, "approve")
					setPreviewPost(null)
				}}
				onReject={async (postId) => {
					await handleReview(postId, "reject")
					setPreviewPost(null)
				}}
			/>

			<ConfirmDialog
				isOpen={!!postIdToDelete}
				onOpenChange={(open) => !open && setPostIdToDelete(null)}
				onConfirm={confirmDelete}
				title="Delete Scheduled Post?"
				description="Are you sure you want to cancel and delete this scheduled post? This action cannot be undone."
				variant="destructive"
				confirmText="Delete Post"
			/>
		</div>
	)
}

export default ContentCalendar
