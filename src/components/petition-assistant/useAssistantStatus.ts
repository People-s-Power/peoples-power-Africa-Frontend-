/**
 * Shared, cached feature check for the AI petition assistant.
 *
 * GET /api/petition-assistant is fetched at most once per page load (module-level cache, 10 min TTL),
 * no matter how many assistant buttons / field toolbars are rendered.
 * Uses fetch with a relative URL on purpose: axios.defaults.baseURL points at the external backend.
 */
import { useEffect, useState } from "react"

/** image: AI image generation (/api/petition-image) is available. */
export type AssistantStatus = { enabled: boolean; whisper: boolean; image: boolean; loaded: boolean }
export type MicMode = "whisper" | "webspeech" | null

const TTL_MS = 10 * 60 * 1000
const INITIAL: AssistantStatus = { enabled: false, whisper: false, image: false, loaded: false }

let cached: { value: AssistantStatus; at: number } | null = null
let inflight: Promise<AssistantStatus> | null = null

export function fetchAssistantStatus(): Promise<AssistantStatus> {
	if (cached && Date.now() - cached.at < TTL_MS) return Promise.resolve(cached.value)
	if (inflight) return inflight
	inflight = fetch("/api/petition-assistant", { method: "GET", headers: { accept: "application/json" } })
		.then((r) => (r.ok ? r.json() : null))
		.catch(() => null)
		.then((data) => {
			const value: AssistantStatus = {
				enabled: data?.enabled === true,
				whisper: data?.enabled === true && data?.whisper === true,
				image: data?.image === true,
				loaded: true,
			}
			cached = { value, at: Date.now() }
			inflight = null
			return value
		})
	return inflight
}

export function useAssistantStatus(): AssistantStatus {
	const [status, setStatus] = useState<AssistantStatus>(() =>
		cached && Date.now() - cached.at < TTL_MS ? cached.value : INITIAL,
	)
	useEffect(() => {
		let cancelled = false
		fetchAssistantStatus().then((s) => {
			if (!cancelled) setStatus(s)
		})
		return () => {
			cancelled = true
		}
	}, [])
	return status
}

export function getSpeechRecognitionCtor(): any {
	if (typeof window === "undefined") return null
	const w = window as any
	return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

/** Which voice input works here: server Whisper (needs MediaRecorder), browser Web Speech, or none. */
export function detectMicMode(whisper: boolean): MicMode {
	if (typeof window === "undefined") return null
	const hasRecorder = typeof (window as any).MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia
	if (whisper && hasRecorder) return "whisper"
	if (getSpeechRecognitionCtor()) return "webspeech"
	return null
}
