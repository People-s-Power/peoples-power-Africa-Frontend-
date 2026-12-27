"use client"
import { useState, useRef, useEffect, useCallback } from "react"
import { Image as ImageIcon, Video as VideoIcon, ChevronDown, Loader2 } from "lucide-react"
import axios from "axios"
import { HTTP_URI } from "utils/constants"
import { toast } from "react-toastify"
import CloudFilePicker from "./CloudFilePicker"
import CanvaFilePicker from "./CanvaFilePicker"
import { CanvaIcon, DropboxIcon, GoogleDriveIcon } from "../user-profile/CloudStorage"

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CloudConnectionInfo {
	connectionId: string
	isActive: boolean
}

export interface CloudConnectionsState {
	"google-drive"?: CloudConnectionInfo
	dropbox?: CloudConnectionInfo
	canva?: CloudConnectionInfo
}

const ConnectedDot = () => <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 ml-1.5 align-middle" />

// ─── Props ────────────────────────────────────────────────────────────────────

interface MediaPickerDropdownProps {
	label: "Photo" | "Video"
	icon: "image" | "video"
	userId: string
	orgId?: string
	onFileAdded: (file: { url: string; type: "image" | "video" }) => void
	fileInputRef: React.RefObject<HTMLInputElement>
	onLocalFileClick: () => void
}

type PickerSource = "googleDrive" | "dropbox" | "canva" | null

// ─── Component ────────────────────────────────────────────────────────────────

