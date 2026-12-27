import { io } from "socket.io-client"
import cookie from "js-cookie"
import { SERVER_URL, TOKEN_NAME } from "@/utils/constants"

export const socket = io(SERVER_URL, { autoConnect: false })

export function syncAppSocket(userId?: string): void {
  const token = cookie.get(TOKEN_NAME)
  if (!token || token === "undefined" || token === "null") {
    if (socket.connected) socket.disconnect()
    return
  }

  const authorization = `Bearer ${token}`
  socket.auth = { token, Authorization: authorization }
  socket.io.opts.query = { user_id: userId || cookie.get("user_id") }
  socket.io.opts.extraHeaders = { Authorization: authorization }
  socket.io.opts.transportOptions = {
    ...(socket.io.opts.transportOptions || {}),
    polling: {
      ...((socket.io.opts.transportOptions as any)?.polling || {}),
      extraHeaders: { Authorization: authorization },
    },
  }
  if (!socket.connected) socket.connect()
}

export function disconnectAppSocket(): void {
  if (socket.connected) socket.disconnect()
}
