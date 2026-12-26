/**
 * The studio's end screen: replay saving / removed, Open your replay, Remove replay, "Choose your cover picture"
 * and the automatic timeline post ("Posted to your timeline" with a link, or the reason and "Post it").
 */
import Link from "next/link"
import React from "react"
import type { CoverCandidate } from "utils/live/poster"
import { postHref } from "utils/live/replayPost"
import CoverPicker from "./CoverPicker"

export type ReplayState = "recording" | "saving" | "saved" | "removing" | "removed" | "remove_failed"
export type PostState = { state: "idle" | "posting" | "posted" | "failed"; postId?: string; reason?: string }

export default function StudioEndScreen({
	endNote,
	replay,
	replayState,
	onRemove,
	covers,
	coverKey,
	coverBusy,
	onPickCover,
	post,
	onRetryPost,
}: {
	endNote?: string
	replay: { id: string } | null
	replayState: ReplayState
	onRemove: () => void
	covers: CoverCandidate[]
	coverKey: number | null
	coverBusy: number | null
	onPickCover: (c: CoverCandidate) => void
	post: PostState
	onRetryPost: () => void
}): JSX.Element {
	return (
		<div className="mx-auto max-w-xl rounded-lg border border-gray-200 bg-white p-5" data-testid="studio-end">
			<h1 className="mb-2 text-xl font-bold">Your stream has ended</h1>
			{endNote && <p className="text-sm text-gray-700">{endNote}</p>}
			{replay ? (
				<div className="mt-2 rounded border border-[#8FE3A2] bg-[#EBFFEB] p-3">
					{replayState === "removed" ? (
						<p className="m-0 text-sm text-gray-800">Your replay has been removed. It is not shown on People Power.</p>
					) : (
						<>
							<p className="m-0 text-sm font-bold text-[#0B6E4F]">{replayState === "saving" ? "Saving your replay…" : "Your replay is being saved"}</p>
							<p className="m-0 mt-1 text-sm text-gray-800">It will be ready on People Power in a few minutes.</p>
							<div className="mt-3 flex flex-wrap items-center gap-3">
								<Link href={`/live/replay/${replay.id}`}>
									<a className="rounded-full bg-[#18C73E] px-4 py-2 text-sm font-bold text-gray-900 no-underline hover:bg-[#12A833]">Open your replay</a>
								</Link>
								<button
									type="button"
									onClick={onRemove}
									disabled={replayState === "removing"}
									className="rounded-full border border-red-600 bg-white px-4 py-2 text-sm font-bold text-red-700 disabled:opacity-50"
								>
									{replayState === "removing" ? "Removing..." : "Remove replay"}
								</button>
							</div>
							{replayState === "remove_failed" && <p className="m-0 mt-2 text-sm text-red-600">The replay could not be removed. Please try again.</p>}
							{post.state !== "idle" && (
								<div className="mt-3 border-t border-[#8FE3A2] pt-3" role="status" data-testid="replay-post-status">
									{post.state === "posting" && <p className="m-0 text-sm text-gray-800">Posting the replay to your timeline…</p>}
									{post.state === "posted" && post.postId && (
										<p className="m-0 text-sm text-gray-800">
											<span className="font-bold text-[#0B6E4F]">Posted to your timeline.</span>{" "}
											<Link href={postHref(post.postId)}>
												<a className="font-semibold text-[#0B6E4F] underline underline-offset-2">See the post</a>
											</Link>
										</p>
									)}
									{post.state === "failed" && (
										<div className="flex flex-wrap items-center gap-3">
											<p className="m-0 text-sm text-gray-800">Not posted to your timeline: {post.reason || "something went wrong"}.</p>
											<button type="button" onClick={onRetryPost} className="rounded-full border border-[#18C73E] bg-white px-4 py-1.5 text-sm font-bold text-[#0B6E4F]">
												Post it
											</button>
										</div>
									)}
								</div>
							)}
							{covers.length > 0 && replayState !== "removing" && <CoverPicker covers={covers} selectedKey={coverKey} busyKey={coverBusy} onPick={onPickCover} />}
						</>
					)}
				</div>
			) : (
				<p className="text-sm text-gray-700">Your stream was not recorded or saved.</p>
			)}
			<div className="mt-3 flex flex-wrap gap-3">
				<Link href="/live">
					<a className="rounded-full border border-gray-300 px-4 py-2 text-sm no-underline">All live streams</a>
				</Link>
			</div>
		</div>
	)
}
