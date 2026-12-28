import { UserAtom } from "atoms/UserAtom"
import router, { useRouter } from "next/router"
import React from "react"
import { useRecoilValue } from "recoil"
import { Modal } from "rsuite"

/** "I will promote later" on /promote: one reminder of why, then share or promote now. */
const PromoteModalComp = ({ show, onHide }: { show: boolean; onHide(): void }): JSX.Element => {
	const user = useRecoilValue(UserAtom)
	const { query } = useRouter()
	const slug = encodeURIComponent(String(query?.slug || ""))
	return (
		<Modal open={show} onClose={onHide} backdrop={true} size="xs">
			<Modal.Header closeButton>
				<Modal.Title>
					<span style={{ fontWeight: 800, color: "#00401C" }}>Promote later?</span>
				</Modal.Title>
			</Modal.Header>
			<Modal.Body>
				<p style={{ color: "#00401C", margin: 0, lineHeight: 1.5 }}>
					{user?.firstName ? `${user.firstName}, are` : "Are"} you sure you don&apos;t want to promote this campaign now? Promoting it helps you gain more supporters who will add their
					voices to your campaign.
				</p>
			</Modal.Body>
			<Modal.Footer>
				<div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
					<button
						type="button"
						onClick={() => router.push(`/campaigns/share?slug=${slug}`)}
						style={{ background: "#fff", border: "1.5px solid #cfe3d8", color: "#0B6E4F", fontWeight: 700, borderRadius: 10, minHeight: 44, padding: "0 16px", cursor: "pointer" }}
					>
						Not now, share it
					</button>
					<button
						type="button"
						onClick={() => router.push(`/promote?slug=${slug}&view=true`)}
						style={{ background: "#0B6E4F", border: 0, color: "#fff", fontWeight: 700, borderRadius: 10, minHeight: 44, padding: "0 16px", cursor: "pointer" }}
					>
						Promote now
					</button>
				</div>
			</Modal.Footer>
		</Modal>
	)
}

export default PromoteModalComp
