import React, { useEffect, useMemo, useState } from "react"
import FrontLayout from "layout/FrontLayout"
import axios from "axios"
import { print } from "graphql"
import Link from "next/link"
import { useRouter } from "next/router"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { SERVER_URL } from "utils/constants"
import { CONNECTIONS, FOLLOW, UNFOLLOW, FOLLOWERS, FOLLOWING } from "apollo/queries/generalQuery"
import { toast } from "react-toastify"
import { interactionMessage, runInteraction } from "utils/interactions"

/**
 * My Network: people you may know, your followers and the people you follow,
 * with Follow / Follow back / Unfollow on every card so users can build a following.
 */

type Person = { _id: string; name?: string; image?: string; description?: string; followers?: string[] }
type Tab = "connect" | "followers" | "following"

const PAGE = 24
const AVATAR = "/images/default-avatar.svg"

async function gql(query: any, variables: any) {
	const { data } = await axios.post(SERVER_URL + "/graphql", { query: print(query), variables })
	return data?.data || {}
}

/** Profile text that is real, not the sign-up placeholder ("Fill this in!!!"). */
const realBio = (d?: string) => !!d && d.trim().length >= 12 && /[a-z]{3,}\s+[a-z]{2,}/i.test(d) && !/^fill this in/i.test(d.trim())

/** Drop broken records (no id or no real name) and duplicates. */
function clean(list: any[]): Person[] {
	const seen = new Set<string>()
	return (list || []).filter((p: any) => {
		const id = p?._id && String(p._id)
		if (!id || seen.has(id) || !p?.name || !/[a-z]/i.test(p.name)) return false
		seen.add(id)
		return true
	})
}

