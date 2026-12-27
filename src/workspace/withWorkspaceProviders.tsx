import React from "react"
import { QueryProvider } from "@/context/react-query"
import { Toaster } from "@/components/ui/sonner"
import PermissionDeniedDialog from "@/components/PermissionDeniedDialog"
import { TooltipProvider } from "@/components/ui/tooltip"

/**
 * Providers that experthubllc.com sets up in its _app for the organisation workspace pages
 * (react-query, sonner toasts, permission dialog, tooltips). People Power's _app is left as it is;
 * the ported pages (lead, task, public form, booking) are wrapped with this instead.
 */
export default function withWorkspaceProviders<P>(Page: any): any {
	const Wrapped = (props: P) => (
		<QueryProvider>
			<TooltipProvider delayDuration={150}>
				<Toaster />
				<PermissionDeniedDialog />
				<Page {...(props as any)} />
			</TooltipProvider>
		</QueryProvider>
	)
	if (Page.getInitialProps) Wrapped.getInitialProps = Page.getInitialProps
	Wrapped.displayName = `withWorkspaceProviders(${Page.displayName || Page.name || "Page"})`
	return Wrapped
}
