/**
 * Table view for pipeline content — scheduled, draft, pending review and blocked posts.
 *
 * WHY THIS EXISTS
 * ---------------
 * The content calendar's "Table" tab used to be a dead end for everything except
 * Published content ("Table View Unavailable"), while an unrequested agenda-card
 * list leaked in underneath the Published table. This component is where that list
 * now lives: one honest, scannable table per status, reachable from the Table tab.
 *
 * DESIGN NOTES
 * ------------
 * - Row order is the server's (soonest first). There is deliberately no client-side
 *   sort control: sorting only the current page would reorder 20 of N rows and read
 *   as a whole-dataset sort, which is worse than no sort at all.
 * - Dates are rendered defensively. Drafts have no `scheduledAt`, adverts have no
 *   `createdAt`, and an invalid value must never reach the user as "Invalid Date".
 * - Row actions are always visible rather than revealed on hover: hover-only
 *   affordances are unreachable by keyboard and invisible on touch.
 */

import React from "react"
import { EDITABLE_POST_STATUSES } from "./ScheduledPostPreview"
import dayjs from "dayjs"
import relativeTime from "dayjs/plugin/relativeTime"
import { AlertTriangle, CalendarClock, Check, Eye, FileText, Pencil, Play, Plus, RotateCcw, X } from "lucide-react"

import { hashtagFor, labelFor } from "@/utils/taxonomy"
import PostPlatformTargets from "./PostPlatformTargets"

dayjs.extend(relativeTime)

// ─── Types ─────────────────────────────────────────────────────────────────

export interface ScheduledPostRow {
	_id: string
	body: string
	asset?: { url: string; type: string }[] | null
	scheduledAt?: string | null
	createdAt?: string | null
	status: string
	autoPostEnabled?: boolean | null
	categories?: string[] | null
	author?: any
	orgId?: string | null
	targetPlatforms?: string[] | null
}

interface ScheduledPostsTableProps {
	posts: ScheduledPostRow[]
	/** Drives column wording and the empty state. One of the calendar's status values. */
	status: string
	loading: boolean
	canEdit: boolean
	canDelete: boolean
	canCreate: boolean
	onSchedule: (post: ScheduledPostRow) => void
	onEdit: (post: ScheduledPostRow) => void
	onPreview: (post: ScheduledPostRow) => void
	canReview: boolean
	onApprove: (postId: string) => void
	onReject: (postId: string) => void
	onDelete: (postId: string) => void
	onCreate: () => void
}

// ─── Status presentation ───────────────────────────────────────────────────

const STATUS_PILL: Record<string, string> = {
	Scheduled: "bg-[#ecf8f0] text-[#275ccf] ring-[#cfe0ff]",
	Active: "bg-[#eef6f0] text-[#0B6E4F] ring-[#d1e4d6]",
	Draft: "bg-[#f4f5f4] text-[#5f6b63] ring-[#dfe4e0]",
	Pending: "bg-[#fdf6e7] text-[#8a6100] ring-[#f4e3b8]",
	Blocked: "bg-[#fdeeee] text-[#a4272b] ring-[#f5cfcf]",
}

const STATUS_LABEL: Record<string, string> = {
	Scheduled: "Scheduled",
	Active: "Published",
	Draft: "Draft",
	Pending: "Pending review",
	Blocked: "Blocked",
	Calendar: "Scheduled and pending",
}

/** Statuses where putting a date on the post is a meaningful next step. */
const SCHEDULABLE = new Set(["Scheduled", "Draft", "Pending", "Blocked"])

const EMPTY_STATE: Record<string, { title: string; description: string }> = {
	Calendar: {
		title: "Nothing planned yet",
		description: "Scheduled posts and posts awaiting review will appear here together.",
	},
	Scheduled: {
		title: "Nothing scheduled yet",
		description: "Posts you schedule will queue up here so you can see what publishes next.",
	},
	Draft: {
		title: "No drafts",
		description: "Drafts are posts you have saved but not scheduled. They will show up here.",
	},
	Pending: {
		title: "Nothing waiting for review",
		description: "Posts submitted for approval appear here until a reviewer clears them.",
	},
	Blocked: {
		title: "No blocked posts",
		description: "Posts held back by moderation would be listed here with the reason.",
	},
}

