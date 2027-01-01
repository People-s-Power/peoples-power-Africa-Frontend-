import React, { useState } from "react"
import { useFollow } from "hooks/use-follow"

/** The "+ Follow" link in the corner of a timeline card. */
const FollowLink = ({ profileId }: { profileId?: string }): JSX.Element | null => {
	const { actor, follow, isFollowing, pendingId } = useFollow()
	const [justFollowed, setJustFollowed] = useState(false)

	if (!profileId || profileId === actor?.id) return null
	// Someone already followed shows nothing, but a follow made here is confirmed.
	if (isFollowing(profileId) && !justFollowed) return null

	return (
		<div className="ml-auto flex-none whitespace-nowrap pl-2 text-sm">
			{justFollowed ? (
				<span className="inline-block pp-follow-pop">&#10003; Following</span>
			) : pendingId ? (
				<span>Following...</span>
			) : (
				<span onClick={async () => setJustFollowed(await follow(profileId))} className="cursor-pointer inline-block pp-press">
					+ Follow
				</span>
			)}
		</div>
	)
}

export default FollowLink