const MediaPickerDropdown = ({ label, icon, userId, orgId, onFileAdded, fileInputRef, onLocalFileClick }: MediaPickerDropdownProps) => {
	const [open, setOpen] = useState(false)
	const [activePicker, setActivePicker] = useState<PickerSource>(null)
	const [connections, setConnections] = useState<CloudConnectionsState>({})
	const [loadingConnections, setLoadingConnections] = useState(false)
	const dropdownRef = useRef<HTMLDivElement>(null)
	const hasFetched = useRef(false)

	// Fetch cloud connections once on mount
	const fetchConnections = useCallback(async () => {
		if (!userId || hasFetched.current) return
		setLoadingConnections(true)
		try {
			const params: Record<string, string> = { userId }
			if (orgId) params.orgId = orgId
			const { data } = await axios.get(`${HTTP_URI}/cloud/connections`, { params })
			if (data.success && data.data) {
				const map: CloudConnectionsState = {}
				for (const conn of data.data as Array<{ id: string; provider: string; isActive: boolean }>) {
					if (conn.provider === "google-drive") {
						map["google-drive"] = { connectionId: conn.id, isActive: conn.isActive }
					} else if (conn.provider === "dropbox") {
						map["dropbox"] = { connectionId: conn.id, isActive: conn.isActive }
					} else if (conn.provider === "canva") {
						map["canva"] = { connectionId: conn.id, isActive: conn.isActive }
					}
				}
				setConnections(map)
			}
		} catch {
			// silently fail
		} finally {
			setLoadingConnections(false)
			hasFetched.current = true
		}
	}, [userId, orgId])

	useEffect(() => {
		fetchConnections()
	}, [fetchConnections])

	// Close dropdown on outside click
	useEffect(() => {
		const handleOutside = (e: MouseEvent) => {
			if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setOpen(false)
		}
		document.addEventListener("mousedown", handleOutside)
		return () => document.removeEventListener("mousedown", handleOutside)
	}, [])

	const openProvider = async (providerKey: "google-drive" | "dropbox") => {
		setOpen(false)
		const conn = connections[providerKey]
		if (conn?.connectionId) {
			setActivePicker(providerKey === "google-drive" ? "googleDrive" : "dropbox")
		} else {
			// Initiate OAuth
			try {
				const params: Record<string, string> = { userId }
				if (orgId) params.orgId = orgId
				const { data } = await axios.get(`${HTTP_URI}/cloud/connect/${providerKey}`, { params })
				if (data.success) window.location.href = data.data
			} catch {
				toast.error(`Failed to connect ${providerKey === "google-drive" ? "Google Drive" : "Dropbox"}`)
			}
		}
	}

	const openCanva = async () => {
		setOpen(false)
		const conn = connections["canva"]
		if (conn?.connectionId) {
			// Already connected — open the Canva file picker
			setActivePicker("canva")
		} else {
			// Start Canva OAuth
			try {
				const params: Record<string, string> = { userId }
				if (orgId) params.orgId = orgId
				const { data } = await axios.get(`${HTTP_URI}/cloud/connect/canva`, { params })
				if (data.success) window.location.href = data.data
			} catch {
				toast.error("Failed to connect Canva")
			}
		}
	}

	const BtnIcon = icon === "image" ? ImageIcon : VideoIcon
	const driveConn = connections["google-drive"]
	const dropboxConn = connections["dropbox"]
	const canvaConn = connections["canva"]

	// Active picker connection info
	const activePickerConnectionId =
		activePicker === "googleDrive" ? driveConn?.connectionId : activePicker === "dropbox" ? dropboxConn?.connectionId : canvaConn?.connectionId

	return (
		<>
			<div className="relative" ref={dropdownRef}>
				<button onClick={() => setOpen(!open)} className="flex items-center gap-1.5 px-2 md:px-3 py-2 hover:bg-gray-100 rounded-md transition">
					<BtnIcon className="w-6 h-6 text-gray-600" />
					<span className="text-gray-700 hidden sm:inline">{label}</span>
					<ChevronDown className="w-3 h-3 text-gray-500" />
				</button>

				{open && (
					<div className="absolute bottom-full left-0 mb-1 w-64 bg-white border border-gray-100 rounded-xl shadow-xl z-50 overflow-hidden py-1">
						{/* From device */}
						<button
							onClick={() => {
								setOpen(false)
								onLocalFileClick()
							}}
							className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-sm text-left text-gray-700"
						>
							<BtnIcon className="w-4 h-4 text-gray-400 flex-shrink-0" />
							<span>From device</span>
						</button>

						<div className="mx-4 border-t border-gray-100 my-1" />

						{/* Canva — OAuth-based */}
						<button onClick={openCanva} className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-sm text-left">
							<CanvaIcon />
							<span className="text-gray-700 flex items-center">
								{canvaConn ? (
									<>
										<span>Canva</span>
										<ConnectedDot />
									</>
								) : (
									<span className="text-gray-400">Connect Canva</span>
								)}
							</span>
						</button>

						<div className="mx-4 border-t border-gray-100 my-1" />

						{/* Cloud providers */}
						{loadingConnections ? (
							<div className="flex items-center justify-center py-3 gap-2 text-xs text-gray-400">
								<Loader2 className="w-3.5 h-3.5 animate-spin" />
								Checking connections...
							</div>
						) : (
							<>
								<button onClick={() => openProvider("dropbox")} className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-sm text-left">
									<DropboxIcon />
									<span className="text-gray-700 flex items-center">
										{dropboxConn ? (
											<>
												<span>Dropbox</span>
												<ConnectedDot />
											</>
										) : (
											<span className="text-gray-400">Connect Dropbox</span>
										)}
									</span>
								</button>

								<button onClick={() => openProvider("google-drive")} className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-sm text-left">
									<GoogleDriveIcon />
									<span className="text-gray-700 flex items-center">
										{driveConn ? (
											<>
												<span>Google Drive</span>
												<ConnectedDot />
											</>
										) : (
											<span className="text-gray-400">Connect Drive</span>
										)}
									</span>
								</button>
							</>
						)}
					</div>
				)}
			</div>

			{/* Google Drive / Dropbox file picker */}
			{(activePicker === "googleDrive" || activePicker === "dropbox") && activePickerConnectionId && (
				<CloudFilePicker
					open={true}
					onClose={() => setActivePicker(null)}
					provider={activePicker}
					connectionId={activePickerConnectionId}
					userId={userId}
					orgId={orgId}
					mediaType={icon as "image" | "video"}
					onSelect={({ url, type, name }) => {
						onFileAdded({ url, type })
						toast.success(`"${name}" added!`)
					}}
				/>
			)}

			{/* Canva file picker (OAuth-based) */}
			{activePicker === "canva" && canvaConn?.connectionId && (
				<CanvaFilePicker
					open={true}
					onClose={() => setActivePicker(null)}
					connectionId={canvaConn.connectionId}
					userId={userId}
					orgId={orgId}
					mediaType={icon as "image" | "video"}
					onSelect={({ url, type, name }) => {
						onFileAdded({ url, type })
						toast.success(`"${name}" added!`)
					}}
				/>
			)}
		</>
	)
}

export default MediaPickerDropdown
