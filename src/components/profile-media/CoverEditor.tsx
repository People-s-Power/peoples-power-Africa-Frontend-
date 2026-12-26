import React, { useEffect, useRef, useState } from "react"
import styled from "styled-components"
import useImageEditor from "./useImageEditor"
import { DEFAULT_ORG_COVER, MediaOwner, isCorsFriendly, isUsableImage } from "utils/profileImages"

/**
 * Cover photo for a member or organisation profile.
 * Everyone sees the cover (or a People Power green placeholder when there is none or it fails to load).
 * The owner (own profile / organisation admins: pass canEdit) gets an "Edit cover" button with
 * Choose new photo · Adjust · Remove cover. New photos always go through the Adjust step, and the
 * cropped picture is what gets uploaded.
 */
type Props = {
	owner: MediaOwner | null
	src?: string | null
	canEdit?: boolean
	/** New stored URL ("" when a member's cover was removed). */
	onChange?: (url: string) => void
	/** "page": full-width banner on profile pages; "panel": rounded card in Settings. */
	variant?: "page" | "panel"
	className?: string
}

const CoverEditor = ({ owner, src, canEdit, onChange, variant = "page", className = "" }: Props) => {
	const [current, setCurrent] = useState(String(src || ""))
	const [broken, setBroken] = useState(false)
	const [menu, setMenu] = useState(false)
	const [confirmRemove, setConfirmRemove] = useState(false)
	const wrapRef = useRef<HTMLDivElement>(null)

	useEffect(() => {
		setCurrent(String(src || ""))
		setBroken(false)
	}, [src])

	const ed = useImageEditor({
		owner,
		target: "cover",
		onSaved: (url) => {
			setCurrent(url)
			setBroken(false)
			onChange?.(url)
		},
	})

	// Close the menu on an outside tap.
	useEffect(() => {
		if (!menu) return
		const off = (e: Event) => wrapRef.current && !wrapRef.current.contains(e.target as Node) && setMenu(false)
		document.addEventListener("pointerdown", off)
		return () => document.removeEventListener("pointerdown", off)
	}, [menu])

	const isOrg = owner?.kind === "org"
	const shown = isUsableImage(current) && !broken
	const custom = shown && !(isOrg && current === DEFAULT_ORG_COVER)
	const cors = isCorsFriendly(current)

	return (
		<Wrap ref={wrapRef} className={`pp-cover cv-${variant} ${className}`}>
			<div className="cv-frame">
				{shown ? (
					<img src={current} crossOrigin={cors ? "anonymous" : undefined} alt="" onError={() => setBroken(true)} />
				) : (
					<div className="cv-empty" aria-hidden="true">
						<img src="/images/logo.svg" alt="" />
					</div>
				)}
				{canEdit && owner?.id && (
					<div className="cv-ctrl">
						<button
							type="button"
							className="cv-btn"
							aria-haspopup="menu"
							aria-expanded={menu}
							disabled={ed.saving}
							onClick={() => (custom || shown ? setMenu((m) => !m) : ed.pick())}
						>
							<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
								<path
									fill="currentColor"
									d="M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9Zm3 5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"
								/>
							</svg>
							<span>{ed.saving ? "Saving…" : shown ? "Edit cover" : "Add cover"}</span>
						</button>
						{menu && (
							<div className="cv-menu" role="menu">
								<button
									type="button"
									role="menuitem"
									onClick={() => {
										setMenu(false)
										ed.pick()
									}}
								>
									<i className="fas fa-image" aria-hidden="true"></i> Choose new photo
								</button>
								{shown && cors && (
									<button
										type="button"
										role="menuitem"
										onClick={() => {
											setMenu(false)
											ed.adjustExisting(current)
										}}
									>
										<i className="fas fa-crop-alt" aria-hidden="true"></i> Adjust
									</button>
								)}
								{custom && (
									<button
										type="button"
										role="menuitem"
										className="danger"
										onClick={() => {
											setMenu(false)
											setConfirmRemove(true)
										}}
									>
										<i className="fas fa-trash-alt" aria-hidden="true"></i> Remove cover
									</button>
								)}
							</div>
						)}
					</div>
				)}
			</div>
			{canEdit && ed.error && !confirmRemove && (
				<p className="cv-err" role="alert">
					{ed.error}
				</p>
			)}
			{ed.input}
			{ed.modal}
			{confirmRemove && (
				<Confirm role="dialog" aria-modal="true" aria-label="Remove cover photo" onMouseDown={(e) => e.target === e.currentTarget && !ed.saving && setConfirmRemove(false)}>
					<div className="cf-box">
						<b>Remove cover photo?</b>
						<p>
							{isOrg
								? "The organisation's page will show the standard People Power cover instead."
								: "Your profile will show the plain People Power cover instead."}
						</p>
						{ed.error && (
							<p className="cf-err" role="alert">
								{ed.error}
							</p>
						)}
						<div className="cf-btns">
							<button type="button" className="cf-ghost" disabled={ed.saving} onClick={() => setConfirmRemove(false)}>
								Cancel
							</button>
							<button
								type="button"
								className="cf-del"
								disabled={ed.saving}
								onClick={async () => {
									if (await ed.remove()) setConfirmRemove(false)
								}}
							>
								{ed.saving ? "Removing…" : "Remove"}
							</button>
						</div>
					</div>
				</Confirm>
			)}
		</Wrap>
	)
}

