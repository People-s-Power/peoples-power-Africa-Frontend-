import Link from "next/link"
import React from "react"
import { Lock } from "lucide-react"
import { CHANNEL_NAMES, billingHref } from "@/lib/social-billing"

/** Small lock pill for a channel that isn't on the owner's plan (only rendered when enforcement is on). */
export const SocialLockBadge = ({ label = "Not on your plan" }: { label?: string }) => (
	<span className="inline-flex items-center gap-1 rounded-full border border-[#f5dc9a] bg-[#fff8e6] px-2 py-0.5 text-[11px] font-semibold text-[#095a41]">
		<Lock className="h-3 w-3" aria-hidden="true" />
		{label}
	</span>
)

/** "Add channel" link to Settings → Subscription. */
export const AddChannelLink = ({ orgId, className = "" }: { orgId?: string | null; className?: string }) => (
	<Link href={billingHref(orgId)}>
		<a className={`inline-flex items-center gap-1 text-xs font-semibold text-[#00401C] underline underline-offset-2 hover:opacity-80 ${className}`}>
			Add channel
		</a>
	</Link>
)

/** Shown instead of a messaging channel's inbox when that channel isn't on the plan. */
export const LockedChannelPanel = ({ channelId, orgId }: { channelId: string; orgId?: string | null }) => {
	const name = CHANNEL_NAMES[channelId] || channelId
	return (
		<div className="min-h-0 flex-1 rounded-2xl border border-[#d8e3db] bg-white p-6 shadow-sm">
			<div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
				<span className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#fff8e6] text-[#095a41]">
					<Lock className="h-5 w-5" aria-hidden="true" />
				</span>
				<h3 className="text-base font-semibold text-[#00401C]">{name} isn&apos;t on your plan</h3>
				<p className="mt-1 text-sm text-[#5f7267]">Add it in Settings → Subscription to send and read {name} messages here.</p>
				<Link href={billingHref(orgId)}>
					<a className="mt-4 inline-flex items-center rounded-xl bg-[#18C73E] px-4 py-2 text-sm font-bold text-[#2a2100] hover:brightness-105">Add channel</a>
				</Link>
			</div>
		</div>
	)
}
