import React, { useState, useEffect, useRef } from "react"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import {
  Phone,
  Mail,
  MessageCircle,
  MessageSquare,
  Send,
  X,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
} from "lucide-react"
import { ComposerInputWithTemplates } from "@/components/omnichannel/ComposerInputWithTemplates"
import { ComposerActionToolbar } from "@/components/omnichannel/ComposerActionToolbar"

// ─── WhatsApp Icon ──────────────────────────────────────────────────────────────

function WhatsAppIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" className={className}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.067 2.877 1.215 3.076.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  )
}

// ─── WhatsApp Composer Modal ────────────────────────────────────────────────────

interface WhatsAppComposerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  phone: string
  leadName: string
  onSend: (message: string) => Promise<void>
  isSending: boolean
  orgId?: string
}

export function WhatsAppComposerModal({
  open,
  onOpenChange,
  phone,
  leadName,
  onSend,
  isSending,
  orgId,
}: WhatsAppComposerProps):React.JSX.Element {
  const [message, setMessage] = useState("")
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (open) {
      setMessage("")
      setTimeout(() => textareaRef.current?.focus(), 100)
    }
  }, [open])

  const handleSend = async () => {
    if (!message.trim() || isSending) return
    await onSend(message.trim())
    setMessage("")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg rounded-3xl p-0 border-none shadow-2xl overflow-hidden ring-1 ring-slate-100">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-600 to-emerald-700 px-6 py-4 flex items-center gap-4">
          <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
            <WhatsAppIcon size={22} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-white font-black text-sm tracking-tight truncate">{leadName}</h3>
            <p className="text-emerald-100 text-[11px] font-bold">{phone}</p>
          </div>
          <Badge className="bg-white/15 text-white border-white/20 text-[9px] font-black uppercase tracking-widest">
            WhatsApp
          </Badge>
        </div>

        {/* Message Area */}
        <div className="p-6 space-y-4">
          <div className="space-y-2">
            <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Message</Label>
            <div className="mb-1">
              <ComposerActionToolbar 
                orgId={orgId || ""} 
                onInsertText={(text) => setMessage(prev => prev ? prev + text : text)} 
              />
            </div>
            <ComposerInputWithTemplates
              orgId={orgId || ""}
              value={message}
              onChange={setMessage}
              isTextarea
              placeholder="Type your WhatsApp message..."
              className="min-h-[120px] w-full bg-slate-50/50 border border-slate-100 rounded-xl focus:bg-white focus:ring-emerald-50 transition-all text-sm font-medium resize-none p-3"
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  handleSend()
                }
              }}
            />
            <p className="text-[9px] text-slate-400 italic">Press Ctrl+Enter to send</p>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2 text-[10px] text-emerald-600 font-bold">
              <WhatsAppIcon size={12} className="text-emerald-500" />
              Sent via WhatsApp Business
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                className="rounded-xl h-9 px-4 font-black uppercase text-[10px] tracking-widest border-slate-200"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                className="bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl h-9 px-6 font-black uppercase text-[10px] tracking-widest shadow-lg shadow-emerald-600/20 gap-2"
                onClick={handleSend}
                disabled={!message.trim() || isSending}
              >
                {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {isSending ? "Sending..." : "Send"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── SMS Composer Modal ─────────────────────────────────────────────────────────

interface SmsComposerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  phone: string
  leadName: string
  onSend: (message: string) => Promise<void>
  isSending: boolean
  fromNumber?: string
  orgId?: string
}

export function SmsComposerModal({
  open,
  onOpenChange,
  phone,
  leadName,
  onSend,
  isSending,
  fromNumber,
  orgId,
}: SmsComposerProps): React.JSX.Element {
  const [message, setMessage] = useState("")
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const charLimit = 1600
  const segmentSize = 160

  useEffect(() => {
    if (open) {
      setMessage("")
      setTimeout(() => textareaRef.current?.focus(), 100)
    }
  }, [open])

  const handleSend = async () => {
    if (!message.trim() || isSending) return
    await onSend(message.trim())
    setMessage("")
  }

  const segments = Math.ceil(message.length / segmentSize) || 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg rounded-3xl p-0 border-none shadow-2xl overflow-hidden ring-1 ring-slate-100">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600 to-indigo-700 px-6 py-4 flex items-center gap-4">
          <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
            <MessageCircle size={20} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-white font-black text-sm tracking-tight truncate">{leadName}</h3>
            <p className="text-indigo-100 text-[11px] font-bold">{phone}</p>
          </div>
          <Badge className="bg-white/15 text-white border-white/20 text-[9px] font-black uppercase tracking-widest">
            SMS
          </Badge>
        </div>

        {/* Message Area */}
        <div className="p-6 space-y-4">
          {fromNumber && (
            <div className="flex items-center gap-2 text-[11px]">
              <span className="font-bold text-slate-400 uppercase tracking-tighter">From:</span>
              <span className="font-bold text-indigo-600">{fromNumber}</span>
            </div>
          )}

          <div className="space-y-2">
            <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Message</Label>
            <div className="mb-1">
              <ComposerActionToolbar 
                orgId={orgId || ""} 
                onInsertText={(text) => setMessage(prev => prev ? prev + text : text)} 
              />
            </div>
            <ComposerInputWithTemplates
              orgId={orgId || ""}
              value={message}
              onChange={(val) => setMessage(val.slice(0, charLimit))}
              isTextarea
              placeholder="Type your SMS message..."
              className="min-h-[120px] w-full bg-slate-50/50 border border-slate-100 rounded-xl focus:bg-white focus:ring-indigo-50 transition-all text-sm font-medium resize-none p-3"
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  handleSend()
                }
              }}
            />
            <div className="flex items-center justify-between">
              <p className="text-[9px] text-slate-400 italic">Press Ctrl+Enter to send</p>
              <div className="flex items-center gap-3">
                <span className={cn("text-[9px] font-bold", message.length > charLimit - 50 ? "text-amber-500" : "text-slate-400")}>
                  {message.length}/{charLimit}
                </span>
                {segments > 1 && (
                  <Badge variant="outline" className="text-[8px] h-4 px-1.5 font-bold border-indigo-200 text-indigo-500">
                    {segments} segments
                  </Badge>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2 text-[10px] text-indigo-500 font-bold">
              <MessageCircle size={12} />
              SMS Message
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                className="rounded-xl h-9 px-4 font-black uppercase text-[10px] tracking-widest border-slate-200"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                className="bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl h-9 px-6 font-black uppercase text-[10px] tracking-widest shadow-lg shadow-indigo-600/20 gap-2"
                onClick={handleSend}
                disabled={!message.trim() || isSending}
              >
                {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {isSending ? "Sending..." : "Send SMS"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── Call Composer Modal ────────────────────────────────────────────────────────

interface CallComposerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  phone: string
  leadName: string
  fromNumber?: string
  onInitiateCall: () => void
  isDialing: boolean
}

export function CallComposerModal({
  open,
  onOpenChange,
  phone,
  leadName,
  fromNumber,
  onInitiateCall,
  isDialing,
}: CallComposerProps): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-3xl p-0 border-none shadow-2xl overflow-hidden ring-1 ring-slate-100">
        {/* Header */}
        <div className="bg-gradient-to-r from-rose-500 to-rose-600 px-6 py-5 flex flex-col items-center gap-3 text-center">
          <div className="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center shadow-inner">
            <Phone size={28} className="text-white" />
          </div>
          <div>
            <h3 className="text-white font-black text-lg tracking-tight">{leadName}</h3>
            <p className="text-rose-100 text-sm font-bold mt-1">{phone}</p>
          </div>
        </div>

        {/* Actions */}
        <div className="p-6 space-y-5">
          {fromNumber && (
            <div className="flex items-center justify-center gap-2 text-[11px]">
              <span className="font-bold text-slate-400 uppercase tracking-tighter">Calling from:</span>
              <span className="font-bold text-rose-600">{fromNumber}</span>
            </div>
          )}

          <div className="bg-slate-50 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-slate-400 uppercase tracking-tighter">Contact</span>
              <span className="font-bold text-slate-700">{leadName}</span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-slate-400 uppercase tracking-tighter">Number</span>
              <span className="font-bold text-slate-700">{phone}</span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-slate-400 uppercase tracking-tighter">Type</span>
              <Badge variant="outline" className="text-[8px] font-black uppercase tracking-widest border-rose-200 text-rose-500">
                Outbound Call
              </Badge>
            </div>
          </div>

          <div className="flex gap-3">
            <Button
              variant="outline"
              className="flex-1 rounded-xl h-11 font-black uppercase text-[11px] tracking-widest border-slate-200"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              className="flex-1 bg-rose-500 text-white hover:bg-rose-600 rounded-xl h-11 font-black uppercase text-[11px] tracking-widest shadow-lg shadow-rose-500/20 gap-2"
              onClick={onInitiateCall}
              disabled={isDialing}
            >
              {isDialing ? <Loader2 size={16} className="animate-spin" /> : <PhoneCall size={16} />}
              {isDialing ? "Connecting..." : "Start Call"}
            </Button>
          </div>

          <p className="text-[9px] text-center text-slate-400 font-medium">
            This call will be placed through your organization&apos;s phone line
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── Platform Message Composer Modal ────────────────────────────────────────────

interface PlatformMessageComposerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  leadName: string
  onSend: (message: string) => Promise<void>
  isSending: boolean
  orgId?: string
}

export function PlatformMessageComposerModal({
  open,
  onOpenChange,
  leadName,
  onSend,
  isSending,
  orgId,
}: PlatformMessageComposerProps): React.JSX.Element {
  const [message, setMessage] = useState("")
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (open) {
      setMessage("")
      setTimeout(() => textareaRef.current?.focus(), 100)
    }
  }, [open])

  const handleSend = async () => {
    if (!message.trim() || isSending) return
    await onSend(message.trim())
    setMessage("")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg rounded-3xl p-0 border-none shadow-2xl overflow-hidden ring-1 ring-slate-100">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-600 to-blue-700 px-6 py-4 flex items-center gap-4">
          <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
            <MessageSquare size={20} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-white font-black text-sm tracking-tight truncate">{leadName}</h3>
            <p className="text-blue-100 text-[11px] font-bold">Platform Direct Message</p>
          </div>
          <Badge className="bg-white/15 text-white border-white/20 text-[9px] font-black uppercase tracking-widest">
            DM
          </Badge>
        </div>

        {/* Message Area */}
        <div className="p-6 space-y-4">
          <div className="space-y-2">
            <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Message</Label>
            <div className="mb-1">
              <ComposerActionToolbar 
                orgId={orgId || ""} 
                onInsertText={(text) => setMessage(prev => prev ? prev + text : text)} 
              />
            </div>
            <ComposerInputWithTemplates
              orgId={orgId || ""}
              value={message}
              onChange={setMessage}
              isTextarea
              placeholder="Type your message..."
              className="min-h-[120px] w-full bg-slate-50/50 border border-slate-100 rounded-xl focus:bg-white focus:ring-blue-50 transition-all text-sm font-medium resize-none p-3"
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  handleSend()
                }
              }}
            />
            <p className="text-[9px] text-slate-400 italic">Press Ctrl+Enter to send</p>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2 text-[10px] text-blue-500 font-bold">
              <MessageSquare size={12} />
              People Power Platform Message
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                className="rounded-xl h-9 px-4 font-black uppercase text-[10px] tracking-widest border-slate-200"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                className="bg-blue-600 text-white hover:bg-blue-700 rounded-xl h-9 px-6 font-black uppercase text-[10px] tracking-widest shadow-lg shadow-blue-600/20 gap-2"
                onClick={handleSend}
                disabled={!message.trim() || isSending}
              >
                {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {isSending ? "Sending..." : "Send"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
