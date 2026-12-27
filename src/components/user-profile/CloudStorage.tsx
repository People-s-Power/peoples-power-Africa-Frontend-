import React, { useEffect, useState, useCallback } from "react"
import axios from "axios"
import { toast } from "sonner"
import { HTTP_URI } from "utils/constants"
import { useRouter } from "next/router"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Link2, Trash2, Loader2, ChevronRight, Info, RefreshCw } from "lucide-react"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { SmartButton, type SmartButtonStatus } from "@/components/ui/smart-button"
import { cn } from "@/lib/utils"

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CloudConnection {
	id: string
	provider: "google-drive" | "dropbox" | "canva"
	connectionId: string
	isActive: boolean
	connectedAt: string
}

export interface CloudConnections {
	"google-drive"?: CloudConnection
	dropbox?: CloudConnection
	canva?: CloudConnection
}

// ─── Icons ────────────────────────────────────────────────────────────────────

export const GoogleDriveIcon = ({ size = 20 }: { size?: number }) => (
	<svg width={size} height={size} viewBox="0 -13.5 256 256" version="1.1" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid">
		<g>
			<path
				d="M19.3542312,196.033928 L30.644172,215.534816 C32.9900287,219.64014 36.3622164,222.86588 40.3210929,225.211737 C51.6602421,210.818376 59.5534225,199.772864 64.000634,192.075201 C68.5137119,184.263529 74.0609657,172.045039 80.6423954,155.41973 C62.9064315,153.085282 49.4659974,151.918058 40.3210929,151.918058 C31.545465,151.918058 18.1051007,153.085282 0,155.41973 C0,159.964996 1.17298825,164.510261 3.51893479,168.615586 L19.3542312,196.033928 Z"
				fill="#0066DA"
			></path>
			<path
				d="M215.681443,225.211737 C219.64032,222.86588 223.012507,219.64014 225.358364,215.534816 L230.050377,207.470615 L252.483511,168.615586 C254.829368,164.510261 256.002446,159.964996 256.002446,155.41973 C237.79254,153.085282 224.376613,151.918058 215.754667,151.918058 C206.488712,151.918058 193.072785,153.085282 175.506888,155.41973 C182.010479,172.136093 187.484394,184.354584 191.928633,192.075201 C196.412073,199.863919 204.329677,210.909431 215.681443,225.211737 Z"
				fill="#EA4335"
			></path>
			<path
				d="M128.001268,73.3111515 C141.121182,57.4655263 150.162898,45.2470011 155.126415,36.6555757 C159.123121,29.7376196 163.521739,18.6920726 168.322271,3.51893479 C164.363395,1.1729583 159.818129,0 155.126415,0 L100.876121,0 C96.1841079,0 91.638842,1.31958557 87.6799655,3.51893479 C93.7861943,20.9210065 98.9675428,33.3058067 103.224011,40.6733354 C107.927832,48.8151881 116.186918,59.6944602 128.001268,73.3111515 Z"
				fill="#00832D"
			></path>
			<path
				d="M175.360141,155.41973 L80.6420959,155.41973 L40.3210929,225.211737 C44.2799694,227.557893 48.8252352,228.730672 53.5172481,228.730672 L202.485288,228.730672 C207.177301,228.730672 211.722567,227.411146 215.681443,225.211737 L175.360141,155.41973 Z"
				fill="#2684FC"
			></path>
			<path
				d="M128.001268,73.3111515 L87.680265,3.51893479 C83.7213885,5.86488134 80.3489013,9.09044179 78.0030446,13.1960654 L3.51893479,142.223575 C1.17298825,146.329198 0,150.874464 0,155.41973 L80.6423954,155.41973 L128.001268,73.3111515 Z"
				fill="#00AC47"
			></path>
			<path
				d="M215.241501,77.7099697 L177.999492,13.1960654 C175.653635,9.09044179 172.281148,5.86488134 168.322271,3.51893479 L128.001268,73.3111515 L175.360141,155.41973 L255.855999,155.41973 C255.855999,150.874464 254.682921,146.329198 252.337064,142.223575 L215.241501,77.7099697 Z"
				fill="#FFBA00"
			></path>
		</g>
	</svg>
)

