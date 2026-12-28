import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useReducer, useCallback, memo } from "react"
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
import CompactAssist, { lastLines } from "components/petition-assistant/CompactAssist"
import useActiveAccount from "hooks/useActiveAccount"
import { announceMessagesChanged, emitWithAck, idOf, setOpenConversation } from "utils/socketAck"
import styles from "components/inbox/Inbox.module.scss"
import SuggestedReplies, { useSuggestedReplies } from "components/inbox/SuggestedReplies"
import AiControl, { Spark, useAutoReply, useSuggestPref, useTakingRequests } from "components/inbox/AiControl"
import { isAiReply } from "components/inbox/aiSettings"
import { clockTime, groupByDay, initials, isSystemMessage, linkParts, listTime, msgTime, needsReply, previewText, suggestLines } from "components/inbox/inboxUtils"
import {
	addOptimistic,
	applyIncomingDm,
	belongsTo,
	confirmSend,
	createTypingEmitter,
	dmIdOf,
	extractDm,
	failSend,
	isOrgUser,
	isPlaceholder,
	lastActivity,
	lastSeenLabel,
	makeTempId,
	markReadLocal,
	markUnreadLocal,
	mergeConversationList,
	msgIdOf,
	otherIdOf,
	otherUserOf,
	parseTyping,
	prependMessages,
	removeMessage,
	removeTemp,
	tempIdOf,
	typingReducer,
	typingTarget,
	unreadOf,
} from "components/inbox/inboxState"
import { initPresence, presenceSupported, usePresence, watchPresence } from "components/inbox/presence"
import CategoryPicker, { CategorySelection, CategoryTags, useCategories } from "components/CategoryPicker"
import { conversationTags, messageTags, ppCategories, categoryFor } from "utils/ppCategories"

/** Conversations started by Find NGO/Lawyer carry `metadata.source: "find_experts"` on their messages. */
const isFindExpertsDm = (dm: any) => (dm?.messages || []).some((m: any) => m?.metadata?.source === "find_experts")
/** How long a send may wait for the server before it shows "Not sent. Tap to retry". */
const SEND_TIMEOUT_MS = 15000
/** Newest messages per conversation in the inbox list (servers that support it); older ones on "Load earlier messages". */
const MESSAGE_LIMIT = 50
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect

