"use client"
import { useState, useEffect, useCallback } from "react"
import { X, Loader2, Search, ExternalLink, RefreshCw } from "lucide-react"
import axios from "axios"
import { HTTP_URI } from "utils/constants"
import { toast } from "react-toastify"
import { Dialog, DialogContent } from "../ui/dialog"

// ─── Types ────────────────────────────────────────────────────────────────────

interface CanvaDesign {
	id: string
	title: string
	thumbnail?: { url: string }
	urls?: { edit_url?: string; view_url?: string }
	created_at: number
	updated_at: number
}

interface CanvaFilePickerProps {
	open: boolean
	onClose: () => void
	connectionId: string
	userId: string
	orgId?: string
	mediaType: "image" | "video"
	onSelect: (file: { url: string; type: "image" | "video"; name: string }) => void
}

// ─── Component ────────────────────────────────────────────────────────────────

const CanvaFilePicker = ({ open, onClose, connectionId, userId, orgId, mediaType, onSelect }: CanvaFilePickerProps) => {
	const [designs, setDesigns] = useState<CanvaDesign[]>([])
	const [loading, setLoading] = useState(false)
	const [search, setSearch] = useState("")
	const [searchInput, setSearchInput] = useState("")
	const [uploading, setUploading] = useState<string | null>(null)
	const [continuationToken, setContinuationToken] = useState<string | undefined>()
	const [hasMore, setHasMore] = useState(false)

	const fetchDesigns = useCallback(
		async (query?: string, token?: string) => {
			setLoading(true)
			try {
				const params: Record<string, string> = { userId, connectionId }
				if (orgId) params.orgId = orgId
				if (query) params.search = query
				if (token) params.continuationToken = token

				const { data } = await axios.get(`${HTTP_URI}/cloud/canva/designs`, { params })
				if (data.success) {
					if (token) {
						setDesigns((prev) => [...prev, ...data.data])
					} else {
						setDesigns(data.data)
					}
					setContinuationToken(data.continuationToken)
					setHasMore(data.hasMore ?? false)
				}
			} catch {
				toast.error("Failed to load Canva designs")
			} finally {
				setLoading(false)
			}
		},
		[userId, connectionId, orgId],
	)

	useEffect(() => {
		if (open) fetchDesigns()
	}, [open, fetchDesigns])

	const handleSearch = (e: React.FormEvent) => {
		e.preventDefault()
		setSearch(searchInput)
		setContinuationToken(undefined)
		fetchDesigns(searchInput)
	}

	/**
	 * Export the design and upload to Cloudinary via the backend.
	 * We request an export from Canva's export API, then pass the download URL
	 * to our existing /cloud/upload/canva endpoint.
	 */
	const handleSelect = async (design: CanvaDesign) => {
		setUploading(design.id)
		try {
			// Step 1: Request a Canva export (PNG for images, MP4 for video)
			const format = mediaType === "video" ? "mp4" : "png"
			const params: Record<string, string> = { userId, connectionId, designId: design.id, format }
			if (orgId) params.orgId = orgId

			const exportRes = await axios.post(`${HTTP_URI}/cloud/canva/export`, params)
			if (!exportRes.data.success) {
				throw new Error(exportRes.data.message || "Export failed")
			}

			const exportUrl: string = exportRes.data.exportUrl

			// Step 2: Download the export URL and upload to Cloudinary
			const uploadRes = await axios.post(`${HTTP_URI}/cloud/upload/canva`, { exportUrl })
			if (!uploadRes.data.success) {
				throw new Error(uploadRes.data.message || "Upload failed")
			}

			onSelect({
				url: uploadRes.data.data.url,
				type: uploadRes.data.data.type,
				name: design.title || "Canva design",
			})
			onClose()
		} catch (err: any) {
			toast.error(err?.message || "Failed to import Canva design")
		} finally {
			setUploading(null)
		}
	}

	if (!open) return null

	return (
		<Dialog
			open={open}
			onOpenChange={(v) => {
				if (!v && !uploading) onClose()
			}}
		>
			<DialogContent hideCloseButton={true} className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]">
				{/* Header */}
				<div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
					<div className="flex items-center gap-2.5">
						{/* Canva logo */}
						<div className="w-7 h-7 rounded-full bg-[#7d2ae7] flex items-center justify-center">
							<svg viewBox="0 0 20 20" width="14" height="14" fill="white">
								<circle cx="10" cy="10" r="10" fill="#7d2ae7" />
								<text x="5" y="14" fontSize="10" fill="white" fontWeight="bold">
									C
								</text>
							</svg>
						</div>
						<h2 className="text-sm font-bold text-gray-900">Canva Designs</h2>
					</div>
					<button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg transition">
						<X className="w-4 h-4 text-gray-500" />
					</button>
				</div>

				{/* Search bar */}
				<div className="px-5 py-3 border-b border-gray-50">
					<form onSubmit={handleSearch} className="flex gap-2">
						<div className="relative flex-1">
							<Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
							<input
								type="text"
								value={searchInput}
								onChange={(e) => setSearchInput(e.target.value)}
								placeholder="Search designs..."
								className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
							/>
						</div>
						<button type="submit" className="px-3 py-2 bg-gray-900 text-white text-xs font-semibold rounded-lg hover:bg-gray-800 transition">
							Search
						</button>
						<button
							type="button"
							onClick={() => {
								setSearchInput("")
								setSearch("")
								fetchDesigns()
							}}
							className="px-2 py-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition"
						>
							<RefreshCw className="w-3.5 h-3.5" />
						</button>
					</form>
				</div>

				{/* Grid */}
				<div className="flex-1 overflow-y-auto p-4">
					{loading && designs.length === 0 ? (
						<div className="flex flex-col items-center justify-center py-16 gap-3">
							<Loader2 className="w-6 h-6 text-indigo-500 animate-spin" />
							<p className="text-sm text-gray-400">Loading your designs...</p>
						</div>
					) : designs.length === 0 ? (
						<div className="flex flex-col items-center justify-center py-16 gap-2">
							<p className="text-sm font-semibold text-gray-500">No designs found</p>
							<p className="text-xs text-gray-400">Try a different search or create a new design in Canva</p>
							<a
								href="https://www.canva.com/design"
								target="_blank"
								rel="noopener noreferrer"
								className="mt-2 flex items-center gap-1.5 text-xs text-indigo-600 hover:underline font-semibold"
							>
								Open Canva <ExternalLink className="w-3 h-3" />
							</a>
						</div>
					) : (
						<>
							<div className="grid grid-cols-3 gap-3">
								{designs.map((design) => {
									const isUploading = uploading === design.id
									return (
										<button
											key={design.id}
											onClick={() => handleSelect(design)}
											disabled={!!uploading}
											className={`relative group rounded-xl overflow-hidden border border-gray-100 hover:border-indigo-300 transition-all
                        ${isUploading ? "opacity-70" : "hover:shadow-md"}`}
										>
											{/* Thumbnail */}
											<div className="aspect-video bg-gray-50 relative">
												{design.thumbnail?.url ? (
													/* eslint-disable-next-line @next/next/no-img-element */
													<img src={design.thumbnail.url} alt={design.title} className="w-full h-full object-cover" />
												) : (
													<div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-purple-50 to-indigo-50">
														<span className="text-2xl">🎨</span>
													</div>
												)}

												{/* Uploading overlay */}
												{isUploading && (
													<div className="absolute inset-0 bg-white/80 flex items-center justify-center">
														<Loader2 className="w-5 h-5 text-indigo-500 animate-spin" />
													</div>
												)}

												{/* Hover overlay */}
												{!isUploading && (
													<div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
														<span className="opacity-0 group-hover:opacity-100 text-white text-xs font-bold bg-black/60 px-2.5 py-1 rounded-full transition-opacity">
															Use this
														</span>
													</div>
												)}
											</div>

											{/* Title */}
											<div className="px-2.5 py-2 bg-white">
												<p className="text-xs font-semibold text-gray-700 truncate text-left">{design.title || "Untitled"}</p>
											</div>
										</button>
									)
								})}
							</div>

							{/* Load more */}
							{hasMore && (
								<div className="flex justify-center mt-4">
									<button
										onClick={() => fetchDesigns(search, continuationToken)}
										disabled={loading}
										className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-gray-600 hover:text-gray-900 border border-gray-200 rounded-lg hover:bg-gray-50 transition"
									>
										{loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
										Load more
									</button>
								</div>
							)}
						</>
					)}
				</div>

				{/* Footer */}
				<div className="px-5 py-3 border-t border-gray-100 flex justify-between items-center">
					<a
						href="https://www.canva.com"
						target="_blank"
						rel="noopener noreferrer"
						className="text-xs text-gray-400 hover:text-gray-600 flex items-center gap-1 transition"
					>
						Open Canva <ExternalLink className="w-3 h-3" />
					</a>
					<button onClick={onClose} className="px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg transition">
						Cancel
					</button>
				</div>
			</DialogContent>
		</Dialog>
	)
}

export default CanvaFilePicker