export const CanvaIcon = ({ size = 20 }: { size?: number }) => (
	<svg viewBox="0 0 508 508" width={size} height={size}>
		<g transform="matrix(.26718 0 0 .26718 0 0)">
			<circle cx="950" cy="950" r="950" fill="#7d2ae7" />
		</g>
		<path
			d="M446.744 276.845c-.665 0-1.271.43-1.584 1.33-4.011 11.446-9.43 18.254-13.891 18.254-2.563 0-3.6-2.856-3.6-7.336 0-11.21 6.71-34.982 10.095-45.82.392-1.312.646-2.485.646-3.483 0-3.15-1.722-4.696-5.987-4.696-4.598 0-9.547 1.8-14.36 10.233-1.663-7.435-6.691-10.683-13.715-10.683-8.12 0-15.965 5.224-22.421 13.696-6.456 8.471-14.048 11.25-19.76 9.88 4.108-10.057 5.634-17.57 5.634-23.145 0-8.746-4.324-14.028-11.308-14.028-10.624 0-16.747 10.134-16.747 20.797 0 8.237 3.736 16.708 11.954 20.817-6.887 15.573-16.943 29.66-20.758 29.66-4.93 0-6.379-24.123-6.105-41.38.176-9.9.998-10.408.998-13.401 0-1.722-1.115-2.896-5.595-2.896-10.448 0-13.676 8.844-14.165 18.998a50.052 50.052 0 01-1.8 11.406c-4.363 15.573-13.363 27.39-19.232 27.39-2.72 0-3.463-2.72-3.463-6.28 0-11.21 6.28-25.219 6.28-37.173 0-8.784-3.854-14.34-11.112-14.34-8.55 0-19.858 10.173-30.56 29.229 3.521-14.595 4.97-28.721-5.459-28.721a14.115 14.115 0 00-6.476 1.683 3.689 3.689 0 00-2.113 3.56c.998 15.535-12.521 55.329-25.336 55.329-2.328 0-3.463-2.524-3.463-6.593 0-11.23 6.691-34.943 10.056-45.801.43-1.409.666-2.622.666-3.678 0-2.974-1.84-4.5-6.007-4.5-4.578 0-9.547 1.741-14.34 10.174-1.683-7.435-6.711-10.683-13.735-10.683-11.523 0-24.397 12.19-30.051 28.076-7.572 21.208-22.832 41.692-43.375 41.692-18.645 0-28.486-15.515-28.486-40.03 0-35.392 25.982-64.308 45.253-64.308 9.215 0 13.617 5.869 13.617 14.869 0 10.897-6.085 15.964-6.085 20.112 0 1.272 1.057 2.524 3.15 2.524 8.374 0 18.234-9.841 18.234-23.262 0-13.422-10.897-23.243-30.168-23.243-31.851 0-63.898 32.047-63.898 73.113 0 32.673 16.121 52.374 44 52.374 19.017 0 35.628-14.79 44.588-32.047 1.018 14.302 7.513 21.776 17.413 21.776 8.804 0 15.925-5.243 21.364-14.458 2.094 9.645 7.65 14.36 14.87 14.36 8.275 0 15.201-5.243 21.794-14.986-.097 7.65 1.644 14.85 8.276 14.85 3.13 0 6.867-.725 7.533-3.464 6.984-28.877 24.24-52.453 29.523-52.453 1.565 0 1.995 1.507 1.995 3.287 0 7.846-5.537 23.928-5.537 34.2 0 11.092 4.716 18.43 14.459 18.43 10.8 0 21.775-13.227 29.092-32.556 2.29 18.058 7.24 32.633 14.987 32.633 9.508 0 26.392-20.014 36.625-41.203 4.01.509 10.036.372 15.827-3.717-2.465 6.241-3.912 13.07-3.912 19.897 0 19.663 9.39 25.18 17.47 25.18 8.785 0 15.907-5.243 21.365-14.458 1.8 8.315 6.398 14.34 14.85 14.34 13.225 0 24.71-13.519 24.71-24.612 0-2.934-1.252-4.715-2.72-4.715z"
			fill="#fff"
			fillRule="nonzero"
		/>
	</svg>
)

export const DropboxIcon = ({ size = 20 }: { size?: number }) => (
	<svg width={size} height={size} viewBox="0 -19 256 256" version="1.1" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid">
		<g fill="#0061FF">
			<polygon points="63.9945638 0 0 40.7712563 63.9945638 81.5425125 128 40.7712563"></polygon>
			<polygon points="192.000442 0 128 40.7750015 192.000442 81.5500031 256.000885 40.7750015"></polygon>
			<polygon points="0 122.321259 63.9945638 163.092516 128 122.321259 63.9945638 81.5500031"></polygon>
			<polygon points="192 81.5500031 128 122.324723 192 163.099442 256 122.324723"></polygon>
			<polygon points="64 176.771256 128.005436 217.542513 192 176.771256 128.005436 136"></polygon>
		</g>
	</svg>
)

// ─── Provider Config ──────────────────────────────────────────────────────────

