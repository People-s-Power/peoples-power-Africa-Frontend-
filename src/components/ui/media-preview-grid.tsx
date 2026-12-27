import React from "react"
import { Play, X } from "lucide-react"
import { cn } from "@/lib/utils"
import type { MediaAsset } from "@/utils/contentActions"

/**
 * The single media preview grid for every composer — create and edit alike.
 *
 * It exists because the five composers had five different answers to "how do I
 * take this file back off?": three rendered a red "Delete" caption under the
 * tile, the post composer hid an X behind `opacity-0 group-hover:opacity-100`
 * (invisible on any touch device, and undiscoverable on a desktop), and the
 * victory composer offered nothing at all. Attaching media is easy to undo only
 * if the control is visible at rest, so this one is — hover and focus deepen it
 * rather than reveal it.
 *
 * `items` is the same `{url, type}` shape the API takes as `AssetInput`, which is
 * also what every composer holds in state, so wiring is a straight swap.
 */
export interface MediaPreviewGridProps {
	items: MediaAsset[]
	/** Omit to render read-only previews. */
	onRemove?: (index: number) => void
	/** Announced to screen readers, e.g. "cover image". Defaults to "file". */
	noun?: string
	className?: string
}

export const MediaPreviewGrid: React.FC<MediaPreviewGridProps> = ({ items, onRemove, noun = "file", className }) => {
	if (!items?.length) return null

	return (
		<div className={cn("mt-4", className)}>
			<div className="flex flex-wrap gap-2">
				{items.map((item, index) => {
					const isVideo = String(item?.type).toLowerCase() === "video"
					return (
						// The url is not a safe key: the same file can legitimately be attached
						// twice, and duplicate keys drop tiles. Position is what removal uses.
						<div
							key={`${index}-${item?.url?.slice(-24) ?? ""}`}
							className="group relative h-[104px] w-[104px] overflow-hidden rounded-lg border border-gray-200 bg-gray-100"
						>
							{isVideo ? (
								<>
									{/* No autoplay: a grid of self-playing videos burns bandwidth and
									    steals attention from the form the person is filling in. */}
									<video src={item.url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
									<span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
										<span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/85">
											<Play className="ml-0.5 h-4 w-4 text-gray-800" fill="currentColor" />
										</span>
									</span>
								</>
							) : (
								// eslint-disable-next-line @next/next/no-img-element
								<img src={item.url} alt="" className="h-full w-full object-cover" />
							)}

							<span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-medium uppercase text-white backdrop-blur-sm">
								{isVideo ? "video" : "image"}
							</span>

							{onRemove && (
								<button
									type="button"
									onClick={() => onRemove(index)}
									aria-label={`Remove ${noun} ${index + 1}`}
									title="Remove"
									className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full border border-black/5 bg-white/90 text-gray-700 shadow-sm transition hover:bg-red-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-1 group-hover:bg-white"
								>
									<X className="h-3.5 w-3.5" />
								</button>
							)}
						</div>
					)
				})}
			</div>
			{onRemove && (
				<p className="mt-2 text-xs text-gray-500">
					{items.length} {items.length === 1 ? noun : `${noun}s`} attached — use ✕ to remove.
				</p>
			)}
		</div>
	)
}

export default MediaPreviewGrid
