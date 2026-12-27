import Link from "next/link"
import React from "react"
import { useSocialEntitlements } from "@/hooks/useSocialEntitlements"
import { billingHref, formatDate } from "@/lib/social-billing"

/**
 * Dashboard banner for the social subscription: trialing ("Free trial ends {date}"), past_due,
 * and launch_grace ("Choose your channels by {date} to keep using them"). Exempt owners never see it.
 * Trial / past-due only exist for people who subscribed; launch_grace needs enforcement on (it ships off),
 * so existing users without a subscription see no change.
 */
export const SocialBillingBanner = ({ orgId }: { orgId?: string | null }) => {
	const { status, enforcement } = useSocialEntitlements(orgId || null)
	if (status.exempt) return null
	const href = billingHref(orgId)

	const box = (tone: "green" | "amber" | "gold", title: string, text: React.ReactNode, cta: string) => {
		const styles = {
			green: "border-[#cfe3d7] bg-[#f0f6f2] text-[#00401C]",
			amber: "border-amber-200 bg-amber-50 text-amber-800",
			gold: "border-[#f5dc9a] bg-[#fff8e6] text-[#095a41]",
		}[tone]
		return (
			<div className={`mb-4 flex shrink-0 flex-wrap items-center gap-3 rounded-xl border px-4 py-3 ${styles}`}>
				<div className="min-w-0 flex-1">
					<p className="text-sm font-semibold">{title}</p>
					<p className="mt-0.5 text-xs opacity-90">{text}</p>
				</div>
				<Link href={href}>
					<a className="rounded-lg bg-[#18C73E] px-3 py-1.5 text-xs font-semibold text-[#2a2100] transition hover:brightness-105">{cta}</a>
				</Link>
			</div>
		)
	}

	if (status.status === "trialing") {
		return box(
			"green",
			`Free trial ends ${formatDate(status.trialEndsAt)}`,
			status.cancelAtPeriodEnd ? "Your subscription is cancelled, so you won't be charged." : "Your first charge is on the same day. You can change or cancel your channels before then.",
			"Manage subscription",
		)
	}
	if (status.status === "past_due") {
		return box(
			"amber",
			"Subscription payment failed",
			<>
				We couldn&apos;t take your last payment for your social channels. We&apos;ll retry daily
				{status.graceUntil ? ` until ${formatDate(status.graceUntil)}` : ""}; after that they switch off.
			</>,
			"Manage subscription",
		)
	}
	if (status.status === "launch_grace" && enforcement) {
		return box(
			"gold",
			`Choose your channels by ${formatDate(status.launchGraceEndsAt) || "the end of the launch period"} to keep using them`,
			"Social channels are now paid per channel. Everything stays on until then.",
			"Choose channels",
		)
	}
	return null
}

/** "Subscription" entry for the dashboard settings tab (shown once billing is live or there's a subscription). */
export const SocialBillingSettingsCard = ({ orgId }: { orgId?: string | null }) => {
	const { status, enforcement } = useSocialEntitlements(orgId || null)
	const hasSubscription = status.status !== "none" && status.status !== "launch_grace"
	if (!enforcement && !hasSubscription) return null
	return (
		<div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#d8e3db] bg-white px-4 py-3">
			<div className="min-w-0 flex-1">
				<p className="text-sm font-semibold text-[#00401C]">Subscription</p>
				<p className="mt-0.5 text-xs text-[#5f7267]">Your social channels, billing, trial end and next charge.</p>
			</div>
			<Link href={billingHref(orgId)}>
				<a className="rounded-lg border border-[#d8e3db] px-3 py-1.5 text-xs font-semibold text-[#00401C] transition hover:bg-[#f0f6f2]">
					Manage subscription
				</a>
			</Link>
		</div>
	)
}
