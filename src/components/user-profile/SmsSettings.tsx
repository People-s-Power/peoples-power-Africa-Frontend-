/**
 * Settings > SMS updates (/mycamp/profile?tab=sms). Phone number (Nigeria default +234) -> Send code -> Verify,
 * then the opt-in switch and which events to text about. Routes: /pp-services/sms/phone/start|verify and
 * GET/PUT /pp-services/sms/prefs (contract). Every switch saves straight away and rolls back if the save fails.
 */
import React, { useEffect, useRef, useState } from "react"
import styled from "styled-components"
import { apiError, smsGetPrefs, smsSavePrefs, SmsPrefs, smsStart, smsVerify } from "utils/ppServices"

const EVENTS: { k: keyof SmsPrefs["prefs"]; label: string; hint: string }[] = [
	{ k: "requests", label: "My requests", hint: "When a petition review or letter request is paid, ready, or needs your answer." },
	{ k: "letters", label: "Letters", hint: "When a letter is sent on your behalf." },
	{ k: "petitionUpdates", label: "Petition updates", hint: "News on petitions you started or support." },
	{ k: "victories", label: "Victories", hint: "When a petition you support wins." },
]
const DEFAULT_PREFS: SmsPrefs["prefs"] = { requests: true, letters: true, petitionUpdates: false, victories: false }

/** Nigerian numbers may be typed as 0803..., 803..., 234803... ; anything starting with + is left as typed. */
export function toE164(raw: string): string {
	const s = raw.replace(/[\s()-]/g, "")
	if (!s) return ""
	if (s.startsWith("+")) return "+" + s.slice(1).replace(/\D/g, "")
	const d = s.replace(/\D/g, "")
	if (d.startsWith("234")) return "+" + d
	if (d.startsWith("0")) return "+234" + d.slice(1)
	return "+234" + d
}
const looksValid = (e164: string) => /^\+\d{8,15}$/.test(e164) && (!e164.startsWith("+234") || /^\+234[789]\d{9}$/.test(e164))
const masked = (p?: string) => (p && p.length > 6 ? p.slice(0, 4) + " " + p.slice(4, 7) + " *** " + p.slice(-4) : p || "")

const Switch = ({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) => (
	<button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`sw ${on ? "on" : ""}`} onClick={() => onChange(!on)}>
		<span className="knob" />
	</button>
)

