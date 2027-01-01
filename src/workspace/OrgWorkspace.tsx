import { useCompatQuery } from "@/apollo/use-compat-query"
import React, { useCallback, useEffect, useRef, useState } from "react"
import { useQuery, useMutation } from "@apollo/client"
import { MY_PETITION } from "@/workspace/apollo/queries/petitionQuery"
import { UserAtom } from "atoms/UserAtom"
import CampaignTable, { campaignTitle } from "@/workspace/components/campaign-comp/CampaignTable"
import { Wrapper } from "components/styled/style"
import { checkAccess } from "@/utils/checkAccess"
import dayjs from "dayjs"
import relativeTime from "dayjs/plugin/relativeTime"
import authGuard from "hooks/authGuard"
import FrontLayout from "layout/FrontLayout"
import { NextPage } from "next"
import dynamic from "next/dynamic"
import Head from "next/head"
import Link from "next/link"
import { taskLeadTimelineHref } from "@/lib/task-links"
import { useRecoilValue } from "recoil"
import { ICampaign, IOrg } from "types/Applicant.types"
import { apollo } from "apollo"
import { MY_EVENT } from "@/workspace/apollo/queries/eventQuery"
import { GET_USER_POSTS } from "@/workspace/apollo/queries/postQuery"
import { MY_ADVERTS } from "@/workspace/apollo/queries/advertsQuery"
import router, { useRouter } from "next/router"
import axios from "axios"
import { GET_ORGANIZATION, GET_ORGANIZATIONS } from "@/workspace/apollo/queries/orgQuery"
import { IUser } from "types/Applicant.types"
import { SERVER_URL, TOKEN_NAME } from "utils/constants"
import { print } from "graphql"
import { MY_VICTORIES } from "@/workspace/apollo/queries/victories"
import { ACTIVITIES } from "@/workspace/apollo/queries/orgQuery"
import { GET_TASKS, REMOVE_TASK, UPDATE_TASK, TASKS_FETCH_LIMIT } from "@/workspace/apollo/queries/taskQuery"
import { toast } from "react-toastify"
dayjs.extend(relativeTime)
import { Dropdown } from "rsuite"
import { useActiveProfile } from "@/hooks/use-active-profile"
import usePPActiveAccount, { operatesOrg } from "hooks/useActiveAccount"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { QueryProvider } from "@/context/react-query"
import { Toaster } from "@/components/ui/sonner"
import PermissionDeniedDialog from "@/components/PermissionDeniedDialog"
import { syncAppSocket } from "@/lib/app-socket"
import { useOrgPhoneNumbers } from "@/hooks/use-phone"
import { CREATE_CONTACT, UPLOAD_CONTACTS_CSV } from "@/apollo/queries/contactMutation"
import { GET_CONTACT_PAGE } from "@/apollo/queries/getContacts"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import {
	CalendarDays,
	Check,
	ChevronDown,
	MoreHorizontal,
	CheckSquare2,
	FolderKanban,
	LayoutDashboard,
	MessageSquareMore,
	FileText,
	PanelLeftClose,
	PanelLeftOpen,
	PenSquare,
	Settings2,
	Users2,
	FileEditIcon,
	MoreVertical,
	TrendingUp,
	TrendingDown,
	Phone,
	Wallet,
	Workflow,
} from "lucide-react"


const calculateTrend = (items: any[]) => {
	if (!items || items.length === 0) return { percent: 0, isUp: true };

	const now = new Date();
	const firstDayOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
	const firstDayOfPreviousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

	let currentMonthCount = 0;
	let previousMonthCount = 0;

	items.forEach(item => {
		const dateObj = new Date(item.createdAt || item.date || item.created_at || new Date());
		if (dateObj >= firstDayOfCurrentMonth) {
			currentMonthCount++;
		} else if (dateObj >= firstDayOfPreviousMonth && dateObj < firstDayOfCurrentMonth) {
			previousMonthCount++;
		}
	});

	if (previousMonthCount === 0) {
		return {
			percent: currentMonthCount > 0 ? 100 : 0,
			isUp: true
		};
	}

	const percentChange = Math.round(((currentMonthCount - previousMonthCount) / previousMonthCount) * 100);
	return {
		percent: Math.abs(percentChange),
		isUp: percentChange >= 0
	};
};

const TrendIndicator = ({ data = [] }: { data: any[] }) => {
	const trend = calculateTrend(data);
	if (trend.isUp) {
		return (
			<span className="bg-green-50 px-1.5 py-0.5 rounded-md flex items-center gap-1 leading-none text-green-600">
				<TrendingUp className="w-3 h-3" /> {trend.percent}%
			</span>
		);
	} else {
		return (
			<span className="bg-red-50 px-1.5 py-0.5 rounded-md flex items-center gap-1 leading-none text-red-600">
				<TrendingDown className="w-3 h-3" /> {trend.percent}%
			</span>
		);
	}
};

const getOrgEntityId = (org: any): string => String(org?._id || org?.id || "").trim()

const getEntityId = (value: any): string => String(value?._id || value?.id || value || "").trim()

const isContactOwnedByUser = (contact: any, user: any): boolean => {
	const userId = getEntityId(user)
	if (!userId) return false

	return [contact?.authorId, contact?.author, contact?.createdBy, contact?.ownerUserId]
		.map(getEntityId)
		.some((contactOwnerId) => contactOwnerId === userId)
}

import jscookie from "js-cookie"
import { getPriorityClasses } from "@/lib/task-options"
import { showPermissionDeniedModal } from "@/utils/permission-feedback"
import { useOrgEmailAccounts, useSendEmail } from "@/hooks/use-email"
import { useMessagingUnreadCount } from "@/hooks/use-messaging-unread"
import { SocialBillingBanner, SocialBillingSettingsCard } from "@/components/social-billing/SocialBillingBanner"

const RealtimeAppShell = dynamic(() => import("@/components/app/RealtimeAppShell"), { ssr: false })
const ActivityFeed = dynamic(() => import("components/organization/ActivityFeed"))
const PhoneMessageComponent = dynamic(() => import("components/phone/phone-messaging-component"), { ssr: false })
const MessagesComponent = dynamic(() => import("components/MessagesComponent"), { ssr: false })
const CrmPipelineView = dynamic(() => import("@/components/crm/CrmPipelineView").then((module) => module.CrmPipelineView), { ssr: false })
const AutomationWorkspace = dynamic(() => import("@/components/automation/AutomationWorkspace").then((module) => module.AutomationWorkspace), { ssr: false })
const CrmFormBuilder = dynamic(() => import("components/crm/CrmFormBuilder").then((module) => module.CrmFormBuilder), { ssr: false })
const ContentCalendar = dynamic(() => import("@/components/campaign-comp/ContentCalender"), { ssr: false })
const AppointmentComp = dynamic(() => import("components/AppointmentComp"), { ssr: false })
const Manageadmin = dynamic(() => import("components/ManageAdmins"), { ssr: false })
const ContactModal = dynamic(() => import("@/components/modals/ContactModal"), { ssr: false })
const ImportContactsModal = dynamic(() => import("components/modals/ImportContactsModal"), { ssr: false })
const OrganizationSettingsPanel = dynamic(() => import("@/components/organization/OrganizationSettingsPanel"), { ssr: false })
const WalletComponent = dynamic(() => import("@/components/wallet/WalletComponent"), { ssr: false })
const NewTask = dynamic(() => import("@/workspace/components/modals/NewTask"), { ssr: false })
const ViewTaskModal = dynamic(() => import("components/modals/ViewTaskModal"), { ssr: false })
const Reviews = dynamic(() => import("components/modals/NewReview"), { ssr: false })
const CreatePost = dynamic(() => import("@/workspace/components/modals/CreatePost"), { ssr: false })
const StartPetition = dynamic(() => import("@/workspace/components/modals/StartPetition"), { ssr: false })
const EmailComposer = dynamic(() => import("@/components/emails/email-composer").then((module) => module.EmailComposer), { ssr: false })
const BulkSmsModal = dynamic(() => import("@/components/phone/bulk-sms-modal").then((module) => module.BulkSmsModal), { ssr: false })

async function fileToBase64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => {
			const result = typeof reader.result === "string" ? reader.result : ""
			const marker = "base64,"
			const base64 = result.includes(marker) ? result.slice(result.indexOf(marker) + marker.length) : ""
			if (!base64) {
				reject(new Error(`Failed to encode ${file.name}`))
				return
			}
			resolve(base64)
		}
		reader.onerror = () => reject(reader.error || new Error(`Failed to read ${file.name}`))
		reader.readAsDataURL(file)
	})
}

async function serializeEmailAttachments(files?: File[]) {
	if (!Array.isArray(files) || files.length === 0) return []
	return Promise.all(
		files.map(async (file) => ({
			filename: file.name,
			contentType: file.type || "application/octet-stream",
			size: file.size,
			content: await fileToBase64(file),
		})),
	)
}

const allStatusOptions = [
	{ label: "Complete", value: "COMPLETE" },
	{ label: "Overdue", value: "OVERDUE" },
	{ label: "Under Review", value: "UNDER_REVIEW" },
	{ label: "Abandoned", value: "ABANDONED" },
	{ label: "Cancelled", value: "CANCELLED" },
]

