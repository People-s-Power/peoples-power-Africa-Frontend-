import React, { useState, useEffect, useRef, useMemo } from "react"
import FrontLayout from "layout/FrontLayout"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import router, { useRouter } from "next/router"
import Link from "next/link"
import { Popover, Whisper } from "rsuite"
import { GET_ORGANIZATIONS, GET_ORGANIZATION } from "apollo/queries/orgQuery"
import { apollo } from "apollo"
import { useQuery } from "@apollo/client"
import axios from "axios"
import { socket } from "pages/_app"
import CreateVictories from "components/modals/CreateVictories"
import { IUser } from "types/Applicant.types"
import CompactAssist, { lastLines } from "components/petition-assistant/CompactAssist"
import useActiveAccount from "hooks/useActiveAccount"
import { announceMessagesChanged, emitWithAck, idOf } from "utils/socketAck"
import styles from "components/inbox/Inbox.module.scss"
import SuggestedReplies, { useSuggestedReplies } from "components/inbox/SuggestedReplies"
import { clockTime, groupByDay, initials, isSystemMessage, linkParts, listTime, msgTime, needsReply, previewText, suggestLines } from "components/inbox/inboxUtils"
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
	const [q, setQ] = useState("")
	const [filter, setFilter] = useState<"all" | "unread" | "find">("all")
	const [rowMenu, setRowMenu] = useState<string | null>(null)
	const [convMenu, setConvMenu] = useState(false)
	const [msgMenu, setMsgMenu] = useState<string | null>(null)
	const composerRef = useRef<HTMLTextAreaElement>(null)
	// Category tags: filter the inbox by category, and tag what you send (category + many subcategories).
	useCategories()
	const [catFilter, setCatFilter] = useState("")
	const [composerTags, setComposerTags] = useState<CategorySelection>({ category: "", subcategories: [] })
	const [tagPickerOpen, setTagPickerOpen] = useState(false)
	/** Sent with a message when the sender picked a category (stored as metadata.ppTags). */
	const tagPayload = composerTags.category ? { ppTags: { category: composerTags.category, subCategories: composerTags.subcategories } } : {}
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

	// ---------------------------------------------------------------- view helpers (no socket changes below)
	// Person-to-person chats stay hidden as before, except Find NGO/Lawyer requests and tagged messages.
	const conversations: any[] = (messages || []).filter((item: any) => item && (item.type !== "consumer-to-consumer" || isFindExpertsDm(item) || !!conversationTags(item)))
	const unreadCount = conversations.filter(isUnread).length
	const findCount = conversations.filter(isFindExpertsDm).length
	const term = q.trim().toLowerCase()
	const visible = conversations.filter(
		(item) =>
			(filter === "all" || (filter === "unread" ? isUnread(item) : isFindExpertsDm(item))) &&
			matchesFilter(item) &&
			(!term || String(otherUser(item)?.name || "").toLowerCase().includes(term) || previewText(lastOf(item)).toLowerCase().includes(term)),
	)
	const open = show !== null || query.page !== undefined
	const peer = show ? otherUser(show) : sigUser || {}
	const sendTo = show ? otherId(show) || query.page : query.page
	const lastMsg = lastOf(show)
	const accountName = (active as any)?.name || user?.name || ""
	const catFilterLabel = catFilter === "__untagged" ? "No category" : catFilter ? categoryFor(catFilter)?.short || "Category" : "Category"
	const showTags = show ? conversationTags(show) : null

	const openConversation = (item: any) => {
		setShow(item)
		setConvMenu(false)
		setMsgMenu(null)
		readMessage(item.id, lastOf(item)?._id)
		markRead(item.id, lastOf(item)?._id)
	}
	const closeConversation = () => {
		setShow(null)
		if (query.page !== undefined) router.push("/messages")
	}

	// AI suggested replies: only when the latest message is an enquiry from the other side.
	const suggestKey = show && lastMsg && needsReply(lastMsg, isMine) ? `${activeId}:${show.id}:${lastMsg._id || lastMsg.createdAt || show.messages.length}` : null
	const lines = useMemo(() => (show ? suggestLines(show.messages, isMine) : []), [show, activeId]) // eslint-disable-line react-hooks/exhaustive-deps
	const suggest = useSuggestedReplies({
		cacheKey: suggestKey,
		lines,
		account: activeIsOrg ? { type: "organisation", name: (active as any)?.name, category: (active as any)?.category } : { type: "member" },
		profile: { country: user?.country, city: (user as any)?.city },
	})
	const pickSuggestion = (text: string) => {
		setMessage(text)
		setTimeout(() => {
			const el = composerRef.current
			if (!el) return
			el.focus()
			el.setSelectionRange(text.length, text.length)
		}, 0)
	}

	// Sit right under the site's fixed top bar, whatever its height on this screen.
	const [barH, setBarH] = useState<number | null>(null)
	useEffect(() => {
		const measure = () => {
			const bar = document.querySelector("header")
			const h = bar ? Math.round(bar.getBoundingClientRect().bottom) : 0
			setBarH(h > 0 && h < 200 ? h : null)
		}
		measure()
		const t = setTimeout(measure, 800)
		window.addEventListener("resize", measure)
		return () => {
			clearTimeout(t)
			window.removeEventListener("resize", measure)
		}
	}, [])

	// Composer grows with its text (up to the CSS max height).
	useEffect(() => {
		const el = composerRef.current
		if (!el) return
		el.style.height = "auto"
		el.style.height = `${Math.min(el.scrollHeight, 168)}px`
	}, [message])

	const speaker = (
		<Popover className={styles.accountMenu}>
			<button type="button" onClick={() => setActive(user)} className={`${styles.accountItem} ${!activeIsOrg ? styles.accountItemActive : ""}`}>
				<Avatar src={user?.image} name={user?.name} size={32} />
				<span>{user?.name} (me)</span>
			</button>
			{(orgs || []).map((org: any, index: number) => (
				<button type="button" key={org?._id || index} onClick={() => setActive(org)} className={`${styles.accountItem} ${idOf(org) === activeId ? styles.accountItemActive : ""}`}>
					<Avatar src={org?.image} name={org?.name} size={32} />
					<span>{org?.name}</span>
				</button>
			))}
		</Popover>
	)

	return (
		<FrontLayout showFooter={false} msg={false}>
			<>
			<div className={styles.page} style={barH ? { top: barH } : undefined}>
				<div className={styles.shell}>
					{/* ---------- conversation list ---------- */}
					<section className={`${styles.listPane} ${open ? styles.phoneHidden : ""}`} aria-label="Conversations">
						<div className={styles.listTop}>
							<div className={styles.titleRow}>
								<h1 className={styles.title}>Messages</h1>
								{orgs && orgs.length > 0 && (
									<Whisper placement="bottomEnd" trigger="click" speaker={speaker}>
										<button type="button" className={styles.accountBtn} aria-label="Switch inbox">
											<Avatar src={(active as any)?.image} name={accountName} size={34} />
											<span>{accountName}</span>
											<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
												<path d="M7.247 11.14 2.451 5.658C1.885 5.013 2.345 4 3.204 4h9.592a1 1 0 0 1 .753 1.659l-4.796 5.48a1 1 0 0 1-1.506 0z" />
											</svg>
										</button>
									</Whisper>
								)}
							</div>
							{activeIsOrg && (
								<div className={styles.actingNote}>
									Inbox of <b>{accountName}</b>. Replies go out as the organisation.
								</div>
							)}
							<div className={styles.searchWrap}>
								<IconSearch />
								<input type="search" className={styles.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people or messages" aria-label="Search messages" />
							</div>
							<div className={styles.filterBar}>
								<div className={styles.filters} role="tablist" aria-label="Filter conversations">
									<FilterChip on={filter === "all"} onClick={() => setFilter("all")} label="All" />
									<FilterChip on={filter === "unread"} onClick={() => setFilter("unread")} label="Unread" count={unreadCount} />
									<FilterChip on={filter === "find"} onClick={() => setFilter("find")} label={activeIsOrg ? "Help requests" : "Find NGO/Lawyer"} count={findCount} />
								</div>
								{/* Category filter: a chip face over the native select (All messages / each category / No category). */}
								<label className={`${styles.catFilter} ${catFilter ? styles.catFilterOn : ""}`} title="Filter by category">
									<IconTag />
									<span>{catFilterLabel}</span>
									<IconChevron />
									<select id="inbox-cat-filter" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label="Category">
										<option value="">All messages</option>
										{ppCategories().map((c) => (
											<option key={c.value} value={c.value}>
												{c.label}
											</option>
										))}
										<option value="__untagged">No category</option>
									</select>
								</label>
							</div>
						</div>
						<div className={styles.list}>
							{messages === null && conversations.length === 0 ? (
								<div className={styles.empty}>
									<p className={styles.emptyText}>Loading your conversations…</p>
								</div>
							) : visible.length === 0 ? (
								<div className={styles.empty}>
									<div className={styles.emptyArt}>
										<IconChats size={54} />
									</div>
									<p className={styles.emptyTitle}>{term || filter !== "all" || catFilter ? "Nothing here" : "No messages yet"}</p>
									<p className={styles.emptyText}>
										{term
											? "No conversation matches your search."
											: catFilter
												? catFilter === "__untagged"
													? "Every conversation here has a category."
													: `No conversation is tagged ${categoryFor(catFilter)?.label || "with this category"}.`
											: filter === "unread"
												? "You're all caught up."
												: filter === "find"
													? "Requests sent through Find NGO/Lawyer will appear here."
													: activeIsOrg
														? "When members write to your organisation, their messages will appear here."
														: "Ask an NGO or a human-rights lawyer for help, and their replies will appear here."}
									</p>
									{!term && filter === "all" && !catFilter && !activeIsOrg && (
										<Link href="/feeds">
											<a className={styles.primaryBtn}>Go to the feed</a>
										</Link>
									)}
								</div>
							) : (
								visible.map((item: any, index: number) => {
									const other = otherUser(item)
									const last = lastOf(item)
									const unread = isUnread(item)
									const key = String(item.id || index)
									const tags = conversationTags(item)
									return (
										<div key={key} className={styles.menuWrap}>
											<button type="button" className={`${styles.row} ${show?.id === item.id ? styles.rowActive : ""}`} onClick={() => openConversation(item)}>
												<OnlineAvatar id={other?._id} src={other?.image} name={other?.name} size={52} />
												<span className={styles.rowBody}>
													<span className={styles.rowLine}>
														<span className={styles.rowName}>{other?.name || "People Power member"}</span>
														<span className={`${styles.rowTime} ${unread ? styles.rowTimeUnread : ""}`}>{listTime(last?.createdAt || item.updatedAt)}</span>
													</span>
													<span className={styles.rowLine}>
														<span className={`${styles.rowPreview} ${unread ? styles.rowPreviewUnread : ""}`}>
															{last && isMine(last) ? "You: " : ""}
															{previewText(last) || "New conversation"}
														</span>
														{unread && <span className={styles.badge}>{item.unreadCount > 1 ? item.unreadCount : 1}</span>}
													</span>
													{(isFindExpertsDm(item) || tags) && (
														<span className={`${styles.rowLine} ${styles.rowTags}`}>
															{isFindExpertsDm(item) && (
																<span className={styles.tag}>
																	<IconShield /> via Find NGO/Lawyer
																</span>
															)}
															{tags && (
																<span className={styles.catTags}>
																	<CategoryTags category={tags.category} subcategories={tags.subcategories} size="xs" max={isFindExpertsDm(item) ? 1 : 2} />
																</span>
															)}
														</span>
													)}
												</span>
											</button>
											<span className={styles.rowMenuBtn}>
												<button type="button" className={styles.iconBtn} aria-label={`Options for ${other?.name || "conversation"}`} onClick={() => setRowMenu(rowMenu === key ? null : key)}>
													<IconDots />
												</button>
											</span>
											{rowMenu === key && (
												<>
													<div className={styles.backdrop} onClick={() => setRowMenu(null)} />
													<div className={styles.menu} role="menu">
														{unread ? (
															<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setRowMenu(null); markRead(item.id, last?._id) }}>
																Mark as read
															</button>
														) : (
															<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setRowMenu(null); markUnRead(item.id) }}>
																Mark as unread
															</button>
														)}
														<button type="button" role="menuitem" className={`${styles.menuItem} ${styles.menuDanger}`} onClick={() => { setRowMenu(null); deleteChat(item.id) }}>
															Delete conversation
														</button>
													</div>
												</>
											)}
										</div>
									)
								})
							)}
						</div>
					</section>

					{/* ---------- open conversation ---------- */}
					<section className={`${styles.convPane} ${open ? "" : styles.phoneHidden}`} aria-label="Conversation">
						{!open ? (
							<div className={styles.empty}>
								<div className={styles.emptyArt}>
									<IconChats size={54} />
								</div>
								<p className={styles.emptyTitle}>Your conversations</p>
								<p className={styles.emptyText}>
									{activeIsOrg ? `Pick a conversation to reply as ${accountName}.` : "Pick a conversation on the left to read and reply."} Suggested replies appear above the message box when someone asks you something.
								</p>
							</div>
						) : (
							<>
								<div className={styles.convTop}>
									<button type="button" className={`${styles.iconBtn} ${styles.backBtn}`} onClick={closeConversation} aria-label="Back to conversations">
										<IconBack />
									</button>
									<OnlineAvatar id={peer?._id} src={peer?.image} name={peer?.name} size={42} />
									<div className={styles.convWho}>
										<span className={styles.convName}>{peer?.name || "New message"}</span>
										<span className={styles.convSub}>
											<PeerStatus id={peer?._id} typing={typing} />
											{showTags && (
												<span className={`${styles.catTags} ${styles.convTags}`}>
													<CategoryTags category={showTags.category} subcategories={showTags.subcategories} size="xs" max={3} />
												</span>
											)}
										</span>
									</div>
									{show && (
										<div className={styles.menuWrap}>
											<button type="button" className={styles.iconBtn} aria-label="Conversation options" onClick={() => setConvMenu(!convMenu)}>
												<IconDots />
											</button>
											{convMenu && (
												<>
													<div className={styles.backdrop} onClick={() => setConvMenu(false)} />
													<div className={styles.menu} role="menu">
														{show?.type === "customer-org" && (
															<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setConvMenu(false); resolve(active.id || active._id) }}>
																Resolve
															</button>
														)}
														<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setConvMenu(false); makeTestimony() }}>
															Celebrate victory
														</button>
														<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setConvMenu(false); markUnRead(show.id) }}>
															Mark as unread
														</button>
														<Link href={`/report?page=${show?.participants?.[0] || query.page}`}>
															<a role="menuitem" className={styles.menuItem}>
																Report user/ad
															</a>
														</Link>
														{show?.blocked === true ? (
															String(show.blockedBy || "") === activeId && (
																<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setConvMenu(false); unblockUser(show?.id) }}>
																	Unblock
																</button>
															)
														) : (
															<button type="button" role="menuitem" className={`${styles.menuItem} ${styles.menuDanger}`} onClick={() => { setConvMenu(false); blockUser(show?.id) }}>
																Block user
															</button>
														)}
														<button type="button" role="menuitem" className={`${styles.menuItem} ${styles.menuDanger}`} onClick={() => { setConvMenu(false); deleteChat(show.id); setShow(null) }}>
															Delete conversation
														</button>
													</div>
												</>
											)}
										</div>
									)}
								</div>

								<div className={styles.thread}>
									{!show && sigUser && (
										<div className={styles.empty}>
											<Avatar src={sigUser.image} name={sigUser.name} size={72} />
											<p className={styles.emptyTitle}>{sigUser.name}</p>
											{sigUser.description && <p className={styles.emptyText}>{String(sigUser.description).slice(0, 200)}</p>}
											<p className={styles.emptyText}>Write your first message below.</p>
										</div>
									)}
									{show && isFindExpertsDm(show) && <div className={styles.sourceNote}>This conversation started with a Find NGO/Lawyer request.</div>}
									{show &&
										groupByDay(show.messages).map((group) => (
											<React.Fragment key={group.key}>
												{group.label && <div className={styles.day}>{group.label}</div>}
												{group.items.map((item: any, index: number) => {
													const mine = isMine(item)
													const mid = String(item._id || `${group.key}-${index}`)
												const mTags = messageTags(item)
													if (isSystemMessage(item) && item.type !== "advert" && item.type !== "sponsored")
														return (
															<div key={mid} className={styles.bubbleSystem}>
																{item.text} · {clockTime(msgTime(item))}
															</div>
														)
													return (
														<div key={mid} className={`${styles.msgRow} ${mine ? styles.msgMine : styles.msgTheirs}`}>
															<div
																className={`${styles.bubble} ${mine ? styles.bubbleMine : styles.bubbleTheirs}`}
																onClick={mine ? () => setMsgMenu(msgMenu === mid ? null : mid) : undefined}
																role={mine ? "button" : undefined}
																tabIndex={mine ? 0 : undefined}
																aria-label={mine ? "Message options" : undefined}
															>
																{item.type === "sponsored" && <span className={styles.label}>Expert needed</span>}
																{item.type === "advert" && <span className={styles.label}>Promoted</span>}
														{mTags && (
															<span className={`${styles.catTags} ${styles.bubbleTags}`}>
																<CategoryTags category={mTags.category} subcategories={mTags.subcategories} size="xs" max={4} />
															</span>
														)}
																{item.file && <FileBody file={item.file} />}
																{item.text && (
																	<span>
																		{linkParts(String(item.text)).map((p, i) =>
																			p.href ? (
																				<a key={i} href={p.href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
																					{p.t}
																				</a>
																			) : (
																				<React.Fragment key={i}>{p.t}</React.Fragment>
																			),
																		)}
																	</span>
																)}
																<span className={styles.meta}>
																	<span>{clockTime(msgTime(item))}</span>
																	{mine && <Ticks item={item} />}
																</span>
															</div>
															{mine && msgMenu === mid && (
																<div className={styles.msgActions}>
																	<button type="button" className={styles.msgAction} onClick={() => deleteDm(show.id, item._id)}>
																		Delete message
																	</button>
																</div>
															)}
														</div>
													)
												})}
											</React.Fragment>
										))}
									{typing && (
										<div className={styles.typingBubble} aria-label="typing">
											<i />
											<i />
											<i />
										</div>
									)}
									<div ref={bottomRef} />
								</div>

								{lastMsg?.type === "advert" ? (
									<div className={styles.blocked}>
										<a href={lastMsg.link} className={styles.primaryBtn}>
											Sign up
										</a>
									</div>
								) : show?.blocked === true ? (
									<div className={styles.blocked}>
										This conversation is blocked.
										{String(show.blockedBy || "") === activeId ? (
											<button type="button" onClick={() => unblockUser(show?.id)}>
												Unblock
											</button>
										) : null}
									</div>
								) : (
									<div className={styles.composerWrap}>
										{star === true && (
											<div className={styles.rating}>
												<p>Rate the performance of this organisation</p>
												<div className={styles.stars}>
													{[1, 2, 3, 4, 5].map((n) => (
														<button type="button" key={n} onClick={() => setRating(n)} aria-label={`${n} star${n > 1 ? "s" : ""}`}>
															<svg width="24" height="24" viewBox="0 0 16 16" fill={rating >= n ? "#18C73E" : "#D9D9D9"} aria-hidden="true">
																<path d="M3.612 15.443c-.386.198-.824-.149-.746-.592l.83-4.73L.173 6.765c-.329-.314-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.636.282.95l-3.522 3.356.83 4.73c.078.443-.36.79-.746.592L8 13.187l-4.389 2.256z" />
															</svg>
														</button>
													))}
												</div>
												<button type="button" className={styles.primaryBtn} onClick={() => resolve(show.id)}>
													Send rating
												</button>
											</div>
										)}
										<SuggestedReplies state={suggest} onPick={pickSuggestion} />
										{/* AI/voice status line (e.g. "Added to the box… Undo"): sits above the composer, never over the text. */}
										<div id="pp-inbox-assist-notice" aria-live="polite" />
										{/* Topic of this message: category + as many subcategories as you like (shown to the recipient). */}
										{tagPickerOpen ? (
											<div className={styles.tagPanel} id="dm-topic-panel">
												<div className={styles.tagPanelHead}>
													<span className={styles.tagPanelTitle}>Message topic</span>
													<button type="button" className={styles.tagDone} onClick={() => setTagPickerOpen(false)}>
														Done
													</button>
												</div>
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
										) : (
											composerTags.category && (
												<div className={styles.tagStrip}>
													<button type="button" className={styles.tagStripBody} onClick={() => setTagPickerOpen(true)} aria-label="Change the message topic">
														<span className={styles.tagStripLabel}>Topic</span>
														<span className={`${styles.catTags} ${styles.tagStripTags}`}>
															<CategoryTags category={composerTags.category} subcategories={composerTags.subcategories} size="xs" max={3} />
														</span>
													</button>
													<button type="button" className={styles.iconBtnSm} onClick={() => setComposerTags({ category: "", subcategories: [] })} aria-label="Remove the topic">
														<IconClose />
													</button>
												</div>
											)
										)}
										{filesPreview.length > 0 && (
											<div className={styles.preview}>
												<img src={filesPreview[0]} alt="" />
												<span>1 file ready to send</span>
												<button type="button" className={styles.iconBtn} onClick={() => setFilePreview([])} aria-label="Remove file">
													<IconClose />
												</button>
											</div>
										)}
										<div className={styles.composer}>
											<button type="button" className={`${styles.iconBtn} ${styles.attachBtn}`} onClick={() => uploadRef.current?.click()} aria-label="Attach a photo, video or file">
												<IconClip />
											</button>
											<input type="file" ref={uploadRef} className="d-none" onChange={handleImage} />
											<button
												type="button"
												className={`${styles.iconBtn} ${styles.tagBtn} ${composerTags.category || tagPickerOpen ? styles.tagBtnOn : ""}`}
												onClick={() => setTagPickerOpen((o) => !o)}
												aria-expanded={tagPickerOpen}
												aria-controls="dm-topic-panel"
												aria-label={composerTags.category ? "Change the message topic" : "Add a topic (category) to this message"}
												title="Topic"
											>
												<IconTag size={21} />
												{composerTags.category && <span className={styles.tagBtnDot} aria-hidden="true" />}
											</button>
											<div className={`${styles.inputBox} ${String(message).length > 24 || String(message).includes("\n") ? styles.inputBoxTall : ""}`}>
												<textarea
													ref={composerRef}
													rows={1}
													className={styles.textarea}
													onChange={(e) => {
														setMessage(e.target.value), sendTyping(sendTo)
													}}
													placeholder={activeIsOrg ? "Write a reply" : "Write a message"}
													aria-label="Message"
													value={message}
												/>
												{/* Voice + AI help: only the last few text messages go to the AI; nothing is sent until you tap Send. */}
												<CompactAssist
													className={styles.assist}
													mode="message"
													label="message"
													placement="top"
													noticeSlotId="pp-inbox-assist-notice"
													value={message}
													onChange={setMessage}
													context={{ messages: lastLines(show?.messages, activeId) }}
													profile={{ country: user?.country, city: (user as any)?.city }}
												/>
											</div>
											<button
												type="button"
												className={styles.sendBtn}
												disabled={loading || (filesPreview.length === 0 && !String(message).trim())}
												onClick={() => (filesPreview.length >= 1 ? sendFile(sendTo) : sendDm(sendTo))}
												aria-label="Send"
											>
												{loading ? <IconSpinner /> : <IconSend />}
											</button>
										</div>
									</div>
								)}
							</>
						)}
					</section>
				</div>
			</div>
			<CreateVictories open={victory} handelClick={makeTestimony} victory={null} />
			</>
		</FrontLayout>
	)
}

