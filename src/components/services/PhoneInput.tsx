/**
 * Phone number with a country picker (every country and its calling code). The compact face shows the flag and
 * "+code"; the native <select> on top of it opens the full list (searchable by typing on desktop, the phone's own
 * picker on mobile). The member types the number as they normally would; utils/phone turns it into E.164.
 */
import React from "react"
import styled from "styled-components"
import { COUNTRIES, flag } from "utils/countries"

const PhoneInput = ({
	id,
	country,
	onCountry,
	value,
	onChange,
	onEnter,
	placeholder = "Mobile number",
	disabled,
}: {
	id: string
	/** ISO code ("NG", "US"), or "" for none picked yet. */
	country: string
	onCountry: (code: string) => void
	value: string
	onChange: (v: string) => void
	onEnter?: () => void
	placeholder?: string
	disabled?: boolean
}): JSX.Element => {
	const c = COUNTRIES.find((x) => x.code === country)
	return (
		<Wrap className="pp-phone">
			<span className="pp-cc">
				<span className="pp-cc-face" aria-hidden="true">
					{c ? (
						<>
							<span className="pp-flag">{flag(c.code)}</span>
							<span className="pp-dial">+{c.dial}</span>
						</>
					) : (
						<span className="pp-dial">Country</span>
					)}
					<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
						<path d="m6 9 6 6 6-6" />
					</svg>
				</span>
				<select
					id={`${id}-country`}
					aria-label="Country calling code"
					value={country}
					disabled={disabled}
					onChange={(e) => onCountry(e.target.value)}
				>
					<option value="">Choose your country</option>
					{COUNTRIES.map((x) => (
						<option key={x.code} value={x.code}>
							{x.name} (+{x.dial})
						</option>
					))}
				</select>
			</span>
			<input
				id={id}
				type="tel"
				inputMode="tel"
				autoComplete="tel-national"
				placeholder={placeholder}
				value={value}
				disabled={disabled}
				onChange={(e) => onChange(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Enter" && onEnter) {
						e.preventDefault()
						onEnter()
					}
				}}
			/>
		</Wrap>
	)
}

export default PhoneInput

const Wrap = styled.div`
	display: flex;
	align-items: stretch;
	width: 100%;
	min-width: 0;
	border: 1px solid #d1d5db;
	border-radius: 10px;
	overflow: hidden;
	background-color: #fff;
	&:focus-within {
		border-color: #18c73e;
		box-shadow: 0 0 0 3px rgba(24, 199, 62, 0.18);
	}
	.pp-cc {
		position: relative;
		display: flex;
		flex: none;
		background-color: #f3f4f6;
		border-right: 1px solid #e5e7eb;
	}
	.pp-cc-face {
		display: flex;
		align-items: center;
		gap: 5px;
		padding: 0 9px 0 10px;
		color: #374151;
		pointer-events: none;
		svg,
		svg * {
			color: #4b5563;
		}
	}
	.pp-flag {
		font-size: 18px;
		line-height: 1;
	}
	.pp-dial {
		font-size: 14px;
		font-weight: 600;
		color: #374151;
		white-space: nowrap;
	}
	select {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		opacity: 0;
		cursor: pointer;
		font-size: 16px;
	}
	input {
		flex: 1;
		min-width: 0;
		border: 0;
		outline: none;
		padding: 10px 10px;
		font-size: 15px;
		color: #111827;
		background-color: #fff;
	}
`
