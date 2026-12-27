import React from "react"
import { Calendar, CalendarDays, CheckCircle2, Loader2, Phone, Plug, RefreshCw, Repeat2, Unplug } from "lucide-react"
import { toast } from "sonner"
import { useRouter } from "next/router"
import { useCalendlyStatus, useConnectCalendly, useDisconnectCalendly } from "@/hooks/use-calendly"
import { useRingCentralStatus, useConnectRingCentral, useDisconnectRingCentral } from "@/hooks/use-ringcentral"
import { useGoogleCalendarStatus, useConnectGoogleCalendar, useDisconnectGoogleCalendar, useSyncGoogleCalendar } from "@/hooks/use-google-calendar"

type IntegrationCardProps = {
	name: string
	description: string
	accent: string
	icon: React.ReactNode
	connected: boolean
	loading: boolean
	onConnect: () => void
	onDisconnect: () => void
	children?: React.ReactNode
}

const IntegrationCard = ({ name, description, accent, icon, connected, loading, onConnect, onDisconnect, children }: IntegrationCardProps) => (
	<div
		className="rounded-2xl border bg-white p-4 transition-shadow hover:shadow-sm"
		style={{ borderColor: connected ? `${accent}55` : "#d8e3db" }}
	>
		<div className="flex items-start justify-between gap-3">
			<div className="flex min-w-0 items-start gap-3">
				<div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${accent}15`, color: accent }}>
					{icon}
				</div>
				<div>
					<div className="flex items-center gap-2">
						<h4 className="font-semibold text-[#00401C]">{name}</h4>
						{connected && <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Connected" />}
					</div>
					<p className="mt-1 text-sm leading-5 text-[#5f7267]">{description}</p>
				</div>
			</div>
		</div>

		<div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf2ee] pt-3">
			<span className={`text-xs font-medium ${connected ? "text-emerald-700" : "text-[#7a8f83]"}`}>
				{connected ? "Connected" : "Not connected"}
			</span>
			{connected && children ? children : connected ? (
				<button type="button" onClick={onDisconnect} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8e3db] px-3 py-1.5 text-xs font-semibold text-[#5f7267] hover:bg-[#f8fbf9] disabled:opacity-50">
					{loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unplug className="h-3.5 w-3.5" />}
					Disconnect
				</button>
			) : (
				<button type="button" onClick={onConnect} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" style={{ backgroundColor: accent }}>
					{loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}
					Connect
				</button>
			)}
		</div>
	</div>
)

const OrganizationIntegrations = ({ orgId }: { orgId: string }) => {
	const router = useRouter()
	const returnTo = router.asPath
	const calendlyStatus = useCalendlyStatus(orgId)
	const connectCalendly = useConnectCalendly()
	const disconnectCalendly = useDisconnectCalendly()
	const ringCentralStatus = useRingCentralStatus(orgId)
	const connectRingCentral = useConnectRingCentral()
	const disconnectRingCentral = useDisconnectRingCentral()
	const googleCalendarStatus = useGoogleCalendarStatus(orgId)
	const connectGoogleCalendar = useConnectGoogleCalendar()
	const disconnectGoogleCalendar = useDisconnectGoogleCalendar()
	const syncGoogleCalendar = useSyncGoogleCalendar()

	const connect = (provider: "calendly" | "ringcentral" | "google-calendar") => {
		if (provider === "google-calendar") {
			connectGoogleCalendar.mutate(
				{ orgId, returnTo },
				{
					onError: (error: any) =>
						toast.error(error?.message || "Failed to connect Google Calendar"),
				},
			)
			return
		}
		const mutation = provider === "calendly" ? connectCalendly : connectRingCentral
		mutation.mutate({ orgId, returnTo }, {
			onError: (error: any) => toast.error(error?.message || `Failed to connect ${provider === "calendly" ? "Calendly" : "RingCentral"}`),
		})
	}

	const disconnect = (provider: "calendly" | "ringcentral" | "google-calendar") => {
		if (provider === "google-calendar") {
			disconnectGoogleCalendar.mutate(orgId, {
				onSuccess: () => toast.success("Google Calendar disconnected"),
				onError: () => toast.error("Failed to disconnect Google Calendar"),
			})
			return
		}
		const mutation = provider === "calendly" ? disconnectCalendly : disconnectRingCentral
		mutation.mutate(orgId, {
			onSuccess: () => toast.success(`${provider === "calendly" ? "Calendly" : "RingCentral"} disconnected`),
			onError: () => toast.error("Failed to disconnect integration"),
		})
	}

	const errors = [
		calendlyStatus.error,
		ringCentralStatus.error,
		googleCalendarStatus.error,
		connectCalendly.error,
		connectRingCentral.error,
		connectGoogleCalendar.error,
		disconnectCalendly.error,
		disconnectRingCentral.error,
		disconnectGoogleCalendar.error,
	].filter(Boolean) as any[]
	const errorMessage = errors.length
		? errors[0]?.response?.data?.message || errors[0]?.message || "Unable to load or update an integration. Please try again."
		: ""

	const isGoogleConnected = Boolean(googleCalendarStatus.data?.organization?.enabled || (googleCalendarStatus.data?.connected && !googleCalendarStatus.data?.organization))
	const googleAccountEmail = googleCalendarStatus.data?.organization?.accountEmail || googleCalendarStatus.data?.accountEmail
	const googleCalendarDescription = isGoogleConnected
		? (googleAccountEmail
			? `Connected to ${googleAccountEmail}. Confirmed bookings and scheduled content use this calendar.`
			: "Connected. Confirmed bookings and scheduled content use this calendar.")
		: "Connect a calendar to automatically add confirmed bookings."

	const syncCalendar = () => {
		syncGoogleCalendar.mutate(orgId, {
			onSuccess: ({ synced = 0, updated = 0, failed = 0 }) => {
				if (failed > 0) {
					toast.warning(`Synced ${synced} new and ${updated} updated events. ${failed} failed.`)
					return
				}
				toast.success(`Calendar synced: ${synced} new and ${updated} updated events.`)
			},
			onError: (error: any) => toast.error(error?.response?.data?.message || error?.message || "Failed to sync Google Calendar"),
		})
	}

	return (
		<div className="mt-6 border-t border-[#e5ece8] pt-6">
			<div className="mb-4">
				<h3 className="text-base font-semibold text-[#00401C]">CRM Integrations</h3>
				<p className="mt-1 text-sm text-[#5f7267]">Connect scheduling and phone tools for this organization&apos;s CRM workspace.</p>
			</div>
			{errorMessage && (
				<div role="alert" className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
					<div>
						<div className="font-semibold">Integration error</div>
						<div className="mt-0.5">{errorMessage}</div>
					</div>
					<button
						type="button"
						className="shrink-0 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
						onClick={() => {
							calendlyStatus.refetch()
							ringCentralStatus.refetch()
							googleCalendarStatus.refetch()
						}}
					>
						Retry
					</button>
				</div>
			)}
			<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
				<IntegrationCard
					name="Google Calendar"
					description={googleCalendarDescription}
					accent="#4285F4"
					icon={<Calendar className="h-5 w-5" />}
					connected={isGoogleConnected}
					loading={googleCalendarStatus.isLoading || connectGoogleCalendar.isPending || disconnectGoogleCalendar.isPending}
					onConnect={() => connect("google-calendar")}
					onDisconnect={() => disconnect("google-calendar")}
				>
					<div className="flex flex-wrap items-center justify-end gap-2">
						<button
							type="button"
							onClick={syncCalendar}
							disabled={syncGoogleCalendar.isPending || connectGoogleCalendar.isPending || disconnectGoogleCalendar.isPending}
							className="inline-flex items-center gap-1.5 rounded-lg bg-[#4285F4] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3578e5] disabled:opacity-50"
						>
							{syncGoogleCalendar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
							Sync
						</button>
						<button
							type="button"
							onClick={() => connectGoogleCalendar.mutate(
								{ orgId, returnTo, selectAccount: true },
								{ onError: (error: any) => toast.error(error?.message || "Failed to change Google Calendar account") },
							)}
							disabled={connectGoogleCalendar.isPending || syncGoogleCalendar.isPending || disconnectGoogleCalendar.isPending}
							className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8e3db] px-3 py-1.5 text-xs font-semibold text-[#5f7267] hover:bg-[#f8fbf9] disabled:opacity-50"
						>
							{connectGoogleCalendar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Repeat2 className="h-3.5 w-3.5" />}
							Change account
						</button>
						<button
							type="button"
							onClick={() => disconnect("google-calendar")}
							disabled={disconnectGoogleCalendar.isPending || connectGoogleCalendar.isPending || syncGoogleCalendar.isPending}
							aria-label="Disconnect Google Calendar"
							title="Disconnect Google Calendar"
							className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#d8e3db] text-[#5f7267] hover:bg-[#f8fbf9] disabled:opacity-50"
						>
							{disconnectGoogleCalendar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unplug className="h-3.5 w-3.5" />}
						</button>
					</div>
				</IntegrationCard>
				<IntegrationCard
					name="Calendly"
					description="Let contacts book meetings directly from their CRM profile."
					accent="#0B6E4F"
					icon={<CalendarDays className="h-5 w-5" />}
					connected={calendlyStatus.data?.connected === true}
					loading={calendlyStatus.isLoading || connectCalendly.isPending || disconnectCalendly.isPending}
					onConnect={() => connect("calendly")}
					onDisconnect={() => disconnect("calendly")}
				/>
				<IntegrationCard
					name="RingCentral"
					description="Enable click-to-call, screen pops, and CRM call activity."
					accent="#F37021"
					icon={<Phone className="h-5 w-5" />}
					connected={ringCentralStatus.data?.connected === true}
					loading={ringCentralStatus.isLoading || connectRingCentral.isPending || disconnectRingCentral.isPending}
					onConnect={() => connect("ringcentral")}
					onDisconnect={() => disconnect("ringcentral")}
				/>
			</div>
		</div>
	)
}

export default OrganizationIntegrations
