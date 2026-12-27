/**
 * Table of published content — petitions, posts, events, adverts and victories in
 * one list.
 *
 * WHY THIS WAS REWRITTEN
 * ---------------------
 * The five content types are structurally different, and the previous version
 * assumed they were not. Every column that assumed a shape produced a visible
 * defect in production:
 *
 *   - Title read `title || caption || name`, so posts and victories — which carry
 *     their text in `body` — rendered as an empty cell.
 *   - The thumbnail read `image || image[0]`, which throws on `null` and yields a
 *     broken `src` for `[]` (an empty array is truthy).
 *   - `Status` rendered a green tick with no label. No query in this dashboard
 *     selects `status`, so the tick was a constant, not a fact.
 *   - `Endorsements` rendered `Number(undefined) + 1` — literally "NaN" on every
 *     row — because no query selects `endorsements` either.
 *   - Every row linked to `/campaigns/{slug}`, but only petitions have a slug, so
 *     four of five types navigated to `/campaigns/undefined`.
 *   - "Promote" passed `_id` where `/promote` expects a petition slug
 *     (`getCampaign(slug:)`), so the action was broken for every row.
 *
 * The columns kept are the ones every type actually provides: what it is, when it
 * went out, and how many views it has. Nothing here is inferred from a field the
 * queries do not select — a column that cannot be true is worse than no column.
 *
 * ROW ACTIONS
 * -----------
 * Each row carries a View link, the existing Share control, and an overflow menu
 * holding the management actions: copy link, promote, pause/resume and delete.
 * Which of those appear is decided per row by `capabilitiesFor` rather than by this
 * component, so the menu can never offer something the API will not honour. See
 * `utils/contentActions.ts` for why pause is available on petitions and posts only.
 */

import dayjs from "dayjs"
import relativeTime from "dayjs/plugin/relativeTime"
import { ExternalLink, FileText, Megaphone, PauseCircle, Play, ScrollText, Trophy, CalendarDays } from "lucide-react"
import Link from "next/link"
import React from "react"
import { toast } from "react-toastify"

import ShareIcon from "@/workspace/components/ShareIcon"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { BASEURL } from "utils/constants"
import { ICampaign } from "types/Applicant.types"
import {
	capabilitiesFor,
	deleteConsequence,
	deleteContent,
	setContentPaused,
	type ActionableContent,
} from "@/utils/contentActions"

import EditContentModal from "@/components/campaign-comp/EditContentModal"
import RowActionsMenu from "@/components/campaign-comp/RowActionsMenu"
import { CampaignShareMenuList } from "@/workspace/components/campaign-comp/Share"

dayjs.extend(relativeTime)

// ─── Type descriptors ──────────────────────────────────────────────────────

type ContentKind = "Petition" | "Post" | "Event" | "Advert" | "Victory"

const KIND_META: Record<ContentKind, { label: string; pill: string; icon: React.ElementType }> = {
	Petition: { label: "Petition", pill: "bg-[#ecf8f0] text-[#275ccf] ring-[#cfe0ff]", icon: ScrollText },
	Post: { label: "Post", pill: "bg-[#f4f5f4] text-[#5f6b63] ring-[#dfe4e0]", icon: FileText },
	Event: { label: "Event", pill: "bg-[#f2eefe] text-[#5b3fc4] ring-[#ddd3fa]", icon: CalendarDays },
	Advert: { label: "Advert", pill: "bg-[#fdf6e7] text-[#8a6100] ring-[#f4e3b8]", icon: Megaphone },
	Victory: { label: "Victory", pill: "bg-[#eef6f0] text-[#0B6E4F] ring-[#d1e4d6]", icon: Trophy },
}

const KINDS = new Set<string>(Object.keys(KIND_META))

const kindOf = (camp: any): ContentKind | null => {
	const typename = camp?.__typename
	return typeof typename === "string" && KINDS.has(typename) ? (typename as ContentKind) : null
}

/** The subset of fields any of the five content types might carry a name in. */
interface TitledContent {
	title?: string | null
	name?: string | null
	caption?: string | null
	body?: string | null
	aim?: string | null
}

/**
 * The one field that holds a human-readable name differs per type: petitions use
 * `title`, events `name`, adverts `caption`, posts and victories `body`. Checked
 * in that order so a type carrying two of them still shows the more specific one.
 *
 * Exported so that anything filtering these rows matches against the same text
 * the table displays — a search that reads different fields than the column it
 * filters is indistinguishable from a broken search.
 */
export const campaignTitle = (camp: TitledContent | null | undefined): string => {
	const candidate = [camp?.title, camp?.name, camp?.caption, camp?.body, camp?.aim]
		.map((value) => (typeof value === "string" ? value.trim() : ""))
		.find(Boolean)
	if (!candidate) return ""
	return candidate.length <= 120 ? candidate : `${candidate.slice(0, 120).trimEnd()}…`
}

