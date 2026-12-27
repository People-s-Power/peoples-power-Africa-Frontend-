import React from "react"
import dayjs from "dayjs"
import { CalendarDays, Check, Clock, FileText, Pencil, RotateCcw } from "lucide-react"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { hashtagFor, labelFor } from "@/utils/taxonomy"
import PostPlatformTargets from "./PostPlatformTargets"

export interface PreviewableScheduledPost {
	_id: string
	body: string
	asset?: { url: string; type: string }[] | null
	scheduledAt?: string | null
	createdAt?: string | null
	status: string
	autoPostEnabled?: boolean | null
	categories?: string[] | null
	targetPlatforms?: string[] | null
}

/** Statuses whose content can still be changed. Pending posts are editable so a reviewer can fix them before approving. */
export const EDITABLE_POST_STATUSES = ["Draft", "Scheduled", "Pending"]

interface ScheduledPostPreviewProps {
	post: PreviewableScheduledPost | null
	onClose: () => void
	onEdit?: (post: PreviewableScheduledPost) => void
	/** Reviewers (org owner/admins) get Approve and Return directly in the preview. */
	canReview?: boolean
	reviewing?: boolean
	onApprove?: (postId: string) => void
	onReject?: (postId: string) => void
}

const ScheduledPostPreview: React.FC<ScheduledPostPreviewProps> = ({ post, onClose, onEdit, canReview, reviewing, onApprove, onReject }) => {
	if (!post) return null

	const assets = post.asset ?? []
	const scheduled = post.scheduledAt && dayjs(post.scheduledAt).isValid() ? dayjs(post.scheduledAt) : null
	const created = post.createdAt && dayjs(post.createdAt).isValid() ? dayjs(post.createdAt) : null
	const isPending = post.status === "Pending"
	const canEdit = Boolean(onEdit && EDITABLE_POST_STATUSES.includes(post.status))
	const canReviewPost = Boolean(canReview && isPending && onApprove)

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto overflow-x-hidden rounded-2xl border-[#d8e3db] p-0">
				<DialogHeader className="border-b border-[#edf2ee] px-6 py-5 pr-12 text-left">
					<div className="mb-2 flex items-center gap-2">
						<span className="rounded-full bg-[#eef4ef] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#0B6E4F]">
							{isPending ? "Pending review" : post.status}
						</span>
					</div>
					<DialogTitle className="text-xl text-[#00401C]">Post preview</DialogTitle>
					<DialogDescription>
						{canReviewPost
							? "Check the post below. Edit it if anything needs changing, then approve it to publish at the scheduled time."
							: "Review exactly what is saved before it is published."}
					</DialogDescription>
				</DialogHeader>

				<div className="min-w-0 space-y-5 px-6 py-5">
					<div className="min-w-0 rounded-2xl border border-[#e1e9e3] bg-white p-5 shadow-sm">
						<p className="whitespace-pre-wrap break-words text-sm leading-6 text-[#253d30] [overflow-wrap:anywhere]">{post.body || "Untitled post"}</p>
						{assets.length > 0 && (
							<div className="mt-4 grid gap-3 sm:grid-cols-2">
								{assets.map((asset, index) =>
									asset.type === "video" ? (
										<video key={`${asset.url}-${index}`} src={asset.url} controls className="max-h-72 w-full rounded-xl bg-black object-contain" />
									) : (
										<img key={`${asset.url}-${index}`} src={asset.url} alt="Post media" className="max-h-72 w-full rounded-xl bg-[#f4f7f5] object-contain" />
									),
								)}
							</div>
						)}
					</div>

					<div className="grid gap-3 sm:grid-cols-2">
						<div className="rounded-xl border border-[#e1e9e3] bg-[#f8fbf9] p-4">
							<div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#6b7c72]">
								{scheduled ? <CalendarDays className="h-4 w-4" aria-hidden="true" /> : <FileText className="h-4 w-4" aria-hidden="true" />}
								Timing
							</div>
							<p className="mt-2 text-sm font-medium text-[#00401C]">
								{scheduled ? scheduled.format("ddd, D MMM YYYY [at] h:mm A") : created ? `Draft created ${created.format("D MMM YYYY")}` : "Not scheduled"}
							</p>
						</div>
						<div className="rounded-xl border border-[#e1e9e3] bg-[#f8fbf9] p-4">
							<div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#6b7c72]">
								<Clock className="h-4 w-4" aria-hidden="true" />
								Publishes to
							</div>
							<div className="mt-2">
								<PostPlatformTargets platforms={post.targetPlatforms} autoPostEnabled={post.autoPostEnabled} />
							</div>
						</div>
					</div>

					{(post.categories ?? []).length > 0 && (
						<div className="flex flex-wrap gap-2">
							{(post.categories ?? []).map((category) => (
								<span key={category} title={labelFor(category)} className="rounded-full bg-[#f1f5f2] px-2.5 py-1 text-xs font-medium text-[#52685b]">
									#{hashtagFor(category)}
								</span>
							))}
						</div>
					)}
				</div>

				<div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t border-[#edf2ee] bg-white px-6 py-4">
					<button type="button" onClick={onClose} className="h-9 rounded-lg border border-[#d8e3db] px-3 text-sm font-semibold text-[#53675b] hover:bg-[#f7faf8]">
						Close
					</button>
					{canReviewPost && onReject && (
						<button
							type="button"
							disabled={reviewing}
							onClick={() => onReject(post._id)}
							className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#e9c7c7] px-3 text-sm font-semibold text-[#a4272b] hover:bg-[#fdeeee] disabled:opacity-50"
						>
							<RotateCcw className="h-4 w-4" aria-hidden="true" />
							Return to draft
						</button>
					)}
					{canEdit && (
						<button
							type="button"
							disabled={reviewing}
							onClick={() => onEdit?.(post)}
							className={
								canReviewPost
									? "inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#00401C] px-3 text-sm font-semibold text-[#00401C] hover:bg-[#eef4ef] disabled:opacity-50"
									: "inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#00401C] px-3 text-sm font-semibold text-white hover:bg-[#083a20] disabled:opacity-50"
							}
						>
							<Pencil className="h-4 w-4" aria-hidden="true" />
							Edit post
						</button>
					)}
					{canReviewPost && (
						<button
							type="button"
							disabled={reviewing}
							onClick={() => onApprove?.(post._id)}
							className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B6E4F] px-3 text-sm font-semibold text-white hover:bg-[#124c2e] disabled:opacity-50"
						>
							<Check className="h-4 w-4" aria-hidden="true" />
							{reviewing ? "Approving…" : "Approve"}
						</button>
					)}
				</div>
			</DialogContent>
		</Dialog>
	)
}

export default ScheduledPostPreview
