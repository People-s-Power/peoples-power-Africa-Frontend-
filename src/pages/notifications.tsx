import React, { useEffect, useState } from "react"
import FrontLayout from "layout/FrontLayout"
import NotificationComp from "components/NotificationComp"
// import { SERVER_URL } from "utils/constants"
// import { io } from "socket.io-client"
import { socket } from "pages/_app"

import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"

const notifications = () => {
	const user = useRecoilValue(UserAtom)
	const [notification, setNotifications] = useState<any>(null)
	// const socket = io(SERVER_URL, {
	// 	query: {
	// 		user_id: user?.id,
	// 	},
	// })
	useEffect(() => {
		// console.log(socket)
		// socket.on("connect", function () {
		if (!user?.id) return
		const load = () =>
			socket.emit("notifications", {
				userId: user?.id,
				page: 1,
				limit: 80
			}, (response) => {
				setNotifications(response?.notifications || [])
			})
		if (socket.connected) load()
		else {
			socket.once("connect", load)
			socket.connect()
		}
		return () => { socket.off("connect", load) }
	}, [user])


	return (
		<FrontLayout showFooter={false}>
			<div className="lg:mx-32">
				<div className="p-3 pl-8 border-b border-gray-200 text-lg">Notifications</div>
				{notification && notification.length === 0 && (
					<p className="p-8 text-center text-gray-500">You have no notifications yet.</p>
				)}
				{notification &&
					notification?.map((item, index) => (
						<div key={index}>
							<NotificationComp item={item} />
						</div>
					))}
			</div>
		</FrontLayout>
	)
}

export default notifications