const messages = () => {
	const user = useRecoilValue(UserAtom)
	const [message, setMessage] = useState<any>("")
	const [active, setActive] = useState<any>(user)
	const { query } = useRouter()
	const [rating, setRating] = useState<any>(0)
	const [star, setStar] = useState<any>(false)
	const [orgs, setOrgs] = useState<any>(null)
	const uploadRef = useRef<HTMLInputElement>(null)
	const [filesPreview, setFilePreview] = useState<any>([])
	const [victory, setVictory] = useState<any>(false)
	const makeTestimony = () => setVictory(!victory)
	const [sigUser, setUser] = useState<any>()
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
	const isMine = (msg: any) => String(msg?.from || "") === activeId
	const lastOf = (dm: any) => dm?.messages?.[dm.messages.length - 1]

	// ------------------------------------------------------------------ conversations (one source of truth)
	// `convsRef` always holds the latest list, so socket handlers never work on a stale copy and every
	// change is applied in place (no re-reading the whole inbox after each message).
	const [convs, setConvs] = useState<any[] | null>(null)
	const convsRef = useRef<any[] | null>(null)
	const commit = useCallback((next: any[] | null) => {
		convsRef.current = next
		setConvs(next)
	}, [])
	const [openId, setOpenIdState] = useState<string | null>(null)
	const openRef = useRef<string | null>(null)
	const setOpenId = useCallback((id: string | null) => {
		openRef.current = id
		setOpenConversation(id && !isPlaceholder({ id }) ? id : "")
		setOpenIdState(id)
	}, [])
	const [loadFailed, setLoadFailed] = useState(false)
	const activeRef = useRef({ id: activeId, isOrg: activeIsOrg })
	activeRef.current = { id: activeId, isOrg: activeIsOrg }

	const [typingMap, dispatchTyping] = useReducer(typingReducer, {})
	/** The server speaks the new socket contract (object typing events or presence answers). */
	const contractLive = useRef(false)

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

	useQuery(GET_ORGANIZATIONS, {
		variables: { ID: user?.id },
		skip: !user?.id,
		client: apollo,
		onCompleted: (data) => {
			setOrgs((prev: any) => {
				const list = [...(prev || []), ...(data.getUserOrganizations || [])]
				return list.filter((o: any, i: number) => o && list.findIndex((x: any) => idOf(x) === idOf(o)) === i)
			})
		},
		onError: () => {},
	})

	const getSingle = () => {
		// Load the organisations this user runs (skips the call until the user is known).
		const uid = user?.id || user?.userId
		if (!uid) return
		axios
			.get(`/user/single/${uid}`)
			.then(function (response) {
				const ids = response.data?.user?.orgOperating || []
				ids.forEach((operating: any) => {
					apollo
						.query({ query: GET_ORGANIZATION, variables: { ID: operating } })
						.then(({ data }) => {
							const org = data?.getOrganzation
							if (!org) return
							setOrgs((prev: any) => [...(prev || []).filter((o: any) => (o?._id || o?.id) !== (org._id || org.id)), org])
						})
						.catch(() => {})
				})
			})
			.catch(() => {})
	}

	useEffect(() => {
		// Open the inbox of the account the member is using (an organisation they switched to), else their own.
		setActive(accountIsOrg && account ? account : user)
		getSingle()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [user, accountOrgId])

	/** Read the whole inbox: on open, on switching account and after a reconnect (messages may have been missed). */
	const loadSeq = useRef(0)
	/** A read sent while offline waits in socket.io's buffer and goes out on connect: no second one then. */
	const queuedRead = useRef(false)
	const getDm = useCallback(() => {
		const { id, isOrg } = activeRef.current
		if (!id) return
		const seq = ++loadSeq.current
		queuedRead.current = !socket.connected
		// socket.io queues the request until the connection is up. An organisation's inbox is asked for by
		// `orgId`, the member's own without it. `messageLimit` makes newer servers send only the latest
		// messages of each conversation (older ones load on demand); older servers ignore it.
		emitWithAck(socket, "get_dms", isOrg ? { orgId: id, messageLimit: MESSAGE_LIMIT } : { userId: id, messageLimit: MESSAGE_LIMIT }, {
			timeoutMs: 20000,
			onAck: (response: any) => {
				if (seq === loadSeq.current) queuedRead.current = false
				if (seq !== loadSeq.current || id !== activeRef.current.id) return
				if (Array.isArray(response)) {
					setLoadFailed(false)
					commit(mergeConversationList(convsRef.current, response, id, openRef.current))
				} else if (convsRef.current === null) setLoadFailed(true)
			},
			onTimeout: () => {
				if (seq === loadSeq.current && convsRef.current === null) setLoadFailed(true)
			},
		})
	}, [commit])

	// Switching between the member and an organisation: fresh list, and the open conversation closes
	// (a reply must never go out from the other account).
	useEffect(() => {
		commit(null)
		setOpenId(null)
		setLoadFailed(false)
		dispatchTyping({ type: "reset" })
		if (!activeId) return
		getDm()
		// Reconnected (network change, phone woke up): read again, messages may have come in meanwhile.
		const onConnect = () => {
			if (queuedRead.current) queuedRead.current = false
			else getDm()
		}
		socket.on("connect", onConnect)
		return () => {
			socket.off("connect", onConnect)
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [activeId])

	useEffect(() => () => setOpenConversation(""), [])

	// A profile's "Message" button opens /messages?page=<id>: show that person (or organisation).
	useEffect(() => {
		if (!query.page) {
			setUser(undefined)
			return
		}
		const id = String(query.page)
		let live = true
		axios
			.get(`/user/single/${id}`)
			.then((response) => {
				if (!live) return
				if (response.data?.user) setUser(response.data.user)
				else throw new Error("not a member")
			})
			.catch(() => {
				// Not a member: it may be an organisation.
				apollo
					.query({ query: GET_ORGANIZATION, variables: { ID: id } })
					.then(({ data }) => {
						if (live && data?.getOrganzation) setUser({ ...data.getOrganzation, accoutType: "org" })
					})
					.catch(() => {})
			})
		return () => {
			live = false
		}
	}, [query.page])

	/** Tell the server this inbox has read the conversation (one call; the list is already updated). */
	const reading = useRef<Set<string>>(new Set())
	const markReadServer = useCallback((dmId: string) => {
		const { id, isOrg } = activeRef.current
		if (!dmId || isPlaceholder({ id: dmId }) || reading.current.has(dmId) || !id) return
		reading.current.add(dmId)
		emitWithAck(socket, "mark_as_read", { dmId, userId: id, ...(isOrg ? { orgId: id } : {}) }, {
			timeoutMs: 15000,
			onAck: () => {
				reading.current.delete(dmId)
				announceMessagesChanged()
			},
			onTimeout: () => reading.current.delete(dmId),
		})
	}, [])

	// Live inbox: the server sends the conversation as `dm` when a message arrives for this member or an
	// organisation they act for (normal messages and Find NGO/Lawyer requests alike), and to the sender's
	// other tabs. It is merged in place and moves to the top; nothing is re-read.
	useEffect(() => {
		if (!activeId) return
		const onDm = (payload: any) => {
			const got = extractDm(payload)
			if (!got) return
			const id = activeRef.current.id
			if (!belongsTo(got.dm, id)) return // for another of the member's accounts
			const before = openRef.current
			const next = applyIncomingDm(convsRef.current, payload, { activeId: id, openId: before })
			commit(next)
			const dmId = dmIdOf(got.dm)
			// A first message we were still sending: its placeholder became the real conversation.
			if (before && isPlaceholder({ id: before }) && !next.some((c) => dmIdOf(c) === before)) {
				if (otherIdOf(got.dm, id) === before.slice("pending:".length)) setOpenId(dmId)
			}
			const msgs = Array.isArray(got.dm.messages) ? got.dm.messages : []
			const last = got.message || msgs[msgs.length - 1]
			if (last && String(last.from || "") !== id) {
				dispatchTyping({ type: "clear", key: dmId })
				if (openRef.current === dmId && last.received === false) markReadServer(dmId)
			}
		}
		socket.on("dm", onDm)
		return () => {
			socket.off("dm", onDm)
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [activeId])

	// Typing from the other side: new servers say who and where ({dmId, from, typing}); old ones send
	// "<Name> is typing..." to the conversation, matched here by the other person's name.
	useEffect(() => {
		const onTyping = (p: any) => {
			const t = parseTyping(p)
			if (!t) return
			if (!t.legacy) contractLive.current = true
			const id = activeRef.current.id
			const key = typingTarget(convsRef.current, t, id, openRef.current)
			if (!key) return
			const conv = (convsRef.current || []).find((c) => dmIdOf(c) === key)
			const name = t.name || otherUserOf(conv, id)?.name || ""
			dispatchTyping({ type: "set", key, name, typing: t.typing, now: Date.now() })
		}
		socket.on("typing", onTyping)
		initPresence(socket)
		return () => {
			socket.off("typing", onTyping)
		}
	}, [])
	// Typing clears itself 5 s after the last update.
	useEffect(() => {
		const keys = Object.keys(typingMap)
		if (!keys.length) return
		const soonest = Math.min(...keys.map((k) => typingMap[k].until))
		const t = setTimeout(() => dispatchTyping({ type: "expire", now: Date.now() }), Math.max(50, soonest - Date.now() + 20))
		return () => clearTimeout(t)
	}, [typingMap])

	// Opening another conversation: reply with the same topic it already has.
	const show = useMemo(() => (openId ? (convs || []).find((c) => dmIdOf(c) === openId) || null : null), [convs, openId])
	useEffect(() => {
		const t = conversationTags(show)
		setComposerTags(t ? { category: t.category, subcategories: t.subcategories } : { category: "", subcategories: [] })
		setTagPickerOpen(false)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [openId])

	// /messages?page=<id>: open the conversation with that person if there already is one.
	useEffect(() => {
		if (!query.page || !convs || openRef.current) return
		const c = convs.find((x) => otherIdOf(x, activeId) === String(query.page))
		if (c) openConversation(c)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [query.page, convs === null, activeId])

	/** Inbox filter: a conversation matches when its latest tags have that category. */
	const matchesFilter = (dm: any) => {
		if (!catFilter) return true
		const t = conversationTags(dm)
		if (catFilter === "__untagged") return !t
		return !!t && t.category === catFilter
	}

	const blockUser = (id) => {
		socket.emit("block_message", { messageId: id, userId: activeId, ...acting }, () => {
			setOpenId(null)
			getDm()
		})
	}

	const unblockUser = (id) => {
		socket.emit("unblock_message", { messageId: id, userId: activeId, ...acting }, () => {
			setOpenId(null)
			getDm()
		})
	}

	const deleteChat = (id) => {
		// Gone from the list at once; the server confirms, and a refusal brings it back on the next read.
		commit((convsRef.current || []).filter((c) => dmIdOf(c) !== String(id)))
		if (openRef.current === String(id)) setOpenId(null)
		emitWithAck(socket, "delete_dm", { dmId: id, userId: activeId, ...acting }, { timeoutMs: 15000, onAck: () => getDm(), onTimeout: getDm })
	}

	const deleteDm = (id, msg) => {
		setMsgMenu(null)
		commit(removeMessage(convsRef.current, String(id), String(msg)))
		emitWithAck(socket, "delete_message", { messageId: msg, dmId: id, userId: activeId, ...acting }, {
			timeoutMs: 15000,
			onAck: (r: any) => {
				if (typeof r === "string" && /not|denied|forbidden|error/i.test(r)) getDm()
			},
			onTimeout: getDm,
		})
	}

	const resolve = (id) => {
		if (star === false) {
			setStar(true)
			return
		}
		socket.emit("send_reviews", { authorId: active.id, messageId: id, rating: rating }, () => {})
		setStar(false)
	}

	const markUnRead = (id) => {
		commit((convsRef.current || []).map((c) => (dmIdOf(c) === String(id) ? markUnreadLocal(c, activeId) : c)))
		if (openRef.current === String(id)) setOpenId(null)
		emitWithAck(socket, "mark_as_unread", { dmId: id, userId: activeId, ...acting }, { timeoutMs: 15000, onAck: () => announceMessagesChanged(), onTimeout: () => {} })
	}
	const markRead = (id) => {
		commit((convsRef.current || []).map((c) => (dmIdOf(c) === String(id) ? markReadLocal(c, activeId) : c)))
		markReadServer(String(id))
	}

	// ---------------------------------------------------------------- view helpers
	// Every conversation of this inbox is shown: person-to-person, person-to-organisation and
	// organisation-to-organisation, Find NGO/Lawyer requests and conversations without messages.
	const conversations: any[] = convs || []
	const unreadCount = conversations.filter((c) => unreadOf(c, activeId) > 0).length
	const findCount = conversations.filter(isFindExpertsDm).length
	const term = q.trim().toLowerCase()
	const visible = conversations.filter(
		(item) =>
			(filter === "all" || (filter === "unread" ? unreadOf(item, activeId) > 0 : isFindExpertsDm(item))) &&
			matchesFilter(item) &&
			(!term || String(otherUserOf(item, activeId)?.name || "").toLowerCase().includes(term) || previewText(lastOf(item)).toLowerCase().includes(term)),
	)
	const open = show !== null || query.page !== undefined
	const peer = show ? otherUserOf(show, activeId) : sigUser || {}
	const sendTo = show ? otherIdOf(show, activeId) || String(query.page || "") : String(query.page || "")
	const peerId = sendTo
	// Personal inbox: a consumer-to-org conversation is with an organisation. Organisation inbox: ask the profile.
	const peerIsOrg = isOrgUser(peer) || (!activeIsOrg && show?.type === "consumer-to-org")
	const lastMsg = lastOf(show)
	const accountName = (active as any)?.name || user?.name || ""
	const catFilterLabel = catFilter === "__untagged" ? "No category" : catFilter ? categoryFor(catFilter)?.short || "Category" : "Category"
	const showTags = show ? conversationTags(show) : null
	const showId = show ? dmIdOf(show) : ""
	const peerTyping = showId && typingMap[showId] ? typingMap[showId].name || peer?.name || "" : ""
	const isPeerTyping = !!(showId && typingMap[showId])

	// Presence for everyone in the visible list (one batched query; refreshed on reconnect).
	const visibleIds = visible.map((c) => otherIdOf(c, activeId)).filter(Boolean)
	const visibleKey = visibleIds.join(",")
	useEffect(() => {
		initPresence(socket)
		return watchPresence([...visibleIds, peerId].filter(Boolean))
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [visibleKey, peerId])

	const openConversation = (item: any) => {
		const id = dmIdOf(item)
		setOpenId(id)
		setConvMenu(false)
		setMsgMenu(null)
		if (unreadOf(item, activeId) > 0) markRead(id)
	}
	const closeConversation = () => {
		typingOut.current?.stop()
		setOpenId(null)
		if (query.page !== undefined) router.push("/messages")
	}

	// ---------------------------------------------------------------- typing (outgoing)
	// typing:true at most every 2 s while typing; typing:false after 3 s idle, on send, blur or leaving.
	// Old servers turn every typing event into "<Name> is typing...", so typing:false is only sent once the
	// server speaks the new contract (until then the other side's indicator clears itself after 5 s).
	const typingOut = useRef<ReturnType<typeof createTypingEmitter> | null>(null)
	const typingDmId = show && !isPlaceholder(show) ? showId : ""
	const typingCtx = useRef({ dmId: "", to: "", toType: "user", isOrg: false, activeId: "", name: "" })
	typingCtx.current = { dmId: typingDmId, to: sendTo, toType: peerIsOrg ? "org" : "user", isOrg: activeIsOrg, activeId, name: accountName }
	useEffect(() => {
		if (!sendTo || !activeId) {
			typingOut.current = null
			return
		}
		const em = createTypingEmitter(
			(typing) => {
				const c = typingCtx.current
				if (!socket.connected || !c.to) return
				socket.emit("typing", {
					dmId: c.dmId || undefined,
					to: c.to,
					toType: c.toType,
					...(c.isOrg ? { asOrgId: c.activeId, orgId: c.activeId } : {}),
					typing,
					userName: c.name,
				})
			},
			{ sendStop: () => contractLive.current || presenceSupported() },
		)
		typingOut.current = em
		return () => em.stop()
	}, [typingDmId, sendTo, activeId])

	// ---------------------------------------------------------------- sending (optimistic)
	const doSend = (o: { text?: string; file?: string; ppTags?: any; retryTemp?: string }) => {
		const to = sendTo
		const me = activeId
		if (!to || !me) return
		let list = convsRef.current
		if (o.retryTemp) list = removeTemp(list, o.retryTemp)
		const tempId = makeTempId()
		const tags = o.ppTags ? { ppTags: o.ppTags } : (tagPayload as any)
		const type = o.file ? "file" : "text"
		const payload = {
			to,
			from: me,
			type,
			...(o.file ? { file: o.file } : { text: o.text }),
			dmType: activeIsOrg || peerIsOrg ? "consumer-to-org" : "consumer-to-consumer",
			tempId,
			...tags,
			...acting,
		}
		const r = addOptimistic(list, {
			convId: openRef.current,
			activeId: me,
			to,
			tempId,
			text: o.text,
			file: o.file,
			type,
			metadata: tags.ppTags ? { ppTags: tags.ppTags } : undefined,
			me: { _id: me, name: accountName, image: (active as any)?.image },
			peer: { ...(peer || {}), _id: to },
			dmType: payload.dmType,
		})
		commit(r.list)
		if (openRef.current !== r.convId) setOpenId(r.convId)
		stick.current = true
		typingOut.current?.stop()
		emitWithAck(socket, "send_dm", payload, {
			timeoutMs: SEND_TIMEOUT_MS,
			onAck: (response: any) => {
				if (activeRef.current.id !== me) return
				const before = openRef.current
				const res = confirmSend(convsRef.current, tempId, response, { activeId: me, openId: before })
				commit(res.list)
				if (before && !res.list.some((c) => dmIdOf(c) === before) && res.convId) setOpenId(res.convId)
				if (res.ok) {
					announceMessagesChanged()
					if (query.page !== undefined) router.replace("/messages", undefined, { shallow: true })
				}
			},
			onTimeout: () => {
				if (activeRef.current.id !== me) return
				commit(failSend(convsRef.current, tempId, "No answer from the server"))
			},
		})
	}
	const sendCurrent = () => {
		if (filesPreview.length >= 1) {
			doSend({ file: filesPreview[0] })
			setFilePreview([])
			return
		}
		const text = String(message || "")
		if (!text.trim()) return
		doSend({ text })
		setMessage("")
	}
	/** Older messages of a long conversation (contract `get_dm_messages`), kept in place on screen. */
	const [loadingOlder, setLoadingOlder] = useState(false)
	const loadOlder = () => {
		const conv = show
		const first = conv?.messages?.find((m: any) => msgIdOf(m))
		if (!conv || !first || loadingOlder) return
		const id = dmIdOf(conv)
		const el = threadRef.current
		const fromBottom = el ? el.scrollHeight - el.scrollTop : 0
		setLoadingOlder(true)
		emitWithAck(socket, "get_dm_messages", { dmId: id, before: msgIdOf(first), limit: MESSAGE_LIMIT, ...acting }, {
			timeoutMs: 15000,
			onAck: (r: any) => {
				setLoadingOlder(false)
				if (!r || r.ok === false || !Array.isArray(r.messages)) return
				keepOffset.current = fromBottom
				commit(prependMessages(convsRef.current, id, r.messages, !!r.hasMore))
			},
			onTimeout: () => setLoadingOlder(false),
		})
	}
	const keepOffset = useRef<number | null>(null)
	useIsoLayoutEffect(() => {
		// After older messages were added on top, keep the reader where they were.
		const el = threadRef.current
		if (keepOffset.current !== null && el) {
			el.scrollTop = el.scrollHeight - keepOffset.current
			keepOffset.current = null
		}
	})
	const retry = (m: any) => doSend({ text: m.text, file: m.file, ppTags: m.metadata?.ppTags, retryTemp: tempIdOf(m) })

	// ---------------------------------------------------------------- scrolling
	// Newest message at the bottom: jump there on open; follow new messages unless the reader scrolled
	// up, then a "New message" pill appears instead.
	const threadRef = useRef<HTMLDivElement>(null)
	const atBottom = useRef(true)
	const stick = useRef(false)
	const [newPill, setNewPill] = useState(false)
	const toBottom = (smooth: boolean) => {
		const el = threadRef.current
		if (el) el.scrollTo ? el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" }) : (el.scrollTop = el.scrollHeight)
		atBottom.current = true
		setNewPill(false)
	}
	const onThreadScroll = () => {
		const el = threadRef.current
		if (!el) return
		const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80
		atBottom.current = near
		if (near && newPill) setNewPill(false)
	}
	useIsoLayoutEffect(() => {
		toBottom(false)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [openId])
	const lastKey = show ? `${showId}:${msgIdOf(lastMsg) || tempIdOf(lastMsg)}` : ""
	useEffect(() => {
		if (!lastKey) return
		if (atBottom.current || stick.current || (lastMsg && isMine(lastMsg))) {
			stick.current = false
			toBottom(true)
		} else setNewPill(true)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [lastKey])
	useEffect(() => {
		if (isPeerTyping && atBottom.current) toBottom(true)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isPeerTyping])

	// AI settings (one "AI" button in the conversation header): the organisation's auto-reply switch (owner/team
	// only; the server says who may see it) and suggested replies on/off for this account.
	const autoReply = useAutoReply(activeIsOrg ? activeId : null)
	// "Taking requests" (same panel): off = left out of Find NGO/Lawyer; existing chats continue.
	const takingRequests = useTakingRequests(activeIsOrg ? activeId : null)
	const suggestPref = useSuggestPref(activeIsOrg, activeId)
	// AI suggested replies: only when the latest message is an enquiry from the other side, and switched on.
	const suggestKey = suggestPref.on && show && lastMsg && needsReply(lastMsg, isMine) ? `${activeId}:${showId}:${lastMsg._id || lastMsg.createdAt || show.messages.length}` : null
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

	// Stable row callbacks (rows are memoised, so typing in the box doesn't re-render the list).
	const rowActions = useRef<any>({})
	rowActions.current = {
		open: openConversation,
		menu: (key: string) => setRowMenu((m) => (m === key ? null : key)),
		closeMenu: () => setRowMenu(null),
		read: (item: any) => markRead(dmIdOf(item)),
		unread: (item: any) => markUnRead(dmIdOf(item)),
		remove: (item: any) => deleteChat(dmIdOf(item)),
	}
	const act = useMemo(
		() => ({
			open: (item: any) => rowActions.current.open(item),
			menu: (key: string) => rowActions.current.menu(key),
			closeMenu: () => rowActions.current.closeMenu(),
			read: (item: any) => rowActions.current.read(item),
			unread: (item: any) => rowActions.current.unread(item),
			remove: (item: any) => rowActions.current.remove(item),
		}),
		[],
	)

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
									{autoReply.state.status === "ready" && autoReply.state.on && (
										<span className={styles.aiOnPill} title="AI answers new messages automatically. Change it with the AI button in a conversation.">
											<i aria-hidden="true" />
											AI reply on
										</span>
									)}
									{takingRequests.state.status === "ready" && !takingRequests.state.on && (
										<span className={styles.notTakingPill} title="Find NGO/Lawyer requests are paused. Change it with the AI button in a conversation.">
											Not taking requests
										</span>
									)}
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
							{convs === null ? (
								<div className={styles.empty}>
									{loadFailed ? (
										<>
											<p className={styles.emptyText}>Couldn't load your conversations. Check your connection.</p>
											<button type="button" className={styles.primaryBtn} onClick={getDm}>
												Try again
											</button>
										</>
									) : (
										<p className={styles.emptyText}>Loading your conversations…</p>
									)}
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
								visible.map((item: any) => {
									const key = dmIdOf(item)
									return (
										<ConversationRow
											key={key}
											item={item}
											activeId={activeId}
											selected={key === openId}
											typing={typingMap[key] ? typingMap[key].name || "typing" : ""}
											menuOpen={rowMenu === key}
											act={act}
										/>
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
									{activeIsOrg ? `Pick a conversation to reply as ${accountName}.` : "Pick a conversation on the left to read and reply."}{" "}
									{suggestPref.on ? "Suggested replies appear above the message box when someone asks you something." : "Suggested replies are off. Turn them on with the AI button in a conversation."}
								</p>
							</div>
						) : (
							<>
								<div className={styles.convTop}>
									<button type="button" className={`${styles.iconBtn} ${styles.backBtn}`} onClick={closeConversation} aria-label="Back to conversations">
										<IconBack />
									</button>
									<OnlineAvatar id={peerId} src={peer?.image} name={peer?.name} size={42} />
									<div className={styles.convWho}>
										<span className={styles.convName}>{peer?.name || "New message"}</span>
										<span className={styles.convSub}>
											<PeerStatus id={peerId} typingName={isPeerTyping ? peerTyping || "Someone" : ""} />
											{showTags && (
												<span className={`${styles.catTags} ${styles.convTags}`}>
													<CategoryTags category={showTags.category} subcategories={showTags.subcategories} size="xs" max={3} />
												</span>
											)}
										</span>
									</div>
									<AiControl
										orgName={accountName}
										isOrg={activeIsOrg}
										auto={autoReply.state}
										onAuto={autoReply.toggle}
										suggestOn={suggestPref.on}
										onSuggest={suggestPref.set}
										requests={takingRequests.state}
										onRequests={takingRequests.toggle}
									/>
									{show && !isPlaceholder(show) && (
										<div className={styles.menuWrap}>
											<button type="button" className={styles.iconBtn} aria-label="Conversation options" onClick={() => setConvMenu(!convMenu)}>
												<IconDots />
											</button>
											{convMenu && (
												<>
													<div className={styles.backdrop} onClick={() => setConvMenu(false)} />
													<div className={styles.menu} role="menu">
														{show?.type === "customer-org" && (
															<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setConvMenu(false); resolve(activeId) }}>
																Resolve
															</button>
														)}
														<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setConvMenu(false); makeTestimony() }}>
															Celebrate victory
														</button>
														<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setConvMenu(false); markUnRead(showId) }}>
															Mark as unread
														</button>
														<Link href={`/report?page=${peerId}`}>
															<a role="menuitem" className={styles.menuItem}>
																Report user/ad
															</a>
														</Link>
														{show?.blocked === true ? (
															String(show.blockedBy || "") === activeId && (
																<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setConvMenu(false); unblockUser(showId) }}>
																	Unblock
																</button>
															)
														) : (
															<button type="button" role="menuitem" className={`${styles.menuItem} ${styles.menuDanger}`} onClick={() => { setConvMenu(false); blockUser(showId) }}>
																Block user
															</button>
														)}
														<button type="button" role="menuitem" className={`${styles.menuItem} ${styles.menuDanger}`} onClick={() => { setConvMenu(false); deleteChat(showId) }}>
															Delete conversation
														</button>
													</div>
												</>
											)}
										</div>
									)}
								</div>

								<div className={styles.threadWrap}>
								<div className={styles.thread} ref={threadRef} onScroll={onThreadScroll}>
									{!show && sigUser && (
										<div className={styles.empty}>
											<Avatar src={sigUser.image} name={sigUser.name} size={72} />
											<p className={styles.emptyTitle}>{sigUser.name}</p>
											{sigUser.description && <p className={styles.emptyText}>{String(sigUser.description).slice(0, 200)}</p>}
											<p className={styles.emptyText}>Write your first message below.</p>
										</div>
									)}
									{show?.hasMore === true && (
										<button type="button" className={styles.loadOlder} onClick={loadOlder} disabled={loadingOlder}>
											{loadingOlder ? "Loading…" : "Load earlier messages"}
										</button>
									)}
									{show && isFindExpertsDm(show) && <div className={styles.sourceNote}>This conversation started with a Find NGO/Lawyer request.</div>}
									{show &&
										groupByDay(show.messages).map((group) => (
											<React.Fragment key={group.key}>
												{group.label && <div className={styles.day}>{group.label}</div>}
												{group.items.map((item: any, index: number) => {
													const mine = isMine(item)
													const mid = String(item._id || item.tempId || `${group.key}-${index}`)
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
																onClick={mine ? () => (item.failed ? retry(item) : item.pending ? undefined : setMsgMenu(msgMenu === mid ? null : mid)) : undefined}
																role={mine ? "button" : undefined}
																tabIndex={mine ? 0 : undefined}
																aria-label={mine ? (item.failed ? "Not sent. Tap to send again" : "Message options") : undefined}
															>
																{item.type === "sponsored" && <span className={styles.label}>Expert needed</span>}
																{item.type === "advert" && <span className={styles.label}>Promoted</span>}
												{isAiReply(item) && (
													<span className={styles.aiLabel} title="Sent automatically by the organisation's AI">
														<Spark size={12} /> AI reply
													</span>
												)}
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
																{mine && item.failed && <span className={styles.failedNote}>Not sent · Tap to retry</span>}
															</div>
															{mine && !item.pending && !item.failed && msgMenu === mid && (
																<div className={styles.msgActions}>
																	<button type="button" className={styles.msgAction} onClick={() => deleteDm(showId, item._id)}>
																		Delete message
																	</button>
																</div>
															)}
														</div>
													)
												})}
											</React.Fragment>
										))}
									{isPeerTyping && (
										<div className={styles.typingBubble} aria-label={`${peerTyping || "Someone"} is typing`}>
											<i />
											<i />
											<i />
										</div>
									)}
								</div>
								{newPill && (
									<button type="button" className={styles.newPill} onClick={() => toBottom(true)}>
										New message ↓
									</button>
								)}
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
											<button type="button" onClick={() => unblockUser(showId)}>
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
												<button type="button" className={styles.primaryBtn} onClick={() => resolve(showId)}>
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
														const v = e.target.value
														setMessage(v)
														if (v.trim()) typingOut.current?.input()
														else typingOut.current?.stop()
													}}
													onBlur={() => typingOut.current?.stop()}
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
												disabled={!sendTo || (filesPreview.length === 0 && !String(message).trim())}
												onMouseDown={(e) => e.preventDefault() /* keep the keyboard open on phones */}
												onClick={sendCurrent}
												aria-label="Send"
											>
												<IconSend />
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

/** Green dot only when the server says this person is online right now; unknown shows nothing. */
function OnlineAvatar({ id, src, name, size }: { id?: string; src?: string; name?: string; size: number }) {
	const { online } = usePresence(id, socket)
	return (
		<span style={{ position: "relative", display: "inline-flex", flex: "none" }}>
			<Avatar src={src} name={name} size={size} />
			{online && <span className={styles.dot} aria-label="online" />}
		</span>
	)
}

/** Header status line: "<Name> is typing…", else "Online", else "Last seen …" when known, else nothing. */
function PeerStatus({ id, typingName }: { id?: string; typingName: string }) {
	const { online, lastSeen } = usePresence(id, socket)
	if (typingName)
		return (
			<span className={`${styles.convStatus} ${styles.convStatusOn} ${styles.typingLine}`} aria-live="polite">
				{typingName} is typing
				<TypingDots />
			</span>
		)
	if (online) return <span className={`${styles.convStatus} ${styles.convStatusOn}`}>Online</span>
	const seen = lastSeen ? lastSeenLabel(lastSeen) : ""
	return seen ? <span className={styles.convStatus}>{seen}</span> : null
}

const TypingDots = () => (
	<span className={styles.typingDots} aria-hidden="true">
		<i />
		<i />
		<i />
	</span>
)

type RowActions = { open: (item: any) => void; menu: (key: string) => void; closeMenu: () => void; read: (item: any) => void; unread: (item: any) => void; remove: (item: any) => void }

/** One conversation in the list. Memoised: it re-renders only when its own conversation, typing or menu changes. */
const ConversationRow = memo(function ConversationRow({
	item,
	activeId,
	selected,
	typing,
	menuOpen,
	act,
}: {
	item: any
	activeId: string
	selected: boolean
	typing: string
	menuOpen: boolean
	act: RowActions
}) {
	const key = dmIdOf(item)
	const otherId = otherIdOf(item, activeId)
	const other = otherUserOf(item, activeId)
	const last = item?.messages?.[item.messages.length - 1]
	const unread = unreadOf(item, activeId)
	const tags = conversationTags(item)
	const find = isFindExpertsDm(item)
	const mineLast = last && String(last.from || "") === activeId
	return (
		<div className={styles.menuWrap}>
			<button type="button" className={`${styles.row} ${selected ? styles.rowActive : ""}`} onClick={() => act.open(item)}>
				<OnlineAvatar id={otherId} src={other?.image} name={other?.name} size={52} />
				<span className={styles.rowBody}>
					<span className={styles.rowLine}>
						<span className={styles.rowName}>{other?.name || "People Power member"}</span>
						<span className={`${styles.rowTime} ${unread ? styles.rowTimeUnread : ""}`}>{listTime(lastActivity(item) || undefined)}</span>
					</span>
					<span className={styles.rowLine}>
						{typing ? (
							<span className={`${styles.rowPreview} ${styles.rowTyping}`}>typing…</span>
						) : (
							<span className={`${styles.rowPreview} ${unread ? styles.rowPreviewUnread : ""}`}>
								{last?.failed ? <span className={styles.rowFailed}>Not sent · </span> : last && mineLast ? "You: " : ""}
								{previewText(last) || "New conversation"}
							</span>
						)}
						{unread > 0 && <span className={styles.badge}>{unread}</span>}
					</span>
					{(find || tags) && (
						<span className={`${styles.rowLine} ${styles.rowTags}`}>
							{find && (
								<span className={styles.tag}>
									<IconShield /> via Find NGO/Lawyer
								</span>
							)}
							{tags && (
								<span className={styles.catTags}>
									<CategoryTags category={tags.category} subcategories={tags.subcategories} size="xs" max={find ? 1 : 2} />
								</span>
							)}
						</span>
					)}
				</span>
			</button>
			<span className={styles.rowMenuBtn}>
				<button type="button" className={styles.iconBtn} aria-label={`Options for ${other?.name || "conversation"}`} onClick={() => act.menu(key)}>
					<IconDots />
				</button>
			</span>
			{menuOpen && (
				<>
					<div className={styles.backdrop} onClick={act.closeMenu} />
					<div className={styles.menu} role="menu">
						{unread ? (
							<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { act.closeMenu(); act.read(item) }}>
								Mark as read
							</button>
						) : (
							<button type="button" role="menuitem" className={styles.menuItem} onClick={() => { act.closeMenu(); act.unread(item) }}>
								Mark as unread
							</button>
						)}
						<button type="button" role="menuitem" className={`${styles.menuItem} ${styles.menuDanger}`} onClick={() => { act.closeMenu(); act.remove(item) }}>
							Delete conversation
						</button>
					</div>
				</>
			)}
		</div>
	)
})

function Ticks({ item }: { item: any }) {
	if (item.failed)
		return (
			<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B42318" strokeWidth="2.4" strokeLinecap="round" aria-label="Not sent">
				<circle cx="12" cy="12" r="9" />
				<path d="M12 7v6M12 16.5v.5" />
			</svg>
		)
	if (item.pending)
		return (
			<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5B6B63" strokeWidth="2.2" strokeLinecap="round" aria-label="Sending">
				<circle cx="12" cy="12" r="9" />
				<path d="M12 7v5l3 2" />
			</svg>
		)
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
