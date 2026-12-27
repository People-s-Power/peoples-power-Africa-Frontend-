"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import axios from "axios"
import { HTTP_URI } from "utils/constants"
import { AlertCircle, Loader2, RefreshCw, X } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { GoogleDriveIcon } from "../user-profile/CloudStorage"

interface GoogleDrivePickerProps {
	open: boolean
	onClose: () => void
	connectionId: string // kept for prop compat but NOT used — token is fetched fresh
	userId: string
	orgId?: string
	mediaType?: "image" | "video" | "all"
	onSelect: (file: { url: string; type: "image" | "video"; name: string }) => void
}

// drive.file per-file grants require the browser API key + Cloud project number.
// Both are public-by-design (they ship in the bundle); the API key is protected by
// an HTTP-referrer restriction, not secrecy.
const PICKER_API_KEY = "AIzaSyAmNnFF4gJ7PMmgAUOtHNEgKM5fk_Z_oEQ"
const PROJECT_NUMBER = "408939567089"

const GOOGLE_API_SRC = "https://apis.google.com/js/api.js"
const SCRIPT_ID = "google-picker-api"

// Module-level singleton so the Picker API is injected + loaded exactly once,
// no matter how many times the modal opens.
let pickerApiPromise: Promise<void> | null = null

function loadPickerApi(): Promise<void> {
	if (typeof window !== "undefined" && window.google?.picker) return Promise.resolve()
	if (pickerApiPromise) return pickerApiPromise

	pickerApiPromise = new Promise<void>((resolve, reject) => {
		const loadPickerModule = () => {
			if (!window.gapi) {
				reject(new Error("Google API (gapi) failed to initialize"))
				return
			}
			window.gapi.load("picker", {
				callback: () => resolve(),
				onerror: () => reject(new Error("Failed to load the Google Picker module")),
			})
		}

		const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null
		if (existing) {
			if (window.gapi) loadPickerModule()
			else {
				existing.addEventListener("load", loadPickerModule, { once: true })
				existing.addEventListener("error", () => reject(new Error("Failed to load the Google API script")), { once: true })
			}
			return
		}

		const script = document.createElement("script")
		script.id = SCRIPT_ID
		script.src = GOOGLE_API_SRC
		script.async = true
		script.defer = true
		script.onload = loadPickerModule
		script.onerror = () => reject(new Error("Failed to load the Google API script"))
		document.body.appendChild(script)
	}).catch((err) => {
		// Allow a later open to retry a fresh injection.
		pickerApiPromise = null
		throw err
	})

	return pickerApiPromise
}

function mimeTypesFor(mediaType: "image" | "video" | "all"): string {
	const image = "image/png,image/jpeg,image/gif,image/webp"
	const video = "video/mp4,video/quicktime,video/webm"
	if (mediaType === "video") return video
	if (mediaType === "image") return image
	return `${image},${video}`
}

type Phase = "loading" | "picking" | "uploading" | "needs-connect" | "error"

