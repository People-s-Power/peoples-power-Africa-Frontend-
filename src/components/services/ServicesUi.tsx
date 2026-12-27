/**
 * Shared look for the People Power services pages (/services, request, pay, My requests).
 * Brand: green #18C73E (hover #12A833), deep green #0B6E4F, tint #EBFFEB, border #8FE3A2, dark #00401c.
 * The site's global CSS sets colour and font size on EVERY element, so each text element here gets its own
 * colour and size; inline children of text blocks inherit them. No <header> elements (globally styled).
 */
import Link from "next/link"
import React from "react"
import styled from "styled-components"
import { ChipTone, DISCLAIMER, statusInfo, ServiceType } from "utils/ppServices"

export const Shell = styled.div`
	color: #111827;
	font-size: 15px;
	line-height: 1.5;
	p *, h1 *, h2 *, h3 *, h4 *, .inl * {
		color: inherit;
		font-size: inherit;
	}
	.wrap {
		max-width: 720px;
		margin: 0 auto;
		padding: 16px 16px 56px;
	}
	.wrap-wide {
		max-width: 1040px;
		margin: 0 auto;
		padding: 0 16px;
	}
	.crumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
		margin: 0 0 10px;
		font-size: 13px;
		color: #4b5563;
		a {
			color: #0b6e4f;
			font-size: 13px;
			font-weight: 600;
			text-decoration: none;
		}
		span {
			color: #6b7280;
			font-size: 13px;
		}
	}
	h1.pt {
		margin: 0 0 4px;
		font-size: 24px;
		line-height: 1.25;
		font-weight: 800;
		color: #00401c;
	}
	p.sub {
		margin: 0 0 16px;
		font-size: 14px;
		color: #4b5563;
	}
	.pcard {
		background: #fff;
		border: 1px solid #e5e7eb;
		border-radius: 14px;
		padding: 16px;
		margin: 0 0 14px;
		min-width: 0;
	}
	.pcard.tint {
		background: #ebffeb;
		border-color: #8fe3a2;
	}
	h2.ct {
		margin: 0 0 6px;
		line-height: 1.3;
		font-size: 17px;
		font-weight: 700;
		color: #00401c;
	}
	h3.cst {
		margin: 12px 0 6px;
		line-height: 1.3;
		font-size: 15px;
		font-weight: 700;
		color: #111827;
	}
	p.mut,
	.mut {
		margin: 0 0 8px;
		font-size: 13px;
		color: #4b5563;
	}
	p.body {
		margin: 0 0 10px;
		font-size: 15px;
		color: #1f2937;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.pbtn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 44px;
		padding: 0 20px;
		border: 0;
		border-radius: 999px;
		background: #18c73e;
		color: #111827;
		font-size: 15px;
		font-weight: 700;
		text-decoration: none;
		cursor: pointer;
		line-height: 1.2;
		text-align: center;
		&:hover,
		&:focus {
			background: #12a833;
			color: #111827;
			text-decoration: none;
		}
		&:disabled {
			opacity: 0.55;
			cursor: not-allowed;
		}
		&.dark {
			background: #0b6e4f;
			color: #fff;
			&:hover,
			&:focus {
				background: #095a41;
				color: #fff;
			}
		}
		&.ghost {
			background: #fff;
			color: #0b6e4f;
			border: 1.5px solid #0b6e4f;
			&:hover,
			&:focus {
				background: #ebffeb;
				color: #0b6e4f;
			}
		}
		&.danger {
			background: #fff;
			color: #b42318;
			border: 1.5px solid #f5c2bd;
			&:hover,
			&:focus {
				background: #fef2f2;
				color: #b42318;
			}
		}
		&.sm {
			min-height: 36px;
			padding: 0 14px;
			font-size: 13px;
		}
		&.block {
			display: flex;
			width: 100%;
		}
	}
	.btn-row {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 12px;
	}
	a.lnk {
		color: #0b6e4f;
		font-weight: 600;
		text-decoration: underline;
		&:hover,
		&:focus {
			color: #00401c;
		}
	}
	/* forms */
	.field {
		display: grid;
		gap: 4px;
		margin: 0 0 14px;
		min-width: 0;
	}
	.field > label,
	.lbl {
		margin: 0;
		font-size: 14px;
		font-weight: 600;
		color: #111827;
	}
	.opt {
		font-weight: 400;
		color: #6b7280;
		font-size: 13px;
	}
	.help {
		margin: 0;
		font-size: 12.5px;
		color: #6b7280;
	}
	.inp,
	select.inp,
	textarea.inp {
		width: 100%;
		min-width: 0;
		border: 1px solid #d1d5db;
		border-radius: 10px;
		padding: 10px 12px;
		font-size: 15px;
		color: #111827;
		background-color: #fff;
		&:focus {
			outline: none;
			border-color: #18c73e;
			box-shadow: 0 0 0 3px rgba(24, 199, 62, 0.18);
		}
	}
	textarea.inp {
		min-height: 110px;
		resize: vertical;
	}
	.err-msg {
		margin: 2px 0 0;
		font-size: 12.5px;
		color: #b42318;
	}
	.tiers {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
	}
	.tier {
		display: block;
		position: relative;
		margin: 0;
		padding: 12px;
		border: 1.5px solid #e5e7eb;
		border-radius: 12px;
		background: #fff;
		cursor: pointer;
		min-width: 0;
		input {
			position: absolute;
			opacity: 0;
			pointer-events: none;
		}
		b {
			display: block;
			font-size: 15px;
			color: #111827;
		}
		.price {
			display: block;
			margin-top: 2px;
			font-size: 17px;
			font-weight: 800;
			color: #0b6e4f;
		}
		small {
			display: block;
			font-size: 12.5px;
			color: #4b5563;
		}
		&.on {
			border-color: #18c73e;
			background: #ebffeb;
			box-shadow: 0 0 0 2px rgba(24, 199, 62, 0.25);
		}
	}
	.chk {
		display: flex;
		gap: 10px;
		align-items: flex-start;
		margin: 0 0 10px;
		font-size: 14px;
		color: #1f2937;
		cursor: pointer;
		input {
			flex: none;
			width: 20px;
			height: 20px;
			margin-top: 2px;
			accent-color: #0b6e4f;
			color: #0b6e4f; /* @tailwindcss/forms fills a ticked box with currentColor (blue by default) */
			border-radius: 4px;
		}
		span {
			font-size: 14px;
			color: #1f2937;
		}
		a {
			color: #0b6e4f;
			font-weight: 600;
			text-decoration: underline;
			font-size: 14px;
		}
	}
	.files {
		display: grid;
		gap: 6px;
		margin: 6px 0 0;
		padding: 0;
		list-style: none;
	}
	.file {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
		border: 1px solid #e5e7eb;
		border-radius: 10px;
		background: #f9fafb;
		min-width: 0;
		.fn {
			flex: 1;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			font-size: 13.5px;
			color: #111827;
		}
		.fs {
			flex: none;
			font-size: 12px;
			color: #6b7280;
		}
		a.fn {
			color: #0b6e4f;
			font-weight: 600;
			text-decoration: underline;
		}
		button {
			flex: none;
			border: 0;
			background: transparent;
			color: #b42318;
			font-size: 13px;
			font-weight: 600;
			padding: 4px 6px;
		}
	}
	/* status, notes */
	.palert {
		margin: 0 0 14px;
		padding: 12px 14px;
		border-radius: 12px;
		font-size: 14px;
		border: 1px solid;
		overflow-wrap: anywhere;
	}
	.palert.bad {
		background: #fef2f2;
		border-color: #f5c2bd;
		color: #991b1b;
	}
	.palert.good {
		background: #ebffeb;
		border-color: #8fe3a2;
		color: #00401c;
	}
	.palert.info {
		background: #f3f4f6;
		border-color: #e5e7eb;
		color: #374151;
	}
	.disclaimer {
		margin: 0;
		padding: 12px 14px;
		border-left: 4px solid #0b6e4f;
		background: #f3f8f5;
		border-radius: 8px;
		font-size: 13px;
		color: #1f2937;
		a {
			color: #0b6e4f;
			font-weight: 600;
			text-decoration: underline;
		}
	}
	.skel {
		height: 14px;
		border-radius: 6px;
		background: linear-gradient(90deg, #f3f4f6, #e5e7eb, #f3f4f6);
		background-size: 200% 100%;
		animation: ppsk 1.2s linear infinite;
		margin: 8px 0;
	}
	@keyframes ppsk {
		from {
			background-position: 200% 0;
		}
		to {
			background-position: -200% 0;
		}
	}
	.empty {
		text-align: center;
		padding: 28px 16px;
		.big {
			margin: 0 0 6px;
			font-size: 17px;
			font-weight: 700;
			color: #00401c;
		}
	}
	.kv {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
		margin: 0;
		dt {
			margin: 0;
			font-size: 12.5px;
			font-weight: 600;
			color: #6b7280;
			text-transform: uppercase;
			letter-spacing: 0.02em;
		}
		dd {
			margin: 2px 0 0;
			font-size: 15px;
			color: #111827;
			white-space: pre-wrap;
			overflow-wrap: anywhere;
		}
	}
	@media (min-width: 700px) {
		.wrap {
			padding-top: 24px;
		}
		h1.pt {
			font-size: 28px;
		}
		.pcard {
			padding: 20px;
		}
	}
`

