import React, { useState, useEffect, useRef } from "react"
import FrontLayout from "layout/FrontLayout"
import { SERVER_URL } from "utils/constants"
import { io } from "socket.io-client"
import ReactTimeAgo from "react-time-ago"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import router, { useRouter } from "next/router"
import { Dropdown } from "rsuite"
import Link from "next/link"
import { Popover, Whisper } from "rsuite"
import { GET_ORGANIZATIONS, GET_ORGANIZATION } from "apollo/queries/orgQuery"
import { Loader } from "rsuite"
import { apollo } from "apollo"
import { useQuery } from "@apollo/client"
// import { print } from "graphql"
import axios from "axios"
import { socket } from "pages/_app"
import CreateVictories from "components/modals/CreateVictories"
import Online from "components/Online"
import { IUser } from "types/Applicant.types"
import CompactAssist, { lastLines } from "components/petition-assistant/CompactAssist"
import { useAssistantStatus } from "components/petition-assistant/useAssistantStatus"
import useActiveAccount from "hooks/useActiveAccount"
import { announceMessagesChanged, emitWithAck, idOf } from "utils/socketAck"
import CategoryPicker, { CategorySelection, CategoryTags, useCategories } from "components/CategoryPicker"
import { conversationTags, messageTags, ppCategories, categoryFor } from "utils/ppCategories"

/** Conversations started by Find NGO/Lawyer carry `metadata.source: "find_experts"` on their messages. */
const isFindExpertsDm = (dm: any) => (dm?.messages || []).some((m: any) => m?.metadata?.source === "find_experts")