/**
 * `image` is a `String` on some types and an array on others, and is frequently
 * `null` or `[]`. Assets are the newer field and win when both are present.
 */
const thumbOf = (camp: any): { url: string; kind: "image" | "video" } | null => {
	const assets: any[] = Array.isArray(camp?.asset) ? camp.asset : []
	const assetImage = assets.find((a) => a?.type === "image" && a?.url)
	if (assetImage) return { url: assetImage.url, kind: "image" }
	const assetVideo = assets.find((a) => a?.type === "video" && a?.url)
	if (assetVideo) return { url: assetVideo.url, kind: "video" }

	const raw = camp?.image
	if (typeof raw === "string" && raw.trim()) return { url: raw, kind: "image" }
	if (Array.isArray(raw)) {
		const first = raw.find((value) => typeof value === "string" && value.trim())
		if (first) return { url: first, kind: "image" }
	}
	return null
}

/**
 * Petitions have their own slug route. Everything else is served by the shared
 * `/{Typename}?page={id}` resolver in `pages/[slug].tsx`. Returns null when
 * neither is addressable, so the row renders as plain text rather than a link
 * to a 404.
 */
const hrefOf = (camp: any): string | null => {
	const kind = kindOf(camp)
	if (kind === "Petition") return camp?.slug ? `/campaigns/${camp.slug}` : null
	if (kind && camp?._id) return `/${kind}?page=${camp._id}`
	return null
}

const countOf = (value: unknown): number => (Array.isArray(value) ? value.length : 0)

/**
 * Display order: newest first.
 *
 * Sorting here rather than at each call site is what makes the caption true. The
 * combined list arrives as a stable concatenation of five queries and the
 * per-type lists arrive in whatever order their resolver returned, so neither is
 * meaningfully ordered for a reader. Undated items sort last instead of being
 * dropped, and the input array is copied because callers hold it in React state.
 */
const timeOf = (camp: any): number => {
	const parsed = camp?.createdAt ? new Date(camp.createdAt).getTime() : NaN
	return Number.isNaN(parsed) ? -Infinity : parsed
}

const newestFirst = (rows: any[]): any[] => [...rows].sort((a, b) => timeOf(b) - timeOf(a))

// ─── Row ───────────────────────────────────────────────────────────────────

