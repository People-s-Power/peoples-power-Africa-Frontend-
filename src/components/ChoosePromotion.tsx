import { UserAtom } from "atoms/UserAtom"
import router, { useRouter } from "next/router"
import React from "react"
import { useRecoilValue } from "recoil"
import { Modal } from "rsuite"

/** "Promote now" on /promote: choose views or signatures, then the promotion steps open. */
const ChoosePromotion = ({ show, onHide }: { show: boolean; onHide(): void }): JSX.Element => {
	const user = useRecoilValue(UserAtom)
	const { query } = useRouter()
	const slug = encodeURIComponent(String(query?.slug || ""))
	const card: React.CSSProperties = {
		display: "flex",
		gap: 12,
		alignItems: "flex-start",
		width: "100%",
		textAlign: "left",
		border: "1.5px solid #e3ebe6",
		borderRadius: 14,
		padding: 14,
		background: "#fff",
		cursor: "pointer",
		marginTop: 10,
	}
	return (
		<Modal open={show} onClose={onHide} backdrop={true} size="xs">
			<Modal.Header closeButton>
				<Modal.Title>
					<span style={{ fontWeight: 800, color: "#00401C" }}>What do you want to promote?</span>
				</Modal.Title>
			</Modal.Header>
			<Modal.Body>
				<p style={{ color: "#5b6b63", margin: 0 }}>{user?.firstName ? `${user.firstName}, choose` : "Choose"} what you want more of. You pick the audience next.</p>
				<button type="button" style={card} onClick={() => router.push(`/promote?slug=${slug}&view=true`)} data-testid="choose-views">
					<span style={{ fontSize: 24 }} aria-hidden="true">
						👁
					</span>
					<span>
						<b style={{ display: "block", color: "#00401C", fontSize: 15 }}>Promote views</b>
						<small style={{ color: "#5b6b63", fontSize: 13 }}>Show your petition in the feeds of the people you choose, marked Promoted.</small>
					</span>
				</button>
				<button type="button" style={card} onClick={() => router.push(`/promote?slug=${slug}&endorse=true`)} data-testid="choose-endorse">
					<span style={{ fontSize: 24 }} aria-hidden="true">
						✍️
					</span>
					<span>
						<b style={{ display: "block", color: "#00401C", fontSize: 15 }}>Promote endorsements</b>
						<small style={{ color: "#5b6b63", fontSize: 13 }}>Ask the people you choose to sign. You pay for the signatures it brings in.</small>
					</span>
				</button>
			</Modal.Body>
			<Modal.Footer>
				<button
					type="button"
					onClick={() => router.push(`/campaigns/share?slug=${slug}`)}
					style={{ background: "none", border: 0, color: "#5b6b63", fontWeight: 600, textDecoration: "underline", minHeight: 40, cursor: "pointer" }}
				>
					Not now
				</button>
			</Modal.Footer>
		</Modal>
	)
}

export default ChoosePromotion