const messages = () => {
	const user = useRecoilValue(UserAtom)
	const [message, setMessage] = useState<any>("")
	const [messages, setMessages] = useState<any>(null)
	const [active, setActive] = useState<any>(user)
	const [show, setShow] = useState(null)
	const { query } = useRouter()
	const [rating, setRating] = useState<any>(0)
	const [star, setStar] = useState<any>(false)
	const [orgs, setOrgs] = useState<any>(null)
	const [orgId, setOrgId] = useState("")
	const uploadRef = useRef<HTMLInputElement>(null)
	const [filesPreview, setFilePreview] = useState<any>([])
	const [loading, setLoading] = useState(false)
	const bottomRef = useRef(null);
	const [victory, setVictory] = useState<any>(false)
	const makeTestimony = () => setVictory(!victory)
	const [sigUser, setUser] = useState<IUser>()
	const [typing, setTypingData] = useState("")
	// Category tags: filter the inbox by category, and tag what you send (category + many subcategories).
	useCategories()
	const [catFilter, setCatFilter] = useState("")
	const [composerTags, setComposerTags] = useState<CategorySelection>({ category: "", subcategories: [] })
	const [tagPickerOpen, setTagPickerOpen] = useState(false)
	/** Sent with a message when the sender picked a category (stored as metadata.ppTags). */
	const tagPayload = composerTags.category ? { ppTags: { category: composerTags.category, subCategories: composerTags.subcategories } } : {}
	const ai = useAssistantStatus()
	// The account the member switched to elsewhere on the site (personal or one of their organisations).
	const { account, isOrg: accountIsOrg, orgId: accountOrgId } = useActiveAccount()

	// Who this inbox belongs to right now: the member, or the organisation picked above.
	const activeId = idOf(active)
	const activeIsOrg = !!activeId && activeId !== idOf(user)
	/** Sent with every inbox action so the server acts for the organisation, not the member. */
	const acting = activeIsOrg ? { orgId: activeId } : {}
	/** The other side of a conversation (whatever order the server stored the people in). */
	const otherUser = (dm: any) => {
		const list = dm?.users || []
		return list.find((u: any) => u && String(u._id || u.id) !== activeId) || list[1] || list[0] || {}
	}
	const otherId = (dm: any): string => {
		const ids = (dm?.participants || []).map((p: any) => String(p))
		return ids.find((p: string) => p && p !== activeId) || String(otherUser(dm)?._id || "")
	}
	const isMine = (msg: any) => String(msg?.from || "") === activeId
	const lastOf = (dm: any) => dm?.messages?.[dm.messages.length - 1]
	const isUnread = (dm: any) => dm?.unread === true || (lastOf(dm)?.received === false && String(lastOf(dm)?.to || "") === activeId)

	const handleImage = (e: React.ChangeEvent<HTMLInputElement>) => {
		if (filesPreview.length < 1) {
			const files = e.target.files
			const reader = new FileReader()

			if (files && files.length > 0) {
				reader.readAsDataURL(files[0])
				reader.onloadend = () => {
					if (reader.result) {
						setFilePreview([...filesPreview, reader.result as string])
					}
				}
			}
		}
	}
	// const socket = io(SERVER_URL, {
	// 	query: {
	// 		user_id: user?.id,
	// 	},
	// })

	useQuery(GET_ORGANIZATIONS, {
		variables: { ID: user?.id },
		skip: !(user?.id),
		client: apollo,
		onCompleted: (data) => {
			// console.log(data.getUserOrganizations)
			setOrgs(data.getUserOrganizations)
		},
		onError: (err) => {
			// console.log(err)
		},
	})

	const { refetch } = useQuery(GET_ORGANIZATION, {
		variables: { ID: orgId },
		skip: !(orgId),
		client: apollo,
		onCompleted: (data) => {
			setOrgs([...orgs, data.getOrganzation])
		},
		onError: (err) => {
			console.log(err.message)
		},
	})

	const deleteChat = (id) => {
		if (socket.connected) {
			socket.emit('delete_dm', {
				dmId: id,
				userId: active.id || active._id,
				...acting,
			}, response => {
				console.log('delete_dm:', response)
				getDm()
			}
			);
		}
	}
	const getSingle = () => {
		// Load the organisations this user runs (skips the call until the user is known).
		const uid = user?.id || user?.userId
		if (!uid) return
		axios.get(`/user/single/${uid}`).then(function (response) {
			const ids = response.data?.user?.orgOperating || []
			ids.forEach((operating: any) => {
				apollo.query({ query: GET_ORGANIZATION, variables: { ID: operating } }).then(({ data }) => {
					const org = data?.getOrganzation
					if (!org) return
					setOrgs((prev: any) => [...(prev || []).filter((o: any) => (o?._id || o?.id) !== (org._id || org.id)), org])
				}).catch(() => {})
			})
		}).catch(() => {})
	}

	/** No answer from the server (refused, or the connection dropped): stop the spinner and keep the text. */
	const sendTimedOut = () => {
		setLoading(false)
		console.warn("send_dm: no answer from the server")
	}
	const afterSend = (response: any) => {
		setLoading(false)
		// A refusal comes back as text (e.g. "User Blocked"): keep the conversation as it is.
		if (!response || typeof response === "string") return false
		setShow(response)
		announceMessagesChanged()
		if (query.page !== undefined) {
			router.push("/messages")
		}
		return true
	}
	const sendFile = (id) => {
		if (filesPreview.length > 0) {
			if (!id) return
			setLoading(true)
			const payload = {
				to: id,
				from: activeId,
				type: "file",
				file: filesPreview[0],
				dmType: activeIsOrg ? "consumer-to-org" : "consumer-to-consumer",
				...tagPayload,
				...acting,
			}
			emitWithAck(socket, "send_dm", payload, {
				onAck: (response) => {
					if (afterSend(response)) setFilePreview([])
				},
				onTimeout: sendTimedOut,
			})
		}
	}
	const sendDm = (id) => {
		if (message !== "") {
			if (!id) return
			setLoading(true)
			const payload = {
				to: id,
				from: activeId,
				type: "text",
				text: message,
				dmType: activeIsOrg ? "consumer-to-org" : "consumer-to-consumer",
				...tagPayload,
				...acting,
			}
			emitWithAck(socket, "send_dm", payload, {
				onAck: (response) => {
					if (afterSend(response)) setMessage("")
				},
				onTimeout: sendTimedOut,
			})
		}
	}
	useEffect(() => {
		// Open the inbox of the account the member is using (an organisation they switched to), else their own.
		setActive(accountIsOrg && account ? account : user)
		getSingle()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [user, socket, accountOrgId])

	const getDm = () => {
		if (!activeId) return
		// socket.io queues the request until the connection is up.
		// An organisation's inbox is asked for by `orgId`; the member's own by their id (as before).
		socket.emit("get_dms", activeIsOrg ? { orgId: activeId } : activeId, (response) => {
			if (Array.isArray(response)) setMessages(response.reverse())
		})
	}

	useEffect(() => {
		if (query.page) {
			try {
				axios
					.get(`/user/single/${query.page}`)
					.then(function (response) {
						// console.log(response.data.user)
						setUser(response.data.user)
					})
			} catch (error) {
				console.log(error)
			}
		}
	}, [])

	useEffect(() => {
		getDm()
	}, [show, active])

	// Switching between the member and an organisation closes the open conversation:
	// a reply must never go out from the other account.
	useEffect(() => {
		setShow(null)
	}, [activeId])

	// Live inbox: the server sends the whole conversation as `dm` when a message arrives for this
	// member or an organisation they act for (normal messages and Find NGO/Lawyer requests alike).
	const showRef = useRef<any>(null)
	useEffect(() => {
		showRef.current = show
	}, [show])
	useEffect(() => {
		if (!activeId) return
		const onDm = (dm: any) => {
			if (!dm) return
			const ids = (dm.participants || []).map((p: any) => String(p))
			if (!ids.includes(activeId)) return // for another of the member's accounts
			const cur = showRef.current
			if (cur && dm.id && String(cur.id) === String(dm.id)) {
				// The open conversation: show the new message (this also re-reads the list) and mark it read.
				setShow(dm)
				const last = dm.messages?.[dm.messages.length - 1]
				if (last && last.received === false && String(last.to || "") === activeId) markRead(dm.id, last._id)
			} else {
				getDm()
			}
		}
		socket.on("dm", onDm)
		return () => {
			socket.off("dm", onDm)
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [activeId, activeIsOrg])

	useEffect(() => {
		bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
	}, [show])

	// Opening another conversation: reply with the same topic it already has.
	useEffect(() => {
		const t = conversationTags(show)
		setComposerTags(t ? { category: t.category, subcategories: t.subcategories } : { category: "", subcategories: [] })
		setTagPickerOpen(false)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [show?.id])

	/** Inbox filter: a conversation matches when its latest tags have that category. */
	const matchesFilter = (dm: any) => {
		if (!catFilter) return true
		const t = conversationTags(dm)
		if (catFilter === "__untagged") return !t
		return !!t && t.category === catFilter
	}


	const blockUser = (id) => {
		if (socket.connected) {
			socket.emit(
				"block_message",
				{
					messageId: id,
					userId: active.id || active._id,
					...acting,
				},
				(response) => {
					console.log("block_message:", response)
					setShow(null)
					getDm()
				}
			)
		}
	}

	const unblockUser = (id) => {
		if (socket.connected) {
			socket.emit(
				"unblock_message",
				{
					messageId: id,
					userId: active.id || active._id,
					...acting,
				},
				(response) => {
					console.log("unblock_message:", response)
					setShow(null)
					getDm()
				}
			)
		}
	}

	const readMessage = (id, msg) => {
		if (socket.connected) {
			socket.emit('read_message', {
				messageId: msg,
				dmId: id,
				userId: active.id || active._id,
				...acting,
			}, (response) => {
				console.log('read_message:', response),
					getDm()
				announceMessagesChanged()
			}
			);
		}
	}

	const deleteDm = (id, msg) => {
		if (socket.connected) {
			socket.emit('delete_message', {
				messageId: msg,
				dmId: id,
				userId: active.id || active._id,
				...acting,
			}, response => {
				console.log('delete_message:', response),
					// getDm()
					location.reload();
			});
		}
	}

	const resolve = (id) => {
		if (star === false) {
			setStar(true)
			return
		}
		socket.emit(
			"send_reviews",
			{
				authorId: active.id,
				messageId: id, // message id,
				rating: rating,
			},
			(response) => {
				console.log("send_reviews:", response)
			}
		)
		setStar(false)
	}

	const markUnRead = (id) => {
		if (socket.connected) {
			socket.emit('mark_as_unread', {
				dmId: id,
				userId: active.id || active._id,
				...acting,
			}, (response) => {
				// console.log('mark_as_unread:', response)
				getDm()
				announceMessagesChanged()
			})
		}
	}
	const markRead = (id, msg) => {
		if (socket.connected) {
			socket.emit('mark_as_read', {
				dmId: id,
				userId: active.id || active._id,
				...acting,
			}, (response) => {
				// console.log('mark_as_read:', response)
				readMessage(id, msg)
			})
		}
	}
	// item.users[0]._id === active.id ? item.users[1].name : item.users[0].name
	const search = (value) => {
		if (value === "") return getDm()
		const matchingStrings = []
		for (const string of messages) {
			if (String(otherUser(string)?.name || "").toLowerCase().includes(value)) {
				matchingStrings.push(string);
			}
		}
		setMessages(matchingStrings)
	}

	const sendTyping = (id) => {
		if (socket.connected) {
			socket.emit('typing', {
				to: id,
				dmId: show?.id,
				userName: active.name
			}, response =>
				console.log('typing:', response),
			);
		}
	}

	// One "typing" listener for the page (it used to add another one on every render).
	useEffect(() => {
		let clear: ReturnType<typeof setTimeout> | undefined
		const onTyping = (data) => {
			setTypingData(data)
			if (clear) clearTimeout(clear)
			clear = setTimeout(() => setTypingData(''), 4000)
		}
		socket.on('typing', onTyping)
		return () => {
			socket.off('typing', onTyping)
			if (clear) clearTimeout(clear)
		}
	}, [])

	const speaker = (
		<Popover>
			<div onClick={() => setActive(user)} className="flex m-1 cursor-pointer">
				<img src={user?.image} className="w-10 h-10 rounded-full mr-4" alt="" />
				<div className="text-sm my-auto">{user?.name}</div>
			</div>
			{orgs !== null
				? orgs.map((org: any, index: number) => (
					<div
						onClick={() => {
							setActive(org)
						}}
						key={index}
						className="flex m-1 cursor-pointer"
					>
						<img src={org?.image} className="w-8 h-8 rounded-full mr-4" alt="" />
						<div className="text-sm my-auto">{org?.name}</div>
					</div>
				))
				: null}
		</Popover>
	)

	return (
		<FrontLayout showFooter={false} msg={false}>
			<div className="lg:flex lg:px-32 sm:p-6">
				<div className="lg:w-[40%] overflow-y-auto h-full">
					<div className="text-lg p-3">Messages</div>
					{orgs && (
						<div className="my-2 bg-warning p-2 rounded-md">
							<Whisper placement="bottom" trigger="click" speaker={speaker}>
								<div className="flex justify-between ">
									<div className="flex cursor-pointer">
										<img src={active?.image} className="w-10 h-10 rounded-full mr-4" alt="" />
										<div className="text-sm my-auto">{active?.name}</div>
									</div>
									<div className="my-auto">
										<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="#ffffff" className="bi bi-caret-down-fill" viewBox="0 0 16 16">
											<path d="M7.247 11.14 2.451 5.658C1.885 5.013 2.345 4 3.204 4h9.592a1 1 0 0 1 .753 1.659l-4.796 5.48a1 1 0 0 1-1.506 0z" />
										</svg>
									</div>
								</div>
							</Whisper>
						</div>
					)}
					<input type="text" className="p-2 rounded-md w-full" onChange={(e) => search(e.target.value)} placeholder="Search Messages" />
					<div className="mt-2 mb-1 flex items-center" style={{ gap: 8 }}>
						<label htmlFor="inbox-cat-filter" className="mb-0 text-[13px] font-semibold text-[#00401C] whitespace-nowrap">Category</label>
						<select
							id="inbox-cat-filter"
							value={catFilter}
							onChange={(e) => setCatFilter(e.target.value)}
							className="min-h-[40px] flex-1 rounded-lg border-[1px] border-gray-300 bg-white px-2 text-[14px] text-[#00401C]"
						>
							<option value="">All messages</option>
							{ppCategories().map((c) => (
								<option key={c.value} value={c.value}>
									{c.label}
								</option>
							))}
							<option value="__untagged">No category</option>
						</select>
					</div>
					{messages &&
						// Person-to-person chats stay hidden here as before, except Find NGO/Lawyer requests.
						messages.map((item, index) => (item.type !== "consumer-to-consumer" || isFindExpertsDm(item) || !!conversationTags(item)) && matchesFilter(item) && (
							<div key={item.id || index} className={isUnread(item) ? "flex p-3 bg-gray-100 cursor-pointer" : "flex p-3 hover:bg-gray-100 w-full cursor-pointer"}>

								<div onClick={() => { setShow(item); readMessage(item.id, lastOf(item)?._id); markRead(item.id, lastOf(item)?._id) }}
									className={"w-full flex"}
								>
									<img src={otherUser(item).image} className="w-10 h-10 rounded-full my-auto" alt="" />

									<div className="w-6 my-auto mx-auto">
										{isUnread(item) ? <div className="bg-warning mx-auto w-2 h-2 my-auto rounded-full"></div> : null}
									</div>

									<div className="w-[80%] ml-4">
										<div className="flex">
											<Online id={otherUser(item)._id} />
											<div className="text-base font-bold">{otherUser(item).name}</div>
										</div>
										{conversationTags(item) && (
											<div className="my-[2px]">
												<CategoryTags category={conversationTags(item)?.category} subcategories={conversationTags(item)?.subcategories} size="xs" max={2} />
											</div>
										)}
										<div>
											<div className="text-sm"> <strong>{lastOf(item)?.type === "sponsored" ? "Expert Needed" : lastOf(item)?.type === "advert" ? "Promoted" : null} </strong> {lastOf(item)?.text?.substring(0, 50)} {lastOf(item)?.file ? "file" : ""}</div>
											<ReactTimeAgo date={new Date(item.updatedAt)} />
										</div>
									</div>
								</div>
								<Dropdown placement="leftStart" title={<img className="h-6 w-6" src="/images/edit.svg" alt="" />} noCaret>
									<Dropdown.Item>
										<span onClick={() => deleteChat(item.id)}>Delete</span>
									</Dropdown.Item>
									<Dropdown.Item>
										<span onClick={() => markUnRead(item.id)}>Mark Unread</span>
									</Dropdown.Item>
									<Dropdown.Item>
										<span onClick={() => markRead(item.id, item.messages[item.messages.length - 1]._id)}>Mark Read</span>
									</Dropdown.Item>
								</Dropdown>
							</div>
						))}
				</div>
				<div className={`lg:w-[45%] shadow-md lg:fixed lg:right-32 h-full sm:overflow-auto sm:mt-4  ${show !== null || query.page !== undefined ? 'sm:absolute sm:top-20 bg-white z-10 sm:left-0 sm:h-screen sm:w-screen' : 'sm:hidden'}`}>
					<div className="lg:hidden cursor-pointer p-4" onClick={() => setShow(null)}>
						<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" className="bi bi-arrow-left-circle-fill" viewBox="0 0 16 16">
							<path d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm3.5 7.5a.5.5 0 0 1 0 1H5.707l2.147 2.146a.5.5 0 0 1-.708.708l-3-3a.5.5 0 0 1 0-.708l3-3a.5.5 0 1 1 .708.708L5.707 7.5H11.5z" />
						</svg>
					</div>
					{show === null && query.page !== undefined ? (
						<div className="text-center text-sm">
							{sigUser && <div className="text-center">
								<div className="flex justify-center mb-3">
									<img src={sigUser.image} className="w-12 h-12 rounded-full" alt="" />
									<div className="ml-4 my-auto">
										<div className="text-sm">{sigUser.name}</div>
									</div>
								</div>
								<p className="text-xs">{sigUser.description}</p>
							</div>}

							<p className="text-sm text-center text-warning py-1">{typing}</p>
						</div>
					) : (
						show &&
						<div className="lg:h-[60%] overflow-y-auto">
							<div className="p-2 sm:hidden text-center text-xs text-gray-400 border-b border-gray-200">
								<ReactTimeAgo date={new Date(show?.createdAt)} />
							</div>
							<div className="p-3">
								<div className="flex mb-3">
									<img src={otherUser(show).image} className="w-12 h-12 rounded-full" alt="" />
									<div className="ml-4 my-auto">
										<div className="text-sm">{otherUser(show).name}</div>
										{conversationTags(show) && (
											<div className="mt-1">
												<CategoryTags category={conversationTags(show)?.category} subcategories={conversationTags(show)?.subcategories} max={6} />
											</div>
										)}
										<p className="text-sm text-center text-warning py-1">{typing}</p>
										<div className="text-xs">
											<ReactTimeAgo date={new Date(show.updatedAt)} />
										</div>
									</div>
								</div>
								{show.messages.map((item, index) =>
									isMine(item) ? (
										<div key={index} className="flex">
											<div className="text-xs my-2 p-1 bg-gray-200 w-[80%] ml-auto rounded-md flex justify-between">
												<span>
													{messageTags(item) && (
														<span className="mb-1 block">
															<CategoryTags category={messageTags(item)?.category} subcategories={messageTags(item)?.subcategories} size="xs" max={4} />
														</span>
													)}
													{item.text}
												</span>
												<img src={item?.file} alt="" />
												{
													item.delivered === true && item.received === false ? <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="#18C73E" className="bi bi-check2" viewBox="0 0 16 16">
														<path d="M13.854 3.646a.5.5 0 0 1 0 .708l-7 7a.5.5 0 0 1-.708 0l-3.5-3.5a.5.5 0 1 1 .708-.708L6.5 10.293l6.646-6.647a.5.5 0 0 1 .708 0z" />
													</svg> : item.delivered === true && item.received === true ?
														<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="#18C73E" className="bi bi-check2-all" viewBox="0 0 16 16">
															<path d="M12.354 4.354a.5.5 0 0 0-.708-.708L5 10.293 1.854 7.146a.5.5 0 1 0-.708.708l3.5 3.5a.5.5 0 0 0 .708 0l7-7zm-4.208 7-.896-.897.707-.707.543.543 6.646-6.647a.5.5 0 0 1 .708.708l-7 7a.5.5 0 0 1-.708 0z" />
															<path d="m5.354 7.146.896.897-.707.707-.897-.896a.5.5 0 1 1 .708-.708z" />
														</svg> : null
												}
											</div>
											<Dropdown placement="leftStart" title={<img className="h-6 w-6" src="/images/edit.svg" alt="" />} noCaret>
												<Dropdown.Item>
													<span onClick={() => deleteDm(show.id, item._id)}>Delete</span>
												</Dropdown.Item>
											</Dropdown>
										</div>
									) : (
										<div key={index} className="text-xs w-[80%] my-2">
											{messageTags(item) && (
												<span className="mb-1 block">
													<CategoryTags category={messageTags(item)?.category} subcategories={messageTags(item)?.subcategories} size="xs" max={4} />
												</span>
											)}
											{item.text}
											<img src={item?.file} alt="" />
										</div>
									)
								)}
								<div ref={bottomRef} />
							</div>
						</div>
					)}
					{
						show?.messages[show.messages.length - 1]?.type === "advert" ? <div className="fixed bottom-5 text-center w-[45%] bg-white">
							<a href={show.messages[show.messages.length - 1].link}>
								<button className="p-2 bg-warning w-44 mx-auto text-white rounded-md">Sign Up</button>
							</a>
						</div> :
							show?.blocked !== true ? (show !== null || query.page !== undefined ? (
								<div className="fixed bottom-0 lg:w-[45%] sm:left-0 w-full bg-white ">
									{/* AI/voice status line (e.g. "Added to the box… Undo"): sits above the composer, never over the text. */}
									<div id="pp-inbox-assist-notice" aria-live="polite" />
									{/* Topic of this message: category + as many subcategories as you like (shown to the recipient). */}
									<div className="border-t border-gray-200 bg-white px-2 py-[6px]">
										<div className="flex items-center" style={{ gap: 8 }}>
											<span className="text-[12px] font-semibold text-[#00401C] whitespace-nowrap">Topic</span>
											<span className="min-w-0 flex-1 truncate">
												{composerTags.category ? (
													<CategoryTags category={composerTags.category} subcategories={composerTags.subcategories} size="xs" max={3} />
												) : (
													<span className="text-[12px] text-gray-500">None — add a category so it reaches the right person</span>
												)}
											</span>
											<button
												type="button"
												onClick={() => setTagPickerOpen((o) => !o)}
												aria-expanded={tagPickerOpen}
												className="min-h-[32px] rounded-full border-[1px] border-[#0B6E4F] px-[10px] text-[12px] font-semibold text-[#0B6E4F]"
											>
												{tagPickerOpen ? "Done" : composerTags.category ? "Change" : "Add"}
											</button>
										</div>
										{tagPickerOpen && (
											<div className="pt-2">
												<CategoryPicker
													id="dm-topic"
													value={composerTags}
													onChange={setComposerTags}
													categoryLabel="Category"
													categoryPlaceholder={categoryFor(composerTags.category)?.label || "Click to choose a category"}
													subcategoryPlaceholder="Click to tick one or more"
													compact
												/>
											</div>
										)}
									</div>
									<div className="flex relative">
										<textarea
											onChange={(e) => { setMessage(e.target.value), sendTyping(show ? otherId(show) : query.page) }}
											className={`w-full h-32 text-sm ${ai.enabled ? "py-2 pl-2 pr-11" : "p-2"} border bg-gray-200 border-white`}
											placeholder="Write a message"
											value={message}
										></textarea>
										{/* Voice + AI help: only the last few text messages go to the AI; nothing is sent until you tap Send.
										    Icons are stacked in the box's right padding so they never sit over the text. */}
										<CompactAssist
											className="absolute bottom-2 right-[3.25rem] flex-col"
											mode="message"
											placement="top"
											noticeSlotId="pp-inbox-assist-notice"
											value={message}
											onChange={setMessage}
											context={{ messages: lastLines(show?.messages, activeId) }}
											profile={{ country: user?.country, city: (user as any)?.city }}
										/>
										<Dropdown placement="topEnd" title={<img className="h-6 w-6 text-sm" src="/images/edit.svg" alt="" />} noCaret>
											{show?.type === "customer-org" && (
												<Dropdown.Item>
													<span onClick={() => resolve(active.id || active._id)}>Resolve</span>
												</Dropdown.Item>
											)}
											<Dropdown.Item>
												<span onClick={() => makeTestimony()}>Celebrate Victory</span>
											</Dropdown.Item>
											<Link href={`/report?page=${show?.participants[0] || query.page}`}>
												<Dropdown.Item>Report User/Ad</Dropdown.Item>
											</Link>
											<Dropdown.Item>
												<span onClick={() => blockUser(show?.id)}>Block User</span>
											</Dropdown.Item>
										</Dropdown>
										{star === true && (
											<div className="absolute z-10 top-0 left-0 w-full bg-white h-full text-center">
												<p className="text-xl">Rate the performance of this Organization</p>
												<div className="flex my-2 justify-center cursor-pointer">
													<div onClick={() => setRating(1)} className="mx-2">
														<svg
															xmlns="http://www.w3.org/2000/svg"
															width="20"
															height="20"
															fill={rating >= 1 ? "#18C73E" : "#D9D9D9"}
															className="bi bi-star-fill"
															viewBox="0 0 16 16"
														>
															<path d="M3.612 15.443c-.386.198-.824-.149-.746-.592l.83-4.73L.173 6.765c-.329-.314-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.636.282.95l-3.522 3.356.83 4.73c.078.443-.36.79-.746.592L8 13.187l-4.389 2.256z" />
														</svg>
													</div>
													<div onClick={() => setRating(2)} className="mx-2">
														<svg
															xmlns="http://www.w3.org/2000/svg"
															width="20"
															height="20"
															fill={rating >= 2 ? "#18C73E" : "#D9D9D9"}
															className="bi bi-star-fill"
															viewBox="0 0 16 16"
														>
															<path d="M3.612 15.443c-.386.198-.824-.149-.746-.592l.83-4.73L.173 6.765c-.329-.314-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.636.282.95l-3.522 3.356.83 4.73c.078.443-.36.79-.746.592L8 13.187l-4.389 2.256z" />
														</svg>
													</div>
													<div onClick={() => setRating(3)} className="mx-2">
														<svg
															xmlns="http://www.w3.org/2000/svg"
															width="20"
															height="20"
															fill={rating >= 3 ? "#18C73E" : "#D9D9D9"}
															className="bi bi-star-fill"
															viewBox="0 0 16 16"
														>
															<path d="M3.612 15.443c-.386.198-.824-.149-.746-.592l.83-4.73L.173 6.765c-.329-.314-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.636.282.95l-3.522 3.356.83 4.73c.078.443-.36.79-.746.592L8 13.187l-4.389 2.256z" />
														</svg>
													</div>
													<div onClick={() => setRating(4)} className="mx-2">
														<svg
															xmlns="http://www.w3.org/2000/svg"
															width="20"
															height="20"
															fill={rating >= 4 ? "#18C73E" : "#D9D9D9"}
															className="bi bi-star-fill"
															viewBox="0 0 16 16"
														>
															<path d="M3.612 15.443c-.386.198-.824-.149-.746-.592l.83-4.73L.173 6.765c-.329-.314-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.636.282.95l-3.522 3.356.83 4.73c.078.443-.36.79-.746.592L8 13.187l-4.389 2.256z" />
														</svg>
													</div>
													<div onClick={() => setRating(5)} className="mx-2">
														<svg
															xmlns="http://www.w3.org/2000/svg"
															width="20"
															height="20"
															fill={rating >= 5 ? "#18C73E" : "#D9D9D9"}
															className="bi bi-star-fill"
															viewBox="0 0 16 16"
														>
															<path d="M3.612 15.443c-.386.198-.824-.149-.746-.592l.83-4.73L.173 6.765c-.329-.314-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.636.282.95l-3.522 3.356.83 4.73c.078.443-.36.79-.746.592L8 13.187l-4.389 2.256z" />
														</svg>
													</div>
												</div>
												<p className="text-xm">“ Give reasons why you are rating “</p>
												<div onClick={() => resolve(show.id)} className="text-sm text-warning cursor-pointer px-3 float-right mb-10">
													Send
												</div>
											</div>
										)}
									</div>
									{star === false ? (
										<div className="flex justify-between border-t border-gray-200 p-3">
											<div className="flex w-20 justify-between">
												<img onClick={() => uploadRef.current?.click()} className="w-4 h-4 my-auto  cursor-pointer" src="/images/home/icons/ic_outline-photo-camera.svg" alt="" />
												<img onClick={() => uploadRef.current?.click()} className="w-4 h-4 my-auto  cursor-pointer" src="/images/home/icons/charm_camera-video.svg" alt="" />
												<img className="w-4 h-4 my-auto  cursor-pointer" src="/images/home/icons/bi_file-earmark-arrow-down.svg" alt="" />
											</div>
											<input type="file" ref={uploadRef} className="d-none" onChange={handleImage} />
											<div className="flex">
												{filesPreview.map((file, index) => (
													<div key={index} className="relative w-20 h-20 mx-1">
														<img src={file} className="w-12 h-12" alt="" />
													</div>
												))}
											</div>
											{
												filesPreview.length >= 1 ? (
													<div onClick={() => sendFile(show ? otherId(show) || query.page : query.page)} className="text-sm text-warning cursor-pointer">
														{loading ? <Loader /> : "Send"}
													</div>) : (
													<div onClick={() => sendDm(show ? otherId(show) || query.page : query.page)} className="text-sm text-warning cursor-pointer">
														{loading ? <Loader /> : "Send"}
													</div>
												)
											}
											{/* <div onClick={() => sendDm(show?.participants[0] || query.page)} className="text-sm text-warning cursor-pointer">
												Send
											</div> */}
										</div>
									) : null}
								</div>
							) : <div className="p-4 text-center">
								<img className="w-40 mx-auto h-40 sm:hidden" src="/images/logo.svg" alt="" />
								<h5 className="my-4 sm:hidden">Chat with your clients.</h5>
								<p className="sm:hidden">Respond to Clients Message and Petitions message.</p>
								{/* <Link href={'/connection?page=followers'}> */}
								<button className="bg-warning px-4 text-white p-2 my-4 rounded-sm">chat with your clients</button>
								{/* </Link> */}
							</div>) :
								<div className="text-center text-gray-400">This user has been blocked {String(show.blockedBy || "") === activeId ? <span className="text-warning cursor-pointer" onClick={() => unblockUser(show?.id)}>Unblock</span> : null} </div>
					}
				</div>
				<CreateVictories open={victory} handelClick={makeTestimony} victory={null} />
			</div>
		</FrontLayout>
	)
}

export default messages
