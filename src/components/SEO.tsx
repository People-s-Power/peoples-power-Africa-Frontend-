import Head from "next/head"
import React from "react"
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, OG_IMAGE, SITE_NAME, SITE_URL } from "utils/siteConfig"

interface SEOProps {
	title?: string
	description?: string
	/** Path (e.g. "/privacy") or absolute URL for og:url. */
	path?: string
	image?: string
}

/**
 * Reusable SEO tags. _app renders <SEO /> with the site defaults; any page can
 * render <SEO title="..." description="..." /> again to override them
 * (next/head de-duplicates tags with the same `key`).
 */
const SEO = ({ title, description, path, image }: SEOProps): JSX.Element => {
	const fullTitle = title ? (title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`) : DEFAULT_TITLE
	const desc = description || DEFAULT_DESCRIPTION
	const url = path ? (path.startsWith("http") ? path : `${SITE_URL}${path}`) : SITE_URL
	const img = image || OG_IMAGE
	return (
		<Head>
			<title key="title">{fullTitle}</title>
			<meta key="description" name="description" content={desc} />
			<meta key="og:type" property="og:type" content="website" />
			<meta key="og:site_name" property="og:site_name" content={SITE_NAME} />
			<meta key="og:title" property="og:title" content={fullTitle} />
			<meta key="og:description" property="og:description" content={desc} />
			<meta key="og:image" property="og:image" content={img} />
			<meta key="og:url" property="og:url" content={url} />
			<meta key="twitter:card" name="twitter:card" content="summary_large_image" />
			<meta key="twitter:title" name="twitter:title" content={fullTitle} />
			<meta key="twitter:description" name="twitter:description" content={desc} />
			<meta key="twitter:image" name="twitter:image" content={img} />
		</Head>
	)
}

export default SEO
