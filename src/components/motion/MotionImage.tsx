import React, { useEffect, useRef, useState } from "react"

type Props = React.ImgHTMLAttributes<HTMLImageElement> & { frameClassName?: string }

/**
 * An <img> inside a rounded frame that shows a shimmer until the picture has loaded, then fades it in.
 * The frame lifts slightly on hover and press (CSS: .pp-media in styles/_motion.scss).
 * Size the image itself (className), so a picture hidden by the site's broken-image handler leaves no empty box.
 */
export default function MotionImage({ frameClassName = "", className = "", onLoad, onError, ...img }: Props): JSX.Element {
	const ref = useRef<HTMLImageElement>(null)
	const [loading, setLoading] = useState(true)

	useEffect(() => {
		// Cached pictures can finish before React attaches onLoad.
		const el = ref.current
		if (el && el.complete && el.naturalWidth > 0) setLoading(false)
	}, [img.src])

	return (
		<span className={`pp-media ${loading ? "is-loading" : ""} ${frameClassName}`.trim()}>
			<img
				ref={ref}
				alt=""
				{...img}
				className={className}
				onLoad={(e) => {
					setLoading(false)
					onLoad?.(e)
				}}
				onError={(e) => {
					setLoading(false)
					onError?.(e)
				}}
			/>
		</span>
	)
}