export default CoverEditor

const Wrap = styled.div`
	position: relative;
	width: 100%;

	.cv-frame {
		position: relative;
		width: 100%;
		aspect-ratio: 3 / 1;
		max-height: 340px;
		overflow: visible;
		background: #e5e7eb;
	}
	&.cv-panel .cv-frame {
		border-radius: 12px;
	}
	.cv-frame > img,
	.cv-empty {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		max-width: none;
		object-fit: cover;
	}
	&.cv-panel .cv-frame > img,
	&.cv-panel .cv-empty {
		border-radius: 12px;
	}
	.cv-empty {
		display: flex;
		align-items: center;
		justify-content: center;
		background: linear-gradient(135deg, #0b6e4f 0%, #18c73e 100%);
		img {
			width: 64px;
			height: 64px;
			opacity: 0.25;
			filter: brightness(0) invert(1);
		}
	}
	.cv-ctrl {
		position: absolute;
		right: 12px;
		bottom: 12px;
		z-index: 40;
	}
	.cv-btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 36px;
		padding: 0 14px;
		border-radius: 999px;
		border: 0;
		background: rgba(255, 255, 255, 0.94);
		color: #111827;
		font-weight: 600;
		font-size: 0.875rem;
		box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
		span,
		svg,
		svg * {
			color: #111827;
		}
		&:hover {
			background: #ffffff;
		}
		&:disabled {
			opacity: 0.7;
		}
	}
	.cv-menu {
		position: absolute;
		right: 0;
		top: calc(100% + 6px);
		min-width: 200px;
		background: #fff;
		border-radius: 12px;
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
		padding: 6px;
		display: flex;
		flex-direction: column;
		button {
			display: flex;
			align-items: center;
			gap: 10px;
			width: 100%;
			text-align: left;
			padding: 10px 12px;
			border: 0;
			border-radius: 8px;
			background: transparent;
			color: #111827;
			font-size: 0.9rem;
			i {
				width: 16px;
				color: #111111;
			}
			&:hover {
				background: #f3f4f6;
			}
			&.danger,
			&.danger i {
				color: #dc2626;
			}
		}
	}
	.cv-err {
		margin: 8px 0 0;
		padding: 8px 10px;
		border-radius: 8px;
		background: #fef2f2;
		color: #b91c1c;
		font-size: 0.875rem;
	}
	@media (max-width: 700px) {
		.cv-ctrl {
			right: 8px;
			bottom: 8px;
		}
		.cv-btn {
			min-height: 32px;
			padding: 0 12px;
			font-size: 0.8rem;
		}
	}
`

const Confirm = styled.div`
	position: fixed;
	inset: 0;
	z-index: 2000;
	background: rgba(17, 24, 39, 0.55);
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16px;
	.cf-box {
		width: 100%;
		max-width: 380px;
		background: #fff;
		border-radius: 16px;
		padding: 18px;
		color: #111827;
		b {
			font-size: 1.05rem;
			color: #111827;
		}
		p {
			margin: 8px 0 0;
			color: #4b5563;
			font-size: 0.9rem;
		}
		.cf-err {
			padding: 8px 10px;
			border-radius: 8px;
			background: #fef2f2;
			color: #b91c1c;
		}
	}
	.cf-btns {
		display: flex;
		justify-content: flex-end;
		gap: 10px;
		margin-top: 16px;
		button {
			min-height: 40px;
			padding: 0 18px;
			border-radius: 999px;
			font-weight: 600;
		}
		.cf-ghost {
			border: 1px solid #d1d5db;
			background: #fff;
			color: #111827;
		}
		.cf-del {
			border: 0;
			background: #dc2626;
			color: #ffffff;
		}
	}
`
