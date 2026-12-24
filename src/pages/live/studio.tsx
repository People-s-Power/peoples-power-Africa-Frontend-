import FrontLayout from "layout/FrontLayout"
import SEO from "components/SEO"
import { UserAtom } from "atoms/UserAtom"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useState } from "react"
import { useRecoilValue } from "recoil"
import { useLiveStatus, signInToken } from "components/live/useLiveStatus"
import { LOGIN_ROUTE, VERIFY_EMAIL_ROUTE } from "utils/siteConfig"

const HostStudio = dynamic(() => import("components/live/HostStudio"), { ssr: false })

const StudioPage = (): JSX.Element => {
	const user = useRecoilValue(UserAtom)
	const status = useLiveStatus()
	const { query, isReady } = useRouter()
	const [hasToken, setHasToken] = useState<boolean | null>(null)
	const [waited, setWaited] = useState(false)
	useEffect(() => {
		setHasToken(!!signInToken())
		// If the sign-in check never completes (for example an expired sign-in), stop waiting after a few seconds.
		const t = setTimeout(() => setWaited(true), 8000)
		return () => clearTimeout(t)
	}, [])
	const petition = typeof query.petition === "string" && /^[^\s/?#<>"'`\\]{1,200}$/.test(query.petition) ? query.petition : undefined

	let body: JSX.Element
	if (!status.loaded || hasToken === null || (hasToken && !user && !waited) || !isReady) body = <p className="text-gray-600">Loading...</p>
	else if (!status.enabled) body = <p className="text-gray-700">Live streaming is not available right now.</p>
	else if (!user)
		body = (
			<p className="text-gray-700">
				Please{" "}
				<Link href={LOGIN_ROUTE}>
					<a>log in</a>
				</Link>{" "}
				to go live.
			</p>
		)
	else body = <HostStudio initialPetition={petition} />

	return (
		<FrontLayout showFooter={false}>
			<>
				<SEO title="Go live" description="Start a live stream on People Power." path="/live/studio" />
				<div className="mx-auto max-w-5xl px-3 py-4">{body}</div>
			</>
		</FrontLayout>
	)
}

export default StudioPage
