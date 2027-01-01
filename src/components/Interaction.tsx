import React, { useState, useEffect, useRef } from "react"
import { Dropdown } from "rsuite"
import ReactTimeAgo from "react-time-ago"
import CreatePost from "./modals/CreatePost"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { toast } from "react-toastify"
import { LIKE, UNLIKE, COMMENT, VIEW } from "apollo/queries/generalQuery"
import { Loader } from "rsuite"
import { DELETE_POST } from "apollo/queries/postQuery"
import Link from "next/link"
import CreateAdvert from "./modals/CreateAdvert"
import CreateEvent from "./modals/CreateEvent"
import AddUpdates from "./modals/AddUpdates"
import StartPetition from "./modals/StartPetition"
import CreateVictories from "./modals/CreateVictories"
import { useRouter } from "next/router"
import { DELETE_VICTORIES } from "apollo/queries/victories"
import { LIKE_COMMENT, LIKE_REPLY, REMOVE_COMMENT, REPLY_COMMENT, EDIT_COMMENT, REMOVE_REPLY, EDIT_REPLY } from "apollo/queries/commentsQuery"
import { CampaignShareMenuList } from "./campaign-comp/Share"
import { DELETE_PETITION } from "apollo/queries/petitionQuery"
import CompactAssist, { plainText } from "./petition-assistant/CompactAssist"
import { useAssistantStatus } from "./petition-assistant/useAssistantStatus"
import { useActingProfile, ActingProfile } from "hooks/use-acting-profile"
import { interactionMessage, LOGIN_MESSAGE, runInteraction, toLikeIds, withLike } from "utils/interactions"

const DEFAULT_IMAGE = "/images/user.png"

const showError = (error: any, fallback: string) => toast.error(interactionMessage(error, fallback), { toastId: "interaction-error" })

const askToLogin = () => toast.warn(LOGIN_MESSAGE, { toastId: "interaction-login" })

/** A comment or reply the acting profile just wrote, in the shape the API returns. */
const localEntry = (actor: ActingProfile, content: string, id?: string) => ({
	_id: id,
	authorId: actor.id,
	authorName: actor.name,
	authorImage: actor.image,
	content,
	likes: [],
	replies: [],
	createdAt: new Date(),
})

/** Only the profile that wrote it, and only while acting as that profile. */
const wroteThis = (entry: any, actor: ActingProfile | null) => Boolean(actor && entry?._id && String(entry.authorId) === actor.id)

/** Feeds reuse list positions, so each item gets its own state. */
const Interaction = ({ post }: { post: any }): JSX.Element => <InteractionBar key={post._id || post.id} post={post} />

export default Interaction