const SmsSettings = (): JSX.Element => {
	const [data, setData] = useState<SmsPrefs | null>(null)
	const [loadErr, setLoadErr] = useState("")
	const [phone, setPhone] = useState("")
	const [editing, setEditing] = useState(false)
	const [codeSentTo, setCodeSentTo] = useState("")
	const [code, setCode] = useState("")
	const [busy, setBusy] = useState("")
	const [err, setErr] = useState("")
	const [ok, setOk] = useState("")
	const [wait, setWait] = useState(0)
	const timer = useRef<any>(null)

	const load = () => {
		setLoadErr("")
		smsGetPrefs()
			.then((d) => setData({ verified: !!d?.verified, optIn: !!d?.optIn, phone: d?.phone, prefs: { ...DEFAULT_PREFS, ...(d?.prefs || {}) } }))
			.catch((e) => setLoadErr(apiError(e, "We couldn't load your SMS settings.")))
	}
	useEffect(() => {
		load()
		return () => clearInterval(timer.current)
	}, [])
	const startCountdown = () => {
		setWait(60)
		clearInterval(timer.current)
		timer.current = setInterval(() => setWait((w) => (w <= 1 ? (clearInterval(timer.current), 0) : w - 1)), 1000)
	}

	const sendCode = async () => {
		const e164 = toE164(phone)
		setErr("")
		setOk("")
		if (!looksValid(e164)) {
			setErr("Enter a valid mobile number, e.g. 0803 123 4567.")
			return
		}
		setBusy("send")
		try {
			await smsStart(e164)
			setCodeSentTo(e164)
			setCode("")
			startCountdown()
		} catch (e) {
			setErr(apiError(e, "We couldn't send the code. Please try again."))
		}
		setBusy("")
	}
	const verify = async () => {
		setErr("")
		if (!/^\d{4,8}$/.test(code.trim())) {
			setErr("Enter the code from the text message.")
			return
		}
		setBusy("verify")
		try {
			const r = await smsVerify(codeSentTo, code.trim())
			if (!r?.verified) throw new Error("bad")
			setOk("Phone number confirmed.")
			setCodeSentTo("")
			setEditing(false)
			setPhone("")
			load()
		} catch (e: any) {
			setErr(e?.message === "bad" ? "That code didn't work. Check it and try again." : apiError(e, "That code didn't work. Check it and try again."))
		}
		setBusy("")
	}
	const save = async (optIn: boolean, prefs: SmsPrefs["prefs"]) => {
		if (!data) return
		const before = data
		setData({ ...data, optIn, prefs })
		setErr("")
		setOk("")
		setBusy("prefs")
		try {
			const r = await smsSavePrefs(optIn, prefs)
			if (r) setData({ verified: !!r.verified, optIn: !!r.optIn, phone: r.phone, prefs: { ...DEFAULT_PREFS, ...(r.prefs || {}) } })
			setOk("Saved.")
		} catch (e) {
			setData(before)
			setErr(apiError(e, "Your change wasn't saved. Please try again."))
		}
		setBusy("")
	}

	if (loadErr)
		return (
			<Box className="panel">
				<h3>SMS updates</h3>
				<div className="msg bad" role="alert">
					{loadErr}{" "}
					<button type="button" className="btn-pp ghost" onClick={load}>
						Try again
					</button>
				</div>
			</Box>
		)
	if (!data)
		return (
			<Box className="panel" aria-busy="true">
				<h3>SMS updates</h3>
				<div className="sk" />
				<div className="sk" style={{ width: "60%" }} />
			</Box>
		)

	const showPhoneForm = !data.verified || editing
	return (
		<Box className="panel">
			<h3>Phone number</h3>
			<p className="muted">We text this number. It is never shown on your profile.</p>
			{!showPhoneForm ? (
				<div className="row">
					<span className="ph">
						{masked(data.phone)} <span className="ok">✓ Confirmed</span>
					</span>
					<button type="button" className="btn-pp ghost" onClick={() => setEditing(true)}>
						Change number
					</button>
				</div>
			) : !codeSentTo ? (
				<div className="row">
					<label className="sr" htmlFor="sms-phone">
						Mobile number
					</label>
					<div className="phone">
						<span className="cc">+234</span>
						<input
							id="sms-phone"
							type="tel"
							inputMode="tel"
							autoComplete="tel"
							placeholder="0803 123 4567"
							value={phone}
							onChange={(e) => setPhone(e.target.value)}
							onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), sendCode())}
						/>
					</div>
					<button type="button" className="btn-pp" disabled={!!busy || !phone.trim()} onClick={sendCode}>
						{busy === "send" ? "Sending…" : "Send code"}
					</button>
					{editing && (
						<button type="button" className="btn-pp ghost" onClick={() => setEditing(false)}>
							Cancel
						</button>
					)}
					<p className="hint">Outside Nigeria? Start with + and your country code.</p>
				</div>
			) : (
				<div className="row">
					<p className="hint" style={{ width: "100%", margin: 0 }}>
						We sent a code to <b>{codeSentTo}</b>. It expires in 10 minutes.
					</p>
					<label className="sr" htmlFor="sms-code">
						Code
					</label>
					<input
						id="sms-code"
						className="code"
						inputMode="numeric"
						autoComplete="one-time-code"
						maxLength={8}
						placeholder="Code"
						value={code}
						onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
						onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), verify())}
					/>
					<button type="button" className="btn-pp" disabled={!!busy || !code} onClick={verify}>
						{busy === "verify" ? "Checking…" : "Verify code"}
					</button>
					<button type="button" className="btn-pp ghost" disabled={!!busy || wait > 0} onClick={sendCode}>
						{wait > 0 ? `Send again in ${wait}s` : "Send again"}
					</button>
					<button type="button" className="linkish" onClick={() => setCodeSentTo("")}>
						Use a different number
					</button>
				</div>
			)}

			<div className="sep" />
			<div className="trow">
				<div className="ttxt">
					<b>Text me updates</b>
					<small>{data.verified ? "Turn SMS updates on or off." : "Confirm your phone number first."}</small>
				</div>
				<Switch label="Text me updates" on={data.optIn} disabled={!data.verified || busy === "prefs"} onChange={(v) => save(v, data.prefs)} />
			</div>
			<div className={`events ${data.optIn ? "" : "off"}`}>
				{EVENTS.map((ev) => (
					<div className="trow" key={ev.k}>
						<div className="ttxt">
							<b>{ev.label}</b>
							<small>{ev.hint}</small>
						</div>
						<Switch label={ev.label} on={!!data.prefs[ev.k]} disabled={!data.optIn || !data.verified || busy === "prefs"} onChange={(v) => save(data.optIn, { ...data.prefs, [ev.k]: v })} />
					</div>
				))}
			</div>
			{err && (
				<div className="msg bad" role="alert">
					{err}
				</div>
			)}
			{ok && !err && (
				<div className="msg good" role="status">
					{ok}
				</div>
			)}
			<p className="note">Reply STOP to unsubscribe. Messages come from PeoplePower.</p>
		</Box>
	)
}

