/**
 * Watches a live stream as an Agora audience member (subscribe only). Browser-only.
 */
import React, { useEffect, useRef, useState } from "react"

type State = "connecting" | "waiting" | "playing" | "host_left" | "error" | "not_live"

export default function LiveViewer({ channel, onNotLive }: { channel: string; onNotLive?: () => void }): JSX.Element {
	const videoRef = useRef<HTMLDivElement>(null)
	const [state, setState] = useState<State>("connecting")
	const [needTap, setNeedTap] = useState(false)
	const audioRef = useRef<any>(null)

	useEffect(() => {
		let client: any = null
		let cancelled = false
		;(async () => {
			try {
				const r = await fetch(`/api/live/token?channel=${encodeURIComponent(channel)}`)
				const d = await r.json().catch(() => ({}))
				if (cancelled) return
				if (!r.ok) {
					if (r.status === 409 || r.status === 400) {
						setState("not_live")
						onNotLive?.()
					} else setState("error")
					return
				}
				const AgoraRTC = (await import("agora-rtc-sdk-ng")).default
				if (cancelled) return
				AgoraRTC.setLogLevel(3)
				AgoraRTC.onAutoplayFailed = () => setNeedTap(true)
				client = AgoraRTC.createClient({ mode: "live", codec: "vp8" })
				client.on("user-published", async (user: any, mediaType: "audio" | "video") => {
					await client.subscribe(user, mediaType)
					if (mediaType === "video" && videoRef.current) {
						user.videoTrack?.play(videoRef.current, { fit: "contain" })
						setState("playing")
					}
					if (mediaType === "audio") {
						audioRef.current = user.audioTrack
						user.audioTrack?.play()
					}
				})
				client.on("user-unpublished", (_user: any, mediaType: string) => {
					if (mediaType === "video") setState("waiting")
				})
				client.on("user-left", () => setState("host_left"))
				await client.setClientRole("audience")
				await client.join(d.appId, d.channel, d.token, d.uid)
				if (!cancelled) setState((s) => (s === "connecting" ? "waiting" : s))
			} catch {
				if (!cancelled) setState("error")
			}
		})()
		return () => {
			cancelled = true
			client?.leave().catch(() => undefined)
		}
	}, [channel, onNotLive])

	const message: Record<State, string> = {
		connecting: "Connecting...",
		waiting: "Waiting for the host's video...",
		playing: "",
		host_left: "The host has left. The stream may have ended.",
		error: "We could not connect to this stream. Please check your connection and reload the page.",
		not_live: "This stream is not live at the moment.",
	}

	return (
		<div className="relative w-full overflow-hidden rounded-lg bg-black" style={{ aspectRatio: "16 / 9" }}>
			<div ref={videoRef} className="absolute inset-0" />
			{state !== "playing" && <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-white">{message[state]}</div>}
			{needTap && (
				<button
					type="button"
					className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-white px-4 py-2 text-sm font-bold text-gray-900"
					onClick={() => {
						audioRef.current?.play()
						setNeedTap(false)
					}}
				>
					Tap to turn on sound
				</button>
			)}
		</div>
	)
}
