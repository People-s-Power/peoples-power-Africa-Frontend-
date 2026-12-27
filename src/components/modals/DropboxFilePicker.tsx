"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import axios from "axios"
import { HTTP_URI } from "utils/constants"
import {
	Search,
	X,
	Image as ImageIcon,
	FileVideo,
	RefreshCw,
	ExternalLink,
	CheckCircle2,
	AlertCircle,
	LayoutGrid,
	List,
	ChevronRight,
	Loader2,
	ChevronDown,
} from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { DropboxIcon } from "../user-profile/CloudStorage"
import Image from "next/image"

import { shimmer } from "@/components/Shimmer"
import { toBase64 } from "@/lib/utils"

export interface CloudFile {
	id: string
	name: string
	mimeType: string
	type: "image" | "video"
	thumbnailUrl?: string
	pathLower?: string
	size?: number
}

interface DropboxFilePickerProps {
	open: boolean
	onClose: () => void
	connectionId: string // kept for prop compat but NOT sent to backend
	userId: string
	orgId?: string
	mediaType?: "image" | "video" | "all"
	onSelect: (file: { url: string; type: "image" | "video"; name: string }) => void
}

function formatBytes(bytes?: number): string {
	if (!bytes) return ""
	if (bytes < 1024) return `${bytes} B`
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Backend thumbnail endpoint is protected by @UseGuards(JwtAuthGuard) and resolves
 * the token via userId + orgId — NOT connectionId. Dropbox thumbnails only support
 * images, not video.
 */
function buildThumbnailUrl(file: any, userId: string, orgId?: string): string | undefined {
	const base = `userId=${encodeURIComponent(userId)}${orgId ? `&orgId=${encodeURIComponent(orgId)}` : ""}`
	if (file.path_lower) {
		const ext = (file.name?.split(".").pop() ?? "").toLowerCase()
		const imageExts = ["jpg", "jpeg", "png", "gif", "webp", "bmp", "tiff"]
		if (imageExts.includes(ext)) {
			return `${HTTP_URI}/cloud/thumbnail/dropbox?path=${encodeURIComponent(file.path_lower)}&${base}`
		}
	}
	return undefined
}

function dropboxFilesToCloudFiles(files: any[], userId: string, orgId?: string): CloudFile[] {
	return files.flatMap((f) => {
		const ext = (f.name?.split(".").pop() ?? "").toLowerCase()
		const imageExts = ["jpg", "jpeg", "png", "gif", "webp", "bmp"]
		const videoExts = ["mp4", "mov", "avi", "webm", "mkv", "m4v", "wmv"]
		let type: "image" | "video" | null = null
		if (imageExts.includes(ext)) type = "image"
		else if (videoExts.includes(ext)) type = "video"
		if (!type) return []
		return [
			{
				id: f.path_lower ?? f.id,
				pathLower: f.path_lower,
				name: f.name,
				mimeType: type === "image" ? `image/${ext === "jpg" ? "jpeg" : ext}` : `video/${ext}`,
				type,
				thumbnailUrl: buildThumbnailUrl(f, userId, orgId),
				size: f.size,
			} as CloudFile,
		]
	})
}

// ─── Thumbnail with fallback ──────────────────────────────────────────────────

const FileThumbnail = ({ file }: { file: CloudFile }) => {
	const [failed, setFailed] = useState(false)
	const TypeIcon = file.type === "video" ? FileVideo : ImageIcon

	if (file.thumbnailUrl && !failed) {
		return (
			<Image
				src={file.thumbnailUrl}
				alt={file.name}
				width={100}
				height={100}
				placeholder={`data:image/svg+xml;base64,${toBase64(shimmer(700, 475))}` as any}
				className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
				onError={() => setFailed(true)}
				loading="lazy"
			/>
		)
	}
	return (
		<div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-zinc-100">
			<TypeIcon className={`w-7 h-7 ${file.type === "video" ? "text-purple-400" : "text-zinc-300"}`} />
			<p className="text-[10px] text-zinc-400 px-2 text-center leading-tight line-clamp-2 font-medium">{file.name}</p>
		</div>
	)
}

// ─── Main Component ───────────────────────────────────────────────────────────

const DropboxFilePicker = ({ open, onClose, connectionId, userId, orgId, mediaType = "all", onSelect }: DropboxFilePickerProps) => {
	const [files, setFiles] = useState<CloudFile[]>([])
	const [loading, setLoading] = useState(false)
	const [loadingMore, setLoadingMore] = useState(false)
	const [uploading, setUploading] = useState<string | null>(null)
	const [searchInput, setSearchInput] = useState("")
	const [activeSearch, setActiveSearch] = useState("")
	const [activeTab, setActiveTab] = useState<"all" | "image" | "video">(mediaType === "all" ? "all" : mediaType)
	const [error, setError] = useState<string | null>(null)
	const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
	const [connecting, setConnecting] = useState(false)

	// Pagination (Dropbox uses cursor-based pagination)
	const [dropboxCursor, setDropboxCursor] = useState<string | undefined>()
	const [hasMore, setHasMore] = useState(false)

	const searchDebounce = useRef<ReturnType<typeof setTimeout>>()
	// Plain div ref for scroll — avoids ScrollArea intercepting pointer events
	const scrollRef = useRef<HTMLDivElement>(null)

	// ── Core fetch ─────────────────────────────────────────────────────────────

	const loadFiles = useCallback(
		async (
			opts: {
				cursor?: string
				search?: string
				replace?: boolean
			} = {},
		) => {
			if (!userId) return
			const { cursor, search = activeSearch, replace = true } = opts

			replace ? setLoading(true) : setLoadingMore(true)
			setError(null)

			try {
				// Backend uses JWT guard — userId resolves the cloud connection server-side
				const params: Record<string, string> = { userId }
				if (orgId) params.orgId = orgId
				if (search.trim()) params.search = search.trim()
				// Fetch all types so client-side tab filter works and counts are accurate
				params.mimeFilter = "all"
				if (cursor) params.cursor = cursor

				const { data } = await axios.get(`${HTTP_URI}/cloud/dropbox/files`, { params })
				if (!data.success) throw new Error(data.message ?? "Failed to load Dropbox files")
				const newFiles = dropboxFilesToCloudFiles(data.data ?? [], userId, orgId)
				setDropboxCursor(data.cursor)

				setFiles((prev) => (replace ? newFiles : [...prev, ...newFiles]))
				setHasMore(!!data.hasMore)
				if (replace && scrollRef.current) scrollRef.current.scrollTop = 0
			} catch (e: any) {
				setError(e.message ?? "Failed to load files")
			} finally {
				setLoading(false)
				setLoadingMore(false)
			}
		},
		[userId, orgId, activeSearch],
	)

	// Reset + initial load when dialog opens
	useEffect(() => {
		if (open && userId) {
			setFiles([])
			setSearchInput("")
			setActiveSearch("")
			setError(null)
			setUploading(null)
			setDropboxCursor(undefined)
			setHasMore(false)
			loadFiles({ search: "", replace: true })
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open, userId])

	// Reload when tab changes
	useEffect(() => {
		if (open) {
			setFiles([])
			setDropboxCursor(undefined)
			loadFiles({ search: activeSearch, replace: true })
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [activeTab])

	// Debounced server-side search — 400ms
	useEffect(() => {
		clearTimeout(searchDebounce.current)
		searchDebounce.current = setTimeout(() => {
			if (!open) return
			setActiveSearch(searchInput)
			setFiles([])
			setDropboxCursor(undefined)
			loadFiles({ search: searchInput, replace: true })
		}, 400)
		return () => clearTimeout(searchDebounce.current)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [searchInput])

	const handleLoadMore = () => {
		if (loadingMore) return
		if (dropboxCursor) {
			loadFiles({ cursor: dropboxCursor, search: activeSearch, replace: false })
		}
	}

	// ── Upload ─────────────────────────────────────────────────────────────────

	const handleSelect = async (file: CloudFile) => {
		if (uploading) return
		setUploading(file.id)
		setError(null)
		try {
			const { data } = await axios.post(`${HTTP_URI}/cloud/upload/dropbox`, { path: file.pathLower, ...(orgId && { orgId }) }, { params: { userId } })
			if (!data.success) throw new Error(data.message ?? "Upload failed")
			onSelect({ url: data.data.url, type: data.data.type as "image" | "video", name: file.name })
			onClose()
		} catch (e: any) {
			setError(`Could not add "${file.name}": ${e.message}`)
			setUploading(null)
		}
	}

	const connect = async () => {
		setConnecting(true)
		try {
			const params: Record<string, string> = { userId }
			if (orgId) params.orgId = orgId
			const { data } = await axios.get(`${HTTP_URI}/cloud/connect/dropbox`, { params })
			if (data.success && data.data) window.location.href = data.data
		} catch {
			// swallow — error banner already communicates the failure
		} finally {
			setConnecting(false)
		}
	}

	// ── Derived list — client-side tab filter ──────────────────────────────────
	const filtered = activeTab === "all" ? files : files.filter((f) => f.type === activeTab)

	// ── Render ─────────────────────────────────────────────────────────────────

	return (
		<Dialog
			open={open}
			onOpenChange={(v) => {
				if (!v && !uploading) onClose()
			}}
		>
			<DialogContent
				hideCloseButton={true}
				className="max-w-3xl w-[95vw] md:w-full h-[85vh] p-0 border-none shadow-2xl rounded-3xl bg-white flex flex-col overflow-hidden"
			>
				<header className="px-6 py-4 border-b border-zinc-100 bg-zinc-50/50 flex items-center static justify-between flex-shrink-0">
					<div className="flex items-center gap-3">
						<div className="w-10 h-10 flex items-center justify-center bg-white rounded-xl shadow-sm border border-zinc-200">
							<DropboxIcon size={20} />
						</div>
						<div>
							<DialogTitle className="text-sm font-bold text-zinc-900">Dropbox</DialogTitle>
							<div className="flex items-center gap-2">
								<span className="flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
								<span className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">Connected</span>
							</div>
						</div>
					</div>

					<div className="flex items-center gap-2">
						<Button
							variant="outline"
							size="sm"
							onClick={() => loadFiles({ search: activeSearch, replace: true })}
							disabled={loading || !!uploading}
							className="h-8 rounded-lg border-zinc-200 text-zinc-600 font-bold gap-2 text-xs"
						>
							<RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
							Refresh
						</Button>
						<Button
							variant="ghost"
							size="icon"
							onClick={() => !uploading && onClose()}
							disabled={!!uploading}
							className="h-8 w-8 text-zinc-400 hover:bg-zinc-100 rounded-lg"
						>
							<X className="w-4 h-4" />
						</Button>
					</div>
				</header>

				{/* ── Toolbar ── */}
				<div className="px-6 pb-3 bg-white border-b statc  border-zinc-100 flex flex-wrap items-center justify-between gap-4 flex-shrink-0">
					<div className="flex flex-1 items-center gap-3 min-w-[300px]">
						{/* Search Bar - Flex Container (No Absolute) */}
						<div className="flex-1 flex items-center gap-2 px-3 h-9 bg-zinc-100 rounded-xl focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:bg-white border border-transparent transition-all">
							<Search className="w-4 h-4 text-zinc-400 shrink-0" />
							<input
								placeholder="Search your library..."
								value={searchInput}
								onChange={(e) => setSearchInput(e.target.value)}
								onKeyDown={(e) => e.stopPropagation()}
								className="w-full bg-transparent border-none text-sm focus:outline-none text-zinc-900 placeholder:text-zinc-400"
								autoComplete="off"
							/>
						</div>

						<Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)}>
							<TabsList className="h-9 bg-zinc-100 p-1 rounded-xl">
								{[
									["all", "All"],
									["image", "Images"],
									["video", "Videos"],
								].map(([val, label]) => (
									<TabsTrigger
										key={val}
										value={val}
										className="text-xs px-3 rounded-lg data-[state=active]:bg-white data-[state=active]:shadow-sm font-bold h-7"
									>
										{label}
									</TabsTrigger>
								))}
							</TabsList>
						</Tabs>
					</div>

					<div className="flex bg-zinc-100 p-1 rounded-xl">
						{(["grid", "list"] as const).map((mode) => (
							<Button
								key={mode}
								variant="ghost"
								size="icon"
								onClick={() => setViewMode(mode)}
								className={`h-7 w-7 rounded-lg transition-all ${
									viewMode === mode ? "bg-white shadow-sm text-indigo-600" : "text-zinc-400 hover:text-zinc-600"
								}`}
							>
								{mode === "grid" ? <LayoutGrid className="w-3.5 h-3.5" /> : <List className="w-3.5 h-3.5" />}
							</Button>
						))}
					</div>
				</div>

				{/* ── Content Area ── */}
				<div ref={scrollRef} className="flex-1 overflow-y-auto bg-white min-h-0">
					<div className="p-6">
						{error && (
							<div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-between gap-3 text-red-800 text-sm">
								<div className="flex items-center gap-3">
									<AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
									<span className="font-medium">{decodeURIComponent(error)}</span>
								</div>

								<Button
									variant="ghost"
									size="sm"
									onClick={connect}
									className="h-8 px-3 text-xs font-bold text-red-700 hover:bg-red-100 rounded-lg gap-2 shrink-0"
								>
									{connecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
									Reconnect
								</Button>
							</div>
						)}

						{loading && (
							<div className={viewMode === "grid" ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4" : "space-y-3"}>
								{Array.from({ length: 8 }).map((_, i) => (
									<div key={i} className={`${viewMode === "grid" ? "aspect-square" : "h-16"} bg-zinc-50 animate-pulse rounded-2xl border border-zinc-100`} />
								))}
							</div>
						)}

						{!loading && filtered.length > 0 && (
							<div className={viewMode === "grid" ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4" : "flex flex-col gap-2"}>
								{filtered.map((file) => (
									<button
										key={file.id}
										onClick={() => handleSelect(file)}
										disabled={!!uploading}
										className={`
                group transition-all duration-200 border text-left overflow-hidden
                ${
										viewMode === "grid"
											? "flex flex-col rounded-2xl bg-zinc-50 border-zinc-100 hover:border-indigo-400 hover:shadow-md"
											: "flex items-center gap-4 p-3 rounded-xl border-transparent hover:border-zinc-200 hover:bg-zinc-50"
									}
                ${uploading && uploading !== file.id ? "opacity-40" : ""}
              `}
									>
										{/* Thumbnail */}
										<div
											className={`${viewMode === "grid" ? "aspect-video w-full" : "w-12 h-12 shrink-0"} bg-zinc-200 flex items-center justify-center relative overflow-hidden`}
										>
											<FileThumbnail file={file} />
											{file.type === "video" && (
												<div className="absolute top-2 left-2 px-1.5 py-0.5 bg-black/60 backdrop-blur-md rounded text-[8px] font-black text-white uppercase">
													Video
												</div>
											)}
											{uploading === file.id && (
												<div className="absolute inset-0 bg-indigo-600/90 flex items-center justify-center">
													<Loader2 className="w-5 h-5 text-white animate-spin" />
												</div>
											)}
										</div>

										{/* Info */}
										<div className={`${viewMode === "grid" ? "p-3" : "flex-1 min-w-0"}`}>
											<p className="text-xs font-bold text-zinc-800 truncate">{file.name}</p>
											<div className="flex items-center gap-2 mt-1">
												<span className="text-[10px] text-zinc-400 font-medium uppercase">{file.type}</span>
												<span className="text-[10px] text-zinc-300">•</span>
												<span className="text-[10px] text-zinc-400">{formatBytes(file.size)}</span>
											</div>
										</div>

										{viewMode === "list" && (
											<div className="opacity-0 group-hover:opacity-100 pr-2 transition-opacity">
												<div className="w-6 h-6 rounded-full bg-indigo-50 flex items-center justify-center text-indigo-600">
													<ChevronRight className="w-3.5 h-3.5" />
												</div>
											</div>
										)}
									</button>
								))}
							</div>
						)}

						{/* Load More */}
						{!loading && hasMore && (
							<div className="flex justify-center mt-8">
								<Button
									variant="outline"
									onClick={handleLoadMore}
									disabled={loadingMore}
									className="rounded-xl border-zinc-200 text-zinc-500 font-bold text-xs"
								>
									{loadingMore ? <Loader2 className="w-3 h-3 animate-spin mr-2" /> : <ChevronDown className="w-3 h-3 mr-2" />}
									Show More Files
								</Button>
							</div>
						)}
					</div>
				</div>

				{/* ── Footer ── */}
				<footer className="px-6 py-4 border-t border-zinc-100 bg-zinc-50/50 flex items-center justify-between flex-shrink-0">
					<div className="flex items-center gap-2.5">
						{uploading ? (
							<div className="flex items-center gap-2 text-indigo-600">
								<Loader2 className="w-3.5 h-3.5 animate-spin" />
								<span className="text-xs font-bold">Processing upload...</span>
							</div>
						) : (
							<div className="flex items-center gap-2 text-zinc-400">
								<CheckCircle2 className="w-3.5 h-3.5" />
								<span className="text-xs font-medium">Select a file to import</span>
							</div>
						)}
					</div>

					<div className="flex items-center gap-4">
						<a
							href="https://www.dropbox.com"
							target="_blank"
							rel="noreferrer"
							className="text-xs font-bold text-zinc-400 hover:text-indigo-600 transition flex items-center gap-1.5"
						>
							Open Dropbox <ExternalLink className="w-3 h-3" />
						</a>
						<div className="h-4 w-px bg-zinc-200" />
						<Button variant="ghost" onClick={() => !uploading && onClose()} className="h-8 px-4 text-xs font-bold text-zinc-500 rounded-lg hover:bg-zinc-200">
							Cancel
						</Button>
					</div>
				</footer>
			</DialogContent>
		</Dialog>
	)
}

export default DropboxFilePicker
