import Link from "next/link"
import { useState } from "react"
import { CheckCircle2 } from "lucide-react"
import { Dialog, DialogContent } from "@/components/ui/dialog"

const NotificationCard = ({ hide, msg, link, close }: { hide: boolean; msg: string; link: any; close: any }) => {
	const [show] = useState(hide)

	return (
		<Dialog
			open={show}
			onOpenChange={(open) => {
				if (!open) close()
			}}
		>
			<DialogContent className="max-w-sm w-full rounded-2xl p-0 overflow-hidden border-none shadow-2xl">
				{/* Green top bar */}
				<div className="h-1.5 w-full bg-gradient-to-r from-emerald-400 to-green-500" />

				<div className="px-8 py-8 flex flex-col items-center text-center gap-4">
					{/* Icon */}
					<div className="w-16 h-16 rounded-full bg-emerald-50 flex items-center justify-center">
						<CheckCircle2 className="w-8 h-8 text-emerald-500" strokeWidth={1.5} />
					</div>

					{/* Heading */}
					<div>
						<p className="text-lg font-bold text-gray-900 leading-tight">Success!</p>
						<p className="text-sm text-gray-500 mt-1.5 leading-relaxed">{msg}</p>
					</div>

					{/* Actions */}
					<div className="flex items-center gap-3 w-full mt-1">
						<button onClick={close} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition">
							Close
						</button>
						{link && (
							<Link
								href={link}
								onClick={close}
								className="flex-1 py-2.5 rounded-xl bg-yellow-500 hover:bg-yellow-600 transition text-sm font-semibold text-white text-center"
							>
								View
							</Link>
						)}
					</div>
				</div>
			</DialogContent>
		</Dialog>
	)
}

export default NotificationCard