export default SmsSettings

const Box = styled.div`
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-top: 8px;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
	.phone {
		display: flex;
		align-items: stretch;
		flex: 1 1 220px;
		min-width: 0;
		max-width: 320px;
		border: 1px solid #d1d5db;
		border-radius: 10px;
		overflow: hidden;
		background: #fff;
		&:focus-within {
			border-color: #18c73e;
			box-shadow: 0 0 0 3px rgba(24, 199, 62, 0.18);
		}
		.cc {
			display: flex;
			align-items: center;
			padding: 0 10px;
			background: #f3f4f6;
			color: #374151;
			font-size: 14px;
			font-weight: 600;
			border-right: 1px solid #e5e7eb;
		}
		input {
			flex: 1;
			min-width: 0;
			border: 0;
			outline: none;
			padding: 9px 10px;
			font-size: 15px;
			color: #111827;
		}
	}
	.code {
		width: 120px;
		border: 1px solid #d1d5db;
		border-radius: 10px;
		padding: 9px 10px;
		font-size: 17px;
		letter-spacing: 0.2em;
		color: #111827;
		&:focus {
			outline: none;
			border-color: #18c73e;
			box-shadow: 0 0 0 3px rgba(24, 199, 62, 0.18);
		}
	}
	.hint {
		width: 100%;
		margin: 2px 0 0;
		font-size: 12.5px;
		color: #6b7280;
		b {
			color: #111827;
			font-size: 12.5px;
		}
	}
	.ph {
		font-size: 15px;
		font-weight: 600;
		color: #111827;
		margin-right: 4px;
	}
	.ok {
		margin-left: 6px;
		font-size: 13px;
		font-weight: 700;
		color: #0b6e4f;
	}
	.linkish {
		border: 0;
		background: transparent;
		padding: 0 4px;
		color: #0b6e4f;
		font-size: 13px;
		font-weight: 600;
		text-decoration: underline;
	}
	.sep {
		height: 1px;
		background: #e7ebe8;
		margin: 18px 0 6px;
	}
	.trow {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
		padding: 10px 0;
	}
	.events .trow {
		border-top: 1px solid #f1f3f2;
	}
	.events.off .ttxt {
		opacity: 0.55;
	}
	.ttxt {
		min-width: 0;
		b {
			display: block;
			font-size: 14.5px;
			color: #111827;
		}
		small {
			display: block;
			font-size: 12.5px;
			color: #6b7280;
		}
	}
	.sw {
		flex: none;
		position: relative;
		width: 46px;
		height: 26px;
		border: 0;
		border-radius: 999px;
		background: #d1d5db;
		padding: 0;
		transition: background 0.15s;
		.knob {
			position: absolute;
			top: 3px;
			left: 3px;
			width: 20px;
			height: 20px;
			border-radius: 50%;
			background: #fff;
			box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
			transition: left 0.15s;
		}
		&.on {
			background: #18c73e;
			.knob {
				left: 23px;
			}
		}
		&:disabled {
			opacity: 0.5;
		}
		&:focus-visible {
			outline: 2px solid #0b6e4f;
			outline-offset: 2px;
		}
	}
	.msg {
		margin-top: 10px;
		padding: 8px 12px;
		border-radius: 10px;
		font-size: 13.5px;
		border: 1px solid;
		button {
			margin-left: 6px;
		}
	}
	.msg.bad {
		background: #fef2f2;
		border-color: #f5c2bd;
		color: #991b1b;
	}
	.msg.good {
		background: #ebffeb;
		border-color: #8fe3a2;
		color: #00401c;
	}
	.note {
		margin: 14px 0 0;
		padding: 10px 12px;
		border-radius: 10px;
		background: #f3f8f5;
		font-size: 13px;
		color: #1f2937;
	}
	.sk {
		height: 14px;
		width: 85%;
		margin: 10px 0;
		border-radius: 6px;
		background: #eef1ef;
	}
`
