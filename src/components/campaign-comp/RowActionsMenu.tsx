/**
 * The per-row action menu for published content.
 *
 * WHY A MENU
 * ----------
 * The row previously carried up to three always-visible buttons (View, Promote,
 * Share) and no way to pause or delete anything. Adding two more buttons inline
 * would have pushed the row past the point where any of them can be found quickly,
 * and on a narrow screen the Actions column was already the first thing to be
 * squeezed. One trigger, one menu, one place to look.
 *
 * DESIGN NOTES
 * ------------
 * - View stays outside the menu. It is the action a reader wants most often, and
 *   burying the common case to tidy up the rare ones is the wrong trade. Share also
 *   stays outside: it is an existing Bootstrap dropdown, and a Bootstrap menu
 *   cannot nest inside a Radix one without both fighting over open state. Rebuilding
 *   its targets here would risk a working feature for a cosmetic gain.
 * - The menu only ever lists actions that will work on this row: pause appears for
 *   petitions and posts because their read paths honour status; promote appears for
 *   petitions because only they have the slug `/promote` resolves. Everything is
 *   asked of `capabilitiesFor`, so the menu cannot drift from what the API allows.
 * - Edit reopens the same modal that created the item, prefilled. A second, separate
 *   edit form is how the two drift apart until one of them starts writing fields the
 *   other does not know about.
 * - Delete is separated and coloured, and always goes through a confirmation that
 *   names what is being destroyed. Destructive and routine items sitting adjacent
 *   and identical is how a mis-click becomes a deletion.
 * - Radix handles focus, roving tabindex, Escape, outside-click and returning focus
 *   to the trigger. That is the entire reason not to hand-roll this.
 */

import React from "react"
import Link from "next/link"
import { ExternalLink, Link2, MoreHorizontal, Pause, Pencil, Play, Trash2, TrendingUp } from "lucide-react"

import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { capabilitiesFor, type ActionableContent } from "@/utils/contentActions"

export interface RowActionsMenuProps {
	camp: ActionableContent
	/** Human-readable name of the row, used in labels so the menu is unambiguous to a screen reader. */
	title: string
	/** Canonical URL of the content, or null when it is not addressable. */
	href: string | null
	promoteHref: string | null
	/** Whether this row is already promoted, so the item can say Upgrade rather than Promote. */
	isPromoted?: boolean
	/** Whether the operator holds the content permission. Distinct from whether the row supports the action. */
	canEdit: boolean
	canDelete: boolean
	/** Omitted when this row has no working edit path; the item is then not rendered. */
	onEdit?: () => void
	onPauseToggle: () => void
	onDelete: () => void
	onCopyLink: () => void
	busy?: boolean
}

const ITEM = "cursor-pointer text-[#00401C] focus:bg-[#f2f6f3] focus:text-[#00401C]"

const RowActionsMenu: React.FC<RowActionsMenuProps> = ({
	camp,
	title,
	href,
	promoteHref,
	isPromoted = false,
	canEdit,
	canDelete,
	onEdit,
	onPauseToggle,
	onDelete,
	onCopyLink,
	busy = false,
}) => {
	const caps = capabilitiesFor(camp)
	const label = title || "untitled content"

	// Two independent gates, deliberately kept apart: `caps` is what the content type
	// supports, `canEdit`/`canDelete` is what this operator is permitted to do. An item
	// appears only when both agree.
	const showEdit = caps.canEdit && canEdit && Boolean(onEdit)
	const showPause = caps.canPause && canEdit
	const showDelete = caps.canDelete && canDelete
	// Copy link needs somewhere to point.
	const showCopy = Boolean(href)
	const showPromote = Boolean(promoteHref)

	// With nothing to offer, a trigger that opens an empty menu is worse than no
	// trigger: it reads as a broken control rather than an absent one.
	if (!showEdit && !showPause && !showDelete && !showCopy && !showPromote) return null

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					disabled={busy}
					aria-label={`More actions for ${label}`}
					title="More actions"
					className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#d8e3db] text-[#344b3e] transition hover:bg-[#f2f6f3] hover:text-[#00401C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00401C] disabled:cursor-not-allowed disabled:opacity-50 data-[state=open]:bg-[#f2f6f3]"
				>
					<MoreHorizontal className="h-4 w-4" aria-hidden="true" />
				</button>
			</DropdownMenuTrigger>

			<DropdownMenuContent align="end" className="w-56">
				<DropdownMenuLabel className="max-w-[13rem] truncate text-xs font-normal text-[#6b7c72]">
					{label}
				</DropdownMenuLabel>
				<DropdownMenuSeparator />

				{href && (
					<DropdownMenuItem asChild className={ITEM}>
						<Link href={href}>
							<a className="flex w-full items-center gap-2">
								<ExternalLink className="h-4 w-4" aria-hidden="true" />
								Open
							</a>
						</Link>
					</DropdownMenuItem>
				)}

				{showCopy && (
					<DropdownMenuItem className={ITEM} onSelect={onCopyLink}>
						<Link2 className="h-4 w-4" aria-hidden="true" />
						Copy link
					</DropdownMenuItem>
				)}

				{showPromote && promoteHref && (
					<DropdownMenuItem asChild className={ITEM}>
						<Link href={promoteHref}>
							<a className="flex w-full items-center gap-2">
								<TrendingUp className="h-4 w-4" aria-hidden="true" />
								{isPromoted ? "Upgrade promotion" : "Promote"}
							</a>
						</Link>
					</DropdownMenuItem>
				)}

				{(showEdit || showPause) && <DropdownMenuSeparator />}

				{showEdit && (
					<DropdownMenuItem className={ITEM} onSelect={onEdit}>
						<Pencil className="h-4 w-4" aria-hidden="true" />
						Edit
					</DropdownMenuItem>
				)}

				{showPause && (
					<>
						<DropdownMenuItem className={ITEM} onSelect={onPauseToggle}>
							{caps.isPaused ? (
								<>
									<Play className="h-4 w-4" aria-hidden="true" />
									Publish again
								</>
							) : (
								<>
									<Pause className="h-4 w-4" aria-hidden="true" />
									Pause
								</>
							)}
						</DropdownMenuItem>
					</>
				)}

				{showDelete && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuItem
							className="cursor-pointer text-[#a4272b] focus:bg-[#fdeeee] focus:text-[#a4272b]"
							onSelect={onDelete}
						>
							<Trash2 className="h-4 w-4" aria-hidden="true" />
							Delete
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	)
}

export default RowActionsMenu