const PROVIDERS = [
	{
		key: "google-drive" as const,
		name: "Google Drive",
		description: "Sync documents and media from your Workspace.",
		Icon: GoogleDriveIcon,
	},
	{
		key: "dropbox" as const,
		name: "Dropbox",
		description: "Import high-res media from shared folders.",
		Icon: DropboxIcon,
	},
	{
		key: "canva" as const,
		name: "Canva",
		description: "Pick and use designs directly from your Canva account.",
		Icon: CanvaIcon,
	},
]

// ─── Component ────────────────────────────────────────────────────────────────

interface CloudStorageSectionProps {
	userId: string
	orgId?: string
	onConnectionsChange?: (connections: CloudConnections) => void
}

const CloudStorageSection = ({ userId, orgId, onConnectionsChange }: CloudStorageSectionProps) => {
	const router = useRouter()
	const [connections, setConnections] = useState<CloudConnections>({})
	const [connecting, setConnecting] = useState<string | null>(null)
	const [loading, setLoading] = useState(true)
	const [providerToDisconnect, setProviderToDisconnect] = useState<"google-drive" | "dropbox" | "canva" | null>(null)

  const [disconnectStatus, setDisconnectStatus] = useState<SmartButtonStatus>("idle")
  const [haloedProvider, setHaloedProvider] = useState<string | null>(null)

	const fetchConnections = useCallback(async () => {
		if (!userId) return
		try {
			setLoading(true)
			const params: Record<string, string> = { userId }
			if (orgId) params.orgId = orgId
			const { data } = await axios.get(`${HTTP_URI}/cloud/connections`, { params })
			if (data.success && data.data) {
				const map: CloudConnections = {}
				for (const conn of data.data) {
					map[conn.provider as "google-drive" | "dropbox" | "canva"] = {
						id: conn.id,
						provider: conn.provider,
						connectionId: conn.id,
						isActive: conn.isActive,
						connectedAt: conn.connectedAt,
					}
				}
				setConnections(map)
				onConnectionsChange?.(map)
			}
		} catch {
			// silently fail
		} finally {
			setLoading(false)
		}
	}, [userId, orgId, onConnectionsChange])

	useEffect(() => {
		fetchConnections()
	}, [fetchConnections])

	// Handle OAuth callback — ?cloudProvider=X&success=true
	useEffect(() => {
		const { cloudProvider, success, error } = router.query as Record<string, string>
		if (!cloudProvider) return

		if (success === "true") {
			const name = cloudProvider === "google-drive" ? "Google Drive" : cloudProvider === "canva" ? "Canva" : "Dropbox"
      
      setHaloedProvider(cloudProvider)
      setTimeout(() => setHaloedProvider(null), 2000)
      
			toast.success(`${name} connected!`)
			fetchConnections()
		} else if (error) {
			const name = cloudProvider === "google-drive" ? "Google Drive" : cloudProvider === "canva" ? "Canva" : "Dropbox"
			toast.error(`Failed to connect ${name}: ${decodeURIComponent(error)}`)
		}

		// Clean URL
		const query = { ...router.query }
		delete query.cloudProvider
		delete query.connectionId
		delete query.success
		delete query.error
		router.replace({ pathname: router.pathname, query }, undefined, { shallow: true })
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [router.query.cloudProvider])

	const connect = async (provider: "google-drive" | "dropbox" | "canva") => {
		setConnecting(provider)
		try {
			const params: Record<string, string> = { userId }
			if (orgId) params.orgId = orgId
			const { data } = await axios.get(`${HTTP_URI}/cloud/connect/${provider}`, { params })
			if (data.success && data.data) window.location.href = data.data
		} catch {
			const name = provider === "google-drive" ? "Google Drive" : provider === "canva" ? "Canva" : "Dropbox"
			toast.error(`Failed to connect ${name}`)
		} finally {
			setConnecting(null)
		}
	}

	const disconnect = (provider: "google-drive" | "dropbox" | "canva") => {
		setProviderToDisconnect(provider)
	}

	const confirmDisconnect = async () => {
		if (!providerToDisconnect) return
		const provider = providerToDisconnect
		const name = provider === "google-drive" ? "Google Drive" : provider === "canva" ? "Canva" : "Dropbox"
    setDisconnectStatus("loading")
		try {
			await axios.post(`${HTTP_URI}/cloud/disconnect`, { provider, userId, ...(orgId && { orgId }) })
			const updated = { ...connections }
			delete updated[provider]
			setConnections(updated)
			onConnectionsChange?.(updated)
      setDisconnectStatus("success")
			toast.success(`${name} disconnected`)
      setTimeout(() => setDisconnectStatus("idle"), 2000)
		} catch {
      setDisconnectStatus("error")
			toast.error(`Failed to disconnect ${name}`)
      setTimeout(() => setDisconnectStatus("idle"), 3000)
		} finally {
			setProviderToDisconnect(null)
		}
	}

	return (
		<Card className="border-zinc-200 shadow-sm overflow-hidden bg-white rounded-2xl">
			<CardHeader className="pb-4 px-6 pt-6">
				<div className="flex items-center justify-between">
					<div className="flex items-center gap-3">
						<div className="p-2 bg-zinc-100 rounded-lg">
							<Link2 className="w-4 h-4 text-zinc-600" />
						</div>
						<div>
							<CardTitle className="text-sm font-bold tracking-tight">Cloud Integrations</CardTitle>
							<CardDescription className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider mt-0.5">Available Storage Providers</CardDescription>
						</div>
					</div>
					<Button variant="ghost" size="icon" onClick={fetchConnections} disabled={loading} className="h-8 w-8 text-zinc-400 hover:text-zinc-700 rounded-lg">
						<RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
					</Button>
				</div>
			</CardHeader>

			<CardContent className="px-6 pb-6">
				<div className="space-y-3">
					{PROVIDERS.map((provider) => {
						const conn = connections[provider.key]
						const isConnected = !!conn
						const isConnecting = connecting === provider.key

						return (
							<div
								key={provider.key}
								className={cn(
                  "flex items-center justify-between p-4 rounded-xl border transition-all duration-500",
                  isConnected ? "bg-zinc-50/50 border-zinc-200 shadow-sm" : "bg-white border-zinc-100",
                  haloedProvider === provider.key ? "animate-halo-once border-green-500/50" : ""
                )}
							>
								<div className="flex items-center gap-4">
									<div
										className={`w-10 h-10 flex items-center justify-center rounded-xl border
                    ${isConnected ? "bg-white border-zinc-200 shadow-sm" : "bg-zinc-50 border-transparent"}`}
									>
										<provider.Icon size={20} />
									</div>
									<div>
										<div className="flex items-center gap-2">
											<h4 className="text-sm font-bold text-zinc-900">{provider.name}</h4>
											{isConnected && (
												<Badge
													variant="secondary"
													className="bg-emerald-50 text-emerald-700 border-none text-[9px] px-1.5 py-0 font-bold uppercase tracking-tighter"
												>
													Connected
												</Badge>
											)}
										</div>
										<p className="text-[12px] text-zinc-500 font-medium leading-none mt-1">{provider.description}</p>
									</div>
								</div>

								<div className="flex items-center gap-2">
									{isConnected ? (
										<Button
											variant="ghost"
											size="sm"
											onClick={() => disconnect(provider.key)}
											className="h-8 px-3 text-xs font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg gap-2"
										>
											<Trash2 className="w-3.5 h-3.5" />
											Disconnect
										</Button>
									) : (
										<Button
											variant="default"
											size="sm"
											disabled={isConnecting}
											onClick={() => connect(provider.key)}
											className="h-8 px-4 bg-zinc-900 text-white hover:bg-zinc-800 rounded-lg text-xs font-bold gap-2"
										>
											{isConnecting ? <Loader2 className="w-3.5 h-3.5 animate-spin !text-white" stroke="white" /> : <ChevronRight className="w-3.5 h-3.5 !text-white" stroke="white" />}
											Connect
										</Button>
									)}
								</div>
							</div>
						)
					})}
				</div>

				<div className="mt-6 flex items-start gap-3 p-3 rounded-xl bg-indigo-50/50 border border-indigo-100/50">
					<Info className="w-4 h-4 text-indigo-500 mt-0.5 flex-shrink-0" />
					<p className="text-[11px] font-semibold text-indigo-700/80 leading-relaxed">
						Connected accounts appear automatically in the Media Picker when creating posts.
					</p>
				</div>
			</CardContent>

			<ConfirmDialog
				isOpen={!!providerToDisconnect}
				onOpenChange={(open) => !open && setProviderToDisconnect(null)}
				onConfirm={confirmDisconnect}
				title="Disconnect Cloud Provider"
				description={`Are you sure you want to disconnect ${providerToDisconnect === "google-drive" ? "Google Drive" : providerToDisconnect === "canva" ? "Canva" : providerToDisconnect === "dropbox" ? "Dropbox" : ""}? You will lose access to its files within the media picker.`}
				variant="destructive"
				confirmText="Disconnect"
        status={disconnectStatus}
			/>
		</Card>
	)
}

export default CloudStorageSection
export type { CloudStorageSectionProps }