const GoogleDrivePicker = ({ open, onClose, userId, orgId, mediaType = "all", onSelect }: GoogleDrivePickerProps) => {
	const [phase, setPhase] = useState<Phase>("loading")
	const [error, setError] = useState<string | null>(null)
	const [connecting, setConnecting] = useState(false)

	const pickerRef = useRef<google.picker.Picker | null>(null)
	// Guards against a resolved async step acting after the modal was dismissed.
	const cancelledRef = useRef(false)

	const disposePicker = useCallback(() => {
		if (pickerRef.current) {
			try {
				pickerRef.current.setVisible(false)
				pickerRef.current.dispose()
			} catch {
				// picker may already be torn down — ignore
			}
			pickerRef.current = null
		}
	}, [])

	const uploadFile = useCallback(
		async (fileId: string, name: string) => {
			disposePicker()
			setPhase("uploading")
			setError(null)
			try {
				// Shape unchanged from the previous implementation — only fileId's source differs.
				const { data } = await axios.post(`${HTTP_URI}/cloud/upload/google-drive`, { fileId, ...(orgId && { orgId }) }, { params: { userId } })
				if (!data.success) throw new Error(data.message ?? "Upload failed")
				if (cancelledRef.current) return
				onSelect({ url: data.data.url, type: data.data.type as "image" | "video", name: data.data.name || name })
				onClose()
			} catch (e: any) {
				if (cancelledRef.current) return
				setPhase("error")
				setError(`Could not import "${name}": ${e?.message ?? "Upload failed"}`)
			}
		},
		[disposePicker, onClose, onSelect, orgId, userId],
	)

	const handlePickerCallback = useCallback(
		(data: google.picker.ResponseObject) => {
			if (data.action === google.picker.Action.PICKED) {
				const doc = data.docs?.[0]
				if (!doc?.id) {
					disposePicker()
					onClose()
					return
				}
				uploadFile(doc.id, doc.name || "file")
			} else if (data.action === google.picker.Action.CANCEL) {
				// User dismissed the Google overlay — close cleanly, no error toast.
				disposePicker()
				onClose()
			}
		},
		[disposePicker, onClose, uploadFile],
	)

	const buildAndShowPicker = useCallback(
		(accessToken: string) => {
			const view = new google.picker.DocsView(google.picker.ViewId.DOCS)
				.setMimeTypes(mimeTypesFor(mediaType))
				.setSelectFolderEnabled(false)
				.setIncludeFolders(false)
				.setMode(google.picker.DocsViewMode.LIST)

			const picker = new google.picker.PickerBuilder()
				.addView(view)
				.setOAuthToken(accessToken)
				.setDeveloperKey(PICKER_API_KEY as string)
				.setAppId(PROJECT_NUMBER as string) // Cloud project number — required for drive.file
				.setCallback(handlePickerCallback)
				.build()

			pickerRef.current = picker
			setPhase("picking")
			picker.setVisible(true)
		},
		[handlePickerCallback, mediaType],
	)

	const openPicker = useCallback(async () => {
		setPhase("loading")
		setError(null)

		if (!PICKER_API_KEY || !PROJECT_NUMBER) {
			// Fail loudly for developers; degrade gracefully for users.
			// eslint-disable-next-line no-console
			console.error("[GoogleDrivePicker] Missing NEXT_PUBLIC_GOOGLE_PICKER_API_KEY and/or NEXT_PUBLIC_GOOGLE_PROJECT_NUMBER — the Google Picker cannot start.")
			setPhase("error")
			setError("Google Drive picker is not configured. Please contact support.")
			return
		}

		try {
			await loadPickerApi()
			if (cancelledRef.current) return

			// Short-lived token, fetched fresh each open. Held only in this local scope —
			// never persisted to storage/cookies/Recoil, never logged.
			let accessToken: string
			try {
				const { data } = await axios.get(`${HTTP_URI}/cloud/google-drive/picker-token`, {
					params: orgId ? { orgId } : {},
				})
				if (!data?.success || !data?.accessToken) throw new Error("Picker token unavailable")
				accessToken = data.accessToken
			} catch (e: any) {
				if (cancelledRef.current) return
				if (e?.response?.status === 404) {
					setPhase("needs-connect")
					return
				}
				setPhase("error")
				setError("Could not start Google Drive. Please try again.")
				return
			}

			if (cancelledRef.current) return
			buildAndShowPicker(accessToken)
		} catch {
			if (cancelledRef.current) return
			setPhase("error")
			setError("Failed to load the Google Drive picker. Please try again.")
		}
	}, [buildAndShowPicker, orgId])

	const connect = useCallback(async () => {
		setConnecting(true)
		try {
			const params: Record<string, string> = { userId }
			if (orgId) params.orgId = orgId
			const { data } = await axios.get(`${HTTP_URI}/cloud/connect/google-drive`, { params })
			if (data.success && data.data) window.location.href = data.data
		} catch {
			setPhase("error")
			setError("Could not start Google Drive connection. Please try again.")
		} finally {
			setConnecting(false)
		}
	}, [orgId, userId])

	useEffect(() => {
		if (!open) return
		cancelledRef.current = false
		openPicker()
		return () => {
			cancelledRef.current = true
			disposePicker()
		}
		// Open toggles once per mount (parent unmounts on close); intentional single run.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open])

	// While the Google-hosted overlay is visible, render nothing of our own.
	const showDialog = open && phase !== "picking"

	return (
		<Dialog
			open={showDialog}
			onOpenChange={(v) => {
				if (!v && phase !== "uploading") {
					disposePicker()
					onClose()
				}
			}}
		>
			<DialogContent hideCloseButton={true} className="max-w-sm w-[92vw] p-0 border-none shadow-2xl rounded-3xl bg-white overflow-hidden">
				<header className="px-6 py-4 border-b border-zinc-100 bg-zinc-50/50 flex items-center justify-between">
					<div className="flex items-center gap-3">
						<div className="w-10 h-10 flex items-center justify-center bg-white rounded-xl shadow-sm border border-zinc-200">
							<GoogleDriveIcon size={20} />
						</div>
						<DialogTitle className="text-sm font-bold text-zinc-900">Google Drive</DialogTitle>
					</div>
					{phase !== "uploading" && (
						<Button
							variant="ghost"
							size="icon"
							onClick={() => {
								disposePicker()
								onClose()
							}}
							className="h-8 w-8 text-zinc-400 hover:bg-zinc-100 rounded-lg"
						>
							<X className="w-4 h-4" />
						</Button>
					)}
				</header>

				<div className="px-6 py-8 flex flex-col items-center justify-center text-center gap-4 min-h-[180px]">
					{(phase === "loading" || phase === "picking") && (
						<>
							<Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
							<p className="text-sm font-medium text-zinc-600">Opening Google Drive…</p>
						</>
					)}

					{phase === "uploading" && (
						<>
							<Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
							<p className="text-sm font-medium text-zinc-600">Importing your file…</p>
						</>
					)}

					{phase === "needs-connect" && (
						<>
							<div className="w-11 h-11 flex items-center justify-center rounded-full bg-amber-50">
								<AlertCircle className="w-5 h-5 text-amber-500" />
							</div>
							<div>
								<p className="text-sm font-bold text-zinc-800">Connect Google Drive first</p>
								<p className="text-xs text-zinc-500 mt-1">Link your Google Drive account to import files.</p>
							</div>
							<Button onClick={connect} disabled={connecting} className="h-9 rounded-lg text-xs font-bold gap-2">
								{connecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GoogleDriveIcon size={14} />}
								Connect Google Drive
							</Button>
						</>
					)}

					{phase === "error" && (
						<>
							<div className="w-11 h-11 flex items-center justify-center rounded-full bg-red-50">
								<AlertCircle className="w-5 h-5 text-red-500" />
							</div>
							<p className="text-sm font-medium text-red-700">{error ?? "Something went wrong."}</p>
							<div className="flex items-center gap-2">
								<Button variant="outline" onClick={openPicker} className="h-9 rounded-lg text-xs font-bold gap-2 border-zinc-200 text-zinc-600">
									<RefreshCw className="w-3.5 h-3.5" />
									Try again
								</Button>
								<Button
									variant="ghost"
									onClick={() => {
										disposePicker()
										onClose()
									}}
									className="h-9 rounded-lg text-xs font-bold text-zinc-500"
								>
									Close
								</Button>
							</div>
						</>
					)}
				</div>
			</DialogContent>
		</Dialog>
	)
}

export default GoogleDrivePicker
