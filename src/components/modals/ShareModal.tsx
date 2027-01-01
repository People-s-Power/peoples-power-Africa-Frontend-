import { Modal, Popover, Whisper } from "rsuite"
import React, { useState, useEffect } from "react"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import { toast } from "react-toastify"
import AdvertsComp from "components/AdvertsCard"
import EventsCard from "components/EventsCard"
import PetitionComp from "components/PetitionCard"
import VictoryCard from "components/VictoryCard"
import CampComp from "components/CampComp"
import Updates from "components/updates"
import { useActingProfile } from "hooks/use-acting-profile"
import { interactionMessage, LOGIN_MESSAGE, shareTargetOf, shareToTimeline } from "utils/interactions"

const ShareModal = ({ open, handelClick, single, onShared }: { open: boolean; handelClick(): void; single: any; onShared?: () => void }) => {
	const author = useRecoilValue(UserAtom)
	const { actor, orgs } = useActingProfile()
	const [active, setActive] = useState<any>(null)
	const [loading, setLoading] = useState(false)
	const [body, setBody] = useState("")
	const [error, setError] = useState("")

	// Start from the profile the member is acting as each time the box opens.
	useEffect(() => {
		if (!open) return
		setActive(actor)
		setError("")
	}, [open, actor?.id])

	const handleSubmit = async () => {
		if (loading) return
		if (!active) {
			setError(LOGIN_MESSAGE)
			return
		}
		setLoading(true)
		setError("")
		try {
			const id = String(active._id || active.id)
			await shareToTimeline(single, body, { id, type: id === String(author?.id) ? "user" : "org" })
			handelClick()
			setBody("")
			toast.success("Shared to your timeline")
			onShared?.()
		} catch (err) {
			setError(interactionMessage(err, "We couldn't share this. Please try again."))
		} finally {
			setLoading(false)
		}
	}

	const speaker = (
		<Popover>
			<div onClick={() => setActive(author)} className="flex m-1">
				<img src={author?.image} className="w-10 h-10 rounded-full mr-4" alt="" />
				<div className="text-sm my-auto">{author?.name}</div>
			</div>
			{orgs?.map((org: any, index: number) => (
				<div onClick={() => setActive(org)} key={index} className="flex m-1">
					<img src={org?.image} className="w-8 h-8 rounded-full mr-4" alt="" />
					<div className="text-sm my-auto">{org?.name}</div>
				</div>
			))}
		</Popover>
	)

	return (
		<div>
			<Modal open={open} onClose={handelClick}>
				<Modal.Header>
					<div className="border-b border-gray-200 p-3 w-full flex justify-between">
						<Modal.Title>Share your thought</Modal.Title>
						<button onClick={handleSubmit} disabled={loading} className="p-1 bg-warning text-white rounded-sm w-20">
							{loading ? "Sharing..." : "Share"}
						</button>
					</div>
				</Modal.Header>
				<Modal.Body>
					{error ? (
						<div role="alert" className="mb-3 rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-700">
							{error}
						</div>
					) : null}
					<Whisper placement="bottom" trigger="click" speaker={speaker}>
						<div className="flex">
							<img src={active?.image} className="w-10 h-10 rounded-full mr-4" alt="" />
							<div className="text-sm my-auto">{active?.name}</div>
						</div>
					</Whisper>

					<textarea
						value={body}
						onChange={(e) => setBody(e.target.value)}
						name=""
						className="w-full h-8 border border-white text-sm"
						placeholder={"Write your thought about this " + shareTargetOf(single).kind + "..."}
					></textarea>
				</Modal.Body>
				<div>
					{(() => {
						// A share of a share: the card would need the full original item.
						if (single.itemId && single.itemType) return <div className="p-3 border rounded-md text-sm">{single.itemBody}</div>
						switch (single.__typename) {
							case "Advert":
								return (
									<div>
										<AdvertsComp advert={single} />
									</div>
								)
							case "Event":
								return (
									<div>
										<EventsCard event={single} />
									</div>
								)
							case "Petition":
								return (
									<div>
										<PetitionComp petition={single} />
									</div>
								)
							case "Victory":
								return (
									<div>
										<VictoryCard post={single} />
									</div>
								)
							case "Post":
								return (
									<div>
										<CampComp post={single} />
									</div>
								)
							case "Update":
								return (
									<div>
										<Updates updates={single} />
									</div>
								)
						}
					})()}
				</div>
			</Modal>
		</div>
	)
}

export default ShareModal