// ------------------------------------------------------------------------------------------ small pieces

function Avatar({ src, name, size = 44 }: { src?: string; name?: string; size?: number }) {
	const [broken, setBroken] = useState(false)
	useEffect(() => setBroken(false), [src])
	const ok = !!src && !broken && !/default-avatar|placeholder/i.test(String(src))
	return (
		<span className={styles.avatar} style={{ width: size, height: size }}>
			{ok ? (
				<img src={src} alt="" onError={() => setBroken(true)} />
			) : (
				<span className={styles.avatarInitials} style={{ fontSize: Math.round(size * 0.36) }}>
					{initials(name || "")}
				</span>
			)}
		</span>
	)
}

/** Same online check the old list used (socket `get_online_status`). */
function useOnline(id?: string) {
	const [online, setOnline] = useState(false)
	useEffect(() => {
		if (!id) return
		let live = true
		socket.emit("get_online_status", id, (response: any) => live && setOnline(response === true))
		return () => {
			live = false
		}
	}, [id])
	return online
}

function OnlineAvatar({ id, src, name, size }: { id?: string; src?: string; name?: string; size: number }) {
	const online = useOnline(id)
	return (
		<span style={{ position: "relative", display: "inline-flex", flex: "none" }}>
			<Avatar src={src} name={name} size={size} />
			{online && <span className={styles.dot} aria-label="online" />}
		</span>
	)
}

