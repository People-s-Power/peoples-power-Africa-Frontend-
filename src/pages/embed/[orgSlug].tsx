import React, { useEffect, useRef, useState } from "react"
import Head from "next/head"
import { GetServerSideProps } from "next"
import { io, Socket } from "socket.io-client"
import dayjs from "dayjs"

import { SERVER_URL } from "utils/constants"
import { useRouter } from "next/router"
import { widgetColorOrDefault } from "@/lib/widget-color"

interface WidgetConfig {
  orgId: string
  orgName: string
  orgImage: string
  enabled: boolean
  primaryColor: string
  welcomeMessage: string
  headerTitle: string
  position: string
  allowAttachments: boolean
}

interface Message {
  _id: string
  from: string
  to: string
  text?: string
  file?: string
  createdAt: string
  received?: boolean
}

export default function EmbedWidget({ config, orgSlug }: { config: WidgetConfig; orgSlug: string }): JSX.Element {
  const [stage, setStage] = useState<"form" | "chat">("form")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [formError, setFormError] = useState("")
  const [connecting, setConnecting] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const [typingText, setTypingText] = useState("")
  const [userId, setUserId] = useState<string | null>(null)
  const [isAiTyping, setIsAiTyping] = useState<boolean>(false)

  const socketRef = useRef<Socket | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const typingTimer = useRef<any>(null)

  const color = widgetColorOrDefault(config?.primaryColor)
  const isLight = isLightColor(color)
  const textOnColor = isLight ? "#000000" : "#ffffff"

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages.length])

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect()
    }
  }, [])

  const { query } = useRouter()
  const isPreview = query.preview === "1"

  if (!config?.enabled && !isPreview) {
    return (
      <div style={styles.unavailable}>
        <div style={styles.unavailableInner}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>💬</div>
          <p style={{ color: "#6b7280", fontSize: 14, margin: 0 }}>Chat is currently unavailable.</p>
        </div>
      </div>
    )
  }

  async function handleStart(e: React.FormEvent) {
    e.preventDefault()
    setFormError("")
    if (!name.trim() || !email.trim()) {
      setFormError("Please fill in all fields.")
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError("Please enter a valid email.")
      return
    }

    setConnecting(true)
    try {
      const res = await fetch(`${SERVER_URL}/api/v5/chat-widget/${orgSlug}/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim() }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err?.message || "Failed to start session")
      }
      const { token, userId: uid, orgId } = await res.json()
      setUserId(uid)
      connectSocket(token, uid, orgId)
    } catch (err: any) {
      setFormError(err.message || "Could not connect. Please try again.")
      setConnecting(false)
    }
  }

  function connectSocket(token: string, uid: string, orgId: string) {
    const socket = io(SERVER_URL, {
      auth: { token },
      transports: ["websocket", "polling"],
    })
    socketRef.current = socket

    socket.on("connect", () => {
      // Get existing DMs with this org
      socket.emit(
        "get_dms",
        { noDelegated: true },
        (response: any) => {
          const dms = Array.isArray(response) ? response : []
          const existing = dms.find((d: any) =>
            Array.isArray(d.participants) &&
            d.participants.some((p: any) => String(p) === String(orgId))
          )
          if (existing) {
            setMessages(existing.messages || [])
          }
          setConnecting(false)
          setStage("chat")
        }
      )
    })

    socket.on("dm", (dm: any) => {
      setMessages(dm.messages || [])
    })

    socket.on("dm_updated", (dm: any) => {
      setMessages(dm.messages || [])
    })

    // AI reply arrives immediately without waiting for human to send
    socket.on("dm_ai_reply", (data: { dmId: string; text: string; timestamp: string }) => {
      setIsAiTyping(false)
      const aiMessage: Message = {
        _id: Date.now().toString(),
        from: "ai",
        to: uid,
        text: data.text,
        createdAt: data.timestamp || new Date().toISOString(),
        received: true,
      }
      setMessages((prev) => [...prev, aiMessage])
      // Notify parent window so it can show the badge / auto-open
      try {
        window.parent.postMessage({ type: "EH_NEW_MESSAGE", dmId: data.dmId }, "*")
      } catch (err) {
        console.warn("Failed to notify parent window:", err)
      }
    })

    socket.on("typing", (text: string) => {
      setTypingText(typeof text === "string" ? text : "")
      clearTimeout(typingTimer.current)
      typingTimer.current = setTimeout(() => setTypingText(""), 3000)
    })

    socket.on("ai_typing", (data: { dmId: string; isTyping: boolean }) => {
      setIsAiTyping(Boolean(data?.isTyping))
    })

    socket.on("connect_error", () => {
      setFormError("Connection failed. Please try again.")
      setConnecting(false)
    })

    // Store orgId in ref so sendMessage can use it
    ;(socket as any)._orgId = orgId
    ;(socket as any)._userId = uid
  }

  function sendMessage() {
    if (!draft.trim() || sending || !socketRef.current) return
    const socket = socketRef.current
    const orgId = (socket as any)._orgId
    setSending(true)

    socket.emit(
      "send_dm",
      {
        to: orgId,
        text: draft.trim(),
        type: "text",
        dmType: "consumer-to-org",
      },
      (dm: any) => {
        setDraft("")
        setSending(false)
        if (dm && (dm.id || dm._id)) {
          // Only update messages from the ack if we don't already have optimistic AI replies
          // to avoid overwriting them before dm_updated arrives
          setMessages(dm.messages || [])
        }
      }
    )
  }

  const isSent = (msg: Message) => String(msg.from) === String(userId)

  return (
    <>
      <Head>
        <meta name="robots" content="noindex,nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{config.headerTitle || config.orgName} — Chat</title>
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <style>{`
          .typing-bubble {
            display: flex;
            align-items: center;
            gap: 4px;
            padding: 14px 16px;
            background: #f3f4f6;
            border-radius: 18px 18px 18px 4px;
            width: fit-content;
          }
          .typing-dot {
            width: 6px;
            height: 6px;
            background-color: #9ca3af;
            border-radius: 50%;
            animation: typing-bounce 1.4s infinite ease-in-out both;
          }
          .typing-dot:nth-child(1) { animation-delay: -0.32s; }
          .typing-dot:nth-child(2) { animation-delay: -0.16s; }
          @keyframes typing-bounce {
            0%, 80%, 100% { transform: scale(0); }
            40% { transform: scale(1); }
          }
        `}</style>
      </Head>

      <div style={styles.root}>
        {/* Header */}
        <div style={{ ...styles.header, background: color }}>
          <img
            src={config.orgImage || "/images/user.png"}
            alt={config.orgName}
            style={styles.avatar}
            onError={(e) => { (e.currentTarget as HTMLImageElement).src = "/images/user.png" }}
          />
          <div style={{ minWidth: 0 }}>
            <p style={{ ...styles.headerName, color: textOnColor }}>
              {config.headerTitle || config.orgName}
            </p>
            <p style={{ ...styles.headerSub, color: textOnColor + "bb" }}>
              {stage === "chat" ? (typingText || "Online") : "We typically reply in minutes"}
            </p>
          </div>
        </div>

        {/* Body */}
        {stage === "form" ? (
          <form onSubmit={handleStart} style={styles.form}>
            <div style={styles.welcomeBox}>
              <p style={styles.welcomeText}>{config.welcomeMessage}</p>
            </div>

            <div style={styles.fieldGroup}>
              <label style={styles.label}>Your name</label>
              <input
                style={styles.input}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="John Doe"
                disabled={connecting}
              />
            </div>
            <div style={styles.fieldGroup}>
              <label style={styles.label}>Email address</label>
              <input
                style={styles.input}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="john@example.com"
                disabled={connecting}
              />
            </div>

            {formError && <p style={styles.error}>{formError}</p>}

            <button
              type="submit"
              disabled={connecting}
              style={{ ...styles.startBtn, background: color, color: textOnColor }}
            >
              {connecting ? "Connecting…" : "Start Chat"}
            </button>
          </form>
        ) : (
          <>
            <div style={styles.messages}>
              {messages.length === 0 && (
                <div style={styles.emptyState}>
                  <p>Say hello to start the conversation!</p>
                </div>
              )}
              {messages.map((msg, i) => (
                <div
                  key={i}
                  style={{
                    ...styles.msgRow,
                    justifyContent: isSent(msg) ? "flex-end" : "flex-start",
                  }}
                >
                  <div
                    style={{
                      ...styles.bubble,
                      background: isSent(msg) ? color : "#f3f4f6",
                      color: isSent(msg) ? textOnColor : "#111827",
                      borderRadius: isSent(msg) ? "18px 18px 4px 18px" : "18px 18px 18px 4px",
                    }}
                  >
                    {msg.text && <p style={styles.msgText}>{msg.text}</p>}
                    {msg.file && (
                      <img src={msg.file} alt="" style={styles.msgImage} />
                    )}
                    <span style={{ ...styles.msgTime, color: isSent(msg) ? textOnColor + "99" : "#9ca3af" }}>
                      {dayjs(msg.createdAt).format("h:mm A")}
                    </span>
                  </div>
                </div>
              ))}
              {(isAiTyping || typingText) && (
                <div style={{ ...styles.msgRow, justifyContent: "flex-start", marginTop: 8 }}>
                  <div className="typing-bubble">
                    <div className="typing-dot"></div>
                    <div className="typing-dot"></div>
                    <div className="typing-dot"></div>
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            <div style={styles.inputRow}>
              <input
                style={styles.textInput}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    sendMessage()
                  }
                }}
                placeholder="Write a message…"
                disabled={sending}
              />
              <button
                onClick={sendMessage}
                disabled={sending || !draft.trim()}
                style={{
                  ...styles.sendBtn,
                  background: color,
                  color: textOnColor,
                  opacity: !draft.trim() || sending ? 0.5 : 1,
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </button>
            </div>

            <div style={styles.poweredBy}>
              Powered by{" "}
              <a href="https://peoplespower.live" target="_blank" rel="noopener noreferrer" style={{ color, fontWeight: 600, textDecoration: "none" }}>
                People Power
              </a>
            </div>
          </>
        )}
      </div>
    </>
  )
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles: Record<string, React.CSSProperties> = {
  root: {
    fontFamily: "'Inter', sans-serif",
    height: "100vh",
    display: "flex",
    flexDirection: "column",
    background: "#ffffff",
    overflow: "hidden",
    margin: 0,
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "14px 16px",
    flexShrink: 0,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: "50%",
    objectFit: "cover",
    border: "2px solid rgba(255,255,255,0.5)",
    flexShrink: 0,
  },
  headerName: {
    margin: 0,
    fontSize: 15,
    fontWeight: 700,
    lineHeight: 1.3,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  headerSub: {
    margin: 0,
    fontSize: 12,
    lineHeight: 1.4,
  },
  form: {
    flex: 1,
    overflowY: "auto",
    padding: "20px 20px 24px",
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  welcomeBox: {
    background: "#f9fafb",
    borderRadius: 12,
    padding: "14px 16px",
    marginBottom: 4,
  },
  welcomeText: {
    margin: 0,
    fontSize: 14,
    color: "#374151",
    lineHeight: 1.6,
  },
  fieldGroup: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: 600,
    color: "#374151",
  },
  input: {
    padding: "10px 14px",
    borderRadius: 10,
    border: "1.5px solid #e5e7eb",
    fontSize: 14,
    outline: "none",
    fontFamily: "inherit",
    transition: "border-color 0.2s",
  },
  error: {
    color: "#ef4444",
    fontSize: 13,
    margin: 0,
  },
  startBtn: {
    padding: "12px 0",
    borderRadius: 12,
    border: "none",
    cursor: "pointer",
    fontFamily: "inherit",
    fontSize: 15,
    fontWeight: 700,
    marginTop: 4,
  },
  messages: {
    flex: 1,
    overflowY: "auto",
    padding: "12px 14px",
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  emptyState: {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#9ca3af",
    fontSize: 13,
    textAlign: "center",
    padding: "40px 20px",
  },
  msgRow: {
    display: "flex",
  },
  bubble: {
    maxWidth: "82%",
    padding: "10px 14px",
    boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
  },
  msgText: {
    margin: 0,
    fontSize: 14,
    lineHeight: 1.5,
    wordBreak: "break-word",
  },
  msgImage: {
    maxWidth: "100%",
    borderRadius: 8,
    marginTop: 4,
  },
  msgTime: {
    display: "block",
    fontSize: 10,
    marginTop: 4,
    textAlign: "right",
  },
  inputRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "10px 12px",
    borderTop: "1px solid #f3f4f6",
    background: "#fff",
    flexShrink: 0,
  },
  textInput: {
    flex: 1,
    padding: "9px 14px",
    borderRadius: 24,
    border: "1.5px solid #e5e7eb",
    fontSize: 14,
    outline: "none",
    fontFamily: "inherit",
    background: "#f9fafb",
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: "50%",
    border: "none",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    transition: "opacity 0.2s",
  },
  poweredBy: {
    textAlign: "center",
    fontSize: 11,
    color: "#9ca3af",
    padding: "6px 0 10px",
    flexShrink: 0,
  },
  unavailable: {
    height: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "'Inter', sans-serif",
  },
  unavailableInner: {
    textAlign: "center",
    padding: 24,
  },
}

function isLightColor(hex: string): boolean {
  const c = hex.replace("#", "")
  const r = parseInt(c.substring(0, 2), 16)
  const g = parseInt(c.substring(2, 4), 16)
  const b = parseInt(c.substring(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 150
}

export const getServerSideProps: GetServerSideProps = async ({ params, res }) => {
  const orgSlug = params?.orgSlug as string

  // Allow embedding from any domain
  res.setHeader("X-Frame-Options", "ALLOWALL")
  res.setHeader("Content-Security-Policy", "frame-ancestors *")

  try {
    const apiRes = await fetch(`${SERVER_URL}/api/v5/chat-widget/${orgSlug}/config`)
    const config: WidgetConfig = await apiRes.json()
    return { props: { config, orgSlug } }
  } catch {
    return { props: { config: null, orgSlug } }
  }
}
