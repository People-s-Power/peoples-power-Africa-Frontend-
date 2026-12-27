import React from "react"
import dynamic from "next/dynamic"
import { QueryProvider } from "@/context/react-query"
import { Toaster } from "@/components/ui/sonner"
import PermissionDeniedDialog from "@/components/PermissionDeniedDialog"
import { TooltipProvider } from "@/components/ui/tooltip"

// WebRTC/voice providers and the global call UI. Browser-only, like ExpertHub's _app.
const RealtimeAppShell = dynamic(() => import("@/components/app/RealtimeAppShell"), { ssr: false })

type WorkspaceProviderOptions = {
	/**
	 * Wrap the page in RealtimeAppShell (WebRTCProvider + VoiceProvider + call overlays).
	 * Needed by signed-in pages whose components call useWebRTCContext(), such as the
	 * lead detail page. ExpertHub does this in _app for every /mycamp route.
	 */
	realtime?: boolean
}

/**
 * Providers that experthubllc.com sets up in its _app for the organisation workspace pages
 * (react-query, sonner toasts, permission dialog, tooltips, and realtime for /mycamp).
 * People Power's _app is left as it is; the ported pages (lead, task, public form, booking)
 * are wrapped with this instead.
 */
export default function withWorkspaceProviders<P>(Page: any, options: WorkspaceProviderOptions = {}): any {
	const Wrapped = (props: P) => {
		const page = <Page {...(props as any)} />
		return (
			<QueryProvider>
				<TooltipProvider delayDuration={150}>
					<Toaster />
					<PermissionDeniedDialog />
					{options.realtime ? <RealtimeAppShell>{page}</RealtimeAppShell> : page}
				</TooltipProvider>
			</QueryProvider>
		)
	}
	if (Page.getInitialProps) Wrapped.getInitialProps = Page.getInitialProps
	Wrapped.displayName = `withWorkspaceProviders(${Page.displayName || Page.name || "Page"})`
	return Wrapped
}
