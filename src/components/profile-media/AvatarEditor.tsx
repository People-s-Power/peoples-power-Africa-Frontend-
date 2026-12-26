import React, { useEffect, useState } from "react"
import styled from "styled-components"
import useImageEditor from "./useImageEditor"
import { MediaOwner, avatarSrc } from "utils/profileImages"

/**
 * Round profile picture / organisation logo. Shows a default picture when the stored value is a
 * placeholder ("Upload Image") or fails to load. With canEdit, a camera button opens
 * pick → Adjust → upload, and the new picture is pushed to the header, menu and Settings.
 */
type Props = {
	owner: MediaOwner | null
	src?: string | null
	canEdit?: boolean
	size?: number
	onChange?: (url: string) => void
	className?: string
}

const AvatarEditor = ({ owner, src, canEdit, size = 144, onChange, className = "" }: Props) => {
	const kind = owner?.kind || "user"
	const [current, setCurrent] = useState(String(src || ""))
	const [broken, setBroken] = useState(false)
	useEffect(() => {
		setCurrent(String(src || ""))
		setBroken(false)
	}, [src])

	const ed = useImageEditor({
		owner,
		target: "avatar",
		onSaved: (url) => {
			setCurrent(url)
			setBroken(false)
			onChange?.(url)
		},
	})

	const shown = broken ? avatarSrc("", kind) : avatarSrc(current, kind)

	return (
		<Wrap className={`pp-avatar-editor ${className}`} style={{ width: size, height: size }}>
			<div className="av-ring">
				<img src={shown} alt="" onError={() => setBroken(true)} />
			</div>
			{canEdit && owner?.id && (
				<button
					type="button"
					className="av-btn"
					onClick={ed.pick}
					disabled={ed.saving}
					aria-label={kind === "org" ? "Change logo" : "Change profile photo"}
					title={kind === "org" ? "Change logo" : "Change profile photo"}
				>
					{ed.saving ? (
						<i className="fas fa-spinner fa-spin" aria-hidden="true"></i>
					) : (
						<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
							<path
								fill="currentColor"
								d="M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9Zm3 5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"
							/>
						</svg>
					)}
				</button>
			)}
			{ed.input}
			{ed.modal}
		</Wrap>
	)
}

export default AvatarEditor

const Wrap = styled.div`
	position: relative;
	flex: none;
	.av-ring {
		width: 100%;
		height: 100%;
		border-radius: 999px;
		overflow: hidden;
		background: #fff;
		border: 4px solid #fff;
		box-shadow: 0 2px 10px rgba(0, 0, 0, 0.15);
		img {
			width: 100%;
			height: 100%;
			max-width: none;
			object-fit: cover;
			display: block;
		}
	}
	.av-btn {
		position: absolute;
		right: 4%;
		bottom: 4%;
		width: 38px;
		height: 38px;
		border-radius: 999px;
		border: 2px solid #fff;
		background: #18c73e;
		color: #111827;
		display: flex;
		align-items: center;
		justify-content: center;
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
		z-index: 5;
		svg,
		svg *,
		i {
			color: #111827;
		}
		&:hover {
			background: #12a833;
		}
	}
`
