import React from "react"
import { useInView } from "hooks/useInView"

/** Fades and slides its children up the first time they scroll into view (CSS: .pp-reveal in styles/_motion.scss). */
export default function Reveal({ children, className = "" }: { children: React.ReactNode; className?: string }): JSX.Element {
	const { ref, inView } = useInView<HTMLDivElement>()
	return (
		<div ref={ref} className={`pp-reveal ${inView ? "is-visible" : ""} ${className}`.trim()}>
			{children}
		</div>
	)
}
