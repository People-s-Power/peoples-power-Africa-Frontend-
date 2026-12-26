/**
 * "Comment on this replay" on /live/replay/[id] (members): new comments and likes after the stream go on the
 * host's timeline post for the replay (created by the studio at End, meta.postId). Reuses the feed's own post
 * interactions (components/Interaction: likes, comments, replies, emoji as in the feed), loaded with the feed's
 * GET_POST query. Falls back to the post's counts and a link to the post when the interactions cannot load.
 */
import axios from "axios"
import { print } from "graphql"
import dynamic from "next/dynamic"
import Link from "next/link"
import React, { useEffect, useState } from "react"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { GET_POST } from "apollo/queries/postQuery"
import { SERVER_URL } from "utils/constants"
import { postHref } from "utils/live/replayPost"

const Interaction = dynamic(() => import("components/Interaction"), { ssr: false })

/** The feed's Interaction expects a full feed user/post; if it fails here, show the counts and the link instead. */
class EmbedBoundary extends React.Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
	state = { failed: false }
	static getDerivedStateFromError() {
		return { failed: true }
	}
	componentDidCatch() {
		// ignore: the replay page keeps working
	}
	render() {
		return this.state.failed ? this.props.fallback : this.props.children
	}
}

export default function ReplayComments({ postId }: { postId: string }): JSX.Element {
	const user = useRecoilValue(UserAtom) as any
	const [post, setPost] = useState<any>(null)
	const [failed, setFailed] = useState(false)

	useEffect(() => {
		let stop = false
		axios
			.post(SERVER_URL + "/graphql", { query: print(GET_POST), variables: { id: postId } })
			.then(({ data }) => {
				if (stop) return
				const p = data?.data?.getPost
				if (p && p._id) setPost(p)
				else setFailed(true)
			})
			.catch(() => !stop && setFailed(true))
		return () => {
			stop = true
		}
	}, [postId])

	const likes = Array.isArray(post?.likes) ? post.likes.length : null
	const comments = Array.isArray(post?.comments) ? post.comments.length : null
	const canEmbed = !!post && !!(user?.id || user?._id) && Array.isArray(user?.orgOperating) && Array.isArray(post.likes) && Array.isArray(post.comments) && !!post.author
	const linkRow = (
		<div className="mt-3 flex flex-wrap items-center gap-3">
			{likes !== null && <span className="text-sm text-gray-700">{likes} likes</span>}
			{comments !== null && <span className="text-sm text-gray-700">{comments} comments</span>}
			<Link href={postHref(postId)}>
				<a className="rounded-full bg-[#18C73E] px-4 py-2 text-sm font-bold text-gray-900 no-underline hover:bg-[#12A833]">{failed ? "Comment on the post" : "Like or comment on the post"}</a>
			</Link>
		</div>
	)
	return (
		<section className="mt-5 rounded-lg border border-gray-200 bg-white p-3" aria-label="Comment on this replay" data-testid="replay-comments">
			<div className="flex flex-wrap items-baseline justify-between gap-2">
				<h2 className="m-0 text-base font-bold text-gray-900">Comment on this replay</h2>
				<Link href={postHref(postId)}>
					<a className="text-sm font-semibold text-[#0B6E4F] underline underline-offset-2">Open the post</a>
				</Link>
			</div>
			<p className="m-0 mt-1 text-xs text-gray-600">Comments and likes after the stream go on the host&apos;s timeline post.</p>
			{canEmbed ? (
				<EmbedBoundary fallback={linkRow}>
					<div className="mt-1">
						<Interaction post={post} />
					</div>
				</EmbedBoundary>
			) : (
				linkRow
			)}
		</section>
	)
}
