import React from "react"
import { socket } from "pages/_app"
import { usePresence } from "components/inbox/presence"

/** Green dot only when the server says this person is online right now (unknown or offline shows nothing). */
const Online = ({ id }: { id: any }) => {
	const { online } = usePresence(id ? String(id) : undefined, socket)
	if (!online) return null
	return (
		<div className="my-auto h-3" aria-label="online">
			<div className="mr-1 bg-green-500 w-3 h-3 my-auto rounded-full"></div>
		</div>
	)
}

export default Online
