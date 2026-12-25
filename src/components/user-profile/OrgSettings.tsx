import axios from "axios"
import { print } from "graphql"
import React, { useEffect, useState } from "react"
import { toast } from "react-toastify"
import { SERVER_URL } from "utils/constants"
import { ORG_AVAILABLE_BANKS, ORG_BANK_DETAILS, UPDATE_ORG, UPDATE_ORG_BANK } from "apollo/queries/orgQuery"

/**
 * Settings panels used while an organisation is the active account (see hooks/useActiveAccount).
 * They read and save the organisation's own data, never the member's personal account.
 */

const gql = async (query: any, variables: any) => {
	const { data } = await axios.post(SERVER_URL + "/graphql", { query: print(query), variables })
	if (data?.errors?.length) throw new Error(data.errors[0].message)
	return data.data
}

const FIELDS: { key: string; label: string; type?: string; placeholder?: string }[] = [
	{ key: "name", label: "Organisation name" },
	{ key: "email", label: "Email", type: "email" },
	{ key: "phone", label: "Phone", type: "tel" },
	{ key: "website", label: "Website", placeholder: "https://" },
	{ key: "city", label: "City" },
]
const SOCIAL: { key: string; label: string }[] = [
	{ key: "facebook", label: "Facebook page" },
	{ key: "twitter", label: "X (Twitter)" },
	{ key: "instagram", label: "Instagram" },
	{ key: "linkedIn", label: "LinkedIn" },
]

/** Organisation profile: name, contact details, about, location and public social links. */
export const OrgProfilePanel = ({ org, onSaved }: { org: any; onSaved: (patch: any) => void }): JSX.Element => {
	const [form, setForm] = useState<any>({})
	const [saving, setSaving] = useState(false)
	const orgId = org?._id || org?.id

	useEffect(() => {
		const next: any = { description: org?.description || "" }
		;[...FIELDS, ...SOCIAL].forEach((f) => (next[f.key] = org?.[f.key] || ""))
		setForm(next)
	}, [orgId, org?.name, org?.email, org?.phone, org?.website, org?.city, org?.description])

	const set = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [e.target.name]: e.target.value })

	const save = async (e: React.FormEvent) => {
		e.preventDefault()
		if (!String(form.name || "").trim()) return toast.warn("The organisation needs a name")
		setSaving(true)
		try {
			const input: any = { orgId }
			;[...FIELDS, ...SOCIAL].forEach((f) => (input[f.key] = String(form[f.key] || "").trim()))
			input.description = form.description
			// The country is locked for billing and payouts: send the current one unchanged.
			if (org?.country) input.country = org.country
			const data = await gql(UPDATE_ORG, { UpdateInput: input })
			onSaved({ ...input, ...(data?.updateOrganization || {}) })
			toast.success("Organisation profile saved")
		} catch (err: any) {
			toast.warn(err?.message || "Could not save the organisation profile")
		} finally {
			setSaving(false)
		}
	}

	return (
		<form onSubmit={save} className="org-form">
			<div className="org-grid">
				{FIELDS.map((f) => (
					<label key={f.key}>
						<span>{f.label}</span>
						<input className="form-control" name={f.key} type={f.type || "text"} value={form[f.key] || ""} placeholder={f.placeholder} onChange={set} />
					</label>
				))}
				<label>
					<span>Country</span>
					<input className="form-control" value={org?.country || ""} disabled readOnly />
					<small>Locked for payouts. Contact support to change it.</small>
				</label>
			</div>
			<label className="org-full">
				<span>About the organisation</span>
				<textarea className="form-control" name="description" rows={4} value={form.description || ""} onChange={set} />
			</label>
			<h4 className="org-sub">Public social links</h4>
			<div className="org-grid">
				{SOCIAL.map((f) => (
					<label key={f.key}>
						<span>{f.label}</span>
						<input className="form-control" name={f.key} value={form[f.key] || ""} placeholder="https://" onChange={set} />
					</label>
				))}
			</div>
			<button type="submit" className="btn-pp" disabled={saving}>
				{saving ? "Saving…" : "Save organisation profile"}
			</button>
		</form>
	)
}