const MyNetwork = () => {
	const { query, push } = useRouter()
	const author = useRecoilValue(UserAtom)
	const myId = (author as any)?.id || (author as any)?._id
	const [tab, setTab] = useState<Tab>("connect")
	const [suggested, setSuggested] = useState<Person[]>([])
	const [followers, setFollowers] = useState<Person[]>([])
	const [following, setFollowing] = useState<Person[]>([])
	const [loading, setLoading] = useState(true)
	const [search, setSearch] = useState("")
	const [shown, setShown] = useState(PAGE)

	useEffect(() => {
		if (query.page === "followers" || query.page === "following" || query.page === "connect") setTab(query.page as Tab)
	}, [query.page])

	const load = async () => {
		if (!myId) return
		setLoading(true)
		// Each list shows as soon as it arrives (people-you-may-know is the slow one).
		const followersP = gql(FOLLOWERS, { userId: myId }).then((d) => setFollowers(clean(d.getUserFollowers))).catch(() => undefined)
		const followingP = gql(FOLLOWING, { userId: myId }).then((d) => setFollowing(clean(d.getUserFollowing))).catch(() => undefined)
		const suggestedP = gql(CONNECTIONS, { authorId: myId }).then((d) => setSuggested(clean(d.connections))).catch(() => undefined)
		await Promise.all([followersP, followingP, suggestedP])
		setLoading(false)
	}
	useEffect(() => {
		load()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [myId])

	const followingIds = useMemo(() => new Set(following.map((p) => String(p._id))), [following])

	// This page manages the member's own network, whichever account is active.
	const change = async (p: Person, on: boolean) => {
		const before = following
		setFollowing((prev) => (on ? [p, ...prev.filter((x) => String(x._id) !== String(p._id))] : prev.filter((x) => String(x._id) !== String(p._id))))
		const fallback = `We couldn't ${on ? "follow" : "unfollow"} ${p.name || "this profile"}. Please try again.`
		const me = { id: String(myId), type: "user" as const }
		try {
			if (on) await runInteraction(FOLLOW, "follow", { followerId: me.id, followId: p._id }, me, fallback)
			else await runInteraction(UNFOLLOW, "unfollow", { followerId: me.id, unfollowId: p._id }, me, fallback)
		} catch (e) {
			setFollowing(before)
			toast.error(interactionMessage(e, fallback), { toastId: "interaction-follow" })
		}
	}
	const follow = (p: Person) => change(p, true)
	const unfollow = (p: Person) => change(p, false)

	// Suggestions: not you, not already followed. Real profiles (photo, description) and
	// people with more followers first, so the first cards are worth following.
	const score = (p: Person) =>
		(p.followers?.length || 0) * 2 + (p.image && !/default|avatar/i.test(p.image) ? 2 : 0) + (realBio(p.description) ? 3 : 0)
	const suggestions = useMemo(
		() =>
			suggested
				.filter((p) => String(p._id) !== String(myId) && !followingIds.has(String(p._id)))
				.sort((a, b) => score(b) - score(a)),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[suggested, followingIds, myId]
	)

	const list = tab === "connect" ? suggestions : tab === "followers" ? followers : following
	const q = search.trim().toLowerCase()
	const filtered = q ? list.filter((p) => (p.name || "").toLowerCase().includes(q) || (p.description || "").toLowerCase().includes(q)) : list

	const tabs: { key: Tab; label: string; count?: number }[] = [
		{ key: "connect", label: "People you may know" },
		{ key: "followers", label: "Followers", count: followers.length },
		{ key: "following", label: "Following", count: following.length },
	]
	const pick = (t: Tab) => {
		setTab(t)
		setShown(PAGE)
		push({ pathname: "/connection", query: { page: t } }, undefined, { shallow: true })
	}

	if (!author) {
		return (
			<FrontLayout showFooter={false}>
				<div className="max-w-xl mx-auto p-8 text-center">
					<h1 className="text-2xl font-bold mb-3">My Network</h1>
					<p className="text-sm mb-6">Sign in to see your followers, the people you follow and people you may know.</p>
					<Link href="/login">
						<a className="bg-warning text-white rounded-md px-6 py-2">Sign in</a>
					</Link>
				</div>
			</FrontLayout>
		)
	}

	return (
		<FrontLayout showFooter={false}>
			<div className="lg:mx-32 p-4 lg:p-6">
				<h1 className="text-2xl font-bold">My Network</h1>
				<p className="text-sm text-gray-600 mt-1 mb-4">
					Follow people to see their posts and petitions, and grow the support base for your own.
				</p>

				<div className="flex flex-wrap gap-2 mb-4">
					{tabs.map((t) => (
						<button
							key={t.key}
							onClick={() => pick(t.key)}
							className={`px-4 py-2 rounded-full text-sm border ${tab === t.key ? "bg-warning text-white border-warning" : "bg-white border-gray-300"}`}
						>
							{t.label}
							{typeof t.count === "number" ? ` (${t.count})` : ""}
						</button>
					))}
				</div>

				<input
					type="search"
					value={search}
					onChange={(e) => {
						setSearch(e.target.value)
						setShown(PAGE)
					}}
					className="p-3 w-full lg:w-96 rounded-full border border-gray-300 text-sm mb-4"
					placeholder={`Search ${tab === "connect" ? "people" : tab}`}
					aria-label="Search my network"
				/>

				{loading && !list.length ? (
					<div className="text-sm text-gray-600 py-10 text-center">Loading your network…</div>
				) : !filtered.length ? (
					<div className="text-sm text-gray-600 py-10 text-center">
						{q
							? "No one matches your search."
							: tab === "followers"
							? "No followers yet. Share your posts and petitions so people can find and follow you."
							: tab === "following"
							? "You are not following anyone yet. Start with People you may know."
							: "No suggestions right now."}
					</div>
				) : (
					<>
						<div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
							{filtered.slice(0, shown).map((p) => {
								const isFollowing = followingIds.has(String(p._id))
								return (
									<div key={p._id} className="border border-gray-200 rounded-xl bg-white p-4 text-center flex flex-col">
										<Link href={`/user?page=${p._id}`}>
											<a className="block">
												<img
													src={p.image || AVATAR}
													onError={(e) => ((e.target as HTMLImageElement).src = AVATAR)}
													className="w-16 h-16 mx-auto rounded-full object-cover"
													alt=""
												/>
												<div className="text-sm font-semibold mt-2 break-words">{p.name}</div>
											</a>
										</Link>
										{p.followers?.length ? (
											<div className="text-xs text-gray-600 mt-1">
												{p.followers.length} follower{p.followers.length === 1 ? "" : "s"}
											</div>
										) : null}
										{realBio(p.description) ? <p className="text-xs text-gray-700 mt-1 line-clamp-2">{(p.description as string).slice(0, 90)}</p> : null}
										<div className="mt-auto pt-3 flex flex-col gap-2">
											{isFollowing ? (
												<button onClick={() => unfollow(p)} className="text-xs border border-gray-400 rounded-full py-1.5">
													Following · Unfollow
												</button>
											) : (
												<button onClick={() => follow(p)} className="text-xs bg-warning text-white rounded-full py-1.5">
													{tab === "followers" ? "Follow back" : "+ Follow"}
												</button>
											)}
											{tab !== "connect" ? (
												<Link href={`/messages?page=${p._id}`}>
													<a className="text-xs border border-warning rounded-full py-1.5">Message</a>
												</Link>
											) : null}
										</div>
									</div>
								)
							})}
						</div>
						{filtered.length > shown ? (
							<div className="text-center my-6">
								<button onClick={() => setShown((n) => n + PAGE)} className="border border-warning rounded-full px-6 py-2 text-sm">
									Show more ({filtered.length - shown} more)
								</button>
							</div>
						) : null}
					</>
				)}
			</div>
		</FrontLayout>
	)
}

export default MyNetwork