const TONE: Record<ChipTone, { bg: string; fg: string; bd: string }> = {
	action: { bg: "#0B6E4F", fg: "#FFFFFF", bd: "#0B6E4F" },
	progress: { bg: "#EBFFEB", fg: "#0B6E4F", bd: "#8FE3A2" },
	done: { bg: "#18C73E", fg: "#111827", bd: "#18C73E" },
	muted: { bg: "#F3F4F6", fg: "#4B5563", bd: "#E5E7EB" },
}

export const StatusChip = ({ status, type }: { status: string; type?: ServiceType }): JSX.Element => {
	const s = statusInfo(status, type)
	const t = TONE[s.tone]
	return (
		<span
			style={{
				display: "inline-flex",
				alignItems: "center",
				padding: "3px 10px",
				borderRadius: 999,
				background: t.bg,
				color: t.fg,
				border: `1px solid ${t.bd}`,
				fontSize: 12.5,
				fontWeight: 700,
				lineHeight: 1.4,
				whiteSpace: "nowrap",
			}}
		>
			{s.label}
		</span>
	)
}

export const Disclaimer = ({ className = "" }: { className?: string }): JSX.Element => (
	<p className={`disclaimer ${className}`}>
		{DISCLAIMER} Read our{" "}
		<Link href="/terms">
			<a>Terms of Use</a>
		</Link>{" "}
		and{" "}
		<Link href="/privacy">
			<a>Privacy Policy</a>
		</Link>
		.
	</p>
)

export const Skeleton = ({ lines = 3 }: { lines?: number }): JSX.Element => (
	<div aria-busy="true" aria-label="Loading">
		{Array.from({ length: lines }).map((_, i) => (
			<div key={i} className="skel" style={{ width: `${90 - i * 15}%` }} />
		))}
	</div>
)

export const ErrorBox = ({ msg, onRetry }: { msg: string; onRetry?: () => void }): JSX.Element => (
	<div className="palert bad" role="alert">
		{msg}
		{onRetry && (
			<>
				{" "}
				<button type="button" className="pbtn sm ghost" style={{ marginLeft: 6, verticalAlign: "middle" }} onClick={onRetry}>
					Try again
				</button>
			</>
		)}
	</div>
)
