import React, { useEffect, useState } from "react"
import axios from "axios"
import Switch from "react-switch"
import { toast } from "sonner"
import { HTTP_URI } from "utils/constants"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { useRouter } from "next/router"
import { SOCIALS } from "@/workspace/utils"
import CloudStorageSection from "./CloudStorage"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { SmartButton, type SmartButtonStatus } from "@/components/ui/smart-button"
import { cn } from "@/lib/utils"
import { useSocialEntitlements } from "@/hooks/useSocialEntitlements"
import { AddChannelLink, SocialLockBadge } from "@/components/social-billing/LockBadge"
import { CONNECT_PLATFORM_TO_IDS, lockedMessage } from "@/lib/social-billing"

interface SocialConnection {
	id: string
	platform: string
	platformUsername?: string
	profilePicture?: string
	isActive: boolean
	connectedAt: string
	lastUsed?: string
	lastError?: string
	pageId?: string
	pageName?: string
	capabilities?: { canPost: boolean; canMessage: boolean }
}

const capitalizeFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// Backend marks connections that linked at OAuth but cannot post yet (pending
// Google API approval) with this phrase in platformUsername and isActive: false.
const isPendingApproval = (conn: SocialConnection) => conn.platformUsername?.includes("pending API approval")

const PendingApprovalBadge = () => (
	<div className="inline-flex items-center gap-1 text-amber-600 text-xs bg-amber-50 px-2 py-0.5 rounded-full mt-1">
		⏳ Awaiting Google API approval
	</div>
)

const formatDate = (dateString?: string) => {
	if (!dateString) return "Never"
	const date = new Date(dateString)
	const now = new Date()
	const diffMs = now.getTime() - date.getTime()
	const diffMins = Math.floor(diffMs / 60000)
	const diffHours = Math.floor(diffMs / 3600000)
	const diffDays = Math.floor(diffMs / 86400000)
	if (diffMins < 1) return "Just now"
	if (diffMins < 60) return `${diffMins}m ago`
	if (diffHours < 24) return `${diffHours}h ago`
	if (diffDays < 7) return `${diffDays}d ago`
	return date.toLocaleDateString()
}

