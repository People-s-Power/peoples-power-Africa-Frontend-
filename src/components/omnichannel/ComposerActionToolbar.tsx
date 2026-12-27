import React, { useState, useEffect, useRef } from "react"
import axios from "axios"
import { SERVER_URL } from "utils/constants"
import { Zap, CalendarPlus, Search, FileText } from "lucide-react"
import { useCrmForms } from "@/hooks/use-crm"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useAppointmentLinks } from "@/hooks/use-appointment-links"
import { cn } from "@/lib/utils"

interface QuickReply {
	_id: string
	shortcut: string
	content: string
}

interface ComposerActionToolbarProps {
	orgId: string
	onInsertText: (text: string) => void
}

export function ComposerActionToolbar({ orgId, onInsertText }: ComposerActionToolbarProps) {
	// Quick reply picker state
	const [quickReplies, setQuickReplies] = useState<QuickReply[]>([])
	const [qrPickerOpen, setQrPickerOpen] = useState(false)
	const [qrSearch, setQrSearch] = useState("")
	const qrPickerRef = useRef<HTMLDivElement>(null)
	const qrButtonRef = useRef<HTMLButtonElement>(null)

	// Appointment link picker state
	const { data: appointmentLinks = [] } = useAppointmentLinks(orgId)
	const [apptPickerOpen, setApptPickerOpen] = useState(false)
	const apptPickerRef = useRef<HTMLDivElement>(null)
	const apptButtonRef = useRef<HTMLButtonElement>(null)

	// Form picker state
	const { data: crmForms = [] } = useCrmForms(orgId)
	const [formPickerOpen, setFormPickerOpen] = useState(false)
	const [formSearch, setFormSearch] = useState("")
	const formPickerRef = useRef<HTMLDivElement>(null)
	const formButtonRef = useRef<HTMLButtonElement>(null)

	useEffect(() => {
		if (!orgId) return
		const fetchQuickReplies = async () => {
			try {
				const { data } = await axios.get(`${SERVER_URL}/api/v5/omnichannel/quick-replies?orgId=${orgId}`, {
					headers: { "x-acting-as": `org:${orgId}` }
				})
				if (data.success) setQuickReplies(data.data)
			} catch { /* silent */ }
		}
		fetchQuickReplies()
	}, [orgId])

	// Close quick reply picker on outside click
	useEffect(() => {
		if (!qrPickerOpen) return
		const handleClick = (e: MouseEvent) => {
			if (
				qrPickerRef.current && !qrPickerRef.current.contains(e.target as Node) &&
				qrButtonRef.current && !qrButtonRef.current.contains(e.target as Node)
			) {
				setQrPickerOpen(false)
				setQrSearch("")
			}
		}
		document.addEventListener("mousedown", handleClick)
		return () => document.removeEventListener("mousedown", handleClick)
	}, [qrPickerOpen])

	// Close appointment picker on outside click
	useEffect(() => {
		if (!apptPickerOpen) return
		const handleClick = (e: MouseEvent) => {
			if (
				apptPickerRef.current && !apptPickerRef.current.contains(e.target as Node) &&
				apptButtonRef.current && !apptButtonRef.current.contains(e.target as Node)
			) {
				setApptPickerOpen(false)
			}
		}
		document.addEventListener("mousedown", handleClick)
		return () => document.removeEventListener("mousedown", handleClick)
	}, [apptPickerOpen])

	// Close form picker on outside click
	useEffect(() => {
		if (!formPickerOpen) return
		const handleClick = (e: MouseEvent) => {
			if (
				formPickerRef.current && !formPickerRef.current.contains(e.target as Node) &&
				formButtonRef.current && !formButtonRef.current.contains(e.target as Node)
			) {
				setFormPickerOpen(false)
				setFormSearch("")
			}
		}
		document.addEventListener("mousedown", handleClick)
		return () => document.removeEventListener("mousedown", handleClick)
	}, [formPickerOpen])

	const filteredQr = quickReplies.filter(r => {
		if (!qrSearch.trim()) return true
		const q = qrSearch.toLowerCase()
		return r.shortcut.toLowerCase().includes(q) || r.content.toLowerCase().includes(q)
	})

	const insertQuickReply = (content: string) => {
		onInsertText(content)
		setQrPickerOpen(false)
		setQrSearch("")
	}

	const insertAppointmentLink = (slug: string) => {
		const url = `${window.location.origin}/book/${slug}`
		onInsertText(`Here is my booking link: ${url}`)
		setApptPickerOpen(false)
	}

	const filteredForms = Array.isArray(crmForms) ? crmForms.filter(f => {
		if (!formSearch.trim()) return true
		const q = formSearch.toLowerCase()
		return f.title?.toLowerCase().includes(q) || f.description?.toLowerCase().includes(q)
	}) : []

	const insertFormLink = (slug: string) => {
		const url = `${window.location.origin}/form/${slug}`
		onInsertText(`Please fill out this form: ${url}`)
		setFormPickerOpen(false)
		setFormSearch("")
	}

	return (
		<TooltipProvider delayDuration={200}>
			<div className="flex items-center gap-1 shrink-0 pb-1">
				<div className="relative">
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								ref={qrButtonRef}
								type="button"
								onClick={() => { setQrPickerOpen(prev => !prev); setQrSearch(""); setApptPickerOpen(false); setFormPickerOpen(false); }}
								className={cn(
									"flex items-center justify-center w-8 h-8 rounded-lg border transition-all duration-150 active:scale-95",
									qrPickerOpen
										? "border-[#0B6E4F] bg-[#e8f0eb] text-[#00401C] shadow-sm"
										: "border-[#d8e3db] bg-[#f6faf7] text-[#5f7267] hover:bg-[#e8f0eb] hover:text-[#00401C] hover:border-[#b7cebe]"
								)}
							>
								<Zap className="h-4 w-4" />
							</button>
						</TooltipTrigger>
						<TooltipContent side="top" className="text-xs">Quick Replies</TooltipContent>
					</Tooltip>

					{/* Quick Reply Picker Panel */}
					{qrPickerOpen && (
						<div
							ref={qrPickerRef}
							className="absolute bottom-full left-0 mb-2 w-[min(300px,calc(100vw-24px))] bg-white dark:bg-zinc-900 rounded-xl border border-[#d8e3db] dark:border-zinc-700 shadow-xl overflow-hidden z-50"
						>
							<div className="flex items-center gap-2 px-3 py-2.5 border-b border-[#e8f0eb] bg-[#f8fbf9]">
								<Zap className="h-3.5 w-3.5 text-[#0B6E4F]" />
								<span className="text-xs font-semibold text-[#00401C]">Quick Replies</span>
								<span className="ml-auto text-[10px] text-[#8fa398] font-medium">{quickReplies.length} saved</span>
							</div>
							{quickReplies.length > 3 && (
								<div className="px-3 py-2 border-b border-[#e8f0eb]">
									<div className="relative">
										<Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8fa398]" />
										<input
											type="text"
											value={qrSearch}
											onChange={e => setQrSearch(e.target.value)}
											placeholder="Search replies..."
											className="w-full rounded-lg border border-[#e3ece5] bg-white pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[#b7cebe] focus:ring-1 focus:ring-[#c8ddcf]/30 transition-all placeholder:text-[#b0c4b8]"
											autoFocus
										/>
									</div>
								</div>
							)}
							<div className="max-h-[240px] overflow-y-auto">
								{filteredQr.length > 0 ? (
									filteredQr.map(reply => (
										<button
											key={reply._id}
											type="button"
											onClick={() => insertQuickReply(reply.content)}
											className="w-full text-left px-3 py-2.5 hover:bg-[#f0f6f2] transition-colors duration-100 border-b border-[#f0f4f1] last:border-b-0 group"
										>
											<div className="flex items-center justify-between mb-0.5">
												<span className="font-mono text-[11px] font-semibold text-[#0B6E4F] bg-[#e8f0eb] px-1.5 py-0.5 rounded">
													/{reply.shortcut}
												</span>
												<span className="text-[10px] text-[#b0c4b8] group-hover:text-[#5f7267] transition-colors">
													click to insert
												</span>
											</div>
											<div className="text-xs text-[#5f7267] line-clamp-2 leading-relaxed mt-1">
												{reply.content}
											</div>
										</button>
									))
								) : (
									<div className="px-3 py-6 text-center">
										<div className="text-xs text-[#8fa398]">
											{quickReplies.length === 0 ? "No quick replies created yet" : `No match for "${qrSearch}"`}
										</div>
									</div>
								)}
							</div>
						</div>
					)}
				</div>

				<div className="relative">
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								ref={apptButtonRef}
								type="button"
								onClick={() => { setApptPickerOpen(prev => !prev); setQrPickerOpen(false); setFormPickerOpen(false); }}
								className={cn(
									"flex items-center justify-center w-8 h-8 rounded-lg border transition-all duration-150 active:scale-95",
									apptPickerOpen
										? "border-[#0B6E4F] bg-[#e8f0eb] text-[#00401C] shadow-sm"
										: "border-[#d8e3db] bg-[#f6faf7] text-[#5f7267] hover:bg-[#e8f0eb] hover:text-[#00401C] hover:border-[#b7cebe]"
								)}
							>
								<CalendarPlus className="h-4 w-4" />
							</button>
						</TooltipTrigger>
						<TooltipContent side="top" className="text-xs">Appointment Link</TooltipContent>
					</Tooltip>

					{/* Appointment Link Picker Panel */}
					{apptPickerOpen && (
						<div
							ref={apptPickerRef}
							className="absolute bottom-full left-0 mb-2 w-[min(300px,calc(100vw-24px))] bg-white dark:bg-zinc-900 rounded-xl border border-[#d8e3db] dark:border-zinc-700 shadow-xl overflow-hidden z-50"
						>
							<div className="flex items-center gap-2 px-3 py-2.5 border-b border-[#e8f0eb] bg-[#f8fbf9]">
								<CalendarPlus className="h-3.5 w-3.5 text-[#0B6E4F]" />
								<span className="text-xs font-semibold text-[#00401C]">Booking Links</span>
								<span className="ml-auto text-[10px] text-[#8fa398] font-medium">{appointmentLinks.length} available</span>
							</div>
							
							<div className="max-h-[240px] overflow-y-auto">
								{appointmentLinks.length > 0 ? (
									appointmentLinks.map(link => (
										<button
											key={link._id}
											type="button"
											onClick={() => insertAppointmentLink(link.slug)}
											className="w-full text-left px-3 py-2.5 hover:bg-[#f0f6f2] transition-colors duration-100 border-b border-[#f0f4f1] last:border-b-0 group"
										>
											<div className="flex items-center justify-between mb-0.5">
												<span className="font-semibold text-xs text-[#0B6E4F] truncate max-w-[180px]">
													{link.title}
												</span>
												<span className="text-[10px] text-[#b0c4b8] group-hover:text-[#5f7267] transition-colors">
													click to insert
												</span>
											</div>
											{link.description && (
												<div className="text-[10px] text-[#5f7267] line-clamp-1 mt-0.5">
													{link.description}
												</div>
											)}
											<div className="flex items-center gap-2 mt-1.5">
												<span className="text-[9px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">
													{link.duration}m
												</span>
												<span className="text-[9px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">
													{link.paymentSettings?.requirePayment ? 'Paid' : 'Free'}
												</span>
											</div>
										</button>
									))
								) : (
									<div className="px-3 py-6 text-center">
										<div className="text-xs text-[#8fa398]">
											No booking links found. Create one in Settings.
										</div>
									</div>
								)}
							</div>
						</div>
					)}
				</div>

				<div className="relative">
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								ref={formButtonRef}
								type="button"
								onClick={() => { setFormPickerOpen(prev => !prev); setFormSearch(""); setQrPickerOpen(false); setApptPickerOpen(false); }}
								className={cn(
									"flex items-center justify-center w-8 h-8 rounded-lg border transition-all duration-150 active:scale-95",
									formPickerOpen
										? "border-[#0B6E4F] bg-[#e8f0eb] text-[#00401C] shadow-sm"
										: "border-[#d8e3db] bg-[#f6faf7] text-[#5f7267] hover:bg-[#e8f0eb] hover:text-[#00401C] hover:border-[#b7cebe]"
								)}
							>
								<FileText className="h-4 w-4" />
							</button>
						</TooltipTrigger>
						<TooltipContent side="top" className="text-xs">Send Form</TooltipContent>
					</Tooltip>

					{/* Form Picker Panel */}
					{formPickerOpen && (
						<div
							ref={formPickerRef}
							className="absolute bottom-full left-0 mb-2 w-[min(300px,calc(100vw-24px))] bg-white dark:bg-zinc-900 rounded-xl border border-[#d8e3db] dark:border-zinc-700 shadow-xl overflow-hidden z-50"
						>
							<div className="flex items-center gap-2 px-3 py-2.5 border-b border-[#e8f0eb] bg-[#f8fbf9]">
								<FileText className="h-3.5 w-3.5 text-[#0B6E4F]" />
								<span className="text-xs font-semibold text-[#00401C]">Forms</span>
								<span className="ml-auto text-[10px] text-[#8fa398] font-medium">{Array.isArray(crmForms) ? crmForms.length : 0} available</span>
							</div>
							
							{Array.isArray(crmForms) && crmForms.length > 3 && (
								<div className="px-3 py-2 border-b border-[#e8f0eb]">
									<div className="relative">
										<Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8fa398]" />
										<input
											type="text"
											value={formSearch}
											onChange={e => setFormSearch(e.target.value)}
											placeholder="Search forms..."
											className="w-full rounded-lg border border-[#e3ece5] bg-white pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[#b7cebe] focus:ring-1 focus:ring-[#c8ddcf]/30 transition-all placeholder:text-[#b0c4b8]"
											autoFocus
										/>
									</div>
								</div>
							)}

							<div className="max-h-[240px] overflow-y-auto">
								{filteredForms.length > 0 ? (
									filteredForms.map((form: any) => (
										<button
											key={form._id || form.id}
											type="button"
											onClick={() => insertFormLink(form.slug)}
											className="w-full text-left px-3 py-2.5 hover:bg-[#f0f6f2] transition-colors duration-100 border-b border-[#f0f4f1] last:border-b-0 group"
										>
											<div className="flex items-center justify-between mb-0.5">
												<span className="font-semibold text-xs text-[#0B6E4F] truncate max-w-[180px]">
													{form.title}
												</span>
												<span className="text-[10px] text-[#b0c4b8] group-hover:text-[#5f7267] transition-colors">
													click to insert
												</span>
											</div>
											{form.description && (
												<div className="text-[10px] text-[#5f7267] line-clamp-1 mt-0.5">
													{form.description}
												</div>
											)}
										</button>
									))
								) : (
									<div className="px-3 py-6 text-center">
										<div className="text-xs text-[#8fa398]">
											{Array.isArray(crmForms) && crmForms.length === 0 ? "No forms found. Create one in Settings." : `No match for "${formSearch}"`}
										</div>
									</div>
								)}
							</div>
						</div>
					)}
				</div>
			</div>
		</TooltipProvider>
	)
}