const SingleRow = ({
	camp,
	canEdit,
	canDelete,
	onRequestDelete,
	onRequestEdit,
	onChanged,
}: {
	camp: ICampaign
	canEdit: boolean
	canDelete: boolean
	onRequestDelete: (camp: ICampaign) => void
	onRequestEdit: (camp: ICampaign) => void
	onChanged?: () => void
}) => {
	const kind = kindOf(camp)
	const meta = kind ? KIND_META[kind] : null
	const KindIcon = meta?.icon ?? FileText
	const title = campaignTitle(camp)
	const thumb = thumbOf(camp)
	const href = hrefOf(camp)
	const created = camp?.createdAt ? dayjs(camp.createdAt) : null
	const hasCreated = Boolean(created?.isValid())
	// Only petitions select `promoted`, and `/promote` resolves a petition slug.
	const promoteHref = kind === "Petition" && camp?.slug ? `/promote?slug=${camp.slug}` : null

	const [busy, setBusy] = React.useState(false)
	/**
	 * Paused state is tracked locally as well as on the row so the pill flips the
	 * instant the server confirms, without waiting for the parent's refetch to come
	 * back. `camp.status` still wins whenever the parent re-renders with fresh data —
	 * the local value is a head start, not a second source of truth.
	 */
	const [localStatus, setLocalStatus] = React.useState<string | null>(null)
	React.useEffect(() => setLocalStatus(null), [camp?.status])

	const effective: ActionableContent = { ...(camp as any), status: localStatus ?? (camp as any)?.status }
	const caps = capabilitiesFor(effective)

	const copyLink = async () => {
		if (!href) return
		const absolute = `${BASEURL}${href}`
		try {
			await navigator.clipboard.writeText(absolute)
			toast.success("Link copied")
		} catch {
			// Clipboard access is refused on insecure origins and in some browsers.
			// Showing the URL beats a silent no-op: it can still be copied by hand.
			toast.info(absolute)
		}
	}

	const togglePause = async () => {
		if (busy) return
		const nextPaused = !caps.isPaused
		setBusy(true)
		try {
			const confirmed = await setContentPaused(effective, nextPaused)
			setLocalStatus(confirmed)
			toast.success(nextPaused ? "Paused. It is no longer publicly visible." : "Published again.")
			onChanged?.()
		} catch (error: any) {
			toast.error(error?.message || "That didn't work. Please try again.")
		} finally {
			setBusy(false)
		}
	}

	const label = (
		<span className="flex items-start gap-3">
			<span className="mt-0.5 shrink-0">
				{thumb?.kind === "image" ? (
					// eslint-disable-next-line @next/next/no-img-element
					<img src={thumb.url} alt="" className="h-10 w-10 rounded-lg border border-[#e4ebe6] object-cover" />
				) : (
					<span
						className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#e4ebe6] bg-[#f8fbf9] text-[#7d8c83]"
						aria-hidden="true"
					>
						{thumb?.kind === "video" ? <Play className="h-4 w-4" /> : <KindIcon className="h-4 w-4" />}
					</span>
				)}
			</span>
			<span className="min-w-0">
				<span className="line-clamp-2 text-sm font-medium leading-snug text-[#00401C]">
					{title || <span className="text-[#8b978f]">Untitled {meta?.label.toLowerCase() ?? "item"}</span>}
				</span>
				{/*
				 * Paused content stays in this table but is hidden from visitors, which is
				 * invisible from the dashboard unless the row says so. The chip is what
				 * stops someone assuming their content is live while it is not.
				 */}
				{caps.isPaused && (
					<span
						title="Paused — visitors cannot see this. Use Publish again to restore it."
						className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#fdf1e7] px-2 py-0.5 text-[11px] font-semibold text-[#a4522b] ring-1 ring-inset ring-[#f3d8c2]"
					>
						<PauseCircle className="h-3 w-3" aria-hidden="true" />
						Paused
					</span>
				)}
			</span>
		</span>
	)

	return (
		<tr className="align-top transition-colors hover:bg-[#f8fbf9]">
			<td className="max-w-[380px] px-4 py-3">
				{href ? (
					<Link href={href}>
						<a className="group block rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]">
							<span className="group-hover:underline">{label}</span>
						</a>
					</Link>
				) : (
					label
				)}
			</td>

			<td className="whitespace-nowrap px-4 py-3">
				{meta ? (
					<span
						className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${meta.pill}`}
					>
						<meta.icon className="h-3 w-3" aria-hidden="true" />
						{meta.label}
					</span>
				) : (
					<span className="text-sm text-[#8b978f]">
						<span aria-hidden="true">—</span>
						<span className="sr-only">Unknown type</span>
					</span>
				)}
			</td>

			<td className="whitespace-nowrap px-4 py-3">
				{hasCreated && created ? (
					<div>
						<p className="text-sm font-medium text-[#00401C]">{created.format("D MMM YYYY")}</p>
						<p className="mt-0.5 text-xs text-[#6b7c72]">{created.fromNow()}</p>
					</div>
				) : (
					<span className="text-sm text-[#8b978f]">
						<span aria-hidden="true">—</span>
						<span className="sr-only">No date</span>
					</span>
				)}
			</td>

			<td className="whitespace-nowrap px-4 py-3 text-sm tabular-nums text-[#344b3e]">
				{countOf(camp?.views).toLocaleString()}
			</td>

			<td className="whitespace-nowrap px-4 py-3">
				<div className="flex items-center justify-end gap-1">
					{href && (
						<Link href={href}>
							<a
								title="Open this content"
								className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d8e3db] px-2.5 text-xs font-semibold text-[#344b3e] transition hover:bg-[#f2f6f3] hover:text-[#00401C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]"
							>
								<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
								View
							</a>
						</Link>
					)}
					<CampaignShareMenuList camp={camp}>
						<button
							type="button"
							aria-label={`Share: ${title || "untitled content"}`}
							title="Share"
							className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#d8e3db] text-[#344b3e] transition hover:bg-[#f2f6f3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C]"
						>
							<ShareIcon />
						</button>
					</CampaignShareMenuList>
					<RowActionsMenu
						camp={effective}
						title={title}
						href={href}
						promoteHref={promoteHref}
						isPromoted={Boolean((camp as any)?.promoted)}
						canEdit={canEdit}
						canDelete={canDelete}
						busy={busy}
						onCopyLink={copyLink}
						onEdit={caps.canEdit ? () => onRequestEdit(camp) : undefined}
						onPauseToggle={togglePause}
						onDelete={() => onRequestDelete(camp)}
					/>
				</div>
			</td>
		</tr>
	)
}

// ─── Table ─────────────────────────────────────────────────────────────────

export interface CampaignTableProps {
	campaigns: any
	/**
	 * Whether this operator may change content. Defaults to true so the two existing
	 * call sites keep working, and so a permission lookup that has not resolved yet
	 * cannot silently hide the controls — the API is the authority either way, and a
	 * menu item that 401s is easier to diagnose than one that never appeared.
	 */
	canEdit?: boolean
	canDelete?: boolean
	/** Called after a row is paused, resumed, edited or deleted, so the caller can refetch. */
	onChanged?: () => void
	orgs?: any
	activeProfile?: any
}

const CampaignTable = ({
	campaigns,
	canEdit = true,
	canDelete = true,
	onChanged,
	orgs,
	activeProfile,
}: CampaignTableProps): JSX.Element => {
	const rows = React.useMemo(() => newestFirst(Array.isArray(campaigns) ? campaigns : []), [campaigns])

	/**
	 * Delete confirmation and the edit modal both live here rather than in the row.
	 *
	 * A dialog rendered inside a `<tr>` is invalid markup, and a per-row modal means
	 * one mounted dialog for every row in the table. Holding a single target at the
	 * table level also makes "which row am I about to destroy" a single piece of state
	 * rather than N pieces that can disagree.
	 */
	const [deleteTarget, setDeleteTarget] = React.useState<ICampaign | null>(null)
	const [deleting, setDeleting] = React.useState(false)
	const [editTarget, setEditTarget] = React.useState<ICampaign | null>(null)

	const targetCaps = capabilitiesFor(deleteTarget as ActionableContent | null)
	const targetTitle = deleteTarget ? campaignTitle(deleteTarget) : ""

	const confirmDelete = async () => {
		if (!deleteTarget || deleting) return
		setDeleting(true)
		try {
			await deleteContent(deleteTarget as ActionableContent)
			toast.success(`Deleted${targetTitle ? `: ${targetTitle}` : ""}`)
			setDeleteTarget(null)
			onChanged?.()
		} catch (error: any) {
			// Left open on failure: closing the dialog would suggest the delete happened.
			toast.error(error?.message || "That didn't work. Please try again.")
		} finally {
			setDeleting(false)
		}
	}

	/**
	 * The modals report their own success and close themselves, so there is no save
	 * callback to hook. Refetching on close is the reliable signal — it costs one query
	 * after a cancelled edit, which is cheaper than a row that still shows stale text.
	 */
	const closeEditor = () => {
		setEditTarget(null)
		onChanged?.()
	}

	return (
		<div className="overflow-hidden rounded-xl border border-[#d8e3db] bg-white">
			<div className="overflow-x-auto">
				<table className="w-full min-w-[680px] border-collapse text-left">
					<caption className="sr-only">Published content, newest first</caption>
					<thead className="bg-[#f8fbf9]">
						<tr>
							<th scope="col" className="px-4 py-3 text-xs font-semibold text-[#62756a]">
								Content
							</th>
							<th scope="col" className="px-4 py-3 text-xs font-semibold text-[#62756a]">
								Type
							</th>
							<th scope="col" className="px-4 py-3 text-xs font-semibold text-[#62756a]">
								Published
							</th>
							<th scope="col" className="px-4 py-3 text-xs font-semibold text-[#62756a]">
								Views
							</th>
							<th scope="col" className="px-4 py-3 text-right text-xs font-semibold text-[#62756a]">
								Actions
							</th>
						</tr>
					</thead>
					<tbody className="divide-y divide-[#eef2ef]">
						{rows.length === 0 ? (
							<tr>
								<td colSpan={5} className="px-4 py-16">
									<div className="mx-auto max-w-sm text-center">
										<div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#f1f5f2] text-[#5f7267]">
											<FileText className="h-5 w-5" aria-hidden="true" />
										</div>
										<h3 className="text-sm font-semibold text-[#00401C]">Nothing published yet</h3>
										<p className="mt-1 text-xs leading-relaxed text-[#6b7c72]">
											Content that has gone live appears here with its views.
										</p>
									</div>
								</td>
							</tr>
						) : (
							rows.map((camp, index) => (
								<SingleRow
									key={camp?._id ?? index}
									camp={camp}
									canEdit={canEdit}
									canDelete={canDelete}
									onRequestDelete={setDeleteTarget}
									onRequestEdit={setEditTarget}
									onChanged={onChanged}
								/>
							))
						)}
					</tbody>
				</table>
			</div>

			<ConfirmDialog
				isOpen={Boolean(deleteTarget)}
				onOpenChange={(open) => {
					// Ignored mid-delete: dismissing the dialog while the request is in flight
					// would leave the user with no idea whether it went through.
					if (!open && !deleting) setDeleteTarget(null)
				}}
				title={targetTitle ? `Delete "${targetTitle}"?` : "Delete this content?"}
				description={deleteConsequence(targetCaps.kind)}
				confirmText="Delete"
				cancelText="Keep it"
				variant="destructive"
				status={deleting ? "loading" : "idle"}
				onConfirm={confirmDelete}
			/>

			<EditContentModal camp={editTarget} onClose={closeEditor} orgs={orgs} activeProfile={activeProfile} />
		</div>
	)
}

export default CampaignTable
