import React, { useEffect, useRef, useState } from "react"
import { MIN_PASSWORD, OTP_LENGTH, passwordStrength } from "utils/authFlow"

/**
 * Accessible building blocks for the auth and onboarding forms: labelled inputs with
 * inline errors (aria-invalid + aria-describedby), a show/hide password field with an
 * optional strength hint, a big primary button with a spinner, a polite live alert,
 * and a one-time-code input that auto-advances and accepts a pasted code.
 */

type FieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange"> & {
	id: string
	label: string
	value: string
	onChange: (value: string) => void
	error?: string
	hint?: React.ReactNode
	trailing?: React.ReactNode
}

export function TextField({ id, label, value, onChange, error, hint, trailing, className = "", ...rest }: FieldProps): JSX.Element {
	const describedBy = [error ? `${id}-error` : "", hint ? `${id}-hint` : ""].filter(Boolean).join(" ") || undefined
	return (
		<div className={`mb-[16px] ${className}`}>
			<label htmlFor={id} className="mb-1.5 block text-[14px] font-semibold text-[#1f2d24]">
				{label}
			</label>
			<div className="relative">
				<input
					id={id}
					name={rest.name || id}
					value={value}
					onChange={(e) => onChange(e.target.value)}
					aria-invalid={error ? true : undefined}
					aria-describedby={describedBy}
					className={`pp-auth-input block h-12 w-full rounded-xl border-[1px] bg-white px-[16px] text-[16px] text-[#0b2b16] placeholder:text-gray-400  transition focus:outline-none ${
						trailing ? "pr-14" : ""
					} ${error ? "border-[#d93025] focus:border-[#d93025]" : "border-gray-300 focus:border-[#18C73E]"}`}
					{...rest}
				/>
				{trailing && <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>}
			</div>
			{hint && !error && (
				<div id={`${id}-hint`} className="mt-1.5 text-[13px] text-gray-600">
					{hint}
				</div>
			)}
			{error && (
				<p id={`${id}-error`} className="mb-0 mt-1.5 flex items-start text-[13px] font-medium text-[#b3261e]" style={{ gap: 6 }}>
					<svg className="mt-[2px] flex-none" width="14" height="14" viewBox="0 0 16 16" fill="#b3261e" aria-hidden="true">
						<path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm.75 10.5h-1.5V10h1.5v1.5zm0-3h-1.5v-4h1.5v4z" />
					</svg>
					<span className="text-[#b3261e]">{error}</span>
				</p>
			)}
		</div>
	)
}

type PasswordProps = Omit<FieldProps, "type" | "trailing"> & { showStrength?: boolean }

export function PasswordField({ showStrength = false, hint, ...props }: PasswordProps): JSX.Element {
	const [shown, setShown] = useState(false)
	const strength = passwordStrength(props.value)
	const colours = ["bg-gray-200", "bg-[#d93025]", "bg-[#f29900]", "bg-[#7cc96b]", "bg-[#18C73E]"]
	const strengthHint = showStrength ? (
		<div aria-live="polite">
			<div className="mb-1 flex gap-1" aria-hidden="true">
				{[1, 2, 3, 4].map((i) => (
					<span key={i} className={`h-1 flex-1 rounded-full transition-colors ${props.value && strength.score >= i ? colours[strength.score] : "bg-gray-200"}`} />
				))}
			</div>
			<span className="text-gray-600">
				{strength.label && <strong className="font-semibold text-[#1f2d24]">{strength.label}. </strong>}
				{strength.hint}
			</span>
		</div>
	) : (
		hint
	)
	return (
		<TextField
			{...props}
			type={shown ? "text" : "password"}
			hint={strengthHint}
			trailing={
				<button
					type="button"
					onClick={() => setShown((s) => !s)}
					className="pp-auth-icon-btn inline-flex h-10 min-w-[44px] items-center justify-center rounded-lg px-2 text-[13px] font-semibold text-[#0d7a2a]"
					aria-label={shown ? "Hide password" : "Show password"}
					aria-pressed={shown}
					aria-controls={props.id}
				>
					<span className="text-[#0d7a2a]">{shown ? "Hide" : "Show"}</span>
				</button>
			}
		/>
	)
}