const InteractionBar = ({ post }: { post: any }): JSX.Element => {
	const router = useRouter()
	const author = useRecoilValue(UserAtom)
	const { actor, orgs, isMine: isOwner } = useActingProfile()
	const [openPost, setOpenPost] = useState(false)
	const [openAd, setOpenAd] = useState(false)
	const [openEvent, setOpenEvent] = useState(false)
	const [openPetition, setOpenPetition] = useState(false)
	const handelVictory = () => setOpenVictory(!openVictory)
	const [openVictory, setOpenVictory] = useState(false)
	const handelUpdates = () => setOpenUpdates(!openUpdates)

	const [openUpdates, setOpenUpdates] = useState(false)
	const handelClick = () => setOpenPost(!openPost)
	const handelPetition = () => setOpenPetition(!openPetition)
	const handelAdClick = () => setOpenAd(!openAd)
	const handelEventClick = () => setOpenEvent(!openEvent)

	const [comments, setComments] = useState(false)
	const [likeIds, setLikeIds] = useState<string[]>(toLikeIds(post.likes))
	// Items already shared on the timeline come without a share count.
	const [shares, setShares] = useState<number | null>(typeof post.shares === "number" ? post.shares : null)
	const [content, setContent] = useState("")
	const [qty, setQty] = useState(4)
	const [allComment, setAllComment] = useState<any[]>(post.comments || [])
	const [loading, setLoading] = useState(false)
	const [update, setUpdate] = useState(null)
	const [victories, setVictories] = useState(null)
	const [editing, setEditing] = useState<any>(null)
	const liking = useRef(false)
	const deleting = useRef(false)
	const commentInput = useRef<HTMLInputElement>(null)
	const isPetition = post.__typename === "Petition"
	const liked = Boolean(actor && likeIds.includes(actor.id))
	// Voice + AI help in the comment box: only the post text is sent as context.
	const ai = useAssistantStatus()
	const postText = plainText(post?.title, post?.name, post?.aim, post?.body, post?.description, post?.excerpt)
	const postType = String(post?.__typename || "post").toLowerCase()

	// The same item came back from the server with fresh numbers.
	useEffect(() => {
		setLikeIds(toLikeIds(post.likes))
		setAllComment(post.comments || [])
		setShares(typeof post.shares === "number" ? post.shares : null)
	}, [post])

	const like = async () => {
		if (!actor) return askToLogin()
		if (liking.current) return
		liking.current = true
		const next = !liked
		const fallback = next ? "We couldn't save your like. Please try again." : "We couldn't remove your like. Please try again."
		// Shown at once, and put back (heart and count) if the server refuses.
		setLikeIds((ids) => withLike(ids, actor.id, next))
		try {
			const result = await runInteraction<string>(next ? LIKE : UNLIKE, next ? "like" : "unlike", { authorId: actor.id, itemId: post._id }, actor, fallback)
			if (next && result === actor.id) {
				// Already liked from another tab or phone, so the server has just removed it.
				setLikeIds((ids) => withLike(ids, actor.id, false))
			} else if (next && isPetition) {
				setComments(true)
			}
		} catch (error) {
			setLikeIds((ids) => withLike(ids, actor.id, !next))
			showError(error, fallback)
		} finally {
			liking.current = false
		}
	}
	const promote = (slug) => {
		router.push(`/promote?slug=${slug}&view=true`)
	}

	const cancelEdit = () => {
		setEditing(null)
		setContent("")
	}

	const submitComment = async () => {
		const text = content.trim()
		if (!text || loading) return
		if (!actor) return askToLogin()
		const fallback = editing ? "We couldn't save your change. Please try again." : "We couldn't post your comment. Please try again."
		setLoading(true)
		try {
			if (editing) {
				await runInteraction(EDIT_COMMENT, "editComment", { authorId: actor.id, commentId: editing._id, content: text }, actor, fallback)
				setAllComment((list) => list.map((entry) => (entry._id === editing._id ? { ...entry, content: text } : entry)))
				setEditing(null)
			} else {
				const saved = await runInteraction<{ _id: string }>(COMMENT, "comment", { authorId: actor.id, itemId: post._id, content: text }, actor, fallback)
				setAllComment((list) => [localEntry(actor, text, saved._id), ...list])
			}
			setContent("")
		} catch (error) {
			showError(error, fallback)
		} finally {
			setLoading(false)
		}
	}

	const deleteComment = async (id: string) => {
		if (!actor) return askToLogin()
		if (deleting.current) return
		deleting.current = true
		const fallback = "We couldn't delete your comment. Please try again."
		try {
			await runInteraction(REMOVE_COMMENT, "removeComment", { authorId: actor.id, commentId: id, itemId: post._id }, actor, fallback)
			setAllComment((list) => list.filter((entry) => entry._id !== id))
			if (editing?._id === id) cancelEdit()
		} catch (error) {
			showError(error, fallback)
		} finally {
			deleting.current = false
		}
	}

	/** Deletes the post, petition or victory as the profile that published it. */
	const deleteItem = async (mutation, field: string, variables: any, name: string) => {
		const ownerId = String(post.author?._id || "")
		const fallback = `We couldn't delete this ${name.toLowerCase()}. Please try again.`
		try {
			await runInteraction(mutation, field, variables, { id: ownerId, type: ownerId === String(author?.id) ? "user" : "org" }, fallback)
			toast.success(`${name} deleted successfully`)
		} catch (error) {
			showError(error, fallback)
		}
	}

	const view = (id) => {
		// Counting a view is not something the reader asked for, so a failure is not shown.
		if (actor) runInteraction(VIEW, "view", { authorId: actor.id, itemId: id }, actor, "").catch(() => undefined)
	}

	return (
		<div className="border-t border-gray-200">
			<div className="pt-3 flex justify-between items-center" onMouseEnter={() => view(post._id || post.id)}>
				<div className="flex  cursor-pointer" role="button" aria-pressed={liked} onClick={() => like()}>
					<img className="w-8 h-8 sm:w-6 sm:h-6 sm:my-auto" src={liked ? "/images/home/icons/liked.svg" : "/images/home/icons/ant-design_like-outlined.svg"} alt="" />
					<div className={`${liked ? "text-warning " : ""}text-sm my-auto ml-2`}>
						{likeIds.length} {isPetition ? "endorsed" : "likes"}
					</div>
				</div>

				<div className="flex  cursor-pointer" onClick={() => { isPetition ? null : setComments(!comments) }}>
					<img className="w-8 h-8 sm:w-6 sm:h-6 sm:my-auto" src="/images/home/icons/akar-icons_chat-bubble.svg" alt="" />
					<div className="text-sm my-auto ml-2">{allComment.length} {isPetition ? "Reasons" : "Comments"} </div>
				</div>

				<CampaignShareMenuList
					camp={post}
					onTimelineShare={() => setShares((count) => (count === null ? null : count + 1))}
					onExternalShare={setShares}
				>
					<div className="flex  cursor-pointer">
						<img className="w-8 h-8 sm:w-6 sm:h-6 sm:my-auto" src="/images/home/icons/clarity_share-line.svg" alt="" />
						<div className="text-sm my-auto ml-2">{shares === null ? "Share" : `${shares} Shares`}</div>
					</div>
				</CampaignShareMenuList>

				<Dropdown placement="leftStart" title={<img className="h-6 w-6" src="/images/edit.svg" alt="" />} noCaret>
					{(() => {
						switch (post.__typename) {
							case "Advert":
								return (
									<div>
										<Link href={`/report?page=${post?._id}`}>
											<Dropdown.Item>Report</Dropdown.Item>
										</Link>
										{isOwner(post.author?._id) ? <Dropdown.Item onClick={handelAdClick}>Edit</Dropdown.Item> : null}
										{isOwner(post.author?._id) ? (
											<Dropdown.Item>
												<span onClick={() => promote(post._id)}>Promote</span>
											</Dropdown.Item>
										) : null}
									</div>
								)
							case "Event":
								return (
									<div>
										<Link href={`/report?page=${post?._id}`}>
											<Dropdown.Item>Report</Dropdown.Item>
										</Link>
										{isOwner(post.author?._id) ? (
											<Dropdown.Item>
												<span onClick={() => promote(post._id)}>Promote</span>{" "}
											</Dropdown.Item>
										) : null}
										{isOwner(post.author?._id) ? <Dropdown.Item onClick={handelEventClick}>Edit</Dropdown.Item> : null}
										{/* {isOwner(post.author?._id) ? (
											<Dropdown.Item>
												<span onClick={() => promote(post._id)}>Promote</span>
											</Dropdown.Item>
										) : null} */}
									</div>
								)
							case "Petition":
								return (
									<div>
										<Dropdown.Item
											onClick={() => {
												handelVictory(), setVictories(null)
											}}
										>
											Celebrate Victory
										</Dropdown.Item>
										{isOwner(post.author?._id) ?
											<Dropdown.Item
												onClick={() => {
													handelUpdates(), setUpdate(null)
												}}
											>
												Update
											</Dropdown.Item>
											: null}
										<Link href={`/report?page=${post?.slug}`}>
											<Dropdown.Item>Report</Dropdown.Item>
										</Link>
										{isOwner(post.author?._id) ? (
											<Dropdown.Item onClick={() => deleteItem(DELETE_PETITION, "deletePetition", { id: post._id }, "Petition")}>
												<span className="text-red-500">Delete</span>
											</Dropdown.Item>
										) : null}
										<Dropdown.Item>
											<span onClick={() => promote(post._id)}>Promote</span>
										</Dropdown.Item>
										{isOwner(post.author?._id) ? <Dropdown.Item onClick={handelPetition}>Edit</Dropdown.Item> : null}
									</div>
								)
							case "Victory":
								return (
									<div>
										{isOwner(post.author?._id) ? (
											<Dropdown.Item
												onClick={() => {
													handelVictory(), setVictories(post)
												}}
											>
												Edit
											</Dropdown.Item>
										) : null}{" "}
										{isOwner(post.author?._id) ? (
											<Dropdown.Item onClick={() => deleteItem(DELETE_VICTORIES, "removeVictory", { id: post._id }, "Victory")}>
												<span className="text-red-500">Delete</span>
											</Dropdown.Item>
										) : null}
									</div>
								)
							case "Post":
								return (
									<div>
										<Link href={`/report?page=${post?._id}`}>
											<Dropdown.Item>Report</Dropdown.Item>
										</Link>
										{isOwner(post.author?._id) ? (
											<Dropdown.Item>
												<span onClick={() => promote(post._id)}>Promote</span>
											</Dropdown.Item>
										) : null}{" "}
										{isOwner(post.author?._id) ? <Dropdown.Item onClick={handelClick}>Edit</Dropdown.Item> : null}
										{isOwner(post.author?._id) ? (
											<Dropdown.Item onClick={() => deleteItem(DELETE_POST, "deletePost", { authorId: post.author?._id, postId: post._id }, "Post")}>
												<span className="text-red-500">Delete</span>
											</Dropdown.Item>
										) : null}
									</div>
								)
							case "Update":
								return (
									<div>
										{isOwner(post.author?._id) ? (
											<Dropdown.Item
												onClick={() => {
													handelUpdates(), setUpdate(post)
												}}
											>
												Edit
											</Dropdown.Item>
										) : null}
										<Link href={`/report?page=${post?._id}`}>
											<Dropdown.Item>Report</Dropdown.Item>
										</Link>
									</div>
								)
							default:
								null
						}
					})()}
				</Dropdown>
			</div>
			{comments === true ? (
				<div>
					<div className="border-t border-gray-200 p-2">
						{editing ? <EditingNote label="Editing your comment" onCancel={cancelEdit} /> : null}
						<div className="flex relative">
							<img src={actor?.image || DEFAULT_IMAGE} className="w-10 h-10 mr-3 rounded-full my-auto" alt="" />
							<input
								ref={commentInput}
								type="text"
								value={content}
								onChange={(e) => setContent(e.target.value)}
								className={`${ai.enabled ? "py-2 pl-2 pr-[7.5rem]" : "p-2 pr-10"} w-full border border-black text-sm`}
								placeholder={isPetition ? "What is your reason for endorsing this Petition?" : "Write a comment"}
							/>
							<CompactAssist
								className="absolute right-[38px] top-1/2 -translate-y-1/2"
								mode="comment"
								label={isPetition ? "reason" : "comment"}
								value={content}
								onChange={setContent}
								context={{ post: postText, postType }}
								profile={{ country: author?.country, city: author?.city }}
							/>
							<SendButton loading={loading} label={editing ? "Save comment" : "Send comment"} onClick={submitComment} />
						</div>
					</div>
					{allComment.slice(0, qty).map((comment, index) => (
						<div key={comment._id || index} className="flex p-2">
							<img src={comment.authorImage || DEFAULT_IMAGE} className="w-10 h-10 mr-3 rounded-full " alt="" />
							<div className="w-full min-w-0">
								<EntryBubble entry={comment} />
								<RepliesComp
									comment={comment}
									postText={postText}
									startEdit={() => {
										setEditing(comment)
										setContent(comment.content || "")
										commentInput.current?.focus()
									}}
									deleteComment={() => deleteComment(comment._id)}
								/>
							</div>
						</div>
					))}
					{allComment.length > qty ? (
						<div onClick={() => setQty(qty + 4)} className="cursor-pointer text-base text-warning text-center">
							show more
						</div>
					) : null}
				</div>
			) : null}
			<CreatePost open={openPost} handelClick={handelClick} post={post} handelPetition={handelClick} orgs={orgs} />
			<StartPetition open={openPetition} handelClick={handelPetition} orgs={orgs} data={post} />
			{/* <FindExpartModal author={author} open={openFindExpart} handelClose={() => setOpenFindExpart(false)} /> */}
			<CreateEvent open={openEvent} handelClick={handelEventClick} event={post} orgs={orgs} />
			<CreateAdvert open={openAd} handelClick={handelAdClick} advert={post} />
			<AddUpdates open={openUpdates} handelClick={handelUpdates} petition={post} update={update} />
			<CreateVictories open={openVictory} handelClick={handelVictory} victory={victories} />
		</div>
	)
}