function PeerStatus({ id, typing }: { id?: string; typing: any }) {
	const online = useOnline(id)
	if (typing) return <span className={`${styles.convStatus} ${styles.convStatusOn}`}>typing…</span>
	return <span className={`${styles.convStatus} ${online ? styles.convStatusOn : ""}`}>{online ? "Online" : "Offline"}</span>
}

function Ticks({ item }: { item: any }) {
	if (item.delivered === true && item.received === true)
		return (
			<svg width="16" height="16" viewBox="0 0 16 16" fill="#0B6E4F" aria-label="Read">
				<path d="M12.354 4.354a.5.5 0 0 0-.708-.708L5 10.293 1.854 7.146a.5.5 0 1 0-.708.708l3.5 3.5a.5.5 0 0 0 .708 0l7-7zm-4.208 7-.896-.897.707-.707.543.543 6.646-6.647a.5.5 0 0 1 .708.708l-7 7a.5.5 0 0 1-.708 0z" />
				<path d="m5.354 7.146.896.897-.707.707-.897-.896a.5.5 0 1 1 .708-.708z" />
			</svg>
		)
	if (item.delivered === true)
		return (
			<svg width="16" height="16" viewBox="0 0 16 16" fill="#5B6B63" aria-label="Delivered">
				<path d="M13.854 3.646a.5.5 0 0 1 0 .708l-7 7a.5.5 0 0 1-.708 0l-3.5-3.5a.5.5 0 1 1 .708-.708L6.5 10.293l6.646-6.647a.5.5 0 0 1 .708 0z" />
			</svg>
		)
	return null
}