const asDate = (value?: string | null): dayjs.Dayjs | null => {
	if (!value) return null
	const parsed = dayjs(value)
	return parsed.isValid() ? parsed : null
}

const truncate = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`)

// ─── Cells ─────────────────────────────────────────────────────────────────

const ContentCell: React.FC<{ post: ScheduledPostRow }> = ({ post }) => {
	const image = post.asset?.find((a) => a?.type === "image" && a?.url)
	const video = post.asset?.find((a) => a?.type === "video" && a?.url)
	const categories = (post.categories ?? []).filter(Boolean)
	const caption = post.body?.trim()

	return (
		<div className="flex items-start gap-3">
			<div className="mt-0.5 shrink-0">
				{image ? (
					// eslint-disable-next-line @next/next/no-img-element
					<img src={image.url} alt="" className="h-10 w-10 rounded-lg border border-[#e4ebe6] object-cover" />
				) : (
					<div
						className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#e4ebe6] bg-[#f8fbf9] text-[#7d8c83]"
						aria-hidden="true"
					>
						{video ? <Play className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
					</div>
				)}
			</div>
			<div className="min-w-0">
				<p className="line-clamp-2 text-sm font-medium leading-snug text-[#00401C]">
					{caption ? truncate(caption, 160) : <span className="text-[#8b978f]">Untitled post</span>}
				</p>
				{categories.length > 0 && (
					<div className="mt-1 flex flex-wrap items-center gap-1">
						{categories.slice(0, 2).map((category) => (
							<span
								key={category}
								title={labelFor(category)}
								className="rounded-full bg-[#f1f5f2] px-1.5 py-0.5 text-[10px] font-medium text-[#5f7267]"
							>
								#{hashtagFor(category)}
							</span>
						))}
						{categories.length > 2 && (
							<span
								title={categories.slice(2).map(labelFor).join(", ")}
								className="text-[10px] font-medium text-[#8b978f]"
							>
								+{categories.length - 2}
							</span>
						)}
					</div>
				)}
			</div>
		</div>
	)
}

const DateCell: React.FC<{ post: ScheduledPostRow }> = ({ post }) => {
	const scheduled = asDate(post.scheduledAt)
	const created = asDate(post.createdAt)
	const isOverdue = Boolean(
		scheduled &&
		["Scheduled", "Pending"].includes(post.status) &&
		scheduled.isBefore(dayjs())
	)

	if (scheduled) {
		return (
			<div className="min-w-0">
				<p className="text-sm font-medium text-[#00401C]">{scheduled.format("ddd, D MMM YYYY")}</p>
				<p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#6b7c72]">
					<span>{scheduled.format("h:mm A")}</span>
					<span aria-hidden="true">·</span>
					<span>{scheduled.fromNow()}</span>
					{isOverdue && (
						<span
							title="This post was due to publish but has not gone out. Reschedule it or cancel it."
							className="inline-flex items-center gap-1 rounded-full bg-[#fdf1e7] px-1.5 py-0.5 text-[10px] font-semibold text-[#a4522b] ring-1 ring-inset ring-[#f3d8c2]"
						>
							<AlertTriangle className="h-3 w-3" aria-hidden="true" />
							{post.status === "Pending" ? "Review overdue" : "Overdue"}
						</span>
					)}
				</p>
			</div>
		)
	}

	if (created) {
		return (
			<div className="min-w-0">
				<p className="text-sm text-[#5f7267]">Not scheduled</p>
				<p className="mt-0.5 text-xs text-[#8b978f]">Created {created.format("D MMM YYYY")}</p>
			</div>
		)
	}

	return (
		<span className="text-sm text-[#8b978f]">
			<span aria-hidden="true">—</span>
			<span className="sr-only">No date</span>
		</span>
	)
}

// ─── Table ─────────────────────────────────────────────────────────────────

const SKELETON_ROWS = 5

const ScheduledPostsTable: React.FC<ScheduledPostsTableProps> = ({
	posts,
	status,
	loading,
	canEdit,
	canDelete,
	canCreate,
	onSchedule,
	onEdit,
	onPreview,
	canReview,
	onApprove,
	onReject,
	onDelete,
	onCreate,
}) => {
	const dateHeader = ["Scheduled", "Calendar"].includes(status) ? "Scheduled for" : "Date"
	const empty = EMPTY_STATE[status] ?? {
		title: "Nothing here yet",
		description: "Content matching this status will appear in this table.",
	}
	const showActionsColumn = true
	const columnCount = 6
	// Skeletons only stand in for a first load. Once rows exist, replacing them with
	// skeletons on every page change would make paging feel like a full reload, so
	// the existing rows stay put and fade instead.
	const showSkeletons = loading && posts.length === 0
	const isRefreshing = loading && posts.length > 0

	return (
		<div className="overflow-hidden rounded-xl border border-[#d8e3db] bg-white shadow-sm">
			<div className="overflow-x-auto">
				<table className="w-full min-w-[920px] border-collapse text-left" aria-busy={loading}>
					<caption className="sr-only">
						{status === "Scheduled" ? "Scheduled posts, soonest first" : `${STATUS_LABEL[status] ?? status} posts`}
					</caption>
					<thead className="bg-[#f8fbf9]">
						<tr>
							<th scope="col" className="px-4 py-3 text-xs font-semibold text-[#62756a]">
								Content
							</th>
							<th scope="col" className="px-4 py-3 text-xs font-semibold text-[#62756a]">
								{dateHeader}
							</th>
							<th scope="col" className="px-4 py-3 text-xs font-semibold text-[#62756a]">
								Status
							</th>
							<th scope="col" className="hidden px-4 py-3 text-xs font-semibold text-[#62756a] lg:table-cell">
								Auto-post
							</th>
							<th scope="col" className="px-4 py-3 text-xs font-semibold text-[#62756a]">
								Publishes to
							</th>
							{showActionsColumn && (
								<th scope="col" className="px-4 py-3 text-right text-xs font-semibold text-[#62756a]">
									Actions
								</th>
							)}
						</tr>
					</thead>

					<tbody className={`divide-y divide-[#eef2ef] transition-opacity ${isRefreshing ? "opacity-50" : "opacity-100"}`}>
						{showSkeletons &&
							Array.from({ length: SKELETON_ROWS }).map((_, index) => (
								<tr key={`skeleton-${index}`}>
									<td className="px-4 py-3">
										<div className="flex items-center gap-3">
											<div className="h-10 w-10 animate-pulse rounded-lg bg-[#eef2ef]" />
											<div className="flex-1 space-y-1.5">
												<div className="h-3 w-3/5 animate-pulse rounded bg-[#eef2ef]" />
												<div className="h-3 w-2/5 animate-pulse rounded bg-[#f3f6f4]" />
											</div>
										</div>
									</td>
									<td className="px-4 py-3">
										<div className="h-3 w-28 animate-pulse rounded bg-[#eef2ef]" />
									</td>
									<td className="px-4 py-3">
										<div className="h-5 w-20 animate-pulse rounded-full bg-[#eef2ef]" />
									</td>
									<td className="hidden px-4 py-3 lg:table-cell">
										<div className="h-3 w-10 animate-pulse rounded bg-[#eef2ef]" />
									</td>
									<td className="px-4 py-3">
										<div className="h-6 w-32 animate-pulse rounded-full bg-[#eef2ef]" />
									</td>
									{showActionsColumn && (
										<td className="px-4 py-3">
											<div className="ml-auto h-8 w-24 animate-pulse rounded-lg bg-[#eef2ef]" />
										</td>
									)}
								</tr>
							))}

						{!loading && posts.length === 0 && (
							<tr>
								<td colSpan={columnCount} className="px-4 py-16">
									<div className="mx-auto max-w-sm text-center">
										<div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#f1f5f2] text-[#5f7267]">
											<CalendarClock className="h-5 w-5" aria-hidden="true" />
										</div>
										<h3 className="text-sm font-semibold text-[#00401C]">{empty.title}</h3>
										<p className="mt-1 text-xs leading-relaxed text-[#6b7c72]">{empty.description}</p>
										{canCreate && (
											<button
												type="button"
												onClick={onCreate}
												className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#18C73E] px-3 text-sm font-semibold text-[#00401C] shadow-sm transition hover:bg-[#edb51f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C] focus-visible:ring-offset-2"
											>
												<Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
												Create post
											</button>
										)}
									</div>
								</td>
							</tr>
						)}

						{posts.map((post) => {
							const pill = STATUS_PILL[post.status] ?? STATUS_PILL.Draft
							const canEditPost = canEdit && EDITABLE_POST_STATUSES.includes(post.status)
							const canSchedule =
								canEdit && SCHEDULABLE.has(post.status) && !(canReview && post.status === "Pending")
							const scheduleLabel = ["Scheduled", "Pending"].includes(post.status) ? "Reschedule" : "Schedule"
							const canReviewPost = canReview && post.status === "Pending"

							return (
								<tr key={post._id} className="align-top transition-colors hover:bg-[#f8fbf9]">
									<td className="max-w-[380px] px-4 py-3">
										<ContentCell post={post} />
									</td>
									<td className="whitespace-nowrap px-4 py-3">
										<DateCell post={post} />
									</td>
									<td className="px-4 py-3">
										<span
											className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${pill}`}
										>
											{STATUS_LABEL[post.status] ?? post.status}
										</span>
									</td>
									<td className="hidden whitespace-nowrap px-4 py-3 lg:table-cell">
										{post.autoPostEnabled ? (
											<span
												className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B6E4F]"
												title="This post publishes automatically at its scheduled time."
											>
												<span className="h-1.5 w-1.5 rounded-full bg-[#2f9e63]" aria-hidden="true" />
												On
											</span>
										) : (
											<span
												className="inline-flex items-center gap-1.5 text-xs text-[#6b7c72]"
												title="This post will not publish on its own — someone has to publish it."
											>
												<span className="h-1.5 w-1.5 rounded-full bg-[#c3ccc6]" aria-hidden="true" />
												Off
											</span>
										)}
									</td>
									<td className="max-w-[260px] px-4 py-3">
										<PostPlatformTargets platforms={post.targetPlatforms} autoPostEnabled={post.autoPostEnabled} compact />
									</td>
									{showActionsColumn && (
										<td className="whitespace-nowrap px-4 py-3">
										<div className="flex items-center justify-end gap-1.5">
											<button
												type="button"
												onClick={() => onPreview(post)}
												className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#d8e3db] px-2.5 text-xs font-semibold text-[#344b3e] transition hover:bg-[#f2f6f3] hover:text-[#00401C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]"
											>
												<Eye className="h-3.5 w-3.5" aria-hidden="true" />
												Preview
											</button>
											{canEditPost && (
												<button
													type="button"
													onClick={() => onEdit(post)}
													className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#00401C] px-2.5 text-xs font-semibold text-white transition hover:bg-[#083a20] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]"
												>
													<Pencil className="h-3.5 w-3.5" aria-hidden="true" />
													Edit
												</button>
											)}
											{canReviewPost && (
												<>
													<button
														type="button"
														onClick={() => onApprove(post._id)}
														className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0B6E4F] px-2.5 text-xs font-semibold text-white transition hover:bg-[#124c2e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6E4F]"
													>
														<Check className="h-3.5 w-3.5" aria-hidden="true" />
														Approve
													</button>
													<button
														type="button"
														onClick={() => onReject(post._id)}
														className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#e9c7c7] px-2.5 text-xs font-semibold text-[#a4272b] transition hover:bg-[#fdeeee] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a4272b]"
													>
														<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
														Return
													</button>
												</>
											)}
												{canSchedule && (
													<button
														type="button"
														onClick={() => onSchedule(post)}
														className="h-8 rounded-lg border border-[#d8e3db] px-2.5 text-xs font-semibold text-[#344b3e] transition hover:bg-[#f2f6f3] hover:text-[#00401C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]"
													>
														{scheduleLabel}
													</button>
												)}
												{canDelete && (
													<button
														type="button"
														onClick={() => onDelete(post._id)}
														aria-label={`Delete post: ${truncate(post.body?.trim() || "Untitled post", 40)}`}
														title="Delete this post"
														className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#f0dada] text-[#a4272b] transition hover:bg-[#fdeeee] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a4272b]"
													>
														<X className="h-4 w-4" aria-hidden="true" />
													</button>
												)}
											</div>
										</td>
									)}
								</tr>
							)
						})}
					</tbody>
				</table>
			</div>
		</div>
	)
}

export default ScheduledPostsTable
