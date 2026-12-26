/**
 * Voice input hook shared by the compact helpers (comments, replies, inbox messages).
 * Same behaviour as the mic in FieldAssist: server Whisper (/api/transcribe) when GET /api/petition-assistant
 * reports whisper, otherwise the browser Web Speech API (en-NG); micMode is null when neither works, so the
 * caller hides the button. Transcribed text is only handed to onText; nothing is ever sent automatically.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { detectMicMode, getSpeechRecognitionCtor, MicMode, useAssistantStatus } from "./useAssistantStatus"

const MAX_RECORD_MS = 120000
export const ASSIST_BUSY = "AI helper is busy, try again."

function blobToBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const r = new FileReader()
		r.onloadend = () => resolve(String(r.result || "").replace(/^data:[^,]*,/, ""))
		r.onerror = () => reject(r.error)
		r.readAsDataURL(blob)
	})
}

export function useDictation(onText: (text: string) => void) {
	const status = useAssistantStatus()
	const [micMode, setMicMode] = useState<MicMode>(null)
	const [recording, setRecording] = useState(false)
	const [transcribing, setTranscribing] = useState(false)
	const [error, setError] = useState("")
	const recorderRef = useRef<any>(null)
	const recogRef = useRef<any>(null)
	const stopTimerRef = useRef<any>(null)
	const onTextRef = useRef(onText)
	onTextRef.current = onText

	useEffect(() => {
		if (status.enabled) setMicMode(detectMicMode(status.whisper))
	}, [status.enabled, status.whisper])

	const stop = useCallback(() => {
		if (stopTimerRef.current) clearTimeout(stopTimerRef.current)
		stopTimerRef.current = null
		try {
			if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop()
		} catch {
			/* ignore */
		}
		try {
			recogRef.current?.stop()
		} catch {
			/* ignore */
		}
	}, [])

	useEffect(() => () => stop(), [stop])

	const emit = (t: string) => {
		const s = (t || "").trim()
		if (s) onTextRef.current(s)
	}

	const startWhisper = async () => {
		setError("")
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
			const MR = (window as any).MediaRecorder
			const preferred = ["audio/webm", "audio/ogg", "audio/mp4"].find((t) => MR.isTypeSupported?.(t))
			const rec = preferred ? new MR(stream, { mimeType: preferred }) : new MR(stream)
			const chunks: Blob[] = []
			rec.ondataavailable = (e: any) => e.data && e.data.size && chunks.push(e.data)
			rec.onstop = async () => {
				stream.getTracks().forEach((t) => t.stop())
				setRecording(false)
				const mime = (rec.mimeType || preferred || "audio/webm").split(";")[0]
				const blob = new Blob(chunks, { type: mime })
				if (!blob.size) return
				if (blob.size > 4 * 1024 * 1024) {
					setError("That recording is too long. Please record a shorter message.")
					return
				}
				setTranscribing(true)
				try {
					const audio = await blobToBase64(blob)
					const r = await fetch("/api/transcribe", {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ audio, mime }),
					})
					const data = await r.json().catch(() => null)
					if (!r.ok) throw new Error(data?.error || "transcription_error")
					emit(data?.text || "")
				} catch (e: any) {
					setError(e?.message === "rate_limited" || e?.message === "daily_cap_reached" ? ASSIST_BUSY : "Sorry, we could not transcribe that. Please type instead.")
				} finally {
					setTranscribing(false)
				}
			}
			recorderRef.current = rec
			rec.start()
			setRecording(true)
			stopTimerRef.current = setTimeout(() => stop(), MAX_RECORD_MS)
		} catch {
			setRecording(false)
			setError("Microphone not available. Please allow microphone access or type instead.")
		}
	}

	const startWebSpeech = () => {
		setError("")
		const Ctor = getSpeechRecognitionCtor()
		if (!Ctor) return
		try {
			const recog = new Ctor()
			recog.lang = "en-NG"
			recog.interimResults = false
			recog.continuous = true
			recog.maxAlternatives = 1
			recog.onresult = (e: any) => {
				let text = ""
				for (let i = e.resultIndex; i < e.results.length; i++) {
					if (e.results[i].isFinal) text += e.results[i][0].transcript + " "
				}
				emit(text)
			}
			recog.onerror = (e: any) => {
				if (e?.error && e.error !== "no-speech" && e.error !== "aborted") setError("Voice input stopped. Please allow microphone access or type instead.")
			}
			recog.onend = () => setRecording(false)
			recogRef.current = recog
			recog.start()
			setRecording(true)
			stopTimerRef.current = setTimeout(() => stop(), MAX_RECORD_MS)
		} catch {
			setRecording(false)
			setError("Voice input is not available in this browser.")
		}
	}

	const toggle = () => {
		if (recording) return stop()
		if (micMode === "whisper") return void startWhisper()
		if (micMode === "webspeech") return startWebSpeech()
	}

	return { enabled: status.enabled, micMode, recording, transcribing, error, setError, toggle, stop }
}