const MyCamp = ({ overview }: { overview?: React.ReactNode }): JSX.Element => {
	// Contact types state
	const [contactTypes, setContactTypes] = useState<{ _id: string; altId?: string; name: string }[]>([]);
	const [contactTags, setContactTags] = useState<{ _id: string; name: string }[]>([]);
	// Contacts modal and list state
	const [openContactModal, setOpenContactModal] = useState(false)
	const [contacts, setContacts] = useState<any[]>([])
	const [contactsTotal, setContactsTotal] = useState(0)
	const [contactSearch, setContactSearch] = useState("")
	const [selectedTag, setSelectedTag] = useState<string>("")
	const [editingContact, setEditingContact] = useState<any | null>(null)
	const [selectedContacts, setSelectedContacts] = useState<string[]>([])
	const [openImportModal, setOpenImportModal] = useState(false)
	const [contactFilter, setContactFilter] = useState<'all' | 'user'>('all')
	const [selectedContactTypeId, setSelectedContactTypeId] = useState<string>("")
	const [contactsPage, setContactsPage] = useState(1)
	const [contactsPerPage, setContactsPerPage] = useState(10)
	const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(new Set())
	const [showColumnPicker, setShowColumnPicker] = useState(false)
	const columnPickerRef = useRef<HTMLDivElement | null>(null)
	// Apollo mutations for contacts
	const [createContact] = useMutation(CREATE_CONTACT)
	const [uploadContactsCSV] = useMutation(UPLOAD_CONTACTS_CSV)

	const author = useRecoilValue(UserAtom)
	const [petition, setPetition] = useState([])
	const [adminUserAccess, setAdminUserAccess] = useState(null)
	const canViewAllContacts = checkAccess(adminUserAccess, "All Contacts")
	const canViewOwnContacts = checkAccess(adminUserAccess, "Own Contact only")

	const [post, setPost] = useState([])
	const [events, setEvents] = useState([])
	const [adverts, setAdverts] = useState([])
	const { query } = useRouter()
	const [all, setCampaigns] = useState([])
	const [victories, setVictories] = useState([])
	const [active, setActive] = useState<string | undefined>(undefined)
	const [manage, setManage] = useState("all")
	const [campaignSearch, setCampaignSearch] = useState("")
	const [activities, setActivities] = useState([])
	const [loadingAdmins, setLoadingAdmins] = useState(true)
	const [open, setOpen] = useState(false)
	const [show, setShow] = useState(false)
	const [single, setSingle] = useState(null)
	// const [adminUserAccess, setAdminUserAccess] = useState(null)
	const [openPost, setOpenPost] = useState(false)
	const [openPetition, setOpenPetition] = useState(false)

	const [operator, setOperator] = useState<any>([])
	const [orgs, setOrgs] = useState<IOrg[]>([])
	const [admins, setAdmins] = useState([])
	const [review, setReview] = useState(false)
	const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
	const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
	const [isOrgSwitcherOpen, setIsOrgSwitcherOpen] = useState(false)
	const [emailComposerOpen, setEmailComposerOpen] = useState(false)
	const [emailComposerRecipients, setEmailComposerRecipients] = useState<string[]>([])
	const [smsModalOpen, setSmsModalOpen] = useState(false)
	const [smsRecipients, setSmsRecipients] = useState<string[]>([])
	const [selectedPhoneNumber, setSelectedPhoneNumber] = useState<any>(null)
	const [orgPhoneNumbers, setOrgPhoneNumbers] = useState<any[]>([])
	const [loadingOrgs, setLoadingOrgs] = useState(true)
	const [deleteConfirm, setDeleteConfirm] = useState<{
		show: boolean;
		type: 'single' | 'bulk';
		target?: any;
	}>({ show: false, type: 'single' })

	const router = useRouter()
	const searchParams = router.query
	const { activeProfile, setActiveProfileEntity } = useActiveProfile()
	const { switchTo: ppSwitchTo } = usePPActiveAccount()
	const orgSwitcherRef = useRef<HTMLDivElement | null>(null)
	const isPersonalDashboard = activeProfile?.type !== "org"

	const [mounted, setMounted] = useState(false)

	useEffect(() => {
		if (String(query.professional_hired || "").trim() === "1") {
			toast.success(
				"Payment successful! A trained professional/virtual assistant will be assigned to your team within 24 hours. Check your email for confirmation.",
				{ autoClose: 8000 }
			);
			// Create hire request for Stripe plan payments (fire-and-forget)
			const stripeSessionId = String(query.stripe_session_id || "").trim();
			if (stripeSessionId && query.page) {
				axios.post(`${SERVER_URL}/api/v5/organization/hire-request/create`, {
					orgId: query.page,
					planType: String(query.plan_type || "full-time"),
					profession: "General Administrative Assistant",
					paymentMethod: "stripe",
					paymentReference: stripeSessionId,
					amountPaid: String(query.plan_type || "") === "part-time" ? 1 : 850,
				}).catch((e) => console.error("Failed to create hire request:", e));
			}
			const { professional_hired, plan_type, stripe_session_id, ...rest } = router.query;
			router.replace({ pathname: router.pathname, query: rest }, undefined, { shallow: true });
		}
	}, [query.professional_hired]);

	// Handle subscription_active callback from Stripe/Paystack subscription checkout
	useEffect(() => {
		if (String((query as any).subscription_active || "").trim() === "1") {
			toast.success(
				"🎉 Subscription activated! Your monthly professional plan is now active. A trained professional will be assigned within 24 hours.",
				{ autoClose: 10000 }
			);
			// Create hire request for subscription-based payments (fire-and-forget)
			const stripeSessionId = String((query as any).stripe_session_id || "").trim();
			if (query.page) {
				axios.post(`${SERVER_URL}/api/v5/organization/hire-request/create`, {
					orgId: query.page,
					planType: String((query as any).plan_type || "full-time"),
					profession: "General Administrative Assistant",
					paymentMethod: stripeSessionId ? "stripe" : "paystack",
					paymentReference: stripeSessionId || `sub_${Date.now()}`,
					amountPaid: String((query as any).plan_type || "") === "part-time" ? 1 : 850,
				}).catch((e) => console.error("Failed to create hire request:", e));
			}
			const { subscription_active, plan_type, stripe_session_id, ...rest } = router.query as any;
			router.replace({ pathname: router.pathname, query: rest }, undefined, { shallow: true });
		}
	}, [(query as any).subscription_active]);

	const [taskView, setTaskView] = useState<"active" | "completed">("active")
	const [personalAppointmentCount, setPersonalAppointmentCount] = useState(0)
	const [personalMessageCount, setPersonalMessageCount] = useState(0)
	const [personalClientDetails, setPersonalClientDetails] = useState<{ subscriptions: any[]; receipts: any[] }>({ subscriptions: [], receipts: [] })
	const [orgSubscriptionStatus, setOrgSubscriptionStatus] = useState<{ active: boolean; subscription: any } | null>(null)
	const [personalTasks, setPersonalTasks] = useState<any[]>([])
	const [loadingPersonalTasks, setLoadingPersonalTasks] = useState(false)
	const hasMessagingWorkspaceAccess = Boolean(
		isPersonalDashboard ||
		checkAccess(adminUserAccess, ["View Messages", "View WhatsApp", "View Email", "View Phone"])
	)
	/**
	 * The Phone workspace tab is the call log and dialer — SMS threads live in Messages,
	 * behind "View Phone". So it is gated on the *call* permissions. Until now "View Phone"
	 * was aliased to them in `checkAccess`, which meant granting the call log silently
	 * handed over the whole SMS history; that alias is gone, so the two are named apart here.
	 */
	const hasCallWorkspaceAccess = checkAccess(adminUserAccess, [
		"View dialed and missed calls",
		"Dial/ Make call",
	])

	const { data: messagingUnreadCountData } = useMessagingUnreadCount(
		hasMessagingWorkspaceAccess && !isPersonalDashboard ? activeProfile?.id : null
	)
	const totalMessagingUnread = messagingUnreadCountData?.totalUnread || 0

	const isLikelyUrl = (value: unknown): value is string => {
		if (typeof value !== "string") return false
		return /^https?:\/\//i.test(value.trim())
	}

	const extractAttachmentFromValue = (value: any): { url: string; label: string } | null => {
		if (!value) return null
		if (typeof value === "string") {
			const trimmed = value.trim()
			if (isLikelyUrl(trimmed)) return { url: trimmed, label: "View File" }
			return null
		}
		if (typeof value === "object") {
			const url = typeof value.url === "string" ? value.url.trim() : ""
			if (!isLikelyUrl(url)) return null
			const name = typeof value.name === "string" && value.name.trim() ? value.name.trim() : "View File"
			return { url, label: name }
		}
		return null
	}

	const toSafeCellText = (value: any): string => {
		try {
			if (value === null || value === undefined) return ""
			if (typeof value === "string") return value
			if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return String(value)
			if (typeof value === "symbol") return value.description || "symbol"
			if (typeof value === "object") {
				const json = JSON.stringify(value)
				return typeof json === "string" ? json : "[object]"
			}
			return String(value)
		} catch {
			return "[unavailable]"
		}
	}

	const buildContactLeadRoute = (opportunityId: string, pipelineId?: string, status?: string) => {
		return `/mycamp/leads/${encodeURIComponent(opportunityId)}?page=${encodeURIComponent(String(contactsOrgId))}&returnTab=contacts&pipelineId=${encodeURIComponent(String(pipelineId || ""))}&leadStatus=${encodeURIComponent(String(status || "open"))}`
	}

	const getOpportunityRouteId = (opportunity: any): string => {
		return String(opportunity?.id || opportunity?._id || "").trim()
	}

	const rankOpportunityStatus = (value: unknown): number => {
		const normalized = String(value || "").trim().toLowerCase()
		if (normalized === "open") return 0
		if (normalized === "won") return 1
		if (normalized === "lost") return 2
		return 3
	}

	const getOpportunitySortTime = (opportunity: any): number => {
		const raw = opportunity?.lastActivityAt || opportunity?.updatedAt || opportunity?.createdAt || 0
		const time = new Date(raw).getTime()
		return Number.isFinite(time) ? time : 0
	}

	const choosePrimaryOpportunityForContact = (contact: any, opportunities: any[]): any | null => {
		const crmContactId = String(contact?.crmContactId || "").trim()
		if (!crmContactId || !Array.isArray(opportunities) || opportunities.length === 0) return null

		const preferredPipelineId = String(contact?.crmPipelineId || "").trim()
		const relatedOpportunities = opportunities.filter((opportunity: any) => {
			const stakeholders = Array.isArray(opportunity?.stakeholders) ? opportunity.stakeholders : []
			return stakeholders.some((stakeholder: any) => String(stakeholder?.contactId || "").trim() === crmContactId)
		})

		if (relatedOpportunities.length === 0) return null

		const pipelineScopedOpportunities = preferredPipelineId
			? relatedOpportunities.filter((opportunity: any) => String(opportunity?.pipelineId || "").trim() === preferredPipelineId)
			: []
		const candidates = pipelineScopedOpportunities.length > 0 ? pipelineScopedOpportunities : relatedOpportunities

		return candidates
			.slice()
			.sort((left: any, right: any) => {
				const byStatus = rankOpportunityStatus(left?.status) - rankOpportunityStatus(right?.status)
				if (byStatus !== 0) return byStatus

				const byTime = getOpportunitySortTime(right) - getOpportunitySortTime(left)
				if (byTime !== 0) return byTime

				return getOpportunityRouteId(right).localeCompare(getOpportunityRouteId(left))
			})[0] || null
	}

	const getContactTimelineRoute = async (contact: any): Promise<string | null> => {
		if (!contactsOrgId) return null

		const directOpportunityId = String(contact?.crmOpportunityId || "").trim()
		const crmContactId = String(contact?.crmContactId || "").trim()
		if (!crmContactId) {
			return directOpportunityId
				? buildContactLeadRoute(directOpportunityId, String(contact?.crmPipelineId || ""), String(contact?.crmOpportunityStatus || "open"))
				: null
		}

		try {
			const res = await axios.get(`/crm/opportunities?orgId=${encodeURIComponent(String(contactsOrgId))}&status=open,won,lost`, {
				headers: { "x-acting-as": `org:${contactsOrgId}` },
			})
			const opportunities = Array.isArray(res?.data) ? res.data : []
			const match = choosePrimaryOpportunityForContact(contact, opportunities)
			const resolvedOpportunityId = getOpportunityRouteId(match)

			if (resolvedOpportunityId) {
				return buildContactLeadRoute(
					resolvedOpportunityId,
					String(match?.pipelineId || contact?.crmPipelineId || ""),
					String(match?.status || contact?.crmOpportunityStatus || "open"),
				)
			}

			if (directOpportunityId) {
				return buildContactLeadRoute(directOpportunityId, String(contact?.crmPipelineId || ""), String(contact?.crmOpportunityStatus || "open"))
			}

			return null
		} catch {
			return directOpportunityId
				? buildContactLeadRoute(directOpportunityId, String(contact?.crmPipelineId || ""), String(contact?.crmOpportunityStatus || "open"))
				: null
		}
	}

	const handleOpenContactTimeline = async (contact: any) => {
		const route = await getContactTimelineRoute(contact)
		if (!route) {
			toast.error("No CRM timeline found for this contact yet.")
			return
		}
		router.push(route)
	}

	const openAttachment = (url: string) => {
		const target = String(url || "").trim()
		if (!target || !isLikelyUrl(target)) {
			toast.error("Invalid file link")
			return
		}
		window.open(target, "_blank", "noopener,noreferrer")
	}

	// Discover dynamic custom field columns from all contacts
	const customFieldKeys = React.useMemo(() => {
		const keys = new Set<string>()
		contacts.forEach((c: any) => {
			if (!c.customFields) return
			try {
				const parsed = typeof c.customFields === 'string' ? JSON.parse(c.customFields) : c.customFields
				if (parsed && typeof parsed === 'object') {
					Object.keys(parsed).forEach(k => keys.add(k))
				}
			} catch {
				// Ignore 
			}
		})
		return Array.from(keys)
	}, [contacts])

	// Build full column definitions
	const allColumns = React.useMemo(() => {
		const base = [
			{ key: 'firstName', label: 'First Name', getValue: (c: any) => c.firstName },
			{ key: 'surname', label: 'Surname', getValue: (c: any) => c.surname },
			{ key: 'emailAddress', label: 'Email', getValue: (c: any) => c.emailAddress },
			{ key: 'phoneNumber', label: 'Phone', getValue: (c: any) => c.phoneNumber },
			{ key: 'type', label: 'Contact Type', getValue: (c: any) => {
				const typeValue = c.type
				if (!typeValue) return ''
				if (typeof typeValue === 'object') {
					const nestedId = typeValue?.id || typeValue?._id
					if (!nestedId) return ''
					return contactTypes.find((t) => t._id === nestedId || t.altId === nestedId)?.name || nestedId
				}
				const id = String(typeValue || '')
				return contactTypes.find((t) => t._id === id || t.altId === id)?.name || id
			}},
			{ key: 'author', label: 'Author', getValue: (c: any) => c.author },
			{ key: 'tag', label: 'Tag', getValue: null as any },
		]
		const custom = customFieldKeys.map(k => ({
			key: `cf_${k}`,
			label: k,
			getValue: (c: any) => {
				try {
					const parsed = typeof c.customFields === 'string' ? JSON.parse(c.customFields) : c.customFields
					return parsed?.[k] ?? ''
				} catch { return '' }
			}
		}))
		return [...base, ...custom]
	}, [customFieldKeys, contactTypes])

	// Filter to only visible columns
	const visibleColumns = allColumns.filter(col => !hiddenColumns.has(col.key))

	const toggleColumn = (key: string) => {
		setHiddenColumns(prev => {
			const next = new Set(prev)
			if (next.has(key)) next.delete(key)
			else next.add(key)
			return next
		})
	}

	// Close column picker on click outside
	useEffect(() => {
		const handler = (e: MouseEvent) => {
			if (!columnPickerRef.current?.contains(e.target as Node)) setShowColumnPicker(false)
		}
		document.addEventListener('mousedown', handler)
		return () => document.removeEventListener('mousedown', handler)
	}, [])

	useEffect(() => {
		const { platform, success, error, page } = router.query
		if ((platform || success || error) && !page && query.page) {
			const newQuery = { ...router.query, page: query.page }
			router.replace({ pathname: router.pathname, query: newQuery }, undefined, { shallow: true })
		}
	}, [router.query.platform, router.query.success, router.query.error])

	useEffect(() => {
		if (!router.isReady) return

		const channelParam =
			typeof router.query.channel === "string"
				? router.query.channel
				: Array.isArray(router.query.channel)
					? router.query.channel[0]
					: undefined
		if (String(channelParam || "").toLowerCase() !== "emails") return

		const errorCode =
			typeof router.query.error === "string"
				? router.query.error
				: Array.isArray(router.query.error)
					? router.query.error[0]
					: undefined
		const errorMessage =
			typeof router.query.error_message === "string"
				? router.query.error_message
				: Array.isArray(router.query.error_message)
					? router.query.error_message[0]
					: undefined
		const connected =
			typeof router.query.connected === "string"
				? router.query.connected
				: Array.isArray(router.query.connected)
					? router.query.connected[0]
					: undefined

		if (!errorCode && !connected) return

		if (errorCode) {
			const normalizedCode = String(errorCode).toLowerCase()
			let fallbackMessage = "Email connection failed."
			if (normalizedCode === "nylas_sandbox_grants_limit_reached") {
				fallbackMessage = "This Nylas sandbox app has already reached its 10 connected inbox limit. Ask the app owner to remove old grants or move the app to production."
			} else if (normalizedCode === "access_denied") {
				fallbackMessage = "The email connection was canceled before it completed."
			} else if (normalizedCode === "authorization_code_invalid") {
				fallbackMessage = "Nylas could not complete the token exchange. Check the callback URI and Nylas app credentials."
			} else if (normalizedCode === "redirect_uri_mismatch") {
				fallbackMessage = "The callback URI used for Nylas does not match the value registered in Nylas."
			} else if (normalizedCode === "organization_access_denied") {
				fallbackMessage = "You do not have access to connect an inbox for this organization."
			} else if (normalizedCode === "organization_not_found") {
				fallbackMessage = "The organization for this email connection could not be found."
			} else if (normalizedCode === "invalid_auth_state") {
				fallbackMessage = "The email auth session expired or was invalid. Start the connection again."
			} else if (normalizedCode === "nylas_client_id_missing" || normalizedCode === "nylas_api_key_missing") {
				fallbackMessage = "Nylas is not configured correctly on the server."
			}
			toast.error(errorMessage || fallbackMessage)
		} else if (String(connected).toLowerCase() === "true") {
			toast.success("Email account connected successfully.")
		}

		const nextQuery: Record<string, any> = { ...router.query }
		delete nextQuery.error
		delete nextQuery.error_message
		delete nextQuery.connected
		router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true })
	}, [router.isReady, router.query.channel, router.query.connected, router.query.error, router.query.error_message])

	useEffect(() => {
		if (!router.isReady) return
		const pageId = typeof query.page === "string" ? query.page : Array.isArray(query.page) ? query.page[0] : undefined

		if (!pageId && query.VA && orgs?.length > 0) {
			let targetOrgId = orgs[0]._id;
			if (activeProfile?.type === "org" && activeProfile?.id) {
				targetOrgId = activeProfile.id;
			}
			router.replace(
				{
					pathname: router.pathname,
					query: {
						...router.query,
						page: targetOrgId,
						tab:
							typeof router.query.tab === "string"
								? router.query.tab
								: Array.isArray(router.query.tab)
									? router.query.tab[0]
									: "team",
						VA: "true",
					},
				},
				undefined,
				{ shallow: true },
			)
			return
		}

		if (!pageId && activeProfile?.type === "org" && activeProfile?.id) {
			router.replace(
				{
					pathname: router.pathname,
					query: {
						...router.query,
						page: activeProfile.id,
					},
				},
				undefined,
				{ shallow: true },
			)
		}
		if (!pageId && author?.id && !query.VA) {
			setActiveProfileEntity(author, "user")
		}
	}, [router.isReady, query.page, query.VA, orgs, activeProfile?.id, activeProfile?.type, author?.id])

	const handleTabChange = (tab: string) => {
		setActive(tab)
		const pageId = typeof query.page === "string" ? query.page : Array.isArray(query.page) ? query.page[0] : undefined
		if (pageId) {
			router.push(`/mycamp?page=${pageId}&tab=${tab}`, undefined, { shallow: true })
			return
		}
		router.push(`/mycamp?tab=${tab}`, undefined, { shallow: true })
	}

	const pageOrgId =
		typeof query.page === "string" ? query.page : Array.isArray(query.page) ? query.page[0] : undefined

	const currentOrg = pageOrgId
		? orgs.find((org) => {
			const routeOrg = String(pageOrgId).trim().toLowerCase()
			const orgWithSlug = org as IOrg & { slug?: string; slugName?: string }
			return (
				getOrgEntityId(org) === String(pageOrgId) ||
				[String(orgWithSlug.slug || ""), String(orgWithSlug.slugName || "")].some((value) => value.trim().toLowerCase() === routeOrg)
			)
		})
		: undefined
	const contactsOrgId = currentOrg ? getOrgEntityId(currentOrg) : pageOrgId
	const orgEmailAccountsQuery = useOrgEmailAccounts(contactsOrgId || null)
	const connectedEmailAccounts = Array.isArray(orgEmailAccountsQuery.data?.emailAccounts)
		? orgEmailAccountsQuery.data.emailAccounts.filter((account) => account.status === "connected")
		: []
	const activeComposerGrantId = connectedEmailAccounts[0]?.grantId || null
	const sendEmail = useSendEmail(activeComposerGrantId)
	const isCurrentUserOrgOwner = Boolean(
		currentOrg?.author && author?.id && String(currentOrg.author) === String(author.id)
	)

	const handleOrganizationSwitch = (org: IOrg) => {
		if (!org?._id || org._id === query.page) return
		setIsOrgSwitcherOpen(false)
		setActiveProfileEntity(org, "org")
		ppSwitchTo(org)
		router.push(`/mycamp?page=${org._id}&tab=${active}`, undefined, { shallow: true })
	}

	// People Power: back to the member's personal dashboard (header picture, Settings and Wallet follow).
	const handlePersonalSwitch = () => {
		setIsOrgSwitcherOpen(false)
		ppSwitchTo(null)
		router.push("/mycamp")
	}

	const handlePostClick = () => setOpenPost((prev) => !prev)

	const handlePetitionClick = () => setOpenPetition((prev) => !prev)

	useEffect(() => {
		const handleClickOutside = (event: MouseEvent) => {
			if (!orgSwitcherRef.current?.contains(event.target as Node)) {
				setIsOrgSwitcherOpen(false)
			}
		}

		document.addEventListener("mousedown", handleClickOutside)
		return () => document.removeEventListener("mousedown", handleClickOutside)
	}, [])

	/**
	 * The combined "All content" list.
	 *
	 * This used to shuffle with `sort(() => Math.random() - 0.5)`, which made the
	 * dashboard table reorder itself on every render — the Date Created column
	 * appeared unsorted, and a row could move out from under a click. Order is now
	 * a stable concatenation; display order (newest first) belongs to
	 * `CampaignTable`, which applies it to per-type lists as well.
	 */
	const getGeneral = () => {
		setCampaigns([...petition, ...post, ...adverts, ...events, ...victories])
	}

	/**
	 * Rows for the standalone campaigns table (shown when no organisation is
	 * selected), resolved from the type dropdown and the search box.
	 *
	 * The type lookup replaces `eval(manage)`, which resolved the dropdown's value
	 * as a local variable name. That only worked in development: a production build
	 * renames locals, so `eval("all")` would throw a ReferenceError and take the
	 * page down. Searching uses `campaignTitle` — the same text the table renders —
	 * so a match is always visible in the row it matched.
	 */
	const manageableCampaigns = React.useMemo(() => {
		const byType: Record<string, any[]> = {
			petition,
			post,
			events,
			adverts,
			victories,
		}
		const rows = byType[manage] ?? all
		const term = campaignSearch.trim().toLowerCase()
		if (!term) return rows
		return rows.filter((camp: any) => campaignTitle(camp).toLowerCase().includes(term))
	}, [manage, campaignSearch, petition, post, events, adverts, victories, all])

	const getAdmins = async (orgId: string, isOwner: boolean) => {
		if (!orgId) {
			setLoadingAdmins(false)
			return
		}
		try {
			setLoadingAdmins(true)
			const res = await axios(`/organization/${orgId}/operators`)
			const adminsList: any = res.data;
			setAdmins(adminsList)

			if (isOwner) {
				// Owners should never be permission-gated by operator access.
				setAdminUserAccess(null)
				setLoadingAdmins(false)
				return
			}

			const currentUserAdmin = adminsList.find((admin: any) =>
				admin._id === author?.id || admin.id === author?.id
			)

			if (currentUserAdmin && Array.isArray(currentUserAdmin.access)) {
				setAdminUserAccess(currentUserAdmin.access)
			} else {
				// For non-owner staff, missing access should be treated as no access.
				setAdminUserAccess([])
			}
			setLoadingAdmins(false)
		} catch (error) {
			console.log(error)
			// Fail closed. `null` means "unrestricted" to checkAccess, so leaving the state as
			// it was handed a failed lookup the whole dashboard.
			setAdminUserAccess(isOwner ? null : [])
			setLoadingAdmins(false)
		}
	}

	const deleteTask = async (id) => {
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(REMOVE_TASK),
				variables: { id },
			})
			toast.success("Task deleted successfully")
		} catch (error) {
			toast.error(error?.response.data.message)
		}
	}

	useEffect(() => {
		const orgId =
			typeof query.page === "string"
				? query.page
				: Array.isArray(query.page)
					? query.page[0]
					: ""
		if (orgId && loadingOrgs) {
			setLoadingAdmins(true)
			return
		}
		if (orgId) {
			getAdmins(orgId, isCurrentUserOrgOwner)
		} else {
			setAdminUserAccess(null)
			setLoadingAdmins(false)
		}
	}, [operator, query.page, author?.id, isCurrentUserOrgOwner, loadingOrgs])

	useCompatQuery(GET_ORGANIZATION, {
		variables: { ID: String(query.page ?? "") },
		client: apollo,
		fetchPolicy: "cache-and-network",
		nextFetchPolicy: "cache-first",
		skip: !router.isReady || !query.page,
		onCompleted: (data) => {
			setOperator(data.getOrganzation.operators)
		},
		onError: (err) => console.log(err),
	})

	const { data: contactsData, refetch: refetchContacts } = useCompatQuery(GET_CONTACT_PAGE, {
		client: apollo,
		variables: {
			organizationId: contactsOrgId || "",
			limit: contactsPerPage,
			skip: (contactsPage - 1) * contactsPerPage,
			search: contactSearch.trim() || null,
			tag: selectedTag || null,
			type: selectedContactTypeId || null,
			authorId: contactFilter === "user" ? author?.id : null,
		},
		skip: !router.isReady || active !== "contacts" || !contactsOrgId || activeProfile?.type !== "org",
		context:
			contactsOrgId && activeProfile?.type === "org"
				? { headers: { "x-acting-as": `org:${contactsOrgId}` } }
				: {},
	})
	// Fetch contacts from backend (must be after 'active' and 'author' are declared)

	useEffect(() => {
		if (contactsData?.contactPage) {
			setContacts(contactsData.contactPage.items || [])
			setContactsTotal(Number(contactsData.contactPage.total || 0))
		}
	}, [contactsData])

	useEffect(() => {
		if (!canViewAllContacts && canViewOwnContacts && contactFilter !== "user") {
			setContactFilter("user")
		}
	}, [canViewAllContacts, canViewOwnContacts, contactFilter])

	// Reset pagination when filters or search change
	useEffect(() => {
		setContactsPage(1)
	}, [contactSearch, selectedTag, selectedContactTypeId, contactFilter])

	// Fetch organization phone numbers
	const { data: phoneNumbersData } = useOrgPhoneNumbers(contactsOrgId)
	useEffect(() => {
		if (phoneNumbersData?.numbers) {
			setOrgPhoneNumbers(phoneNumbersData.numbers)
		}
	}, [phoneNumbersData])

	useCompatQuery(GET_ORGANIZATIONS, {
		variables: { ID: String(author?.id ?? "") },
		client: apollo,
		onCompleted: (data) => {
			const fetchedOrgs = data.getUserOrganizations || []
			setOrgs(fetchedOrgs)
			setLoadingOrgs(false)

			// Auto-redirect to org dashboard only when the user is currently in org mode.
			const pageId = typeof query.page === "string" ? query.page : Array.isArray(query.page) ? query.page[0] : undefined
			if (!pageId && fetchedOrgs.length > 0 && activeProfile?.type === "org") {
				router.replace(
					{
						pathname: router.pathname,
						query: {
							...router.query,
							page: fetchedOrgs[0]._id || fetchedOrgs[0].id,
						},
					},
					undefined,
					{ shallow: true },
				)
			}
		},
		onError: (err) => {
			console.log(err)
			setLoadingOrgs(false)
		},
	})

	useEffect(() => {
		const pageId = typeof query.page === "string" ? query.page : Array.isArray(query.page) ? query.page[0] : undefined
		if (!pageId || !orgs?.length) return
		const selectedOrg = orgs.find((org) => getOrgEntityId(org) === String(pageId))
		if (selectedOrg) {
			setActiveProfileEntity(selectedOrg, "org")
		}
	}, [query.page, orgs])


	// Fetch contact types when org changes
	useEffect(() => {
		if (contactsOrgId) {
			axios.get(`/crm/pipelines?orgId=${contactsOrgId}`, { headers: { "x-acting-as": `org:${contactsOrgId}` } })
				.then(res => res.data)
				.then(data => {
					const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.pipelines) ? data.pipelines : []
					setContactTypes(
						list
							.map((p: any) => {
								const id = String(p?.id || "")
								const _id = String(p?._id || "")
								const primaryId = String(id || _id || "")
								const altId = id && _id && id !== _id ? _id : ""
								return { _id: primaryId, altId: altId || undefined, name: String(p?.name || "").trim() }
							})
							.filter((p: any) => Boolean(p._id) && Boolean(p.name)),
					)
				})
				.catch(() => setContactTypes([]));
		}
	}, [contactsOrgId]);

	// Fetch tags when org changes
	useEffect(() => {
		if (contactsOrgId) {
			axios.get(`/CRM/tags?orgId=${contactsOrgId}`)
				.then(res => res.data)
				.then(data => setContactTags(Array.isArray(data) ? data : []))
				.catch(() => setContactTags([]));
		}
	}, [contactsOrgId]);

	const allAdmins = () => undefined
	const contentQueriesEnabled = Boolean(author?.id || query.page) && ["summary", "calendar", "content"].includes(String(active || ""))

	/**
	 * The five content queries below feed the Content Calendar's published table, which
	 * can now pause, edit and delete rows. Their `refetch` handles are captured so a row
	 * action can pull the table back in sync; without them a paused petition kept showing
	 * as live until the page was reloaded.
	 */
	const { refetch: refetchAdverts } = useCompatQuery(MY_ADVERTS, {
		client: apollo,
		variables: { authorId: query.page || author?.id },
		skip: !contentQueriesEnabled,
		onCompleted: (data) => {
			setAdverts(data.myAdverts)
		},
		onError: (err) => console.log(err),
	})

	const { refetch: refetchPetitions } = useCompatQuery(MY_PETITION, {
		client: apollo,
		variables: { authorId: query.page || author?.id },
		skip: !contentQueriesEnabled,
		onCompleted: (data) => {
			setPetition(data.myPetition)
		},
		onError: (err) => {
			console.log(err)
		},
	})

	const { refetch: refetchVictories } = useCompatQuery(MY_VICTORIES, {
		client: apollo,
		variables: { authorId: query.page || author?.id },
		skip: !contentQueriesEnabled,
		onCompleted: (data) => {
			setVictories(data.myVictories)
		},
		onError: (err) => console.log(err),
	})

	const { refetch: refetchEvents } = useCompatQuery(MY_EVENT, {
		client: apollo,
		variables: { authorId: query.page || author?.id },
		skip: !contentQueriesEnabled,
		onCompleted: (data) => {
			setEvents(data.authorEvents)
		},
		onError: (err) => console.log(err),
	})

	const { refetch, data: tasks } = useCompatQuery(GET_TASKS, {
		client: apollo,
		variables: { orgId: query.page, page: 1, limit: TASKS_FETCH_LIMIT },
		fetchPolicy: "cache-and-network",
		nextFetchPolicy: "cache-first",
		notifyOnNetworkStatusChange: true,
		skip: isPersonalDashboard || !query.page || !["summary", "tasks"].includes(String(active || "")),
		onError: (err) => console.log(err),
	})

	useCompatQuery(ACTIVITIES, {
		client: apollo,
		variables: { page: 1, limit: 100, orgId: query.page },
		fetchPolicy: "cache-and-network",
		nextFetchPolicy: "cache-first",
		skip: isPersonalDashboard || !query.page || active !== "summary",
		onCompleted: (data) => {
			setActivities(data.getOrgActivities.activities)
		},
		onError: (err) => console.log(err),
	})

	const { refetch: refetchPosts } = useCompatQuery(GET_USER_POSTS, {
		client: apollo,
		fetchPolicy: "cache-and-network",
		nextFetchPolicy: "cache-first",
		variables: { authorId: query.page || author?.id },
		skip: !contentQueriesEnabled,
		onCompleted: (data) => {
			setPost(data.myPosts)
		},
		onError: (err) => console.log(err),
	})

	useEffect(() => {
		getGeneral()
	}, [adverts, petition, post, events, author, victories])

	/**
	 * Refetches all five lists after a row action. All five rather than just the affected
	 * type: the table's "All" tab mixes them, and the caller would otherwise have to tell
	 * us which type changed — a coupling that buys nothing, since these are cached
	 * queries against one dashboard the user is already looking at.
	 *
	 * Failures are swallowed on purpose. The action itself already reported its own
	 * outcome; a second error toast about the refresh would say nothing the user can act
	 * on, and Apollo keeps the previous data either way.
	 */
	const refreshContent = useCallback(() => {
		void Promise.allSettled([
			refetchPetitions?.(),
			refetchPosts?.(),
			refetchEvents?.(),
			refetchAdverts?.(),
			refetchVictories?.(),
		])
	}, [refetchPetitions, refetchPosts, refetchEvents, refetchAdverts, refetchVictories])

	// useEffect(() => {
	// 	if (!dropdownOpen) return
	// 	function handleClick(e) {
	// 		const sidebar = document.querySelector(".sidebar")
	// 		if (sidebar && !sidebar.contains(e.target)) {
	// 			setDropdownOpen(false)
	// 		}
	// 	}
	// 	document.addEventListener("mousedown", handleClick)
	// 	return () => {
	// 		document.removeEventListener("mousedown", handleClick)
	// 	}
	// }, [dropdownOpen])


	// ensure axios doesn't force JSON content-type for FormData
	delete axios.defaults.headers.post['Content-Type'];

	const handleImportContacts = async (file: File) => {
		const form = new FormData();
		form.append('file', file);

		try {
			const res = await axios.post(`${SERVER_URL}/contacts/upload`, form, { headers: {} });
			if (res?.data) {
				toast.success('Contacts imported successfully!');
				refetchContacts();
			} else {
				toast.error('Failed to import contacts.');
			}
		} catch (err: any) {
			toast.error(err?.message || 'Error importing contacts.');
		}
	};

	const handleAddContact = async (contact: any) => {
		try {
			if (!contactsOrgId || activeProfile?.type !== "org") {
				toast.error("Select an organization to add contacts.")
				return
			}

			const input = {
				firstName: contact.firstName,
				surname: contact.surname,
				emailAddress: contact.email,
				phoneNumber: contact.phone,
				nameOfOrganization: contact.organization,
				location: contact.location || ((contact.city && contact.country) ? `${contact.city}, ${contact.country}` : ''),
				residentialAddress: contact.residential,
				dateOfBirth: contact.dob,
				businessAddress: contact.business,
				author: author?.id || '',
				organizationId: query.page,
				// tag: (contact.tags && contact.tags.length > 0) ? contact.tags[0] : (contact.tag || undefined),
				tag: contact.tags || [],
				type: contact.type || undefined
			};
			const { data } = await axios.post(
				SERVER_URL + '/graphql',
				{
					query: print(CREATE_CONTACT),
					variables: { input },
				},
				{ headers: { "x-acting-as": `org:${contactsOrgId}` } },
			)
			if (data?.data?.createContact) {
				toast.success('Contact added successfully!');
				refetchContacts();
			} else {
				toast.error('Failed to add contact.');
			}
		} catch (error: any) {
			toast.error(error?.message || 'Error adding contact.');
		}
	}

	const handleUpdateContact = async (form: any) => {
		if (!editingContact?._id) return toast.error('Missing contact id')
		try {
			const token = jscookie.get(TOKEN_NAME)
			const payload = {
				firstName: form.firstName,
				surname: form.surname,
				location: form.location,
				phoneNumber: form.phone,
				emailAddress: form.email,
				nameOfOrganization: form.organization,
				residentialAddress: form.residential,
				dateOfBirth: form.dob,
				businessAddress: form.business,
				tag: (form.tags && form.tags.length > 0) ? form.tags[0] : (form.tag || undefined),
				tags: form.tags || [],
				type: form.type,
			}
			const res = await axios.patch(`${SERVER_URL}/contacts/${editingContact._id}`, payload, {
				headers: {
					'Content-Type': 'application/json',
					...(token ? { Authorization: `Bearer ${token}` } : {}),
				}
			})
			if (res?.data) {
				toast.success('Contact updated')
				refetchContacts()
				setEditingContact(null)
				setOpenContactModal(false)
			}
		} catch (err: any) {
			toast.error(err.response?.data?.message || err.message || 'Failed to update contact')
		}
	}

	const handleSaveContact = async (form: any) => {
		if (editingContact) {
			await handleUpdateContact(form)
		} else {
			await handleAddContact(form)
		}
	}


	useEffect(() => {
		setMounted(true)
		if (!router.isReady) return

		const pageId = typeof query.page === "string" ? query.page : Array.isArray(query.page) ? query.page[0] : undefined

		const tabParam = typeof router.query.tab === "string" ? router.query.tab : Array.isArray(router.query.tab) ? router.query.tab[0] : undefined
		const requestedTab = tabParam ? String(tabParam) : undefined
		const channelParam =
			typeof router.query.channel === "string"
				? router.query.channel
				: Array.isArray(router.query.channel)
					? router.query.channel[0]
					: undefined
		const authResultParam =
			typeof router.query.error === "string"
				? router.query.error
				: typeof router.query.connected === "string"
					? router.query.connected
					: undefined
		const createLeadIntent = typeof router.query.createLead === "string"
			? router.query.createLead
			: Array.isArray(router.query.createLead)
				? router.query.createLead[0]
				: undefined
		const shouldForcePipeline = !!createLeadIntent && ["1", "true", "yes"].includes(String(createLeadIntent).toLowerCase())
		const isExternalMessagingIntent =
			["emails", "whatsapp", "sms"].includes(String(channelParam || "").toLowerCase()) &&
			requestedTab === "message"
		const shouldPreserveMessagingReturn =
			!!channelParam &&
			["emails", "whatsapp", "sms"].includes(String(channelParam).toLowerCase()) &&
			!!authResultParam
		const isWaitingForOrgContext =
			!!pageId &&
			(
				loadingOrgs ||
				!currentOrg ||
				activeProfile?.type !== "org" ||
				String(activeProfile?.id || "") !== String(pageId)
			)

		// If a create-lead intent is present, keep the user on pipeline regardless of
		// intermediate permission-loading states to avoid snapping back to summary.
		if (!isPersonalDashboard && shouldForcePipeline) {
			if (active !== "pipeline") setActive("pipeline")
			if (requestedTab !== "pipeline") {
				const nextQuery: any = { ...router.query, tab: "pipeline" }
				if (pageId) nextQuery.page = pageId
				router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true })
			}
			return
		}

		// OAuth/auth callback returns for channel workspaces should always land in the
		// messaging workspace, even when the dashboard would otherwise normalize tabs.
		if (shouldPreserveMessagingReturn) {
			if (active !== "message") setActive("message")
			if (requestedTab !== "message") {
				const nextQuery: any = { ...router.query, tab: "message" }
				if (pageId) nextQuery.page = pageId
				router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true })
			}
			return
		}

		// Keep explicit external-channel URLs anchored to the messaging workspace.
		// This avoids snapping back to summary after auth params are cleaned up.
		if (isExternalMessagingIntent) {
			if (active !== "message") setActive("message")
			return
		}

		// Preserve explicit org tab intent while the dashboard is still switching from
		// personal context to the organization referenced by ?page=...
		if (requestedTab && isWaitingForOrgContext) {
			if (active !== requestedTab) setActive(requestedTab)
			return
		}

		// Preserve explicit tab intent while org permissions are still loading.
		// Without this, deep links like ?tab=pipeline can be downgraded to summary prematurely.
		if (!isPersonalDashboard && loadingAdmins && requestedTab) {
			if (active !== requestedTab) setActive(requestedTab)
			return
		}

		const navChecks = [
			{ key: "summary", check: () => isPersonalDashboard || checkAccess(adminUserAccess, "View Dashboard") },
			{ key: "phone", check: () => !isPersonalDashboard && hasCallWorkspaceAccess },
			{ key: "calendar", check: () => isPersonalDashboard || checkAccess(adminUserAccess, "View Content Calendar") },
			{ key: "tasks", check: () => !isPersonalDashboard && checkAccess(adminUserAccess, "View Tasks") },
			{ key: "appointment", check: () => isPersonalDashboard || (activeProfile?.type === "org" && checkAccess(adminUserAccess, "View Appointments")) },
			{ key: "message", check: () => hasMessagingWorkspaceAccess },
			{ key: "team", check: () => !isPersonalDashboard && checkAccess(adminUserAccess, "View Team Members") },
			{ key: "contacts", check: () => !isPersonalDashboard && checkAccess(adminUserAccess, "View Contacts") },
			{ key: "pipeline", check: () => !isPersonalDashboard && checkAccess(adminUserAccess, "View Pipeline") },
			{ key: "automation", check: () => !isPersonalDashboard && checkAccess(adminUserAccess, ["View Automation", "Manage Automation", "crm.automation.view"]) },
			{ key: "form", check: () => !isPersonalDashboard && checkAccess(adminUserAccess, ["Form Builder", "View form", "form.view"]) },
			{ key: "settings", check: () => !isPersonalDashboard && checkAccess(adminUserAccess, "Organization Settings") },
			{ key: "client-details", check: () => isPersonalDashboard || checkAccess(adminUserAccess, "View Wallet") },
		]

		const requestedTabIsAllowed = !!requestedTab && navChecks.some((nav) => nav.key === requestedTab && nav.check())
		const targetTab = requestedTabIsAllowed ? requestedTab : navChecks.find((nav) => nav.check())?.key || "summary"

		if (active !== targetTab) setActive(targetTab)

		if (requestedTab !== targetTab) {
			const nextQuery: any = { ...router.query, tab: targetTab }
			if (pageId) nextQuery.page = pageId
			router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true })
		}
	}, [adminUserAccess, activeProfile?.id, activeProfile?.type, query.page, router.isReady, router.query.tab, isPersonalDashboard, loadingAdmins, loadingOrgs, active])

	useEffect(() => {
		if (typeof window === "undefined") return
		const storedSidebarState = window.localStorage.getItem("org-dashboard-sidebar-collapsed")
		if (storedSidebarState !== null) {
			setIsSidebarCollapsed(storedSidebarState === "true")
		}
	}, [])

	useEffect(() => {
		if (typeof window === "undefined") return
		window.localStorage.setItem("org-dashboard-sidebar-collapsed", String(isSidebarCollapsed))
	}, [isSidebarCollapsed])

	useEffect(() => {
		if (!isPersonalDashboard) return
		axios
			.get(`${SERVER_URL}/api/v5/appointments`, { params: { _ts: Date.now() } })
			.then((response) => {
				const normalized = Array.isArray(response.data)
					? response.data
					: Array.isArray(response.data?.appointments)
						? response.data.appointments
						: Array.isArray(response.data?.data)
							? response.data.data
							: []
				setPersonalAppointmentCount(normalized.length)
			})
			.catch(() => setPersonalAppointmentCount(0))
	}, [isPersonalDashboard])

	useEffect(() => {
		if (!isPersonalDashboard || !author?.id || !orgs?.length) {
			if (isPersonalDashboard) setPersonalTasks([])
			return
		}
		let cancelled = false
		const fetchPersonalTasks = async () => {
			setLoadingPersonalTasks(true)
			try {
				const responses = await Promise.all(
					orgs.map((org) =>
						apollo.query({
							query: GET_TASKS,
							variables: { orgId: org._id, page: 1, limit: TASKS_FETCH_LIMIT },
							fetchPolicy: "network-only",
						}),
					),
				)
				const merged = responses.flatMap((res, index) =>
					(res?.data?.tasks?.tasks || []).map((task: any) => ({
						...task,
						_sourceOrgId: orgs[index]?._id,
						_sourceOrgName: orgs[index]?.name,
					})),
				)
				if (!cancelled) setPersonalTasks(merged)
			} catch {
				if (!cancelled) setPersonalTasks([])
			} finally {
				if (!cancelled) setLoadingPersonalTasks(false)
			}
		}
		void fetchPersonalTasks()
		return () => {
			cancelled = true
		}
	}, [isPersonalDashboard, author?.id, orgs])

	useEffect(() => {
		if (!isPersonalDashboard) return
		axios
			.get(`${SERVER_URL}/api/v5/chat/summary`)
			.then((response) => setPersonalMessageCount(Number(response?.data?.unreadCount || 0)))
			.catch(() => setPersonalMessageCount(0))
	}, [isPersonalDashboard])

	// Fetch org subscription status for banner
	useEffect(() => {
		if (isPersonalDashboard || !contactsOrgId) {
			setOrgSubscriptionStatus(null)
			return
		}
		axios
			.get(`${SERVER_URL}/api/v5/transaction/subscription/status/${contactsOrgId}`)
			.then((res) => setOrgSubscriptionStatus(res?.data || null))
			.catch(() => setOrgSubscriptionStatus(null))
	}, [isPersonalDashboard, contactsOrgId])

	useEffect(() => {
		if (!isPersonalDashboard) return
		axios
			.get(`${SERVER_URL}/api/v5/transaction/client-details`)
			.then((response) => setPersonalClientDetails({
				subscriptions: Array.isArray(response?.data?.subscriptions) ? response.data.subscriptions : [],
				receipts: Array.isArray(response?.data?.receipts) ? response.data.receipts : [],
			}))
			.catch(() => setPersonalClientDetails({ subscriptions: [], receipts: [] }))
	}, [isPersonalDashboard])

	const updateTask = async (id, status) => {
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(UPDATE_TASK),
				variables: { updateTaskInput: { status, id } },
			})
			refetch()
			if (status === "COMPLETE") {
				setReview(true)
			}
			toast.success("Status Updated successfully")
		} catch (error) {
			toast.error(error?.response.data.message)
		}
	}



	if (!mounted) return null

	const resolveContactTypeName = (typeValue: any) => {
		if (!typeValue) return ""
		if (typeof typeValue === "object") {
			const directName = String(typeValue?.name || typeValue?.label || typeValue?.title || "").trim()
			if (directName) return directName
			const nestedId = String(typeValue?.id || typeValue?._id || "")
			if (!nestedId) return ""
			return contactTypes.find((t) => t._id === nestedId || t.altId === nestedId)?.name || nestedId
		}
		const id = String(typeValue || "")
		return contactTypes.find((t) => t._id === id || t.altId === id)?.name || id
	}

	const completedTaskStatuses = new Set(["COMPLETE", "DONE", "CANCELLED"])
	const allTasks = isPersonalDashboard ? personalTasks : (tasks?.tasks?.tasks || [])
	const filteredTasks = allTasks.filter((task: any) => {
		const isCompleted = completedTaskStatuses.has(String(task?.status || "").toUpperCase())
		return taskView === "completed" ? isCompleted : !isCompleted
	})

	const visibleContacts = contacts
	const totalContactPages = Math.ceil(contactsTotal / contactsPerPage)
	const paginatedContacts = contacts
	const displayedContacts = contacts


	const handleSendEmailClick = (c: any) => {
		if (!c.emailAddress) {
			toast.error('No email address for this contact')
			return
		}
		setEmailComposerRecipients([c.emailAddress])
		setEmailComposerOpen(true)
	}

	const handleSendSmsClick = (c: any) => {
		if (!c.phoneNumber) {
			toast.error('No phone number for this contact')
			return
		}
		if (orgPhoneNumbers.length === 0) {
			toast.error('No phone numbers configured for this organization')
			return
		}
		setSelectedPhoneNumber(orgPhoneNumbers[0])
		setSmsRecipients([c.phoneNumber])
		setSmsModalOpen(true)
	}

	const handleAssignContactClick = (c: any) => {
		toast.info(`Assign contact ${c.firstName} ${c.surname}`)
	}

	const handleDeleteContact = (c: any) => {
		if (!c?._id) return toast.error('Missing contact id')
		setDeleteConfirm({ show: true, type: 'single', target: c })
	}

	const confirmDeleteContact = async () => {
		const c = deleteConfirm.target
		if (!c?._id) return
		try {
			const token = jscookie.get(TOKEN_NAME)
			const res = await axios.delete(`${SERVER_URL}/contacts/${c._id}`, {
				headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
			})
			if (res?.data) {
				toast.success('Contact deleted')
				refetchContacts()
			} else {
				toast.error('Failed to delete contact')
			}
		} catch (err: any) {
			toast.error(err.response?.data?.message || err.message || 'Failed to delete contact')
		} finally {
			setDeleteConfirm({ show: false, type: 'single' })
		}
	}

	const handleToggleSelect = (id: string) => {
		setSelectedContacts((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]))
	}

	const handleSelectAllVisible = (checked: boolean) => {
		if (checked) {
			setSelectedContacts(contacts.map((c: any) => c._id))
		} else {
			setSelectedContacts([])
		}
	}

	const handleExportSelected = () => {
		const rows = selectedContacts.length > 0 ? contacts.filter(c => selectedContacts.includes(c._id)) : []
		if (rows.length === 0) return toast.info('No contacts selected for export')
		const headers = Object.keys(rows[0])
		const csvRows = [headers.join(',')]
		rows.forEach(c => csvRows.push(headers.map(h => '"' + (c[h] || '') + '"').join(',')))
		const csvContent = csvRows.join('\n')
		const blob = new Blob([csvContent], { type: 'text/csv' })
		const url = URL.createObjectURL(blob)
		const a = document.createElement('a')
		a.href = url
		a.download = 'contacts.csv'
		document.body.appendChild(a)
		a.click()
		document.body.removeChild(a)
		URL.revokeObjectURL(url)
	}

	const handleSendEmailSelected = () => {
		const rows = contacts.filter(c => selectedContacts.includes(c._id))
		const emails = rows.map(r => r.emailAddress).filter(Boolean)
		if (emails.length === 0) return toast.info('No emails available for selected contacts')
		setEmailComposerRecipients(emails)
		setEmailComposerOpen(true)
	}

	const handleSendSmsSelected = () => {
		const rows = contacts.filter(c => selectedContacts.includes(c._id))
		const phones = rows.map(r => r.phoneNumber).filter(Boolean)
		if (phones.length === 0) return toast.info('No phone numbers available for selected contacts')
		if (orgPhoneNumbers.length === 0) {
			return toast.error('No phone numbers configured for this organization')
		}
		setSelectedPhoneNumber(orgPhoneNumbers[0])
		setSmsRecipients(phones)
		setSmsModalOpen(true)
	}

	const handleDeleteSelected = () => {
		if (selectedContacts.length === 0) return toast.info('No contacts selected')
		setDeleteConfirm({ show: true, type: 'bulk' })
	}

	const confirmDeleteSelected = async () => {
		try {
			const token = jscookie.get(TOKEN_NAME)
			await Promise.all(selectedContacts.map(id => axios.delete(`${SERVER_URL}/contacts/${id}`, { headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) } })))
			toast.success('Selected contacts deleted')
			setSelectedContacts([])
			refetchContacts()
		} catch (err: any) {
			toast.error(err.response?.data?.message || err.message || 'Failed to delete selected contacts')
		} finally {
			setDeleteConfirm({ show: false, type: 'bulk' })
		}
	}

	const navigationItems = [
		{ key: "summary", label: "Summary", icon: LayoutDashboard, allowed: isPersonalDashboard || checkAccess(adminUserAccess, "View Dashboard"), required: "View Dashboard" },
		{ key: "message", label: "Messages", icon: MessageSquareMore, allowed: hasMessagingWorkspaceAccess, required: "View Messages, View WhatsApp, View Email, or View Phone" },
		{ key: "phone", label: "Phone", icon: Phone, allowed: !isPersonalDashboard && hasCallWorkspaceAccess, required: "View dialed and missed calls" },
		{ key: "contacts", label: "Contacts", icon: Users2, allowed: !isPersonalDashboard && checkAccess(adminUserAccess, "View Contacts"), required: "View Contacts" },
		{ key: "team", label: "Team", icon: Users2, allowed: !isPersonalDashboard && checkAccess(adminUserAccess, "View Team Members"), required: "View Team Members" },
		{ key: "appointment", label: "Appointments", icon: CalendarDays, allowed: isPersonalDashboard || (activeProfile?.type === "org" && checkAccess(adminUserAccess, "View Appointments")), required: "View Appointments" },
		{ key: "tasks", label: "Tasks", icon: CheckSquare2, allowed: !isPersonalDashboard && checkAccess(adminUserAccess, "View Tasks"), required: "View Tasks" },
		{ key: "pipeline", label: "Pipeline", icon: FolderKanban, allowed: !isPersonalDashboard && checkAccess(adminUserAccess, "View Pipeline"), required: "View Pipeline" },
		{ key: "automation", label: "Automation", icon: Workflow, allowed: !isPersonalDashboard && checkAccess(adminUserAccess, ["View Automation", "Manage Automation", "crm.automation.view"]), required: "View Automation" },
		{ key: "calendar", label: "Content Calendar", icon: FileEditIcon, allowed: isPersonalDashboard || checkAccess(adminUserAccess, "View Content Calendar"), required: "View Content Calendar" },
		{ key: "form", label: "Form Builder", icon: FileText, allowed: !isPersonalDashboard && checkAccess(adminUserAccess, ["Form Builder", "View form", "form.view"]), required: "View form" },
		{ key: "client-details", label: isPersonalDashboard ? "Client Details" : "Wallet", icon: Wallet, allowed: isPersonalDashboard || checkAccess(adminUserAccess, "View Wallet"), required: "View Wallet" },
		{ key: "settings", label: "Organization Settings", icon: Settings2, allowed: !isPersonalDashboard && checkAccess(adminUserAccess, "Organization Settings"), required: "Organization Settings" },
	]
	const visibleNavigationItems = navigationItems.filter((item) => item.allowed)

	const renderSidebarItem = (item: (typeof navigationItems)[number]) => {
		const Icon = item.icon
		const isActive = active === item.key
		const button = (
			<button
				type="button"
				onClick={() => {
					item.key === "tasks" ? (handleTabChange(item.key), allAdmins()) : handleTabChange(item.key)
					if (typeof window !== "undefined" && window.innerWidth < 1024) {
						setIsMobileMenuOpen(false)
					}
				}}
				className={`relative w-full rounded-xl cursor-pointer transition-all duration-200 ${isSidebarCollapsed ? "px-0 py-2.5 flex justify-center" : "px-3 py-2.5"} ${isActive ? "bg-[#f1f6f2] text-[#00401C] shadow-sm" : "hover:bg-[#f8fbf9] text-[#5f7267] hover:text-[#00401C]"
					}`}
			>
				<span className={`flex items-center ${isSidebarCollapsed ? "justify-center" : "gap-3"}`}>
					<span className={`relative flex h-10 w-10 items-center justify-center rounded-xl ${isActive ? "bg-white text-[#00401C]" : "bg-[#f6faf7] text-[#5f7267]"}`}>
						<Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
						{item.key === "message" && totalMessagingUnread > 0 && isSidebarCollapsed && (
							<span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white shadow-sm ring-2 ring-white">
								{totalMessagingUnread > 99 ? "99+" : totalMessagingUnread}
							</span>
						)}
					</span>
					<span className={`flex-1 text-left ${isSidebarCollapsed ? "hidden" : "font-medium text-sm flex items-center justify-between"}`}>
						{item.label}
						{item.key === "message" && totalMessagingUnread > 0 && (
							<span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-bold text-white shadow-sm">
								{totalMessagingUnread > 99 ? "99+" : totalMessagingUnread}
							</span>
						)}
					</span>
				</span>
			</button>
		)

		if (!isSidebarCollapsed) {
			return <div key={item.key}>{button}</div>
		}

		return (
			<Tooltip key={item.key}>
				<TooltipTrigger asChild>{button}</TooltipTrigger>
				<TooltipContent side="right">{item.label}</TooltipContent>
			</Tooltip>
		)
	}

	const handleExportContacts = () => {
		if (contacts.length === 0) return;
		const headers = Object.keys(contacts[0]);
		const csvRows = [headers.join(",")];
		contacts.forEach(c => {
			csvRows.push(headers.map(h => '"' + (c[h] || "") + '"').join(","));
		});
		const csvContent = csvRows.join("\n");
		const blob = new Blob([csvContent], { type: "text/csv" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = "contacts.csv";
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	};

	const ActiveNavigationIcon = visibleNavigationItems.find((item) => item.key === active)?.icon || LayoutDashboard
	const activeNavigationLabel = visibleNavigationItems.find((item) => item.key === active)?.label || "Workspace"

	return (
		<FrontLayout showFooter={false}>
			<>
				<Head>
					<title>{`Dashboard | People Power`}</title>
				</Head>
				<Wrapper className="my-camp bg-[#f4f8f5]">
					{query.page === undefined && !isPersonalDashboard ? (
						<div className="container py-6">
							<div className="bg-white rounded-2xl border border-[#d8e3db] shadow-sm p-6">
								{all.length > 0 ? (
									<div>
										<div className="flex justify-between items-center my-5 gap-4">
											<input
												type="search"
												aria-label="Search published content"
												value={campaignSearch}
												onChange={(e) => setCampaignSearch(e.target.value)}
												className="p-3 rounded-xl border border-[#cfddd3] w-full max-w-md focus:ring-2 focus:ring-[#b8d0c2] focus:border-transparent transition"
												placeholder="Search campaigns..."
											/>
											<select
												aria-label="Filter by content type"
												value={manage}
												onChange={(e) => setManage(e.target.value)}
												className="p-3 border border-[#cfddd3] rounded-xl focus:ring-2 focus:ring-[#b8d0c2] focus:border-transparent transition"
											>
												<option value="all">All Content</option>
												<option value="petition">📋 Petition</option>
												<option value="post">📝 Post</option>
												<option value="events">📅 Events</option>
												<option value="adverts">📢 Advert</option>
												<option value="victories">🏆 Victory</option>
											</select>
										</div>
										<div className="d-flex py-3 flex-column flex-md-row">
											<div className="flex-fill overflow-auto">
												<CampaignTable
													campaigns={manageableCampaigns}
													canEdit={checkAccess(adminUserAccess, "Edit Posts")}
													canDelete={checkAccess(adminUserAccess, "Delete Posts")}
													onChanged={refreshContent}
													orgs={orgs}
													activeProfile={currentOrg}
												/>
											</div>
										</div>
									</div>
								) : (
									<div className="text-center py-12">
										<div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#0B6E4F] mx-auto mb-4"></div>
										<p className="text-[#62756a]">Loading your campaigns...</p>
									</div>
								)}
							</div>
						</div>
					) : (
						<div className="flex flex-col gap-3 px-3 py-3 lg:h-[calc(100vh-110px)] lg:flex-row lg:gap-4 lg:px-4 lg:overflow-hidden relative">
							
							{/* Mobile Menu Toggle button */}
							<div className="lg:hidden flex justify-between items-center bg-white p-3 rounded-2xl border border-[#d8e3db] shadow-sm">
								<span className="font-semibold text-[#00401C]">Dashboard Menu</span>
								<button 
									onClick={() => setIsMobileMenuOpen(true)}
									className="p-2 bg-[#f8fbf9] border border-[#d8e3db] rounded-xl text-[#00401C]"
								>
									<i className="fas fa-bars"></i>
								</button>
							</div>

							{/* Mobile Overlay */}
							{isMobileMenuOpen && (
								<div 
									className="fixed inset-0 bg-black/40 z-[60] lg:hidden"
									onClick={() => setIsMobileMenuOpen(false)}
								></div>
							)}

							{/* Enhanced Sidebar */}
							<div className={`fixed inset-y-0 left-0 z-[70] transform transition-transform duration-300 w-3/4 sm:w-1/2 lg:relative lg:z-auto lg:translate-x-0 ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'} lg:h-full lg:min-h-0 shrink-0 ${isSidebarCollapsed ? "lg:w-24" : "lg:w-80"}`}>
								<div className="bg-white rounded-r-2xl lg:rounded-2xl border-r lg:border border-[#d8e3db] shadow-xl lg:shadow-sm p-3 space-y-1 h-full lg:min-h-0 flex flex-col overflow-y-auto lg:overflow-hidden">
									<div className="flex items-center justify-between mb-2">
										<div className={`text-xs font-semibold uppercase tracking-[0.18em] text-[#7d9185] ${isSidebarCollapsed ? "lg:hidden" : ""}`}>Workspace</div>
										
										{/* Mobile Close Button */}
										<button 
											type="button"
											onClick={() => setIsMobileMenuOpen(false)}
											className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#d8e3db] bg-[#f8fbf9] text-[#5f7267]"
										>
											<i className="fas fa-times"></i>
										</button>

										<button
											type="button"
											onClick={() => setIsSidebarCollapsed((prev) => !prev)}
											className="hidden lg:inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#d8e3db] bg-[#f8fbf9] text-[#5f7267] transition hover:border-[#c6d8cd] hover:text-[#00401C]"
											aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
										>
											{isSidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
										</button>
									</div>
									{isSidebarCollapsed ? (
										<div className="mb-2 flex items-center gap-3 rounded-2xl border border-[#d8e3db] bg-[#f8fbf9] px-3 py-2.5 lg:hidden">
											<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#00401C] shadow-sm">
												<ActiveNavigationIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
											</span>
											<div className="min-w-0">
												<div className="truncate text-sm font-semibold text-[#00401C]">{activeNavigationLabel}</div>
												<div className="text-xs text-[#5f7267]">Selected tab</div>
											</div>
										</div>
									) : null}
									<div className={`flex-col space-y-1 lg:flex lg:h-full lg:min-h-0 ${isSidebarCollapsed ? "hidden lg:flex" : "flex"}`}>
									<div
										ref={orgSwitcherRef}
										className={`relative shrink-0 rounded-2xl border border-[#d8e3db] bg-gradient-to-br from-[#f8fbf9] to-white transition-all duration-300 ${isSidebarCollapsed ? "mb-2 px-0 py-2.5" : "mb-3 px-3 py-3"
											}`}
									>
										<button
											type="button"
											onClick={() => {
												if (!isPersonalDashboard) setIsOrgSwitcherOpen((prev) => !prev)
											}}
											className={`group flex w-full items-center rounded-2xl text-left transition ${isSidebarCollapsed ? "justify-center px-2" : "gap-3"} hover:bg-[#eef5f0]`}
											aria-label={isPersonalDashboard ? "Personal dashboard" : "Switch organization"}
											aria-expanded={isOrgSwitcherOpen}
										>
											<div className={`relative shrink-0 ${isSidebarCollapsed ? "h-12 w-12" : "h-12 w-12"}`}>
												<img
													className="h-full w-full rounded-2xl object-cover ring-1 ring-[#d7e3db]"
													src={isPersonalDashboard ? (author?.image || "/images/user.png") : (currentOrg?.image || "/images/logo.svg")}
													alt={isPersonalDashboard ? (author?.name || "Personal profile") : (currentOrg?.name || "Organization logo")}
												/>
												<div className="absolute -bottom-1 -right-1 h-3.5 w-3.5 rounded-full border-2 border-white bg-green-500"></div>
											</div>
											<div className={`${isSidebarCollapsed ? "hidden" : "min-w-0 flex-1"}`}>
												<div className="flex items-center gap-2">
													<div className="truncate text-sm font-semibold text-[#00401C]">{isPersonalDashboard ? (author?.name || "Personal Profile") : (currentOrg?.name || "Organization")}</div>
													{!isPersonalDashboard ? (
														<span className="inline-flex rounded-full bg-[#edf4ef] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#4f6b5b]">
															Switch
														</span>
													) : null}
												</div>
												<div className="mt-0.5 truncate text-xs text-[#5f7267]">
													{isPersonalDashboard ? "Personal Dashboard" : (currentOrg?.description || "Organization Dashboard")}
												</div>
											</div>
											{!isSidebarCollapsed && !isPersonalDashboard ? (
												<div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#d8e3db] bg-white text-[#5f7267] shadow-sm transition group-hover:border-[#c6d8cd] group-hover:text-[#00401C]">
													<ChevronDown className={`h-4 w-4 transition-transform ${isOrgSwitcherOpen ? "rotate-180" : ""}`} />
												</div>
											) : null}
										</button>

										{isOrgSwitcherOpen && !isPersonalDashboard ? (
											<div
												className={`absolute z-30 mt-3 overflow-hidden rounded-2xl border border-[#d8e3db] bg-white shadow-[0_18px_45px_rgba(23,55,40,0.16)] ${isSidebarCollapsed ? "left-0 w-72" : "left-0 right-0"}`}
											>
												<div className="border-b border-[#edf3ee] bg-[#f8fbf9] px-4 py-3">
													<div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#7d9185]">Switch dashboard</div>
												</div>
												<div className="max-h-80 overflow-y-auto p-2">
													<button
														type="button"
														onClick={handlePersonalSwitch}
														className="mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-[#f7faf8]"
													>
														<img className="h-10 w-10 rounded-full object-cover ring-1 ring-[#d7e3db]" src={author?.image || "/images/user.png"} alt="" />
														<div className="min-w-0 flex-1">
															<div className="truncate text-sm font-semibold text-[#00401C]">{author?.name || "My account"}</div>
															<div className="truncate text-xs text-[#5f7267]">Personal dashboard</div>
														</div>
													</button>
													<div className="mx-3 mb-1 mt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7d9185]">Organizations</div>
													{orgs.map((org) => {
														const isCurrent = org._id === query.page
														return (
															<button
																key={org._id}
																type="button"
																onClick={() => handleOrganizationSwitch(org)}
																className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${isCurrent ? "bg-[#f3f8f4] ring-1 ring-[#d8e3db]" : "hover:bg-[#f7faf8]"
																	}`}
															>
																<img className="h-10 w-10 rounded-xl object-cover ring-1 ring-[#d7e3db]" src={org.image || "/images/logo.svg"} alt={org.name} />
																<div className="min-w-0 flex-1">
																	<div className="flex items-center gap-2">
																		<div className="truncate text-sm font-semibold text-[#00401C]">{org.name}</div>
																		{isCurrent ? (
																			<span className="shrink-0 rounded-full bg-[#00401C] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white">
																				Current
																			</span>
																		) : null}
																	</div>
																</div>
																{isCurrent ? (
																	<div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#00401C] text-white">
																		<Check className="h-4 w-4" />
																	</div>
																) : null}
															</button>
														)
													})}
												</div>
												<div className="border-t border-[#edf3ee] bg-white p-2">
													<Link href="/org/create">
														<a
															onClick={() => setIsOrgSwitcherOpen(false)}
															className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#d8e3db] bg-[#fbfdfb] px-3 py-2.5 text-sm font-semibold text-[#00401C] transition hover:border-[#c6d8cd] hover:bg-[#f3f8f4]"
														>
															<PenSquare className="h-4 w-4" />
															<span>Create new org</span>
														</a>
													</Link>
												</div>
											</div>
										) : null}
									</div>

									{/* Navigation Menu */}
									<TooltipProvider delayDuration={150}>
										<div className="min-h-0 flex-1 space-y-1 overflow-y-auto pb-2">
											{visibleNavigationItems.map(renderSidebarItem)}
										</div>
									</TooltipProvider>
									</div>
								</div>
							</div>

							{/* Main Content Area */}
							<div className={`w-full min-w-0 flex-1 lg:flex lg:h-full lg:flex-col ${active === "message" ? "h-[calc(100dvh-11.5rem)] min-h-0 overflow-hidden lg:h-full" : ""} ${active === "message" || active === "contacts" ? "" : "lg:overflow-hidden"}`}>
								<div
									className={`bg-white rounded-2xl border border-[#d8e3db] p-4 shadow-sm lg:flex lg:flex-1 lg:flex-col lg:p-5 lg:min-h-0 ${active === "message" ? "-mx-3 flex h-full min-h-0 flex-col overflow-hidden rounded-none border-x-0 p-0 lg:mx-0 lg:rounded-2xl lg:border-x lg:p-5" : ""} ${active === "message" || active === "contacts" ? "" : "lg:overflow-hidden"
										}`}
								>
									<div className={`${active === "message" ? "flex min-h-0 flex-1 flex-col overflow-hidden" : ""} lg:flex lg:flex-1 lg:flex-col lg:min-h-0 ${active === "contacts" ? "" : "lg:overflow-y-auto"}`}>
										{/* Subscription Status Banner */}
										{!isPersonalDashboard && orgSubscriptionStatus?.subscription && (() => {
											const sub = orgSubscriptionStatus.subscription;
											const status = String(sub.status || "").toLowerCase();
											const isGrace = Boolean(sub.grace);
											const isExpired = Boolean(sub.expired);
											const graceDate = sub.graceExpiresAt ? new Date(sub.graceExpiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : null;
											const nextBilling = sub.nextBillingDate ? new Date(sub.nextBillingDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : null;

											if (status === "past_due" && isGrace) {
												return (
													<div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-start gap-3 shrink-0">
														<span className="text-amber-600 text-lg mt-0.5">⚠️</span>
														<div>
															<p className="text-sm font-semibold text-amber-800">Subscription Payment Overdue</p>
															<p className="text-xs text-amber-700 mt-0.5">
																Your {sub.planType || "professional"} plan payment failed. You have until <strong>{graceDate || "soon"}</strong> to update your payment method before your assigned professional is removed.
															</p>
															<button
																onClick={() => router.push(`/org/addprofessional?page=${query.page}`)}
																className="mt-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 transition"
															>
																Update Payment
															</button>
														</div>
													</div>
												);
											}

											if (status === "expired" || (status === "cancelled" && isExpired)) {
												return (
													<div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-3 shrink-0">
														<span className="text-red-500 text-lg mt-0.5">🚫</span>
														<div>
															<p className="text-sm font-semibold text-red-800">Subscription Expired</p>
															<p className="text-xs text-red-700 mt-0.5">
																Your {sub.planType || "professional"} plan has expired{sub.cancelledAt ? ` on ${new Date(sub.cancelledAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}. Your assigned professional has been removed. Resubscribe to hire a new professional.
															</p>
															<button
																onClick={() => router.push(`/org/addprofessional?page=${query.page}`)}
																className="mt-2 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition"
															>
																Resubscribe
															</button>
														</div>
													</div>
												);
											}

											if (status === "active" && !isExpired) {
												return (
													<div className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 flex items-center gap-3 shrink-0">
														<span className="text-green-600 text-lg">✅</span>
														<div className="flex-1">
															<p className="text-sm font-semibold text-green-800">
																{(sub.planType || "Professional").charAt(0).toUpperCase() + (sub.planType || "professional").slice(1)} Plan — Active
															</p>
															<p className="text-xs text-green-700 mt-0.5">
																{sub.currency || "$"} {Number(sub.amount || 0).toLocaleString()}/mo via {sub.gateway || "card"}
																{nextBilling ? ` · Next billing: ${nextBilling}` : ""}
															</p>
														</div>
													</div>
												);
											}

											return null;
										})()}
										<SocialBillingBanner orgId={isPersonalDashboard ? null : contactsOrgId || null} />
										{(() => {
											switch (active) {
												case "summary":
													if (loadingAdmins) {
														return (
															<div className="flex h-64 items-center justify-center">
																<div className="flex flex-col items-center gap-3">
																	<div className="h-10 w-10 animate-spin rounded-full border-4 border-[#00401C] border-t-transparent"></div>
																	<p className="text-sm font-medium text-[#5f7267]">Synchronizing permissions...</p>
																</div>
															</div>
														)
													}
													// People Power: the organisation's own overview (stats, petitions and signatures,
													// activity, team, adverts) is the home item of the menu.
													if (overview) return <div className="w-full">{overview}</div>
													return (
														<div className="w-full animate__animated animate__fadeIn">
															<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
																{(isPersonalDashboard || checkAccess(adminUserAccess, "View Post Dashboard")) && (
																	<div className="shadow-sm rounded-xl p-4 bg-white border border-[#d8e3db] hover:shadow-md transition duration-300">
																		<p className="text-[#5f7267] text-sm font-medium">No of Posts</p>
																		<h2 className="text-2xl mt-2 font-bold text-[#00401C]">{post.length}</h2>
																	</div>
																)}
																{isPersonalDashboard ? (
																	<div className="shadow-sm rounded-xl p-4 bg-white border border-[#d8e3db] hover:shadow-md transition duration-300">
																		<p className="text-[#5f7267] text-sm font-medium">No. of Messages</p>
																		<h2 className="text-2xl mt-2 font-bold text-[#00401C]">{personalMessageCount}</h2>
																	</div>
																) : checkAccess(adminUserAccess, "Event Dashboard") && (
																	<div className="shadow-sm rounded-xl p-4 bg-white border border-[#d8e3db] hover:shadow-md transition duration-300">
																		<p className="text-[#5f7267] text-sm font-medium">No. of Events</p>
																		<h2 className="text-2xl mt-2 font-bold text-[#00401C]">{events.length}</h2>
																	</div>
																)}
																{(isPersonalDashboard || checkAccess(adminUserAccess, "Tasks Dashboard")) && (
																	<div className="shadow-sm rounded-xl p-4 bg-white border border-[#d8e3db] hover:shadow-md transition duration-300">
																		<p className="text-[#5f7267] text-sm font-medium">{isPersonalDashboard ? "No. of Appointments" : "Total No. of Tasks"}</p>
																		<h2 className="text-2xl mt-2 font-bold text-[#00401C]">{isPersonalDashboard ? personalAppointmentCount : (tasks?.tasks?.tasks?.length || 0)}</h2>
																	</div>
																)}
															</div>

															<div className="mt-12 bg-gray-50/30 rounded-3xl p-8 border border-gray-100">
																<h3 className="text-2xl font-bold text-center text-[#00401C] mb-8">Activity Logs</h3>
																<ActivityFeed activities={activities} />
															</div>
														</div>
													)


												case "phone":
													return (
														<div className="flex-1 h-full min-h-0 bg-white">
															<PhoneMessageComponent 
																orgId={contactsOrgId || undefined} 
																showTabs={false} 
																forceTab="calls"
																hideTabs={true}
															/>
														</div>
													)

												case "tasks":
													return (
														<div className="w-full flex flex-col">
															{!isPersonalDashboard && checkAccess(adminUserAccess, "Create Tasks") && (
																<button onClick={() => setOpen(true)} className="py-2 my-4 text-white w-44 px-8 rounded-md bg-warning">
																	Create Task
																</button>
															)}
															<div className="mb-3 flex items-center gap-2">
																<button onClick={() => setTaskView("active")} className={`rounded-md px-3 py-1.5 text-sm ${taskView === "active" ? "bg-[#00401C] text-white" : "bg-gray-100 text-[#5f7267]"}`}>
																	Active
																</button>
																<button onClick={() => setTaskView("completed")} className={`rounded-md px-3 py-1.5 text-sm ${taskView === "completed" ? "bg-[#00401C] text-white" : "bg-gray-100 text-[#5f7267]"}`}>
																	Archive
																</button>
															</div>
															{isPersonalDashboard ? (
																<div className="space-y-3">
																	{loadingPersonalTasks ? (
																		<div className="rounded-xl border border-[#d8e3db] p-6 text-center text-[#5f7267]">Loading your tasks...</div>
																	) : filteredTasks.length > 0 ? (
																		filteredTasks.map((task) => (
																			<div key={task._id} className="rounded-xl border border-[#d8e3db] bg-white p-4 shadow-sm">
																				<div className="flex items-start justify-between gap-3">
																					<div>
																						<div
																							onClick={() => {
																								setShow(true)
																								setSingle(task)
																							}}
																							className="cursor-pointer text-base font-semibold text-[#00401C]"
																						>
																							{task.name}
																						</div>
																						<div className="mt-1 text-xs text-[#5f7267]">
																							Assigned by: <span className="font-medium text-[#00401C]">{task?._sourceOrgName || task?.author?.name || "Organization"}</span>
																						</div>
																					</div>
																					<span className="rounded-full bg-[#eef4ef] px-2.5 py-1 text-[11px] font-semibold text-[#2f6d4f]">
																						{task?._sourceOrgName || task?.author?.name || "Org"}
																					</span>
																				</div>
																				<div className="mt-3 grid grid-cols-1 gap-2 text-xs text-[#5f7267] sm:grid-cols-3">
																					<div>Assignee: <span className="font-medium text-[#00401C]">{task.assigne?.[0]?.name || "Unassigned"}</span></div>
																					<div>Created: <span className="font-medium text-[#00401C]">{new Date(task.createdAt).toLocaleDateString("en-US")}</span></div>
																					<div>Due: <span className="font-medium text-[#00401C]">{new Date(task.dueDate).toLocaleDateString("en-US")}</span></div>
																				</div>
																				<div className="mt-3 flex items-center justify-between gap-3">
																					<span
																						className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium
																						${task.status === "DONE" || task.status === "COMPLETE" ? "bg-green-100 text-green-800" : ""}
																						${task.status === "ONGOING" || task.status === "UNDER_REVIEW" ? "bg-[#fff1cc] text-[#095a41]" : ""}
																						${task.status === "OPEN" ? "bg-yellow-100 text-yellow-800" : ""}
																						${task.status === "OVERDUE" || task.status === "ABANDONED" || task.status === "CANCELLED" ? "bg-red-100 text-red-800" : ""}
																					`}
																					>
																						{task.status ? task.status.charAt(0).toUpperCase() + task.status.slice(1) : "Unknown"}
																					</span>
																					<div className="flex items-center gap-3">
																						<div className="text-xs text-[#8a8f89]">{task.priority || "MEDIUM"} priority</div>
																						{task?._sourceOrgId ? (
																							<button
																								type="button"
																								onClick={() => router.push(`/mycamp?page=${task._sourceOrgId}&tab=tasks`)}
																								className="rounded-md border border-[#d8e3db] bg-[#f8fbf9] px-2.5 py-1 text-xs font-medium text-[#00401C] hover:bg-[#eef5f0]"
																							>
																								View Organization
																							</button>
																						) : null}
																					</div>
																				</div>
																			</div>
																		))
																	) : (
																		<div className="rounded-xl border border-[#d8e3db] p-6 text-center text-[#62756a]">No tasks available</div>
																	)}
																</div>
															) : (
															<div className="bg-white rounded-lg shadow overflow-hidden">
																<table className="table-auto w-full">
																	<thead className="bg-warning text-white text-left">
																		<tr className="border-b border-warning">
																			<th className="px-4 py-3 text-sm font-semibold">Asignee</th>
																			<th className="px-4 py-3 text-sm font-semibold">Name</th>
																			<th className="px-4 py-3 text-sm font-semibold">Start Date</th>
																			<th className="px-4 py-3 text-sm font-semibold">Due Date</th>
																			<th className="px-4 py-3 text-sm font-semibold">Status</th>
																			<th className="px-4 py-3 text-sm font-semibold">Actions</th>
																		</tr>
																	</thead>
																	<tbody className="divide-y divide-gray-100">
																		{filteredTasks.length > 0 ? (
																			filteredTasks.map((task) => (
																				<tr key={task._id} className="hover:bg-gray-50 transition-colors">
																					<td className="px-4 py-3">
																						<div className="flex items-center">
																							<img src={task.assigne?.[0]?.image || "/images/user.png"} alt="" className="h-8 w-8 rounded-full mr-2" />
																							<span className="text-sm text-[#5f7267]">{task.assigne?.[0]?.name || "Unassigned"}</span>
																						</div>
																					</td>
																					<td className="px-4 py-3">
																						<div
																							onClick={() => {
																								setShow(true)
																								setSingle(task)
																							}}
																							className="font-medium text-[#00401C] cursor-pointer"
																						>
																							{task.name}
																						</div>
																						<div className="mt-2">
																							<span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${getPriorityClasses(task.priority)}`}>
																								{task.priority || "MEDIUM"} priority
																							</span>
																							{task.opportunityId && query.page && (
																								<Link href={taskLeadTimelineHref(task.opportunityId, String(query.page))!} className="ml-2 text-xs font-medium text-[#2f6d4f] hover:underline">
																									View lead timeline
																								</Link>
																							)}
																						</div>
																					</td>
																					<td className="px-4 py-3 text-sm text-[#5f7267]">
																						{new Date(task.createdAt).toLocaleDateString("en-US", {
																							month: "short",
																							day: "numeric",
																							year: "numeric",
																						})}
																					</td>
																					<td className="px-4 py-3">
																						<div className={`text-sm ${new Date(task.dueDate) < new Date() ? "text-red-600 font-medium" : "text-[#5f7267]"}`}>
																							{new Date(task.dueDate).toLocaleDateString("en-US", {
																								month: "short",
																								day: "numeric",
																								year: "numeric",
																							})}
																						</div>
																					</td>
																					<td className="px-4 py-3">
																						<span
																							className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium
																					${task.status === "DONE" || task.status === "COMPLETE" ? "bg-green-100 text-green-800" : ""}
																					${task.status === "ONGOING" || task.status === "UNDER_REVIEW" ? "bg-[#fff1cc] text-[#095a41]" : ""}
																					${task.status === "OPEN" ? "bg-yellow-100 text-yellow-800" : ""}
																					${task.status === "OVERDUE" || task.status === "ABANDONED" || task.status === "CANCELLED" ? "bg-red-100 text-red-800" : ""}
																				`}
																						>
																							{task.status ? task.status.charAt(0).toUpperCase() + task.status.slice(1) : "Unknown"}
																						</span>
																					</td>
																					<td className="px-4 py-3">
																						<div className="flex items-start justify-between gap-3">
																							<div className="flex flex-wrap gap-2">
																								{Array.isArray(task.actions) && task.actions.length > 0 ? (
																									task.actions.map((action: string) => (
																										<span key={`${task._id}-${action}`} className="inline-flex items-center rounded-full bg-[#e3f5e9] px-2.5 py-1 text-xs font-medium text-[#095a41]">
																											{action}
																										</span>
																									))
																								) : (
																									<span className="text-xs text-[#8a8f89]">No action set</span>
																								)}
																							</div>
																							<SingleTask
																								task={task}
																								operators={admins}
																								canUpdateStatus={checkAccess(adminUserAccess, "Update Task Status")}
																								allStatusOptions={allStatusOptions}
																								onUpdateStatus={updateTask}
																							/>
																						</div>
																					</td>
																				</tr>
																			))
																		) : (
																			<tr>
																				<td colSpan={6} className="px-4 py-8 text-center text-[#62756a]">
																					No tasks available
																				</td>
																			</tr>
																		)}
																	</tbody>
																</table>
															</div>
															)}
														</div>
													)

												case "message":
													return (
														<MessagesComponent
															adminUserAccess={adminUserAccess}
															personalOnlyNative={isPersonalDashboard}
															accessResolved={!loadingAdmins}
														/>
													)
												case "pipeline":
													return activeProfile?.type === "org" ? (
														<div className="h-[calc(100vh-220px)] min-h-[520px] overflow-hidden">
																<CrmPipelineView
																	orgId={String(contactsOrgId || "")}
																	ownerUserId={author?.id}
																/>
														</div>
													) : (
														<div className="rounded-2xl border border-[#d8e3db] bg-white p-6 text-sm text-[#5f7267]">
															Pipelines are available for organizations only.
														</div>
													)
												case "automation":
													return activeProfile?.type === "org" ? (
														<AutomationWorkspace
															orgId={String(contactsOrgId || "")}
															canManage={checkAccess(adminUserAccess, ["Manage Automation", "crm.automation.manage"])}
														/>
													) : (
														<div className="rounded-2xl border border-[#d8e3db] bg-white p-6 text-sm text-[#5f7267]">
															Automation is available for organizations only.
														</div>
													)
												case "form":
													return activeProfile?.type === "org" ? (
														<CrmFormBuilder
															orgId={contactsOrgId}
															orgSlug={currentOrg?.name ? currentOrg.name.toLowerCase().replace(/\s+/g, "-") : contactsOrgId}
														/>
													) : (
														<div className="rounded-2xl border border-[#d8e3db] bg-white p-6 text-sm text-[#5f7267]">
															Form builder is available for organizations only.
														</div>
													)
										case "content":
										case "calendar":
											return (
												<ContentCalendar
													adminUserAccess={adminUserAccess}
													orgId={activeProfile?.type === "org" ? String(contactsOrgId || "") || undefined : undefined}
													petition={petition}
															post={post}
															events={events}
															adverts={adverts}
															victories={victories}
															all={all}
															onContentChanged={refreshContent}
															activeProfile={currentOrg}
														/>
													)

												case "appointment":
													return (
														<div>
															<h2 className="text-3xl font-bold mb-6 text-[#00401C] flex items-center gap-3">Appointments</h2>
															<AppointmentComp adminUserAccess={adminUserAccess} />
														</div>
													)
												case "team":
													return (
														<div>
															<div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
																<h2 className="text-3xl font-bold text-[#00401C] flex items-center gap-3">Team Management</h2>
															</div>
															<Manageadmin adminUserAccess={adminUserAccess} />
															<div className="flex justify-center mt-10 mb-6">
																<button
																	onClick={() => handleTabChange("tasks")}
																	className="bg-[#0B6E4F] text-white px-8 py-3 rounded-xl text-sm font-semibold hover:bg-opacity-90 transition shadow-sm border border-transparent whitespace-nowrap"
																>
																	Assign Task to Team
																</button>
															</div>
														</div>
													)
												case "contacts":
													return (
														<div className="flex h-full min-h-0 w-full flex-col">
															<div className="mb-6 flex shrink-0 justify-between gap-3">
																<div className="flex flex-col sm:flex-row sm:items-center gap-3">
																	<h2 className="text-2xl my-auto font-bold text-[#00401C]">Contacts</h2>

																</div>

																<div className="flex gap-2 flex-wrap">
																	{/* Contact Types (Pipelines) */}
																	<select
																		className="rounded-xl border border-[#d8e3db] px-4 py-2.5 text-sm font-medium text-[#00401C] bg-white"
																		value={selectedContactTypeId}
																		onChange={e => setSelectedContactTypeId(e.target.value)}
																	>
																		<option value="">All Contact Types</option>
																		{contactTypes.map(type => (
																			<option key={type._id} value={type.name}>{type.name}</option>
																		))}
																	</select>
																	<select
																		className="rounded-xl border border-[#d8e3db] px-4 py-2.5 text-sm font-medium text-[#00401C] bg-white"
																		value={selectedTag}
																		onChange={e => setSelectedTag(e.target.value)}
																	>
																		<option value="">All Tags</option>
																		{contactTags.map(tag => (
																			<option key={tag._id} value={tag.name}>{tag.name}</option>
																		))}
																	</select>
																	<select
																		className="rounded-xl border border-[#d8e3db] px-4 py-2.5 text-sm font-medium text-[#00401C] bg-white"
																		value={contactFilter}
																		onChange={e => setContactFilter(e.target.value as 'all' | 'user')}
																	>
												{canViewAllContacts ? (
													<option value="all">All organization contacts</option>
												) : (
													<option value="all" disabled>All organization contacts (No access)</option>
												)}
												{canViewOwnContacts ? (
													<option value="user">My contacts</option>
												) : (
													<option value="user" disabled>My contacts (No access)</option>
																		)}
																	</select>
																	<button
																		className={`rounded-xl tetx-sm p-2.5 ${checkAccess(adminUserAccess, "Add Contacts") ? "bg-[#00401C] text-white" : "bg-[#e6ece8] text-[#7d8a83] cursor-not-allowed"}`}
																		onClick={() => {
																			if (!checkAccess(adminUserAccess, "Add Contacts")) {
																				showPermissionDeniedModal({
																					message: "You do not have access to add contacts. Required permission: Add Contacts.",
																				})
																				return
																			}
																			setEditingContact(null); setOpenContactModal(true)
																		}}
																		disabled={!checkAccess(adminUserAccess, "Add Contacts")}
																	>
																		{checkAccess(adminUserAccess, "Add Contacts") ? "Add Contact" : "Add Contact (Locked)"}
																	</button>
																	<button
																		className="rounded-xl text-sm bg-[#e6f4ea] text-[#00401C] p-2.5 border border-[#d8e3db]"
																		onClick={() => setOpenImportModal(true)}
																	>
																		Import Contacts
																	</button>
																	<button
																		className="rounded-xl text-sm bg-[#0B6E4F] text-white p-2.5"
																		onClick={handleExportContacts}
																		disabled={contacts.length === 0}
																	>
																		Export Contacts
																	</button>
																	<button
																		className="rounded-xl text-sm bg-[#18C73E] text-white p-2.5 hover:bg-[#2563eb] transition-colors border border-[#d8e3db]"
																		onClick={handleSendEmailSelected}
																		disabled={selectedContacts.length === 0}
																	>
																		Send Email
																	</button>
																	<button
																		className="rounded-xl text-sm bg-[#ff4f4f] text-white p-2.5 hover:bg-[#d32f2f] transition-colors border border-[#d8e3db]"
																		onClick={handleDeleteSelected}
																		disabled={selectedContacts.length === 0}
																	>
																		Delete Selected
																	</button>

																	<button
																		className="rounded-xl text-sm bg-primary text-white p-2.5 hover:bg-primary transition-colors border border-[#d8e3db]"
																		onClick={handleSendSmsSelected}
																		disabled={selectedContacts.length === 0}
																	>
																		Send SMS
																	</button>
																</div>
															</div>
															<div className="mb-4 flex w-full shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
																<div className="max-w-xl flex-1">
																	<input
																		type="text"
																		value={contactSearch}
																		onChange={e => setContactSearch(e.target.value)}
																		placeholder="Search by name, location or organization"
																		className="w-full rounded-md border border-[#cfddd3] p-3 text-sm sm:max-w-xs"
																	/>
																</div>
																{/* Column visibility toggle */}
																<div className="relative sm:ml-auto" ref={columnPickerRef}>
																	<button
																		onClick={() => setShowColumnPicker(!showColumnPicker)}
																		className="rounded-xl text-sm bg-white border border-[#d8e3db] text-[#5f7267] p-2.5 hover:bg-[#f8fbf9] transition flex items-center gap-1.5"
																	>
																		<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7m0-18H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7m0-18v18"/></svg>
																		Columns
																	</button>
																	{showColumnPicker && (
																		<div className="absolute right-0 top-full mt-1 z-[999] bg-white border border-[#d8e3db] rounded-xl shadow-lg p-3 w-56 max-h-72 overflow-y-auto">
																			<p className="text-xs font-semibold text-[#62756a] mb-2 uppercase tracking-wider">Toggle Columns</p>
																			{allColumns.map(col => (
																				<label key={col.key} className="flex items-center gap-2 py-1.5 px-1 rounded-lg hover:bg-[#f8fbf9] cursor-pointer text-sm text-[#333]">
																					<input type="checkbox" checked={!hiddenColumns.has(col.key)} onChange={() => toggleColumn(col.key)} className="rounded" />
																					<span className={col.key.startsWith('cf_') ? 'text-[#18C73E] font-medium' : ''}>{col.label}</span>
																					{col.key.startsWith('cf_') && <span className="ml-auto text-[10px] bg-blue-50 text-blue-500 rounded px-1.5 py-0.5">Form</span>}
																				</label>
																			))}
																		</div>
																	)}
																</div>
															</div>
															<div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-[#d8e3db] bg-white">
																<div className="h-full overflow-auto">
																	<table className="min-w-full divide-y divide-gray-200">
																		<thead className="sticky top-0 z-10 bg-[#f8fbf9]">
																		<tr>
																			<th className="px-4 py-3 text-left text-xs font-semibold text-[#62756a]">
																				<input type="checkbox" checked={selectedContacts.length > 0 && visibleContacts.length > 0 && selectedContacts.length === visibleContacts.length} onChange={e => handleSelectAllVisible(e.target.checked)} />
																			</th>
																			{visibleColumns.map(col => (
																				<th key={col.key} className={`px-4 py-3 text-left text-xs font-semibold ${col.key.startsWith('cf_') ? 'text-[#18C73E]' : 'text-[#62756a]'}`}>{col.label}</th>
																			))}
																			<th className="px-4 py-3 text-left text-xs font-semibold text-[#62756a]"></th>
																		</tr>
																		</thead>
																		<tbody className="divide-y divide-gray-100">
																		{/* Render contact rows or empty message */}
																		{(() => {
																			if (paginatedContacts.length === 0) {
																				return (
																					<tr>
																						<td colSpan={visibleColumns.length + 2} className="px-4 py-8 text-center text-[#62756a]">No contacts found.</td>
																					</tr>
																				);
																			}
																			return displayedContacts.map((c, idx) => (
																				<tr key={c._id || idx} className="cursor-pointer hover:bg-[#f8fbf9]" onClick={() => handleOpenContactTimeline(c)}>
																					<td className="px-4 py-3" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={selectedContacts.includes(c._id)} onChange={() => handleToggleSelect(c._id)} /></td>
																					{visibleColumns.map(col => {
																						if (col.key === 'tag') {
																							return (
																								<td key={col.key} className="px-4 py-3">
																									<div className="flex flex-wrap gap-1">
																										{(() => {
																											const rawTags = c.tags || c.tag;
																											const tags = Array.isArray(rawTags) ? rawTags : typeof rawTags === "string" ? [rawTags] : [];
																											return tags.filter(Boolean).map((tag: string, i: number) => (
																												<span key={i} className="inline-flex items-center rounded-full bg-[#eef6f0] px-2 py-0.5 text-xs font-medium text-[#00401C] ring-1 ring-inset ring-[#d1e4d6]">{tag}</span>
																											));
																										})()}
																									</div>
																								</td>
																							)
																						}
																						let val: any = ''
																						try {
																							val = col.getValue?.(c) ?? ''
																						} catch {
																							val = ''
																						}
																						const attachment = extractAttachmentFromValue(val)
																						return (
																							<td key={col.key} className={`px-4 py-3 ${col.key.startsWith('cf_') ? 'text-[#18C73E]' : ''}`}>
																								{val === 'N/A' || val === 'no-email@form.submission' ? (
																									<span className="text-gray-300 italic text-xs">—</span>
																								) : attachment ? (
																									<button
																										type="button"
																										onClick={(e) => { e.stopPropagation(); openAttachment(attachment.url) }}
																										className="inline-flex items-center rounded-md border border-[#cfe0ff] bg-[#ecf8f0] px-2 py-1 text-xs font-medium text-[#275ccf] hover:bg-[#e2eeff]"
																									>
																										{attachment.label}
																									</button>
																								) : (
																									toSafeCellText(val)
																								)}
																							</td>
																						)
																					})}
																					<td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
																						<Dropdown noCaret placement="leftStart" title={<MoreVertical className="h-4 w-4 text-[#5f7267]" />}>
																							<Dropdown.Item onClick={() => { setEditingContact(c); setOpenContactModal(true) }}>Edit</Dropdown.Item>
																							<Dropdown.Item onClick={() => handleSendEmailClick(c)}>Send Email</Dropdown.Item>
																							<Dropdown.Item onClick={() => handleSendSmsClick(c)}>Send SMS</Dropdown.Item>
																							<Dropdown.Item onClick={() => handleAssignContactClick(c)}>Assign Contact</Dropdown.Item>
																							<Dropdown.Item onClick={() => handleDeleteContact(c)} className="text-red-600">Delete</Dropdown.Item>
																						</Dropdown>
																					</td>
																				</tr>
																			));
																		})()}
																		</tbody>
																	</table>
																</div>
															</div>

															{/* Pagination Controls */}
															{totalContactPages > 1 && (
																<div className="mt-4 flex shrink-0 flex-col items-center justify-between gap-4 sm:flex-row">
																	<p className="text-sm text-[#5f7267]">
																		Showing <span className="font-semibold text-[#00401C]">{(contactsPage - 1) * contactsPerPage + 1}</span> to{" "}
																				<span className="font-semibold text-[#00401C]">{Math.min(contactsPage * contactsPerPage, contactsTotal)}</span> of{" "}
																				<span className="font-semibold text-[#00401C]">{contactsTotal}</span> contacts
																	</p>
																	<div className="flex items-center gap-2">
																		<button
																			onClick={() => setContactsPage(prev => Math.max(prev - 1, 1))}
																			disabled={contactsPage === 1}
																			className="rounded-lg border border-[#d8e3db] bg-white px-3 py-1.5 text-sm font-medium text-[#00401C] transition hover:bg-[#f8fbf9] disabled:opacity-50"
																		>
																			Previous
																		</button>
																		<div className="flex gap-1">
																			{[...Array(totalContactPages)].map((_, i) => {
																				const pageNum = i + 1;
																				// Only show first, last, and pages around current
																				if (
																					pageNum === 1 ||
																					pageNum === totalContactPages ||
																					(pageNum >= contactsPage - 1 && pageNum <= contactsPage + 1)
																				) {
																					return (
																						<button
																							key={pageNum}
																							onClick={() => setContactsPage(pageNum)}
																							className={`h-8 w-8 rounded-lg text-sm font-medium transition ${contactsPage === pageNum
																								? "bg-[#00401C] text-white"
																								: "border border-[#d8e3db] bg-white text-[#5f7267] hover:bg-[#f8fbf9]"
																								}`}
																						>
																							{pageNum}
																						</button>
																					);
																				} else if (
																					(pageNum === 2 && contactsPage > 3) ||
																					(pageNum === totalContactPages - 1 && contactsPage < totalContactPages - 2)
																				) {
																					return <span key={pageNum} className="px-1">...</span>;
																				}
																				return null;
																			})}
																		</div>
																		<button
																			onClick={() => setContactsPage(prev => Math.min(prev + 1, totalContactPages))}
																			disabled={contactsPage === totalContactPages}
																			className="rounded-lg border border-[#d8e3db] bg-white px-3 py-1.5 text-sm font-medium text-[#00401C] transition hover:bg-[#f8fbf9] disabled:opacity-50"
																		>
																			Next
																		</button>
																	</div>
																</div>
															)}
															<ContactModal open={openContactModal} onClose={() => { setOpenContactModal(false); setEditingContact(null) }} onSave={handleSaveContact} initial={editingContact} orgId={contactsOrgId || ""} />
															<ImportContactsModal open={openImportModal} onClose={() => setOpenImportModal(false)} onImport={handleImportContacts} />
														</div>
													)
												case "settings":
													return (
														<div>
															<SocialBillingSettingsCard orgId={currentOrg ? getOrgEntityId(currentOrg) : contactsOrgId || null} />
															<OrganizationSettingsPanel
															adminUserAccess={adminUserAccess}
															orgId={currentOrg ? getOrgEntityId(currentOrg) : ""}
															userId={author?.id}
														/>
														</div>
													)
												case "client-details":
													return isPersonalDashboard ? (
														<div className="space-y-6">
															<div className="rounded-xl border border-[#d8e3db] bg-white p-4">
																<h3 className="text-lg font-semibold text-[#00401C] mb-3">Subscriptions</h3>
																{personalClientDetails.subscriptions.length === 0 ? (
																	<p className="text-sm text-[#5f7267]">No personal subscriptions yet.</p>
																) : (
																	<div className="space-y-2">
																		{personalClientDetails.subscriptions.map((sub: any) => (
																			<div key={sub.id} className="flex items-center justify-between rounded-lg border border-[#e5ece8] p-3">
																				<div className="text-sm text-[#00401C]">{sub.duration || "Subscription"}</div>
																				<div className="text-sm font-medium text-[#00401C]">NGN {Number(sub.amount || 0).toLocaleString()}</div>
																			</div>
																		))}
																	</div>
																)}
															</div>
															<div className="rounded-xl border border-[#d8e3db] bg-white p-4">
																<h3 className="text-lg font-semibold text-[#00401C] mb-3">Receipts</h3>
																{personalClientDetails.receipts.length === 0 ? (
																	<p className="text-sm text-[#5f7267]">No receipts available.</p>
																) : (
																	<div className="space-y-2">
																		{personalClientDetails.receipts.map((receipt: any) => (
																			<div key={receipt.id} className="flex items-center justify-between rounded-lg border border-[#e5ece8] p-3">
																				<div>
																					<div className="text-sm text-[#00401C]">{receipt.item || "Transaction"}</div>
																					<div className="text-xs text-[#5f7267]">{receipt.receipt}</div>
																				</div>
																				<div className="text-sm font-medium text-[#00401C]">{receipt.currency || "NGN"} {Number(receipt.amount || 0).toLocaleString()}</div>
																			</div>
																		))}
																	</div>
																)}
															</div>
														</div>
													) : (
														<div className="w-full h-full overflow-y-auto">
															<WalletComponent userId={String(contactsOrgId || "")} isOrg={true} />
														</div>
													)
											}
										})()}
									</div>
								</div>
							</div>
						</div>
					)}
				</Wrapper>
				<NewTask open={open} handelClick={() => setOpen(false)} task={null} operators={admins} />
				<ViewTaskModal
					open={show}
					onClose={() => {
						setShow(false)
						setSingle(null)
					}}
					task={single}
				/>
				<Reviews
					open={review}
					userId={single?.assigne?.[0]?._id}
					handelClick={() => {
						setReview(false)
						setSingle(null)
					}}
				/>
				<CreatePost open={openPost} handelClick={handlePostClick} post={null} handelPetition={handlePetitionClick} orgs={orgs} activeProfile={currentOrg} />
				<StartPetition open={openPetition} handelClick={handlePetitionClick} data={null} orgs={orgs} activeProfile={currentOrg} />
				<EmailComposer
					open={emailComposerOpen}
					onOpenChange={setEmailComposerOpen}
					mode="new"
					initialRecipients={emailComposerRecipients}
					onSend={async (data) => {
						if (!activeComposerGrantId) {
							toast.error("Connect an email inbox before sending mail.")
							return
						}
						try {
							const serializedAttachments = await serializeEmailAttachments(data.attachments)
							await sendEmail.mutateAsync({
								to: data.to,
								cc: data.cc,
								bcc: data.bcc,
								subject: data.subject,
								body: data.body,
								replyToMessageId: data.replyToMessageId,
								...(serializedAttachments.length ? { attachments: serializedAttachments } : {}),
							})
							toast.success('Email sent successfully!')
							setEmailComposerOpen(false)
							setSelectedContacts([])
						} catch (error: any) {
							toast.error(error?.message || 'Failed to send email')
						}
					}}
					isSending={sendEmail.isPending}
				/>
				{selectedPhoneNumber && (
					<BulkSmsModal
						open={smsModalOpen}
						onOpenChange={setSmsModalOpen}
						orgId={String(query.page || '')}
						selectedNumber={selectedPhoneNumber}
						recipients={smsRecipients}
					/>
				)}
				<ConfirmDialog
					isOpen={deleteConfirm.show}
					onOpenChange={(open) => {
						if (!open) setDeleteConfirm({ show: false, type: 'single' })
					}}
					onConfirm={deleteConfirm.type === 'bulk' ? confirmDeleteSelected : confirmDeleteContact}
					title={deleteConfirm.type === 'bulk' ? 'Delete selected contacts?' : 'Delete this contact?'}
					description={
						deleteConfirm.type === 'bulk'
							? 'This action cannot be undone and will permanently remove all selected contacts.'
							: 'This action cannot be undone and will permanently remove this contact.'
					}
					cancelText="Cancel"
					confirmText={deleteConfirm.type === 'bulk' ? 'Delete selected' : 'Delete contact'}
					variant="destructive"
				/>
			</>
		</FrontLayout>
	)
}

const SingleTask = ({
	task,
	operators,
	canUpdateStatus,
	allStatusOptions,
	onUpdateStatus,
}: {
	task: any
	operators: any
	canUpdateStatus: boolean
	allStatusOptions: Array<{ label: string; value: string }>
	onUpdateStatus: (id: string, status: string) => void
}) => {
	const [openEdit, setOpenEdit] = useState(false)
	const [openView, setOpenView] = useState(false)

	const deleteTask = async () => {
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(REMOVE_TASK),
				variables: { id: task._id },
			})
			toast.success("Task deleted successfully")
		} catch (error) {
			toast.error(error?.response.data.message)
		}
	}

	return (
		<div className="flex justify-end">
			<Dropdown placement="leftStart" title={<img className="h-3 w-3" src="/images/edit.svg" alt="" />} noCaret>
				{canUpdateStatus && allStatusOptions.map((option) => (
					<Dropdown.Item
						key={option.value}
						onClick={() => onUpdateStatus(task._id, option.value)}
					>
						Set status: {option.label}
					</Dropdown.Item>
				))}
				<Dropdown.Item onSelect={() => setOpenView(true)}>View Task</Dropdown.Item>
				{!task?.lock && (
					<>
						<Dropdown.Item onSelect={() => setOpenEdit(true)}>Edit Task</Dropdown.Item>
						<Dropdown.Item onSelect={deleteTask}>Delete Task</Dropdown.Item>
					</>
				)}
			</Dropdown>
			<ViewTaskModal open={openView} onClose={() => setOpenView(false)} task={task} />
			<NewTask open={openEdit} handelClick={() => setOpenEdit(false)} task={task} operators={operators} />
		</div>
	)
}

/**
 * People Power organisation dashboard: the experthubllc.com organisation workspace (left menu with
 * Messages, Contacts, Team, Appointments, Tasks, Pipeline, Automation, Content Calendar, Form Builder,
 * Wallet and Organization Settings) for the organisation `orgId`, with People Power's own
 * organisation overview as the Summary item.
 * The workspace reads the organisation from `?page=<orgId>` (as on experthubllc.com), so the
 * page id is added to the address when the member opened the dashboard through the account switcher.
 */
const OrgWorkspace = ({ orgId, org, overview }: { orgId: string; org?: any; overview?: React.ReactNode }): JSX.Element => {
	const router = useRouter()
	const user = useRecoilValue(UserAtom)
	const { activeProfile, setActiveProfileEntity } = useActiveProfile()
	const pageId = typeof router.query.page === "string" ? router.query.page : ""

	useEffect(() => {
		if (!router.isReady || !orgId || pageId) return
		router.replace({ pathname: router.pathname, query: { ...router.query, page: orgId } }, undefined, { shallow: true })
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [router.isReady, orgId, pageId])

	// The workspace acts as the organisation (calls, messaging, permissions), as on experthubllc.com.
	// Only for an organisation the member runs: a link with someone else's id (?page=) used to make
	// that organisation the acting profile, and every later action was then refused.
	useEffect(() => {
		if (!orgId || !user?.id) return
		if (activeProfile?.type === "org" && activeProfile?.id === orgId && (activeProfile as any)?.name) return
		let alive = true
		apollo
			.query({ query: GET_ORGANIZATION, variables: { ID: orgId } })
			.then(({ data }) => {
				const found = data?.getOrganzation
				if (alive && found && operatesOrg(user, found)) setActiveProfileEntity({ ...found, ...(org || {}), _id: orgId }, "org")
			})
			.catch(() => undefined)
		return () => {
			alive = false
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [orgId, user?.id, org?.name, org?.image])

	// App socket used by the workspace inbox / calls (experthubllc.com connects it in _app).
	useEffect(() => {
		if (user?.id) syncAppSocket(String(user.id))
	}, [user?.id])

	const ready = router.isReady && pageId === orgId
	return (
		<QueryProvider>
			<TooltipProvider delayDuration={150}>
				<Toaster />
				<PermissionDeniedDialog />
				<div className="pp-workspace">
					{ready ? (
						<RealtimeAppShell>
							<MyCamp overview={overview} />
						</RealtimeAppShell>
					) : (
						<FrontLayout showFooter={false}>
							<div className="min-h-screen bg-[#f6f8f7] p-6">
								<div className="h-40 animate-pulse rounded-2xl bg-[#0B6E4F]/20" aria-label="Loading dashboard" />
							</div>
						</FrontLayout>
					)}
				</div>
			</TooltipProvider>
		</QueryProvider>
	)
}

export default OrgWorkspace