/** Organisation payout account (where the organisation's wallet is withdrawn to). */
export const OrgPayoutPanel = ({ orgId }: { orgId: string }): JSX.Element => {
	const [details, setDetails] = useState<any>(null)
	const [banks, setBanks] = useState<{ name: string; code: string }[]>([])
	const [bankCode, setBankCode] = useState("")
	const [accountNumber, setAccountNumber] = useState("")
	const [editing, setEditing] = useState(false)
	const [saving, setSaving] = useState(false)
	const [error, setError] = useState("")

	useEffect(() => {
		if (!orgId) return
		setDetails(null)
		setError("")
		gql(ORG_BANK_DETAILS, { orgId })
			.then((d) => {
				const b = d?.getOrganizationBankDetails || {}
				setDetails(b)
				setBankCode(b.bankCode || "")
				setAccountNumber(b.accountNumber || "")
			})
			.catch((e) => setError(e?.message || "Could not load the payout account"))
		gql(ORG_AVAILABLE_BANKS, { orgId })
			.then((d) => setBanks(d?.getOrganizationAvailableBanks || []))
			.catch(() => setBanks([]))
	}, [orgId])

	const save = async () => {
		if (!bankCode || accountNumber.trim().length < 6) return toast.warn("Choose a bank and enter the account number")
		setSaving(true)
		try {
			const bankName = banks.find((b) => b.code === bankCode)?.name
			const d = await gql(UPDATE_ORG_BANK, { input: { orgId, bankCode, bankName, accountNumber: accountNumber.trim(), country: details?.country || undefined } })
			setDetails(d?.updateOrganizationBankDetails || details)
			setEditing(false)
			toast.success("Payout account verified and saved")
		} catch (e: any) {
			toast.warn(e?.message || "Could not verify the account")
		} finally {
			setSaving(false)
		}
	}

	if (error) return <p className="muted">{error}</p>
	if (!details) return <p className="muted">Loading payout account…</p>

	return (
		<div className="org-bank">
			{details.accountNumber && !editing ? (
				<div className="bank-card">
					<div>
						<b>{details.accountName || "Account"}</b>
						<small>
							{details.bankName} · {details.accountNumber}
						</small>
						<small className={details.bankDetailsVerified ? "ok" : "warn"}>{details.bankDetailsVerified ? "Verified" : "Not verified yet"}</small>
					</div>
					<button type="button" className="btn-pp ghost" onClick={() => setEditing(true)}>
						Change
					</button>
				</div>
			) : (
				<div className="org-grid">
					<label>
						<span>Bank</span>
						<select className="form-control" value={bankCode} onChange={(e) => setBankCode(e.target.value)}>
							<option value="">Choose a bank</option>
							{banks.map((b) => (
								<option key={b.code} value={b.code}>
									{b.name}
								</option>
							))}
						</select>
					</label>
					<label>
						<span>Account number</span>
						<input className="form-control" inputMode="numeric" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />
					</label>
					<div className="org-actions">
						<button type="button" className="btn-pp" disabled={saving} onClick={save}>
							{saving ? "Verifying…" : "Verify and save"}
						</button>
						{details.accountNumber && (
							<button type="button" className="btn-pp ghost" onClick={() => setEditing(false)}>
								Cancel
							</button>
						)}
					</div>
				</div>
			)}
			<small className="muted">The account name is checked with the bank. Withdrawals from the organisation wallet go to this account.</small>
		</div>
	)
}

/** Shown for settings that only exist on the personal account while an organisation is active. */
export const PersonalOnlyNote = ({ orgName, what, onSwitch }: { orgName?: string; what: string; onSwitch: () => void }): JSX.Element => (
	<div className="panel personal-note">
		<i className="fas fa-info-circle" aria-hidden="true"></i>
		<div>
			<b>This setting applies to your personal account</b>
			<p>
				{what} You are using People Power as <b>{orgName || "an organisation"}</b>. Switch back to your personal account to change it.
			</p>
			<button type="button" className="btn-pp" onClick={onSwitch}>
				Switch to personal account
			</button>
		</div>
	</div>
)
