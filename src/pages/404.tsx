import React from "react"
import Head from "next/head"
import Link from "next/link"
import FrontLayout from "layout/FrontLayout"

const NotFound = (): JSX.Element => (
	<FrontLayout showFooter={false}>
		<>
			<Head>
				<title key="title">Page not found | People Power</title>
			</Head>
			<div className="mx-auto max-w-[520px] px-4 py-16 text-center">
				<h1 className="text-xl font-bold text-[#00401c]">We couldn&apos;t find this page</h1>
				<p className="mt-2 text-gray-600">The link may be wrong, or the post may have been removed.</p>
				<Link href="/">
					<a className="mt-5 inline-block rounded-full bg-[#00401c] px-5 py-2 font-semibold text-white no-underline">Go to the home page</a>
				</Link>
			</div>
		</>
	</FrontLayout>
)

export default NotFound