export function PrimaryButton({ loading, children, className = "", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }): JSX.Element {
	return (
		<button
			type="submit"
			{...rest}
			disabled={loading || rest.disabled}
			aria-busy={loading || undefined}
			className={`pp-auth-primary pp-press inline-flex h-12 w-full items-center justify-center rounded-xl bg-[#109a34] px-[20px] text-[16px] font-semibold text-white transition hover:bg-[#0d8a2d] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
		>
			{loading && <span className="pp-auth-spinner mr-2" aria-hidden="true" />}
			<span className="text-white">{children}</span>
		</button>
	)
}

export function SecondaryButton({ children, className = "", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
	return (
		<button
			type="button"
			{...rest}
			className={`pp-press inline-flex h-12 items-center justify-center rounded-xl border-[1px] border-gray-300 bg-white px-[20px] text-[16px] font-semibold text-[#1f2d24] transition hover:border-[#18C73E] disabled:opacity-60 ${className}`}
		>
			<span className="text-[#1f2d24]">{children}</span>
		</button>
	)
}

export function TextButton({ children, className = "", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
	return (
		<button type="button" {...rest} className={`inline-flex min-h-[44px] items-center justify-center rounded-lg px-2 text-[15px] font-semibold text-[#0d7a2a] underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:text-gray-400 disabled:no-underline ${className}`}>
			{children}
		</button>
	)
}

/** One message area per form; screen readers hear it when it changes. */
export function FormAlert({ message, tone = "error" }: { message?: React.ReactNode; tone?: "error" | "success" | "info" }): JSX.Element {
	const styles = {
		error: "border-[#f3c1bd] bg-[#fdf0ef] text-[#8c1d18]",
		success: "border-[#bfe8c9] bg-[#effaf2] text-[#0b5a22]",
		info: "border-[#cfe3f7] bg-[#f1f7fd] text-[#0b3d6b]",
	}[tone]
	return (
		<div role={tone === "error" ? "alert" : "status"} aria-live={tone === "error" ? "assertive" : "polite"} className={message ? "mb-[16px]" : ""}>
			{message ? <div className={`pp-fade-in rounded-xl border-[1px] px-[16px] py-[12px] text-[14px] ${styles}`}>{message}</div> : null}
		</div>
	)
}

export function Divider({ label = "or" }: { label?: string }): JSX.Element {
	return (
		<div className="my-5 flex items-center text-[13px] text-gray-500" style={{ gap: 12 }}>
			<span className="h-px flex-1 bg-gray-200" />
			<span className="text-gray-500">{label}</span>
			<span className="h-px flex-1 bg-gray-200" />
		</div>
	)
}

type OtpProps = {
	value: string
	onChange: (v: string) => void
	onComplete?: (v: string) => void
	length?: number
	error?: string
	disabled?: boolean
	autoFocus?: boolean
	idPrefix?: string
}

/** Separate boxes for a numeric code: typing moves forward, Backspace moves back, paste fills all boxes. */
export function OtpInput({ value, onChange, onComplete, length = OTP_LENGTH, error, disabled, autoFocus = true, idPrefix = "otp" }: OtpProps): JSX.Element {
	const refs = useRef<Array<HTMLInputElement | null>>([])
	const digits = Array.from({ length }, (_, i) => value[i] || "")

	useEffect(() => {
		if (autoFocus) refs.current[0]?.focus()
	}, [autoFocus])

	const setAt = (i: number, chars: string) => {
		const clean = chars.replace(/\D/g, "")
		if (!clean) return
		const next = (value.slice(0, i) + clean + value.slice(i + clean.length)).slice(0, length)
		onChange(next)
		const focusIndex = Math.min(length - 1, i + clean.length)
		refs.current[focusIndex]?.focus()
		if (next.length === length && !next.includes(" ")) onComplete?.(next)
	}

	return (
		<div>
			<div className="flex justify-between" style={{ gap: 8 }} role="group" aria-label={`${length}-digit code`}>
				{digits.map((d, i) => (
					<input
						key={i}
						id={`${idPrefix}-${i}`}
						ref={(el) => (refs.current[i] = el)}
						value={d}
						disabled={disabled}
						inputMode="numeric"
						pattern="[0-9]*"
						autoComplete={i === 0 ? "one-time-code" : "off"}
						maxLength={length}
						aria-label={`Digit ${i + 1} of ${length}`}
						aria-invalid={error ? true : undefined}
						aria-describedby={error ? `${idPrefix}-error` : undefined}
						className={`pp-auth-otp h-14 w-full min-w-0 rounded-xl border-[1px] bg-white text-center text-[24px] font-semibold text-[#0b2b16] focus:outline-none ${
							error ? "border-[#d93025]" : d ? "border-[#18C73E]" : "border-gray-300 focus:border-[#18C73E]"
						}`}
						onChange={(e) => {
							const v = e.target.value
							if (!v) {
								onChange(value.slice(0, i) + value.slice(i + 1))
								return
							}
							// Typing over a filled box, or autofill dropping the whole code into one box.
							setAt(i, v.length > 1 && d && v.startsWith(d) ? v.slice(d.length) || v : v)
						}}
						onKeyDown={(e) => {
							if (e.key === "Backspace" && !d && i > 0) {
								e.preventDefault()
								onChange(value.slice(0, i - 1) + value.slice(i))
								refs.current[i - 1]?.focus()
							} else if (e.key === "ArrowLeft" && i > 0) {
								refs.current[i - 1]?.focus()
							} else if (e.key === "ArrowRight" && i < length - 1) {
								refs.current[i + 1]?.focus()
							}
						}}
						onPaste={(e) => {
							const text = e.clipboardData.getData("text").replace(/\D/g, "")
							if (!text) return
							e.preventDefault()
							setAt(0, text.slice(0, length))
						}}
						onFocus={(e) => e.target.select()}
					/>
				))}
			</div>
			{error && (
				<p id={`${idPrefix}-error`} role="alert" className="mb-0 mt-2 text-[13px] font-medium text-[#b3261e]">
					{error}
				</p>
			)}
		</div>
	)
}

/** Seconds left before an action can repeat; restart() begins a new countdown. */
export function useCountdown(seconds: number, startImmediately = true): { left: number; restart: () => void } {
	const [left, setLeft] = useState(startImmediately ? seconds : 0)
	useEffect(() => {
		if (left <= 0) return
		const t = setTimeout(() => setLeft((s) => s - 1), 1000)
		return () => clearTimeout(t)
	}, [left])
	return { left, restart: () => setLeft(seconds) }
}

export const PASSWORD_RULE = `At least ${MIN_PASSWORD} characters`

export function ConsentLinks(): JSX.Element {
	return (
		<>
			I agree to the{" "}
			<a href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#0d7a2a] underline underline-offset-2">
				Terms of Use
			</a>{" "}
			and{" "}
			<a href="/petition-rules" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#0d7a2a] underline underline-offset-2">
				Petition Rules
			</a>
			, and I have read the{" "}
			<a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#0d7a2a] underline underline-offset-2">
				Privacy Policy
			</a>
			.
		</>
	)
}
