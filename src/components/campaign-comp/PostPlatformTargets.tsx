import React from "react"

import { SOCIALS } from "@/workspace/utils"

interface PostPlatformTargetsProps {
	platforms?: string[] | null
	autoPostEnabled?: boolean | null
	compact?: boolean
}

const PostPlatformTargets: React.FC<PostPlatformTargetsProps> = ({ platforms, autoPostEnabled, compact = false }) => {
	const targets = Array.from(new Set((platforms ?? []).filter(Boolean)))

	if (!autoPostEnabled) {
		return <span className="text-xs text-[#6b7c72]">People Power only</span>
	}

	if (targets.length === 0) {
		return <span className="text-xs text-amber-700">No active social targets</span>
	}

	return (
		<div className="flex flex-wrap items-center gap-1.5" aria-label={`Publishes to ${targets.join(", ")}`}>
			{targets.map((platform) => {
				const social = SOCIALS.find((item) => item.key === platform)
				const Icon = social?.Icon
				const label = social?.name || platform
				return (
					<span
						key={platform}
						title={label}
						aria-label={label}
						className={`inline-flex shrink-0 items-center justify-center rounded-full border border-[#dce6df] bg-white shadow-sm ${compact ? "h-7 w-7" : "h-8 w-8"}`}
					>
						{social?.logo ? (
							// eslint-disable-next-line @next/next/no-img-element
							<img src={social.logo} alt="" className={compact ? "h-3.5 w-3.5 object-contain" : "h-4 w-4 object-contain"} />
						) : Icon ? (
							<Icon className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} style={{ color: social?.color }} aria-hidden="true" />
						) : (
							<span className="text-[10px] font-bold text-[#344b3e]" aria-hidden="true">{label.slice(0, 1).toUpperCase()}</span>
						)}
					</span>
				)
			})}
		</div>
	)
}

export default PostPlatformTargets