function FileBody({ file }: { file: string }) {
	const f = String(file)
	if (/\.(mp4|webm|mov)(\?|$)/i.test(f) || /^data:video/.test(f)) return <video className={styles.media} src={f} controls preload="metadata" />
	if (/^data:image|\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i.test(f) || /res\.cloudinary\.com\/.+\/image\//.test(f))
		return (
			<a href={f} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
				<img className={styles.media} src={f} alt="Photo" />
			</a>
		)
	return (
		<a className={styles.fileLink} href={f} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
			<IconFile /> Open file
		</a>
	)
}

function FilterChip({ on, onClick, label, count }: { on: boolean; onClick: () => void; label: string; count?: number }) {
	return (
		<button type="button" role="tab" aria-selected={on} className={`${styles.filter} ${on ? styles.filterOn : ""}`} onClick={onClick}>
			<span>{label}</span>
			{count ? <span className={styles.filterCount}>{count}</span> : null}
		</button>
	)
}

const svg = (size: number, children: React.ReactNode, sw = 2) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
		{children}
	</svg>
)
const IconSearch = () => svg(18, <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>)
const IconDots = () => (
	<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
		<circle cx="12" cy="5" r="2" />
		<circle cx="12" cy="12" r="2" />
		<circle cx="12" cy="19" r="2" />
	</svg>
)
const IconBack = () => svg(22, <path d="M15 18l-6-6 6-6" />, 2.4)
const IconClose = () => svg(18, <path d="M6 6l12 12M18 6L6 18" />)
const IconClip = () => svg(22, <path d="M21.4 11.1l-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.7 3.7 0 0 1 5.2 5.2l-8.5 8.5a1.8 1.8 0 0 1-2.6-2.6l7.8-7.8" />)
const IconFile = () => svg(18, <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>)
const IconTag = ({ size = 16 }: { size?: number }) =>
	svg(size, <><path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" /><circle cx="7.5" cy="7.5" r="1.5" /></>)
const IconChevron = () => svg(14, <path d="M6 9l6 6 6-6" />, 2.4)
const IconShield = () => svg(12, <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />, 2.4)
const IconSend = () => (
	<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
		<path d="M3.4 20.4l17.45-7.48a1 1 0 0 0 0-1.84L3.4 3.6a1 1 0 0 0-1.39 1.18L4.2 11 13 12l-8.8 1-2.19 6.22a1 1 0 0 0 1.39 1.18z" />
	</svg>
)
const IconSpinner = () => (
	<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="animate-spin" aria-hidden="true">
		<path d="M12 3a9 9 0 1 0 9 9" strokeLinecap="round" />
	</svg>
)
const IconChats = ({ size = 48 }: { size?: number }) => (
	<svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
		<rect x="6" y="10" width="38" height="28" rx="10" fill="#18C73E" />
		<path d="M14 38v9l9-9" fill="#18C73E" />
		<rect x="22" y="24" width="36" height="26" rx="10" fill="#0B6E4F" />
		<path d="M50 50v8l-8-8" fill="#0B6E4F" />
		<circle cx="32" cy="37" r="2.6" fill="#fff" />
		<circle cx="40" cy="37" r="2.6" fill="#fff" />
		<circle cx="48" cy="37" r="2.6" fill="#fff" />
	</svg>
)

export default messages
