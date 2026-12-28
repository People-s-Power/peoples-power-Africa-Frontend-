import Link from "next/link"
import React, { useEffect, useRef, useState } from "react"
import CompactAssist, { plainText } from "components/petition-assistant/CompactAssist"
import { formatCount, nextMilestone, timeAgo } from "components/dashboard/dashboardUtils"
import { loginHrefFor, signupHrefFor } from "utils/live/authLinks"
import {
	fetchHasSigned,
	rememberPendingSignature,
	returnPathFor,
	Signature,
	signErrorMessage,
	signPetition,
	takePendingSignature,
} from "utils/petitionSigning"

type Props = {
	camp: any
	user: any
	/** Account that signs: the member, or the organisation they have switched to. */
	actor: { id: string; isOrg: boolean; name?: string; orgId?: string }
	count: number
	signatures: Signature[]
	/** True when the backend could not report signatures (count unknown). */
	countUnknown?: boolean
	/** ?sign=1: they pressed Sign before logging in and have come back. */
	resume?: boolean
	onSigned(signature: Signature, count: number | null): void
	onResumeHandled?(): void
}

const Avatar = ({ src, name }: { src?: string; name?: string }) =>
	src ? (
		<img src={src} alt="" className="h-8 w-8 flex-shrink-0 rounded-full bg-gray-100 object-cover" />
	) : (
		<span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[#0B6E4F]/10 text-xs font-bold text-[#0B6E4F]">
			{(name || "?").trim().charAt(0).toUpperCase()}
		</span>
	)

/**
 * Signature box on a petition page: count and progress, the Sign form, the signed state, and the
 * latest signers. Logged-out visitors are sent to sign up / log in and brought back here, where the
 * signature they started is finished for them.
 */
const SignPetitionBox = ({ camp, user, actor, count, signatures, countUnknown, resume, onSigned, onResumeHandled }: Props): JSX.Element => {
	const [body, setBody] = useState("")
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState("")
	const [signed, setSigned] = useState(false)
	const [checking, setChecking] = useState(false)
	// The "already signed?" check has finished for the current account.
	const [checked, setChecked] = useState(false)
	const [askAccount, setAskAccount] = useState(false)
	const resumed = useRef(false)

	const slug = camp?.slug || ""
	const petitionId = camp?._id || ""
	const authorId = String(camp?.author?._id || "")
	const isAuthor = !!actor.id && authorId === actor.id
	const goal = nextMilestone(count)
	const pct = Math.max(2, Math.min(100, Math.round((count / goal) * 100)))

	// Already signed? (by this account: personal or the selected organisation)
	useEffect(() => {
		setSigned(false)
		setChecked(false)
		if (!user || !actor.id || !petitionId) return
		if (signatures.some((s) => String(s.authorId) === actor.id)) {
			setSigned(true)
			setChecked(true)
			return
		}
		let alive = true
		setChecking(true)
		fetchHasSigned(petitionId, actor.orgId)
			.then((v) => alive && v && setSigned(true))
			.finally(() => {
				if (!alive) return
				setChecking(false)
				setChecked(true)
			})
		return () => {
			alive = false
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [user?.id, actor.id, petitionId])

	const sign = async (reason: string) => {
		if (loading || signed) return
		setLoading(true)
		setError("")
		try {
			const { signature, count: newCount } = await signPetition({ petitionId, body: reason, orgId: actor.orgId })
			setSigned(true)
			setBody("")
			onSigned(signature, newCount)
		} catch (e) {
			const msg = signErrorMessage(e)
			if (/already signed/i.test(msg)) setSigned(true)
			else setError(msg)
		} finally {
			setLoading(false)
		}
	}

	// Back from sign-up / log-in: finish the signature they started (only if they started it here).
	useEffect(() => {
		if (!resume || resumed.current || !user || !actor.id || !checked || !petitionId) return
		resumed.current = true
		const pending = takePendingSignature(slug)
		onResumeHandled?.()
		if (pending && !signed && !isAuthor) sign(pending.body)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [resume, user?.id, actor.id, checked, petitionId, signed])

	const startLoggedOut = () => {
		rememberPendingSignature(slug, body)
		setAskAccount(true)
	}

	const back = returnPathFor(slug)

	return (
		<section className="w-full rounded-2xl border border-gray-200 bg-white p-4 md:p-5" aria-label="Signatures">
			<p className="mb-0 text-2xl font-bold leading-tight text-[#00401C]" data-testid="signature-count">
				{countUnknown ? "—" : formatCount(count)} <span className="text-base font-semibold">{count === 1 ? "signature" : "signatures"}</span>
			</p>
			<p className="mb-2 mt-1 text-sm text-gray-600">
				{count === 0 ? "Be the first to sign." : `Let's get it to ${formatCount(goal)}.`}
			</p>
			<div
				className="h-3 w-full overflow-hidden rounded-full bg-gray-100"
				role="progressbar"
				aria-valuemin={0}
				aria-valuemax={goal}
				aria-valuenow={count}
				aria-label={`${count} of ${goal} signatures`}
			>
				<div className="h-full rounded-full bg-[#18C73E] transition-all duration-500" style={{ width: `${pct}%` }} />
			</div>

			<div className="mt-4">
				{isAuthor ? (
					<div className="rounded-xl bg-[#f6f8f7] p-3 text-sm text-gray-700">
						<p className="mb-2 font-semibold text-[#00401C]">You started this petition.</p>
						<p className="mb-3">Share it so more people sign. Every signature shows on your dashboard.</p>
						<Link href={`/promote?slug=${slug}`}>
							<a className="inline-block rounded-full bg-[#0B6E4F] px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-[#095a41] hover:text-white">Promote petition</a>
						</Link>
					</div>
				) : signed ? (
					<div className="rounded-xl border border-[#18C73E] bg-[#ebffeb] p-3" role="status" data-testid="signed-state">
						<p className="mb-1 flex items-center gap-2 font-bold text-[#00401C]">
							<span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#18C73E] text-xs text-white" aria-hidden="true">
								✓
							</span>
							{actor.isOrg && actor.name ? `${actor.name} signed this petition` : "You signed this petition"}
						</p>
						<p className="mb-3 text-sm text-gray-700">
							Thank you{user?.name ? `, ${String(user.name).split(" ")[0]}` : ""}. Share it so more people add their name.
						</p>
						<Link href={`/promote?slug=${slug}`}>
							<a className="inline-block rounded-full bg-[#0B6E4F] px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-[#095a41] hover:text-white">Share and promote</a>
						</Link>
					</div>
				) : (
					<div>
						<div className="mb-1 flex items-center justify-between gap-2">
							<label htmlFor="sign-reason" className="mb-0 text-sm font-medium text-gray-700">
								Why are you signing? (optional)
							</label>
							{user ? (
								<CompactAssist
									mode="comment"
									label="reason"
									value={body}
									onChange={setBody}
									context={{ post: plainText(camp?.title, camp?.aim, camp?.excerpt, camp?.body), postType: "petition" }}
									profile={{ country: user?.country, city: user?.city }}
								/>
							) : null}
						</div>
						<textarea
							id="sign-reason"
							value={body}
							onChange={(e) => setBody(e.target.value)}
							maxLength={2000}
							rows={3}
							placeholder="Say in a sentence why this matters to you."
							className="w-full rounded-xl border border-gray-300 p-3 text-sm focus:border-[#0B6E4F] focus:outline-none"
						/>
						{error ? (
							<p className="mb-0 mt-2 rounded-lg bg-[#fdecea] px-3 py-2 text-sm text-[#8c1d18]" role="alert">
								{error}
							</p>
						) : null}
						{user ? (
							<>
								<button
									type="button"
									onClick={() => sign(body)}
									disabled={loading || checking}
									className="mt-3 w-full rounded-full bg-[#18C73E] px-5 py-3 text-base font-bold text-[#00401C] hover:bg-[#14ad35] disabled:opacity-60"
									data-testid="sign-button"
								>
									{loading ? "Signing…" : "Sign this petition"}
								</button>
								{actor.isOrg && actor.name ? (
									<p className="mb-0 mt-2 text-center text-xs text-gray-500">Signing as {actor.name}</p>
								) : null}
							</>
						) : askAccount ? (
							<div className="mt-3 rounded-xl bg-[#f6f8f7] p-3" data-testid="account-prompt">
								<p className="mb-2 text-sm font-semibold text-[#00401C]">Create a free account or log in to sign.</p>
								<p className="mb-3 text-xs text-gray-600">We'll bring you back here and add your signature.</p>
								<div className="flex flex-col gap-2">
									<a href={signupHrefFor(back)} className="flex-1 rounded-full bg-[#18C73E] px-4 py-2 text-center text-sm font-bold text-[#00401C] no-underline hover:bg-[#14ad35]">
										Create account
									</a>
									<a href={loginHrefFor(back)} className="flex-1 rounded-full border border-[#0B6E4F] px-4 py-2 text-center text-sm font-semibold text-[#0B6E4F] no-underline hover:bg-[#0B6E4F] hover:text-white">
										Log in
									</a>
								</div>
							</div>
						) : (
							<button
								type="button"
								onClick={startLoggedOut}
								className="mt-3 w-full rounded-full bg-[#18C73E] px-5 py-3 text-base font-bold text-[#00401C] hover:bg-[#14ad35]"
								data-testid="sign-button"
							>
								Sign this petition
							</button>
						)}
					</div>
				)}
			</div>

			{signatures.length ? (
				<div className="mt-5">
					<p className="mb-2 text-sm font-bold text-[#00401C]">Recent signatures</p>
					<ul className="m-0 list-none space-y-3 p-0">
						{signatures.slice(0, 5).map((s) => (
							<li key={s.id} className="flex items-start gap-2">
								<Avatar src={s.authorImage} name={s.authorName} />
								<div className="min-w-0">
									<p className="mb-0 text-sm text-gray-800">
										<span className="font-semibold">{s.authorName || "People Power member"}</span>{" "}
										<span className="text-xs text-gray-500">signed {timeAgo(s.createdAt)}</span>
									</p>
									{s.body ? <p className="mb-0 line-clamp-2 text-sm text-gray-600">{s.body}</p> : null}
								</div>
							</li>
						))}
					</ul>
					{count > 5 ? <p className="mb-0 mt-2 text-xs text-gray-500">and {formatCount(count - 5)} more</p> : null}
				</div>
			) : null}
		</section>
	)
}

export default SignPetitionBox
