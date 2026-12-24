import { useEffect, useRef, useState } from "react"

/**
 * True once the element has scrolled into view (it stays true: the animation runs only once).
 * Falls back to "visible" straight away where IntersectionObserver is missing.
 */
export function useInView<T extends Element = HTMLDivElement>(rootMargin = "0px 0px -40px 0px") {
	const ref = useRef<T | null>(null)
	const [inView, setInView] = useState(false)

	useEffect(() => {
		const el = ref.current
		if (!el || inView) return
		if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
			setInView(true)
			return
		}
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					setInView(true)
					io.disconnect()
				}
			},
			{ rootMargin, threshold: 0.05 }
		)
		io.observe(el)
		return () => io.disconnect()
	}, [inView, rootMargin])

	return { ref, inView }
}

export default useInView