const EditingNote = ({ label, onCancel }: { label: string; onCancel: () => void }) => (
	<div className="mb-2 flex justify-between text-xs text-gray-600">
		<span>{label}</span>
		<span role="button" onClick={onCancel} className="cursor-pointer text-warning">
			Cancel
		</span>
	</div>
)

const SendButton = ({ loading, label, onClick }: { loading: boolean; label: string; onClick: () => void }) => (
	<div className="absolute right-2 top-1/2 -translate-y-1/2">
		{loading ? <Loader /> : <img src="/images/send.png" role="button" aria-label={label} onClick={onClick} className="w-6 h-6 cursor-pointer" alt="" />}
	</div>
)

const EntryBubble = ({ entry }: { entry: any }) => (
	<div className=" bg-gray-100 p-2 flex justify-between">
		<div className="min-w-0">
			<div className="font-bold text-sm mt-1">{entry.authorName}</div>
			<div className="text-xs mt-1 break-words">{entry.content}</div>
		</div>
		<div className="text-sm flex-none pl-2">{entry.createdAt ? <ReactTimeAgo date={new Date(entry.createdAt)} /> : null}</div>
	</div>
)

function RepliesComp({ comment, deleteComment, startEdit, postText = "" }: { comment: any; deleteComment: () => void; startEdit: () => void; postText?: string }) {
	const ai = useAssistantStatus()
	const author = useRecoilValue(UserAtom)
	const [text, setText] = useState("")
	const [loading, setLoading] = useState(false)
	const { actor } = useActingProfile()
	const [open, setOpen] = useState(false)
	const [likeIds, setLikeIds] = useState<string[]>(toLikeIds(comment.likes))
	const [replies, setReplies] = useState<any[]>(comment.replies || [])
	const [editing, setEditing] = useState<any>(null)
	const busy = useRef(false)
	const replyInput = useRef<HTMLInputElement>(null)

	/** One small action at a time, so a double tap can't like and unlike. */
	const once = async (fallback: string, action: () => Promise<void>) => {
		if (!actor) return askToLogin()
		if (busy.current) return
		busy.current = true
		try {
			await action()
		} catch (error) {
			showError(error, fallback)
		} finally {
			busy.current = false
		}
	}

	const cancelEdit = () => {
		setEditing(null)
		setText("")
	}

	const submitReply = async () => {
		const value = text.trim()
		if (!value || loading) return
		if (!actor) return askToLogin()
		const fallback = editing ? "We couldn't save your change. Please try again." : "We couldn't post your reply. Please try again."
		setLoading(true)
		try {
			if (editing) {
				await runInteraction(EDIT_REPLY, "editReply", { authorId: actor.id, commentId: comment._id, replyId: editing._id, content: value }, actor, fallback)
				setReplies((list) => list.map((entry) => (entry._id === editing._id ? { ...entry, content: value } : entry)))
				setEditing(null)
			} else {
				const saved = await runInteraction<{ _id?: string }>(REPLY_COMMENT, "replyComment", { authorId: actor.id, commentId: comment._id, content: value }, actor, fallback)
				setReplies((list) => [...list, localEntry(actor, value, saved._id)])
			}
			setText("")
		} catch (error) {
			showError(error, fallback)
		} finally {
			setLoading(false)
		}
	}

	const likeComment = () => {
		const fallback = "We couldn't save your like. Please try again."
		return once(fallback, async () => {
			const result = await runInteraction<string>(LIKE_COMMENT, "likeandUnlikeComment", { authorId: actor.id, commentId: comment._id }, actor, fallback)
			setLikeIds((ids) => withLike(ids, actor.id, result !== "Unliked"))
		})
	}

	const likeReply = (reply: any) => {
		const fallback = "We couldn't save your like. Please try again."
		return once(fallback, async () => {
			const result = await runInteraction<string>(LIKE_REPLY, "likeandUnlikeReply", { authorId: actor.id, commentId: comment._id, replyId: reply._id }, actor, fallback)
			setReplies((list) =>
				list.map((entry) => (entry._id === reply._id ? { ...entry, likes: withLike(toLikeIds(entry.likes), actor.id, result !== "Unliked") } : entry))
			)
		})
	}

	const removeReply = (reply: any) => {
		const fallback = "We couldn't delete your reply. Please try again."
		return once(fallback, async () => {
			await runInteraction(REMOVE_REPLY, "removeReply", { authorId: actor.id, commentId: comment._id, replyId: reply._id }, actor, fallback)
			setReplies((list) => list.filter((entry) => entry._id !== reply._id))
			if (editing?._id === reply._id) cancelEdit()
		})
	}

	const likedClass = (ids: string[]) => (actor && ids.includes(actor.id) ? " text-warning" : "")

	// Every action below needs the comment's id. Old re-shared items can come without one.
	if (!comment._id) return null

	return (
		<div>
			<div className="flex my-1 text-sm">
				<div className="cursor-pointer" onClick={() => setOpen(!open)}><span className="mr-1">{replies.length}</span> Reply</div>
				<div onClick={likeComment} className={`mx-4 cursor-pointer${likedClass(likeIds)}`}><span className="mx-1">{likeIds.length}</span> Likes</div>
				{wroteThis(comment, actor) ? (
					<>
						<div onClick={startEdit} className="cursor-pointer mr-4">Edit</div>
						<div onClick={deleteComment} className="cursor-pointer text-red-500">Delete</div>
					</>
				) : null}
			</div>

			{open ? (
				<div>
					<div className="border-t border-gray-200 p-2">
						{editing ? <EditingNote label="Editing your reply" onCancel={cancelEdit} /> : null}
						<div className="flex relative">
							<img src={actor?.image || DEFAULT_IMAGE} className="w-10 h-10 mr-3 rounded-full my-auto" alt="" />
							<input
								ref={replyInput}
								type="text"
								value={text}
								onChange={(e) => setText(e.target.value)}
								className={`${ai.enabled ? "py-2 pl-2 pr-[7.5rem]" : "p-2 pr-10"} w-full border border-black text-sm`}
								placeholder="Reply comment"
							/>
							<CompactAssist
								className="absolute right-[38px] top-1/2 -translate-y-1/2"
								mode="comment"
								label="reply"
								value={text}
								onChange={setText}
								context={{ post: postText, replyTo: plainText(comment?.content) }}
								profile={{ country: author?.country, city: author?.city }}
							/>
							<SendButton loading={loading} label={editing ? "Save reply" : "Send reply"} onClick={submitReply} />
						</div>
					</div>
					{replies.map((reply, index) => {
						const replyLikes = toLikeIds(reply.likes)
						return (
							<div key={reply._id || index} className="flex">
								<img src={reply.authorImage || DEFAULT_IMAGE} className="w-10 h-10 mr-3 mt-2 rounded-full" alt="" />
								<div className="w-full min-w-0">
									<EntryBubble entry={reply} />
									{/* Replies saved before they had ids can't be liked, edited or deleted. */}
									{reply._id ? (
										<div className="flex my-1 text-sm">
											<div onClick={() => likeReply(reply)} className={`cursor-pointer${likedClass(replyLikes)}`}><span className="mx-1">{replyLikes.length}</span> Likes</div>
											{wroteThis(reply, actor) ? (
												<>
													<div
														onClick={() => {
															setText(reply.content || "")
															setEditing(reply)
															replyInput.current?.focus()
														}}
														className="cursor-pointer mx-4"
													>
														Edit
													</div>
													<div onClick={() => removeReply(reply)} className="cursor-pointer text-red-500">Delete</div>
												</>
											) : null}
										</div>
									) : null}
								</div>
							</div>
						)
					})}
				</div>
			) : null}
		</div>
	)
}