const SocialConnections = () => {
	const user = useRecoilValue(UserAtom)
	const router = useRouter()
	const { page: orgId } = router.query
	// Per-channel subscription gating: only active when the server says enforcement is on.
	const entitlements = useSocialEntitlements(typeof orgId === "string" && orgId ? orgId : null)
	const [connections, setConnections] = useState<SocialConnection[]>([])
	const [loading, setLoading] = useState(true)
	const [autoPostEnabled, setAutoPostEnabled] = useState(true)
	const [oauthMessage, setOAuthMessage] = useState<{ type: "error" | "info" | "success"; text: string } | null>(null)
	const [connectionToDisconnect, setConnectionToDisconnect] = useState<{ id: string; platform: string; pageName?: string } | null>(null)

  const [testStatus, setTestStatus] = useState<SmartButtonStatus>("idle")
  const [haloedPlatform, setHaloedPlatform] = useState<string | null>(null)

	useEffect(() => {
		fetchConnections()
		loadAutoPostPreference()
		handleOAuthCallback()
	}, [router.query.platform, router.query.page, router.query.success])

	const handleOAuthCallback = async () => {
		const { platform, success, error, pending, warning } = router.query
		if (!platform || success === undefined) return

		const label = capitalizeFirst(platform as string).replace("Google-business", "Google Business")

		if (success === "true" && pending === "true") {
			// OAuth linked, but posting is gated behind pending Google API approval.
			const detail = warning ? decodeURIComponent(warning as string) : "Awaiting Google API approval"
			const text = `${label} account linked, but posting is not active yet — ${detail}. Nothing more is needed from you; it will start working automatically.`
			setOAuthMessage({ type: "info", text })
			toast.info(text)
		} else if (success === "true") {
			setOAuthMessage({ type: "success", text: `${label} connected successfully!` })
			toast.success(`${label} connected successfully!`)
		} else {
			const errorMsg = error ? decodeURIComponent(error as string) : "Unknown error"
			setOAuthMessage({ type: "error", text: `Failed to connect ${label}: ${errorMsg}` })
			toast.error(`Failed to connect ${label}: ${errorMsg}`)
		}

		setTimeout(
			() => {
				const query = { ...router.query }
				delete query.platform
				delete query.success
				delete query.error
				delete query.pending
				delete query.warning
				router.replace({ pathname: router.pathname, query }, undefined, { shallow: true })
				setTimeout(() => setOAuthMessage(null), 3000)
			},
			success === "true" ? 8000 : 3000,
		)
	}

	const fetchConnections = async (): Promise<SocialConnection[]> => {
		try {
			setLoading(true)
			// Identity is derived from the JWT server-side; only orgId is needed to scope org vs personal.
			const url = orgId ? `${HTTP_URI}/social/connections?orgId=${orgId}` : `${HTTP_URI}/social/connections`

			const { data } = await axios.get(url)
			if (data.success && data.data) {
				setConnections(data.data)
				return data.data as SocialConnection[]
			}
			return []
		} catch (error) {
			toast.error("Failed to load social connections")
			return []
		} finally {
			if (localStorage.getItem("autoPostEnabled") === null) {
				localStorage.setItem("autoPostEnabled", "true")
			}
			setLoading(false)
		}
	}

	const loadAutoPostPreference = () => {
		setAutoPostEnabled(localStorage.getItem("autoPostEnabled") !== "false")
	}

	const toggleAutoPost = () => {
		const newValue = !autoPostEnabled
		setAutoPostEnabled(newValue)
		localStorage.setItem("autoPostEnabled", String(newValue))
		toast.info(newValue ? "Auto-posting enabled" : "Auto-posting disabled")
	}

	const connect = async (platform: string) => {
		if (entitlements.isConnectLocked(platform)) {
			toast.error(lockedMessage(CONNECT_PLATFORM_TO_IDS[platform]?.[0] || platform))
			return
		}
		try {
			setLoading(true)
			const params = new URLSearchParams()
			if (orgId) params.set("orgId", orgId as string)
			const url = `${HTTP_URI}/social/connect/${platform}?${params.toString()}`

			const { data } = await axios.get(url)
			if (data?.data) window.location.href = data.data
			else toast.error("Failed to generate connection URL")
		} catch (error) {
			toast.error(`Failed to initiate ${platform} connection`)
		} finally {
			setLoading(false)
		}
	}

	const toggle = async (connectionId: string, platform: string, pageName: string | undefined, currentState: boolean) => {
		const newState = !currentState
		setConnections((prev) => prev.map((c) => (c.id === connectionId ? { ...c, isActive: newState } : c)))

		try {
			const url = orgId
				? `${HTTP_URI}/social/connections/${connectionId}/toggle?orgId=${orgId}`
				: `${HTTP_URI}/social/connections/${connectionId}/toggle`

			const { data } = await axios.patch(url, { isActive: newState })

			if (data.success) {
				const label = pageName ? `${capitalizeFirst(platform)} (${pageName})` : capitalizeFirst(platform)
				
        if (newState) {
          setHaloedPlatform(platform)
          setTimeout(() => setHaloedPlatform(null), 2000)
        }
        
        toast.success(`${label} ${newState ? "enabled" : "disabled"}`)
			}
		} catch (error) {
			setConnections((prev) => prev.map((c) => (c.id === connectionId ? { ...c, isActive: currentState } : c)))
			toast.error("Failed to update status")
		}
	}

	const disconnect = (connectionId: string, platform: string, pageName?: string) => {
		setConnectionToDisconnect({ id: connectionId, platform, pageName })
	}

	const confirmDisconnect = async () => {
		if (!connectionToDisconnect) return
		const { id: connectionId, platform, pageName } = connectionToDisconnect
		const label = pageName ? `${capitalizeFirst(platform)} (${pageName})` : capitalizeFirst(platform)

		try {
			const url = orgId
				? `${HTTP_URI}/social/connections/${connectionId}?orgId=${orgId}`
				: `${HTTP_URI}/social/connections/${connectionId}`

			const { data } = await axios.delete(url)
			if (data.success) {
				setConnections((prev) => prev.filter((c) => c.id !== connectionId))
				toast.success(`${label} disconnected`)
			}
		} catch (error) {
			toast.error("Failed to disconnect")
		} finally {
			setConnectionToDisconnect(null)
		}
	}

	const testConnections = async () => {
    setTestStatus("loading")
		try {
			const { data } = await axios.post(`${HTTP_URI}/social/post`, {
				orgId: orgId || undefined,
				text: "Test post from your app! 🚀",
				platforms: connections.filter((c) => c.isActive).map((c) => c.platform),
			})

			if (data.success) {
        setTestStatus("success")
				const { summary } = data.data
				toast.success(`Test done! ${summary.success}/${summary.total} posted.`)
				if (summary.needsReconnection?.length > 0) {
					toast.error(`Please reconnect: ${summary.needsReconnection.join(", ")}`)
				}
				fetchConnections()
        setTimeout(() => setTestStatus("idle"), 2000)
			}
		} catch (error) {
      setTestStatus("error")
			toast.error("Test failed")
      setTimeout(() => setTestStatus("idle"), 3000)
		}
	}

	const getConnectionsForPlatform = (key: string) => connections.filter((c) => c.platform === key)

	if (loading) {
		return (
			<div className="text-center p-5">
				<div className="spinner-border text-primary" role="status" />
				<p className="mt-3 text-muted">Loading connections...</p>
			</div>
		)
	}

	const connectedCount = connections.length
	const activeCount = connections.filter((c) => c.isActive).length

	return (
		<div className="row g-4">
			<div className="col-12">
				<div className="d-flex justify-content-between align-items-center mb-3">
					<div className="flex flex-col">
						<h4 className="mb-1">{orgId ? "Organization" : "Personal"} Social Media</h4>
						<p className="text-muted mb-0 text-sm">Connect accounts to enable cross-platform posting.</p>
						{connectedCount > 0 && (
							<span className="text-sm text-muted">
								{connectedCount} connected, {activeCount} active
							</span>
						)}
					</div>
					<SmartButton status={testStatus} onClick={testConnections} disabled={activeCount === 0} size="sm" variant="outline" successText="Test Successful">
						Test Connections
					</SmartButton>
				</div>

				{oauthMessage && (
					<div
						className="p-3 mb-3 rounded"
						style={{
							backgroundColor: oauthMessage.type === "error" ? "#ffe5e5" : oauthMessage.type === "success" ? "#e6ffed" : "#e6f0ff",
							borderLeft: `5px solid ${oauthMessage.type === "error" ? "#cc0000" : oauthMessage.type === "success" ? "#28a745" : "#0066ff"}`,
							color: oauthMessage.type === "error" ? "#990000" : oauthMessage.type === "success" ? "#1b6e32" : "#0041a8",
						}}
					>
						<strong>{oauthMessage.type === "success" ? "Success: " : "Error: "}</strong>
						{oauthMessage.text}
					</div>
				)}

				<div className="alert alert-info d-flex justify-content-between align-items-center mb-4">
					<div>
						<strong>Auto-Post to Social Media</strong>
						<div className="small">New posts will be shared to all active platforms automatically</div>
					</div>
					<Switch onChange={toggleAutoPost} checked={autoPostEnabled} onColor="#28a745" offColor="#6c757d" height={24} width={48} />
				</div>
			</div>

			{SOCIALS.map((s) => {
				const platformConnections = getConnectionsForPlatform(s.key)
				const hasConnections = platformConnections.length > 0
				const locked = entitlements.isConnectLocked(s.key)

				return (
					<div key={s.key} className="col-lg-6 col-md-6">
						<div
							className={cn(
                "p-4 flex flex-col justify-between rounded shadow-sm border h-100 transition-all duration-500",
                haloedPlatform === s.key ? "animate-halo-once border-green-500/50" : ""
              )}
							style={{ borderColor: haloedPlatform === s.key ? undefined : s.color, borderWidth: hasConnections ? "2px" : "1px" }}
						>
							{/* Header */}
							<div className="d-flex align-items-center gap-3 mb-3">
								<img src={s.logo} alt={s.name} width={40} height={40} style={{ borderRadius: "8px", objectFit: "contain" }} />
								<div className="flex justify-between items-center flex-grow-1">
									<h6 className="m-0 flex flex-wrap items-center gap-2">
										{s.name}
										{locked ? <SocialLockBadge /> : null}
									</h6>
									{hasConnections ? (
										<small className="text-success">✓ {platformConnections.length} Connected</small>
									) : (
										<small className="text-muted">Not connected</small>
									)}
								</div>
							</div>

							{/* Multiple connections (Facebook, Instagram, LinkedIn biz pages, Google Business) */}
							{hasConnections && s.showMultiple && (
								<div className="mb-3 space-y-2 max-h-64 overflow-y-auto">
									{platformConnections.map((conn) => (
										<div key={conn.id} className="border rounded p-2">
											<div className="flex justify-between items-center">
												<div className="flex items-center gap-2">
													{conn.profilePicture && <img src={conn.profilePicture} alt="" width={24} height={24} className="rounded-full" />}
													<div>
														<div className="text-sm font-medium">{conn.pageName || conn.platformUsername}</div>
														{conn.platformUsername && conn.pageName && <div className="text-xs text-muted">@{conn.platformUsername}</div>}
														{isPendingApproval(conn) && <PendingApprovalBadge />}
														{conn.lastError && <div className="text-danger text-xs">⚠️ {conn.lastError}</div>}
													</div>
												</div>
												<div className="flex items-center gap-2">
													<Switch
														onChange={() => toggle(conn.id, s.key, conn.pageName, conn.isActive)}
														checked={conn.isActive}
														onColor={s.color.replace("#", "") === "000000" ? "#374151" : s.color}
														offColor="#ccc"
														height={18}
														width={36}
													/>
													<button className="btn btn-sm btn-outline-danger py-0 px-2" onClick={() => disconnect(conn.id, s.key, conn.pageName)}>
														×
													</button>
												</div>
											</div>
										</div>
									))}
								</div>
							)}

							{/* Single connection display */}
							{hasConnections && !s.showMultiple && platformConnections[0] && (
								<div className="mb-3 text-sm">
									<div className="flex items-center gap-2 mb-1">
										{platformConnections[0].profilePicture && (
											<img src={platformConnections[0].profilePicture} alt="" width={24} height={24} className="rounded-full" />
										)}
										{platformConnections[0].platformUsername && <span>@{platformConnections[0].platformUsername}</span>}
									</div>
									{isPendingApproval(platformConnections[0]) && <PendingApprovalBadge />}
									<div className="text-muted text-xs">Connected: {formatDate(platformConnections[0].connectedAt)}</div>
									{platformConnections[0].lastUsed && <div className="text-muted text-xs">Last used: {formatDate(platformConnections[0].lastUsed)}</div>}
									{platformConnections[0].lastError && <div className="text-danger text-xs mt-1">⚠️ {platformConnections[0].lastError}</div>}

								</div>
							)}

							{/* Platform feature tags */}
							{/* <div className="flex gap-1 mb-3 flex-wrap">
                {s.supportsText && <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">Text</span>}
                {s.supportsImage && <span className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full">Images</span>}
                {s.supportsVideo && <span className="text-xs bg-purple-50 text-purple-600 px-2 py-0.5 rounded-full">Video</span>}
                {(s.key === 'tiktok' || s.key === 'youtube') && (
                  <span className="text-xs bg-orange-50 text-orange-600 px-2 py-0.5 rounded-full">Auto-converts images</span>
                )}
              </div> */}

							{/* Actions */}
							<div className="d-flex justify-content-between align-items-center mt-auto">
								{hasConnections && !s.showMultiple && platformConnections[0] ? (
									<>
										<div className="d-flex align-items-center gap-2">
											<Switch
												onChange={() => toggle(platformConnections[0].id, s.key, undefined, platformConnections[0].isActive)}
												checked={platformConnections[0].isActive}
												onColor={s.color === "#000000" ? "#374151" : s.color}
												offColor="#ccc"
												height={20}
												width={40}
											/>
											<small className="text-muted">{platformConnections[0].isActive ? "Active" : "Paused"}</small>
										</div>
										<button className="btn btn-sm btn-outline-danger" onClick={() => disconnect(platformConnections[0].id, s.key)}>
											Disconnect
										</button>
									</>
								) : hasConnections && s.showMultiple ? (
									<button className="btn btn-sm btn-outline-secondary" style={{ borderColor: s.color, color: s.color }} onClick={() => connect(s.key)}
										disabled={locked}>
										+ Connect Another
									</button>
								) : (
									<button
										className="btn btn-sm w-100"
										style={{ backgroundColor: s.color === "#000000" ? "#111827" : s.color, color: "#fff", border: "none" }}
										onClick={() => connect(s.key)}
										disabled={locked}
									>
										Connect {s.name}
									</button>
								)}
							</div>
							{locked ? (
								<div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#095a41]">
									<span>Add it to your plan to connect.</span>
									<AddChannelLink orgId={typeof orgId === "string" ? orgId : null} />
								</div>
							) : null}
						</div>
					</div>
				)
			})}

			<CloudStorageSection userId={user?.id} orgId={orgId as string} />

			<ConfirmDialog
				isOpen={!!connectionToDisconnect}
				onOpenChange={(open) => !open && setConnectionToDisconnect(null)}
				onConfirm={confirmDisconnect}
				title="Disconnect Account"
				description={`Are you sure you want to disconnect ${connectionToDisconnect?.pageName ? `${capitalizeFirst(connectionToDisconnect.platform)} (${connectionToDisconnect.pageName})` : capitalizeFirst(connectionToDisconnect?.platform || "")}?`}
				variant="destructive"
				confirmText="Disconnect"
			/>
		</div>
	)
}

export default SocialConnections
