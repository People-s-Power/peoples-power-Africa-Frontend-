import React, { useState, useEffect, useRef } from "react"
import axios from "axios"
import { SERVER_URL } from "utils/constants"
import { Popover, Whisper } from "rsuite"

interface QuickReply {
  _id: string
  shortcut: string
  content: string
}

interface ComposerInputWithTemplatesProps {
  orgId: string
  value: string
  onChange: (value: string) => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void
  placeholder?: string
  className?: string
  autoFocus?: boolean
  disabled?: boolean
  isTextarea?: boolean
}

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Maximize2, MessageSquareText } from "lucide-react"

export function ComposerInputWithTemplates({
  orgId,
  value,
  onChange,
  onKeyDown,
  placeholder = "Type your message...",
  className = "",
  autoFocus = false,
  disabled = false,
  isTextarea = false,
}: ComposerInputWithTemplatesProps): React.JSX.Element {
  const [replies, setReplies] = useState<QuickReply[]>([])
  const [showPopup, setShowPopup] = useState(false)
  const [filterText, setFilterText] = useState("")
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [isExpanded, setIsExpanded] = useState(false)
  
  const inputRef = useRef<HTMLInputElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!orgId) return
    const fetchReplies = async () => {
      try {
        const { data } = await axios.get(`${SERVER_URL}/api/v5/omnichannel/quick-replies?orgId=${orgId}`, {
          headers: { "x-acting-as": `org:${orgId}` }
        })
        if (data.success) {
          setReplies(data.data)
        }
      } catch (err) {
        console.error("Failed to load quick replies", err)
      }
    }
    fetchReplies()
  }, [orgId])

  useEffect(() => {
    const lastSlashIndex = value.lastIndexOf('/')
    if (lastSlashIndex !== -1 && (lastSlashIndex === 0 || value[lastSlashIndex - 1] === ' ')) {
      const textAfterSlash = value.substring(lastSlashIndex + 1)
      if (!textAfterSlash.includes(' ')) {
        setFilterText(textAfterSlash.toLowerCase())
        setShowPopup(true)
        setSelectedIndex(0)
        return
      }
    }
    setShowPopup(false)
  }, [value])

  const filteredReplies = replies.filter(r => r.shortcut.toLowerCase().includes(filterText))

  const insertTemplate = (content: string) => {
    const lastSlashIndex = value.lastIndexOf('/')
    if (lastSlashIndex !== -1) {
      const newValue = value.substring(0, lastSlashIndex) + content
      onChange(newValue)
    } else {
      onChange(value + content)
    }
    setShowPopup(false)
    inputRef.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (showPopup && filteredReplies.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex(prev => (prev < filteredReplies.length - 1 ? prev + 1 : prev))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex(prev => (prev > 0 ? prev - 1 : prev))
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        insertTemplate(filteredReplies[selectedIndex].content)
      } else if (e.key === 'Escape') {
        setShowPopup(false)
      }
    } else if (onKeyDown) {
      onKeyDown(e)
    }
  }

  useEffect(() => {
    if (showPopup && popupRef.current) {
      const selectedItem = popupRef.current.querySelector(`[data-index="${selectedIndex}"]`) as HTMLElement
      if (selectedItem) {
        selectedItem.scrollIntoView({ block: "nearest" })
      }
    }
  }, [selectedIndex, showPopup])

  useEffect(() => {
    if (isTextarea && inputRef.current) {
      inputRef.current.style.height = "auto"
      inputRef.current.style.height = `${Math.min(inputRef.current.scrollHeight, 120)}px`
    }
  }, [value, isTextarea])

  const popupContent = (
    <Popover full className="w-[320px] max-w-[90vw] !rounded-xl !p-1 shadow-xl bg-white border border-gray-100" style={{ zIndex: 9999 }}>
      {filteredReplies.length > 0 ? (
        <div ref={popupRef} className="max-h-[300px] overflow-y-auto custom-scrollbar">
          {filteredReplies.map((reply, index) => (
            <div
              key={reply._id}
              data-index={index}
              onClick={() => insertTemplate(reply.content)}
              onMouseEnter={() => setSelectedIndex(index)}
              className={`flex flex-col p-2 rounded-lg cursor-pointer transition-colors ${
                index === selectedIndex ? "bg-[#f0f6f2]" : "hover:bg-gray-50"
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-xs text-[#00401C] bg-[#eef5f0] px-1.5 py-0.5 rounded">
                  /{reply.shortcut}
                </span>
                {index === selectedIndex && (
                  <span className="text-[10px] text-gray-400 font-medium tracking-wide">ENTER TO SELECT</span>
                )}
              </div>
              <span className="text-sm text-[#5f7267] line-clamp-2 leading-snug">
                {reply.content}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-3 text-center text-sm text-gray-500">
          No quick replies found matching &quot;/{filterText}&quot;
        </div>
      )}
    </Popover>
  )

  const isFlex1 = className.includes("flex-1")
  const wrapperClass = isFlex1 ? "relative min-w-0 flex-1" : "relative w-full"
  const inputClassName = isFlex1 && !className.includes("w-full") ? `${className} w-full` : className

  return (
    <>
      <Whisper
        placement="topStart"
        trigger="none"
        open={showPopup && !isExpanded}
        speaker={popupContent}
        container={typeof document !== "undefined" ? document.body : undefined}
      >
        <div className={wrapperClass}>
          {isTextarea ? (
            <textarea
              ref={inputRef as unknown as React.RefObject<HTMLTextAreaElement>}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              className={`${inputClassName} resize-none custom-scrollbar pr-10`}
              autoFocus={autoFocus}
              disabled={disabled}
              rows={1}
            />
          ) : (
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              className={inputClassName}
              autoFocus={autoFocus}
              disabled={disabled}
              autoComplete="off"
            />
          )}
          {isTextarea && (
            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              className="absolute right-2 top-2 p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-muted/50 transition-colors"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </Whisper>

      <Dialog open={isExpanded} onOpenChange={setIsExpanded}>
        <DialogContent
          blur
          className="left-auto right-3 top-1/2 flex h-[min(620px,calc(100dvh-24px))] w-[calc(100vw-24px)] max-w-[560px] translate-x-0 flex-col gap-0 overflow-hidden rounded-2xl border border-[#d8e3db] bg-white p-0 shadow-[0_24px_80px_rgba(23,55,40,0.18)] data-[state=closed]:slide-out-to-right-8 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-right-8 data-[state=open]:slide-in-from-top-[48%] sm:right-5 sm:rounded-3xl"
        >
          <DialogHeader className="shrink-0 border-b border-[#e8f0eb] bg-gradient-to-r from-[#f8fbf9] via-white to-[#f3f8f5] px-5 py-4">
            <div className="flex items-center gap-3 pr-9">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#00401C] text-white shadow-sm">
                <MessageSquareText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base font-semibold leading-tight text-[#00401C]">
                  Edit Message
                </DialogTitle>
                <p className="mt-1 text-xs text-[#6f8276]">
                  Compose a longer WhatsApp reply before sending.
                </p>
              </div>
            </div>
          </DialogHeader>
          <div className="relative flex min-h-0 flex-1 bg-[#fbfdfc] p-4">
            <div className="relative flex min-h-0 flex-1 rounded-2xl border border-[#d8e3db] bg-white shadow-inner shadow-[#00401C]/[0.03]">
              <textarea
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={placeholder}
                className="h-full w-full resize-none rounded-2xl bg-transparent px-4 py-4 text-sm leading-6 text-[#00401C] outline-none custom-scrollbar placeholder:text-[#9aac9f]"
                autoFocus
              />
            </div>
            <Whisper
              placement="topStart"
              trigger="none"
              open={showPopup && isExpanded}
              speaker={popupContent}
              container={typeof document !== "undefined" ? document.body : undefined}
            >
              <div className="absolute inset-0 pointer-events-none" />
            </Whisper>
          </div>
          <div className="flex shrink-0 items-center justify-between border-t border-[#e8f0eb] bg-white px-5 py-3 text-xs text-[#6f8276]">
            <span>Type / for quick replies</span>
            <span className="tabular-nums">{value.trim().length} characters</span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
