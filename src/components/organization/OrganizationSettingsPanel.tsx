import { useCompatQuery } from "@/apollo/use-compat-query"
import React, { useEffect, useMemo, useState } from "react"
import axios from "axios"
import { useQuery } from "@apollo/client"
import Select from "react-select"
import { print } from "graphql"
import { Loader } from "rsuite"
import { toast } from "react-toastify"
import { Sparkles } from "lucide-react"
import { useRouter } from "next/router"
import { apollo } from "apollo"
import { GET_ORGANIZATION, UPDATE_ORG } from "@/workspace/apollo/queries/orgQuery"
import { GET_ORGANIZATION_BANK_DETAILS, UPDATE_ORGANIZATION_BANK_DETAILS } from "@/workspace/apollo/queries/wallet"
import { SERVER_URL } from "utils/constants"
import SocialConnections from "@/components/user-profile/SocialConnections"
import { checkAccess } from "@/utils/checkAccess"
import { CrmPipelineSettings } from "@/components/crm/CrmPipelineSettings"
import { CrmContactMetaSettings } from "@/components/crm/CrmContactMetaSettings"
import BankDetailsForm, { BankDetailsValue } from "@/components/shared/BankDetailsForm"
import { useWalletAvailability, summarizeSupportedCountries } from "@/hooks/use-wallet-availability"
import { QuickRepliesSettings } from "@/components/organization/QuickRepliesSettings"
import { ChatWidgetSettings } from "@/components/organization/ChatWidgetSettings"
import { ModernAIToggle } from "@/components/ai/ModernAIToggle"
import { AutomationSettings } from "@/components/automation/AutomationSettings"
import OrganizationIntegrations from "@/components/organization/OrganizationIntegrations"

interface IAiConfig {
	enabled: boolean
	tone: string
	objective: string
	styleRules: string[]
	guardrails: string[]
	handoffTriggers: string[]
	channelInstructions: Record<string, string>
	customInstructions: string
	channels: {
		whatsapp: boolean
		native: boolean
		sms: boolean
		email: boolean
	}
}

interface IChannelInstructionEntry {
	key: string
	value: string
}

interface OrganizationSettingsPanelProps {
	orgId: string
	userId?: string
	adminUserAccess: any
}

const categoryOptions = [
	{ value: "NGO", label: "Non-Governmental Organization (NGO)" },
	{ value: "coaching and mentoring", label: "Coaching and mentoring" },
	{ value: "health", label: "Health" },
	{ value: "leadership development", label: "Leadership development" },
	{ value: "law", label: "Law" },
	{ value: "information technology", label: "Information technology" },
	{ value: "others", label: "Others" },
]

const subCategoryOptions = [
	{ value: "human right awareness", label: "Human right awareness" },
	{ value: "social policy", label: "Social Policy" },
	{ value: "criminal justice", label: "Criminal Justice" },
	{ value: "human right action", label: "Human Right Action" },
	{ value: "environment", label: "Environment" },
	{ value: "health", label: "Health" },
	{ value: "disability", label: "Disability" },
	{ value: "equality", label: "Equality" },
	{ value: "others", label: "Others" },
]

const OrganizationSettingsPanel = ({ orgId, userId, adminUserAccess }: OrganizationSettingsPanelProps): JSX.Element => {
	const router = useRouter()

	const locationCacheKey = `org-settings-location:${orgId}`
	const [section, setSection] = useState<"profile" | "assistant" | "social" | "pipeline" | "contactMeta" | "quickReplies" | "chatWidget" | "automation" | null>("profile")
	// Wallet region gate for this org — used to gate the bank-details subsection
	// (bank details are only meaningful where the wallet is available).
	const {
		isAvailable: walletAvailable,
		isEnforced: walletEnforced,
		message: walletMessage,
		supportedCountries: walletSupportedCountries,
		resolved: walletResolved,
	} = useWalletAvailability({ ownerId: orgId })
	const walletBlocked = walletResolved && !walletAvailable && walletEnforced
	type SettingsSection = "profile" | "assistant" | "social" | "pipeline" | "contactMeta" | "quickReplies" | "chatWidget" | "automation"
	type SettingsTab = {
		key: SettingsSection
		label: string
		allowed: boolean
		required: string
	}

	const [showAdvancedAi, setShowAdvancedAi] = useState(false)
	const settingsTabs: SettingsTab[] = [
		{
			key: "profile",
			label: "Organization Profile",
			allowed: checkAccess(adminUserAccess, "View Organization Profile"),
			required: "View Organization Profile",
		},
		{ key: "assistant", label: "AI Assistant", allowed: checkAccess(adminUserAccess, "View AI Assistant"), required: "View AI Assistant" },
		{ key: "social", label: "Social Connect", allowed: checkAccess(adminUserAccess, "Social Connect"), required: "Social Connect" },
		{ key: "pipeline", label: "Pipeline", allowed: checkAccess(adminUserAccess, ["Pipeline", "View Pipeline"]), required: "Pipeline" },
		{ key: "contactMeta", label: "Contact Types & Tags", allowed: checkAccess(adminUserAccess, "View Contacts"), required: "View Contacts" },
		{ key: "quickReplies", label: "Quick Replies", allowed: checkAccess(adminUserAccess, "Organization Settings"), required: "Organization Settings" },
		{ key: "chatWidget", label: "Chat Widget", allowed: checkAccess(adminUserAccess, "Organization Settings"), required: "Organization Settings" },
		{ key: "automation", label: "Automation", allowed: checkAccess(adminUserAccess, "crm.automation.manage"), required: "crm.automation.manage" },
	]
	const visibleTabs = settingsTabs.filter((tab) => tab.allowed)

	useEffect(() => {
		if (visibleTabs.length === 0) {
			setSection(null)
			return
		}
		if (!section || !visibleTabs.some((tab) => tab.key === section)) {
			setSection(visibleTabs[0].key)
		}
	}, [section, visibleTabs])

	useEffect(() => {
		const subTab = router.query.sub_tab
		if (typeof subTab !== "string") return
		const match = visibleTabs.find((tab) => tab.key === subTab)
		if (match) setSection(match.key)
	}, [router.query.sub_tab, visibleTabs])

	const [orgName, setOrgName] = useState("")
	const [orgDescription, setOrgDescription] = useState("")
	const [orgEmail, setOrgEmail] = useState("")
	const [orgPhone, setOrgPhone] = useState("")
	const [orgWeb, setOrgWeb] = useState("")
	const [orgTwitter, setOrgTwitter] = useState("")
	const [orgInsta, setOrgInsta] = useState("")
	const [orgLinkedln, setOrgLinkedln] = useState("")
	const [orgState, setOrgState] = useState("")
	const [orgCountry, setOrgCountry] = useState("")
    const [countryLocked, setCountryLocked] = useState(false)
	const [orgFacebook, setOrgFacebook] = useState("")
	const [orgCity, setOrgCity] = useState("")
	const [categoryValue, setCategoryValue] = useState("")
	const [subCategoryValue, setSubCategoryValue] = useState("")
	const [savingProfile, setSavingProfile] = useState(false)
	const [savingBankDetails, setSavingBankDetails] = useState(false)
	const [orgBankDetails, setOrgBankDetails] = useState<BankDetailsValue>({
		bankName: "",
		accountName: "",
		accountNumber: "",
		bankCode: "",
		isVerified: false,
	})

	const [aiLoading, setAiLoading] = useState(false)
	const [aiSaving, setAiSaving] = useState(false)
	const [previewLoading, setPreviewLoading] = useState(false)
	const [showPreviewModal, setShowPreviewModal] = useState(false)
	const [previewPrompt, setPreviewPrompt] = useState("")
	const [aiConfig, setAiConfig] = useState<IAiConfig>({
		enabled: false,
		tone: "",
		objective: "",
		styleRules: [],
		guardrails: [],
		handoffTriggers: [],
		channelInstructions: {},
		customInstructions: "",
		channels: {
			whatsapp: false,
			native: false,
			sms: false,
			email: false,
		},
	})
	const [channelEntries, setChannelEntries] = useState<IChannelInstructionEntry[]>([])
	const [countryOptions, setCountryOptions] = useState<{ label: string; value: string }[]>([])
	const [stateOptions, setStateOptions] = useState<{ label: string; value: string }[]>([])
	const [cityOptions, setCityOptions] = useState<{ label: string; value: string }[]>([])
	const [locationLoading, setLocationLoading] = useState<{ countries: boolean; states: boolean; cities: boolean }>({
		countries: false,
		states: false,
		cities: false,
	})
	const [generatingField, setGeneratingField] = useState<string | null>(null)

	const selectedCountryOption = useMemo(() => countryOptions.find((option) => option.value === orgCountry) || null, [countryOptions, orgCountry])
	const selectedStateOption = useMemo(() => stateOptions.find((option) => option.value === orgState) || null, [stateOptions, orgState])
	const selectedCityOption = useMemo(() => cityOptions.find((option) => option.value === orgCity) || null, [cityOptions, orgCity])

	const { loading: orgLoading } = useCompatQuery(GET_ORGANIZATION, {
		variables: { ID: orgId },
		skip: !orgId,
		client: apollo,
		onCompleted: (data) => {
			const org = data?.getOrganzation
			if (!org) return
			let cachedLocation: { country?: string; state?: string; city?: string } = {}
			if (typeof window !== "undefined") {
				try {
					const raw = window.localStorage.getItem(locationCacheKey)
					cachedLocation = raw ? JSON.parse(raw) : {}
				} catch {
					cachedLocation = {}
				}
			}
			const nextCountry = org.country || cachedLocation.country || ""
			const nextState = org.state || cachedLocation.state || ""
			const nextCity = org.city || cachedLocation.city || ""
			setOrgName(org.name || "")
			setOrgDescription(org.description || "")
			setOrgCity(nextCity)
			setOrgState(nextState)
			setOrgCountry(nextCountry)
            setCountryLocked(!!org.country && org.country !== "----")
			// Seed options from persisted values so selects remain populated on refresh,
			// even before dependent lookups complete or if lookup data is incomplete.
			if (nextCountry) setCountryOptions((prev) => (prev.some((x) => x.value === nextCountry) ? prev : [...prev, { label: nextCountry, value: nextCountry }]))
			if (nextState) setStateOptions((prev) => (prev.some((x) => x.value === nextState) ? prev : [...prev, { label: nextState, value: nextState }]))
			if (nextCity) setCityOptions((prev) => (prev.some((x) => x.value === nextCity) ? prev : [...prev, { label: nextCity, value: nextCity }]))
			setOrgEmail(org.email || "")
			setOrgPhone(org.phone || "")
			setOrgFacebook(org.facebook || "")
			setOrgTwitter(org.twitter || "")
			setOrgInsta(org.instagram || "")
			setOrgLinkedln(org.linkedln || "")
			setOrgWeb(org.website || "")
		},
		onError: () => toast.warn("Unable to load organization settings"),
	})

	const fetchOrganizationBankDetails = async () => {
		if (!orgId) return
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(GET_ORGANIZATION_BANK_DETAILS),
				variables: { orgId },
			})
			const details = data?.data?.getOrganizationBankDetails
			setOrgBankDetails({
				bankName: details?.bankName || "",
				accountName: details?.accountName || "",
				accountNumber: details?.accountNumber || "",
				bankCode: details?.bankCode || "",
				isVerified: Boolean(details?.bankDetailsVerified),
			})
		} catch {
			toast.warn("Unable to load organization bank details")
		}
	}

	const setListValue = (key: "styleRules" | "guardrails" | "handoffTriggers", index: number, value: string) => {
		setAiConfig((prev) => {
			const nextList = [...prev[key]]
			nextList[index] = value
			return { ...prev, [key]: nextList }
		})
	}

	const addListItem = (key: "styleRules" | "guardrails" | "handoffTriggers") => {
		setAiConfig((prev) => ({ ...prev, [key]: [...prev[key], ""] }))
	}

	const removeListItem = (key: "styleRules" | "guardrails" | "handoffTriggers", index: number) => {
		setAiConfig((prev) => ({
			...prev,
			[key]: prev[key].filter((_, i) => i !== index),
		}))
	}

	const addChannelInstruction = () => {
		setChannelEntries((prev) => [...prev, { key: "", value: "" }])
	}

	const updateChannelInstruction = (index: number, field: "key" | "value", value: string) => {
		setChannelEntries((prev) => prev.map((entry, i) => (i === index ? { ...entry, [field]: value } : entry)))
	}

	const removeChannelInstruction = (index: number) => {
		setChannelEntries((prev) => prev.filter((_, i) => i !== index))
	}

	const fetchAiConfig = async () => {
		if (!orgId) return
		try {
			setAiLoading(true)
			const response = await axios.get(`${SERVER_URL}/api/v5/organization/ai-config`, { params: { orgId } })
			const payload = response?.data?.aiConfig || response?.data?.data?.aiConfig || response?.data || {}
			const nextConfig: IAiConfig = {
				enabled: Boolean(payload.enabled),
				tone: payload.tone || "",
				objective: payload.objective || "",
				styleRules: Array.isArray(payload.styleRules) ? payload.styleRules : [],
				guardrails: Array.isArray(payload.guardrails) ? payload.guardrails : [],
				handoffTriggers: Array.isArray(payload.handoffTriggers) ? payload.handoffTriggers : [],
				channelInstructions: payload.channelInstructions && typeof payload.channelInstructions === "object" ? payload.channelInstructions : {},
				customInstructions: payload.customInstructions || "",
				channels:
					payload.channels && typeof payload.channels === "object"
						? {
								whatsapp: Boolean(payload.channels.whatsapp),
								native: Boolean(payload.channels.native),
								sms: Boolean(payload.channels.sms),
								email: Boolean(payload.channels.email),
							}
						: { whatsapp: false, native: false, sms: false, email: false },
			}
			setAiConfig(nextConfig)
			setChannelEntries(
				Object.entries(nextConfig.channelInstructions).map(([key, value]) => ({
					key,
					value: String(value ?? ""),
				})),
			)
		} catch {
			toast.warn("Unable to fetch AI assistant settings")
		} finally {
			setAiLoading(false)
		}
	}

	const fetchPreview = async (openModal = true) => {
		if (!orgId) {
			toast.warn("Organization ID is missing")
			return
		}
		try {
			setPreviewLoading(true)
			const response = await axios.get(`${SERVER_URL}/api/v5/organization/ai-config/preview`, { params: { orgId } })
			const systemPrompt = response?.data?.systemPrompt || response?.data?.data?.systemPrompt || ""
			setPreviewPrompt(systemPrompt)
			if (openModal) setShowPreviewModal(true)
		} catch {
			toast.warn("Unable to load preview prompt")
		} finally {
			setPreviewLoading(false)
		}
	}

	const handleGenerateField = async (field: string) => {
		if (!orgId) {
			toast.warn("Organization ID is missing")
			return
		}
		try {
			setGeneratingField(field)

			let currentInput = ""
			if (field === "tone") currentInput = aiConfig.tone
			else if (field === "objective") currentInput = aiConfig.objective
			else if (field === "customInstruction") currentInput = aiConfig.customInstructions

			const response = await axios.post(`${SERVER_URL}/api/v5/whatsapp/ai/generate-field`, { orgId, field, currentInput })
			const generated = response?.data?.data?.generated || ""
			if (!generated) {
				toast.warn("No response from AI generator")
				return
			}

			// Map the api field name back to the config key
			switch (field) {
				case "tone":
					setAiConfig((prev) => ({ ...prev, tone: generated }))
					break
				case "objective":
					setAiConfig((prev) => ({ ...prev, objective: generated }))
					break
				case "customInstruction":
					setAiConfig((prev) => ({ ...prev, customInstructions: generated }))
					break
				case "styleRule":
					setAiConfig((prev) => ({ ...prev, styleRules: [...prev.styleRules, generated] }))
					break
				case "guardrail":
					setAiConfig((prev) => ({ ...prev, guardrails: [...prev.guardrails, generated] }))
					break
				case "handoffTrigger":
					setAiConfig((prev) => ({ ...prev, handoffTriggers: [...prev.handoffTriggers, generated] }))
					break
				default:
					toast.warn(`Unknown field: ${field}`)
			}
		} catch (err: any) {
			const msg = err?.response?.data?.message || "Unable to generate field"
			toast.warn(msg)
		} finally {
			setGeneratingField(null)
		}
	}

	const handleSaveAiConfig = async () => {
		if (!orgId) {
			toast.warn("Organization ID is missing")
			return
		}
		try {
			setAiSaving(true)
			const channelInstructions = channelEntries.reduce<Record<string, string>>((acc, entry) => {
				const key = entry.key.trim()
				if (!key) return acc
				acc[key] = entry.value.trim()
				return acc
			}, {})

			const payload = {
				orgId,
				enabled: aiConfig.enabled,
				tone: aiConfig.tone.trim(),
				objective: aiConfig.objective.trim(),
				styleRules: aiConfig.styleRules.map((item) => item.trim()).filter(Boolean),
				guardrails: aiConfig.guardrails.map((item) => item.trim()).filter(Boolean),
				handoffTriggers: aiConfig.handoffTriggers.map((item) => item.trim()).filter(Boolean),
				channelInstructions,
				customInstructions: aiConfig.customInstructions.trim(),
				channels: aiConfig.channels,
			}

			const saveUrl = userId ? `${SERVER_URL}/api/v5/organization/ai-config?userId=${userId}` : `${SERVER_URL}/api/v5/organization/ai-config`
			await axios.put(saveUrl, payload)
			toast.success("AI assistant settings saved")
		} catch {
			toast.warn("Unable to save AI assistant settings")
		} finally {
			setAiSaving(false)
		}
	}

	const handleSaveProfile = async () => {
		if (!orgId) {
			toast.warn("Organization ID is missing")
			return
		}
		try {
			setSavingProfile(true)
			await axios.post(SERVER_URL + "/graphql", {
				query: print(UPDATE_ORG),
				variables: {
					UpdateInput: {
						orgId,
						name: orgName,
						description: orgDescription,
						email: orgEmail,
						phone: orgPhone,
						website: orgWeb,
						linkedIn: orgLinkedln,
						twitter: orgTwitter,
						facebook: orgFacebook,
						instagram: orgInsta,
						country: orgCountry,
						city: orgCity,
						state: orgState,
						category: categoryValue ? [categoryValue] : [],
					},
				},
			})
			if (typeof window !== "undefined") {
				window.localStorage.setItem(
					locationCacheKey,
					JSON.stringify({
						country: orgCountry || "",
						state: orgState || "",
						city: orgCity || "",
					}),
				)
			}
			toast.success("Organization updated successfully")
		} catch {
			toast.warn("Unable to update organization")
		} finally {
			setSavingProfile(false)
		}
	}

	const handleSaveBankDetails = async (bankForm: BankDetailsValue) => {
		if (!orgId) {
			toast.warn("Organization ID is missing")
			return
		}

		try {
			setSavingBankDetails(true)
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(UPDATE_ORGANIZATION_BANK_DETAILS),
				variables: {
					input: {
						orgId,
						country: orgCountry || "",
						bankName: bankForm.bankName,
						accountNumber: bankForm.accountNumber,
						accountName: bankForm.accountName,
						bankCode: bankForm.bankCode,
						bankDetailsVerified: true,
					},
				},
			})

			if (data?.errors?.length) {
				throw new Error(data.errors[0]?.message || "Unable to save organization bank details")
			}
			const saved = data?.data?.updateOrganizationBankDetails
			if (saved) {
				setOrgBankDetails({
					bankName: saved.bankName || "",
					accountName: saved.accountName || "",
					accountNumber: saved.accountNumber || "",
					bankCode: saved.bankCode || "",
					isVerified: Boolean(saved.bankDetailsVerified),
				})
				toast.success("Organization bank details saved")
			}
		} catch (error: any) {
			toast.warn(error?.message || "Unable to save organization bank details")
		} finally {
			setSavingBankDetails(false)
		}
	}

	const selectStyles = {
		control: (base: any, state: any) => ({
			...base,
			borderRadius: 14,
			minHeight: 44,
			borderColor: state.isFocused ? "#b7cebe" : "#d7e3db",
			boxShadow: state.isFocused ? "0 0 0 3px rgba(183, 206, 190, 0.25)" : "none",
			backgroundColor: "#ffffff",
			"&:hover": { borderColor: "#b7cebe" },
		}),
		placeholder: (base: any) => ({ ...base, color: "#7a8f83" }),
		option: (base: any, state: any) => ({
			...base,
			backgroundColor: state.isFocused ? "#f0f6f2" : "#fff",
			color: "#00401C",
		}),
		menu: (base: any) => ({ ...base, borderRadius: 12, overflow: "hidden" }),
	}

	/** Sparkle button rendered INSIDE an input/textarea as an absolute element. */
	const SparkleButton = ({ field }: { field: string }) => (
		<button
			type="button"
			onClick={() => handleGenerateField(field)}
			disabled={!!generatingField}
			className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-8 h-8 rounded-lg bg-[#f0f6f2] hover:bg-[#e1ece5] text-[#00401C] disabled:opacity-50 transition-colors"
			title="Auto-generate with AI"
		>
			{generatingField === field ? (
				<span className="inline-block w-4 h-4 border-2 border-[#00401C] border-t-transparent rounded-full animate-spin" />
			) : (
				<Sparkles className="w-4 h-4" />
			)}
		</button>
	)

	useEffect(() => {
		if (orgId) {
			fetchAiConfig()
			fetchOrganizationBankDetails()
		}
	}, [orgId])

	useEffect(() => {
		const fetchCountries = async () => {
			try {
				setLocationLoading((prev) => ({ ...prev, countries: true }))
				const { data } = await axios.get(`${window.location.origin}/api/getCountries`)
				const options = (data || []).map((country: string) => ({ label: country, value: country }))
				setCountryOptions(options)
			} catch {
				setCountryOptions([])
			} finally {
				setLocationLoading((prev) => ({ ...prev, countries: false }))
			}
		}
		fetchCountries()
	}, [])

	useEffect(() => {
		const fetchStates = async () => {
			if (!orgCountry) {
				setStateOptions([])
				setCityOptions([])
				return
			}
			try {
				setLocationLoading((prev) => ({ ...prev, states: true }))
				const { data } = await axios.post("https://countriesnow.space/api/v0.1/countries/states", { country: orgCountry })
				const states = Array.isArray(data?.data?.states) ? data.data.states : []
				const options = states.map((s: any) => ({ label: s?.name, value: s?.name })).filter((s: any) => Boolean(s.value))
				const merged = orgState && !options.some((x: any) => x.value === orgState) ? [...options, { label: orgState, value: orgState }] : options
				setStateOptions(merged)
			} catch {
				setStateOptions((prev) => (orgState && !prev.some((x) => x.value === orgState) ? [...prev, { label: orgState, value: orgState }] : prev))
			} finally {
				setLocationLoading((prev) => ({ ...prev, states: false }))
			}
		}
		fetchStates()
	}, [orgCountry, orgState])

	useEffect(() => {
		const fetchCities = async () => {
			if (!orgCountry || !orgState) {
				setCityOptions([])
				return
			}
			try {
				setLocationLoading((prev) => ({ ...prev, cities: true }))
				const { data } = await axios.post("https://countriesnow.space/api/v0.1/countries/state/cities", {
					country: orgCountry,
					state: orgState,
				})
				const cities = Array.isArray(data?.data) ? data.data : []
				const options = cities.map((city: string) => ({ label: city, value: city }))
				const merged = orgCity && !options.some((x) => x.value === orgCity) ? [...options, { label: orgCity, value: orgCity }] : options
				setCityOptions(merged)
			} catch {
				setCityOptions((prev) => (orgCity && !prev.some((x) => x.value === orgCity) ? [...prev, { label: orgCity, value: orgCity }] : prev))
			} finally {
				setLocationLoading((prev) => ({ ...prev, cities: false }))
			}
		}
		fetchCities()
	}, [orgCountry, orgState, orgCity])

	const renderListSection = (
		title: string,
		helperText: string,
		items: string[],
		keyName: "styleRules" | "guardrails" | "handoffTriggers",
		placeholder: string,
		addLabel: string,
		generateField: string,
	) => (
		<div className="rounded-xl border border-[#d8e3db] bg-white p-3">
			<div className="flex items-center justify-between mb-3">
				<div>
					<div className="text-sm font-semibold text-[#00401C]">{title}</div>
					{helperText && <div className="text-xs text-[#5f7267] mt-0.5">{helperText}</div>}
				</div>
				<button
					type="button"
					onClick={() => handleGenerateField(generateField)}
					disabled={!!generatingField}
					className="flex items-center gap-1.5 rounded-lg bg-[#f0f6f2] hover:bg-[#e1ece5] px-2.5 py-1.5 text-xs font-medium text-[#00401C] transition-colors disabled:opacity-50"
					title="Auto-generate with AI"
				>
					{generatingField === generateField ? (
						<span className="inline-block w-3 h-3 border-2 border-[#00401C] border-t-transparent rounded-full animate-spin" />
					) : (
						<>
							<Sparkles className="w-3.5 h-3.5" /> Generate
						</>
					)}
				</button>
			</div>
			<div className="space-y-2">
				{items.map((item, index) => (
					<div key={`${keyName}-${index}`} className="flex gap-2">
						<input
							className="w-full rounded-lg border border-[#cfddd3] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#c8ddcf] transition-shadow"
							value={item}
							onChange={(e) => setListValue(keyName, index, e.target.value)}
							placeholder={placeholder}
						/>
						<button
							type="button"
							className="px-3 rounded-lg border border-[#d9e4dd] text-xs text-[#5f7267] hover:bg-[#f0f6f2] transition-colors shrink-0"
							onClick={() => removeListItem(keyName, index)}
						>
							Remove
						</button>
					</div>
				))}
			</div>
			<button
				type="button"
				className="mt-3 rounded-lg border border-[#d9e4dd] px-3 py-2 text-xs text-[#5f7267] hover:bg-[#f0f6f2] transition-colors"
				onClick={() => addListItem(keyName)}
			>
				{addLabel}
			</button>
		</div>
	)

	if (!orgId) {
		return <div className="text-[#5f7267]">Select an organization to configure settings.</div>
	}

	return (
		<div className="space-y-4">
			<div className="rounded-2xl border border-[#d8e3db] bg-gradient-to-r from-[#f2f9f4] to-[#fbfdfb] p-4">
				<div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
					<div>
						<div className="text-lg font-semibold text-[#00401C]">Organization Settings</div>
						<div className="text-sm text-[#5f7267]">Short, focused setup for profile, AI assistant, social connections, and pipelines.</div>
					</div>
					<div className="flex flex-wrap bg-white p-1 rounded-xl border border-[#d8e3db] w-fit">
						{visibleTabs.map((tab) => (
							<button
								key={tab.key}
								type="button"
								onClick={() => setSection(tab.key)}
								className={`px-3 py-1.5 rounded-lg text-sm font-medium ${section === tab.key ? "bg-[#00401C] text-white" : "text-[#5f7267]"}`}
							>
								{tab.label}
							</button>
						))}
					</div>
				</div>
			</div>

			{section === "profile" ? (
				<div className="rounded-2xl border border-[#d8e3db] bg-white p-4 space-y-8">
					{orgLoading ? (
						<div className="text-[#5f7267]">Loading organization data...</div>
					) : (
						<>
							<div>
								<div className="rounded-2xl border border-[#e3ece5] bg-gradient-to-b from-[#fcfefd] to-white p-4">
									<div className="mb-4">
										<div className="text-base font-semibold text-[#00401C]">Organization Details</div>
										<div className="text-sm text-[#5f7267]">Keep your profile fresh so people can discover and trust your organization faster.</div>
									</div>
									<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
										<input
											className="rounded-xl border border-[#cfddd3] px-3 py-2.5"
											value={orgName}
											placeholder="Organization name"
											onChange={(e) => setOrgName(e.target.value)}
										/>
										<input
											className="rounded-xl border border-[#cfddd3] px-3 py-2.5"
											value={orgEmail}
											placeholder="Organization email"
											onChange={(e) => setOrgEmail(e.target.value)}
										/>
										<input
											className="rounded-xl border border-[#cfddd3] px-3 py-2.5"
											value={orgPhone}
											placeholder="Phone number"
											onChange={(e) => setOrgPhone(e.target.value)}
										/>
										<input
											className="rounded-xl border border-[#cfddd3] px-3 py-2.5"
											value={orgWeb}
											placeholder="Website"
											onChange={(e) => setOrgWeb(e.target.value)}
										/>
										<input
											className="rounded-xl border border-[#cfddd3] px-3 py-2.5"
											value={orgFacebook}
											placeholder="Facebook"
											onChange={(e) => setOrgFacebook(e.target.value)}
										/>
										<input
											className="rounded-xl border border-[#cfddd3] px-3 py-2.5"
											value={orgTwitter}
											placeholder="Twitter"
											onChange={(e) => setOrgTwitter(e.target.value)}
										/>
										<input
											className="rounded-xl border border-[#cfddd3] px-3 py-2.5"
											value={orgInsta}
											placeholder="Instagram"
											onChange={(e) => setOrgInsta(e.target.value)}
										/>
										<input
											className="rounded-xl border border-[#cfddd3] px-3 py-2.5"
											value={orgLinkedln}
											placeholder="LinkedIn"
											onChange={(e) => setOrgLinkedln(e.target.value)}
										/>
									</div>
									<div className="mt-4">
										<textarea
											className="w-full rounded-xl border border-[#cfddd3] px-3 py-2.5 resize-none min-h-[100px]"
											value={orgDescription}
											placeholder="Company Description"
											onChange={(e) => setOrgDescription(e.target.value)}
										/>
									</div>
								</div>

								<div className="rounded-2xl border border-[#e3ece5] bg-white p-4">
									<div className="mb-4">
										<div className="text-base font-semibold text-[#00401C]">Location</div>
										<div className="text-sm text-[#5f7267]">Country is locked for billing and payouts. Contact support for a reviewed migration; state and city remain editable.</div>
									</div>
									<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
										<div>
											<div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#678173]">Country</div>
											<Select
												classNamePrefix="select"
												options={countryOptions}
                                                isDisabled={countryLocked}
												value={selectedCountryOption}
												onChange={(option: any) => {
													setOrgCountry(option?.value || "")
													setOrgState("")
													setOrgCity("")
													setStateOptions([])
													setCityOptions([])
												}}
												placeholder="Search country"
												isSearchable
												isClearable
												isLoading={locationLoading.countries}
												styles={selectStyles}
											/>
										</div>
										<div>
											<div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#678173]">State</div>
											<Select
												classNamePrefix="select"
												options={stateOptions}
												value={selectedStateOption}
												onChange={(option: any) => {
													setOrgState(option?.value || "")
													setOrgCity("")
													setCityOptions([])
												}}
												placeholder={orgCountry ? "Search state" : "Select country first"}
												isSearchable
												isClearable
												isDisabled={!orgCountry}
												isLoading={locationLoading.states}
												styles={selectStyles}
											/>
										</div>
										<div>
											<div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#678173]">City</div>
											<Select
												classNamePrefix="select"
												options={cityOptions}
												value={selectedCityOption}
												onChange={(option: any) => setOrgCity(option?.value || "")}
												placeholder={orgState ? "Search city" : "Select state first"}
												isSearchable
												isClearable
												isDisabled={!orgState}
												isLoading={locationLoading.cities}
												styles={selectStyles}
											/>
										</div>
									</div>
								</div>

								<div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
									<Select
										classNamePrefix="select"
										placeholder="Select category"
										onChange={(val: any) => setCategoryValue(val?.value || "")}
										isClearable
										isSearchable
										options={categoryOptions}
									/>
									{categoryValue === "NGO" ? (
										<Select
											classNamePrefix="select"
											onChange={(val: any) => setSubCategoryValue(val?.value || "")}
											placeholder="Select NGO sub-category"
											isClearable
											isSearchable
											options={subCategoryOptions}
										/>
									) : null}
								</div>

								<div className="mt-4 flex justify-end">
									<button onClick={handleSaveProfile} className="px-4 py-2 rounded-xl bg-warning text-white font-medium min-w-[160px]" disabled={savingProfile}>
										{savingProfile ? <Loader content="Saving..." /> : "Save Organization"}
									</button>
								</div>
							</div>

							<div className="border-t border-[#e3ece5] pt-6">
								{walletBlocked ? (
									<div className="rounded-xl border border-[#18C73E]/40 bg-[#18C73E]/5 p-5">
										<h2 className="text-lg font-bold text-[#1e3a2b] mb-1">Organization Bank Details</h2>
										<p className="text-sm text-[#5f7267] mb-3">
											{walletMessage ||
												"The wallet (and bank withdrawals) is only available in supported African countries."}
										</p>
										{walletSupportedCountries.length > 0 && (
											<p className="text-xs text-[#5f7267]">
												<span className="font-semibold text-[#1e3a2b]">Supported countries: </span>
												{summarizeSupportedCountries(walletSupportedCountries)}
											</p>
										)}
									</div>
								) : (
									<BankDetailsForm
										title="Organization Bank Details"
										description="Set the bank account that receives wallet withdrawals for this organization."
										country={orgCountry || ""}
										orgId={orgId}
										isOrganization
										initialValue={orgBankDetails}
										onSave={handleSaveBankDetails}
										saveLabel="Save Bank Details"
										saving={savingBankDetails}
									/>
								)}
							</div>
						</>
					)}
				</div>
			) : section === "assistant" ? (
				<div className="space-y-3">
					{/* Hero Banner */}
					<div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#00401C] via-[#1e4a35] to-[#0f2a1e] p-5">
						<div
							className="absolute inset-0 opacity-10"
							style={{
								backgroundImage:
									"radial-gradient(circle at 80% 20%, #f9c74f 0%, transparent 50%), radial-gradient(circle at 20% 80%, #43d9ad 0%, transparent 40%)",
							}}
						/>
						<div className="relative flex flex-col md:flex-row justify-between gap-4">
							<div>
								<div className="flex items-center gap-2 mb-1">
									<span className="text-xl">🤖</span>
									<span className="text-lg font-bold text-white tracking-tight">Your AI Assistant</span>
								</div>
								<p className="text-sm text-[#a8c8b5] max-w-md">
									Set up how your AI helper talks to your customers. Hit ✨ in any field and let AI fill it in for you.
								</p>
							</div>
							<div className="flex justify-start md:justify-end items-end gap-2 shrink-0 mt-2 md:mt-0">
								<button
									type="button"
									onClick={() => fetchPreview(true)}
									disabled={previewLoading || aiLoading}
									className="px-4 py-2 rounded-xl border border-white/20 text-sm font-medium text-white/90 hover:bg-white/10 transition-colors disabled:opacity-50 flex items-center gap-1.5"
								>
									{previewLoading ? "Loading..." : <>👁 Preview</>}
								</button>
								<button
									type="button"
									onClick={handleSaveAiConfig}
									disabled={aiSaving || aiLoading}
									className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 text-sm font-semibold text-white shadow-sm hover:from-amber-500 hover:to-orange-500 transition-colors disabled:opacity-50"
								>
									{aiSaving ? "Saving..." : "Save Changes"}
								</button>
							</div>
						</div>
					</div>

					{aiLoading ? (
						<div className="rounded-2xl border border-[#d8e3db] bg-white p-8 flex flex-col items-center gap-3">
							<div className="w-8 h-8 border-3 border-[#00401C] border-t-transparent rounded-full animate-spin" />
							<p className="text-sm text-[#5f7267]">Loading your AI settings…</p>
						</div>
					) : (
						<>
							{/* On/Off Card */}
							<div className="rounded-xl border border-[#d8e3db] bg-white p-4 flex items-center justify-between gap-4">
								<div>
									<div className="font-semibold text-[#00401C] text-sm">AI Responses</div>
									<div className="text-xs text-[#5f7267] mt-0.5">
										{aiConfig.enabled ? "🟢 Your AI assistant is active and replying to customers." : "⚪ AI is off. Only your team replies to customers."}
									</div>
								</div>
								<ModernAIToggle enabled={aiConfig.enabled} onToggle={(val) => setAiConfig((prev) => ({ ...prev, enabled: val }))} />
							</div>

							{/* Personality & Goal */}
							<div className="rounded-xl border border-[#d8e3db] bg-white p-4 space-y-4">
								<div className="text-xs font-semibold text-[#00401C] uppercase tracking-wide">🎨 Personality</div>
								<div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
									{/* Tone */}
									<div className="space-y-1.5">
										<label className="block text-sm font-medium text-[#00401C]">How should it sound?</label>
										<p className="text-xs text-[#7a9083]">Pick a vibe — friendly, professional, playful, etc.</p>
										<div className="relative">
											<input
												className="w-full rounded-lg border border-[#cfddd3] px-3 py-2 pr-11 text-sm focus:outline-none focus:ring-2 focus:ring-[#c8ddcf] transition-shadow"
												value={aiConfig.tone}
												placeholder="e.g. warm and professional"
												onChange={(e) => setAiConfig((prev) => ({ ...prev, tone: e.target.value }))}
											/>
											<div className="absolute right-1.5 top-1.5">
												<button
													type="button"
													onClick={() => handleGenerateField("tone")}
													className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#f0f6f2] hover:bg-[#e1ece5] text-[#00401C]"
												>
													<Sparkles className="w-4 h-4" />
												</button>
											</div>
										</div>
									</div>
									{/* Goal */}
									<div className="space-y-1.5">
										<label className="block text-sm font-medium text-[#00401C]">What&apos;s the main goal?</label>
										<p className="text-xs text-[#7a9083]">What do you want the AI to help customers do?</p>
										<div className="relative">
											<textarea
												className="w-full rounded-lg border border-[#cfddd3] px-3 py-2 pr-11 text-sm min-h-[80px] resize-none focus:outline-none focus:ring-2 focus:ring-[#c8ddcf] transition-shadow"
												value={aiConfig.objective}
												placeholder="e.g. Guide customers to book a session or find the right service"
												onChange={(e) => setAiConfig((prev) => ({ ...prev, objective: e.target.value }))}
											/>
											<div className="absolute right-1.5 top-1.5">
												<button
													type="button"
													onClick={() => handleGenerateField("objective")}
													disabled={!!generatingField}
													className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#f0f6f2] hover:bg-[#e1ece5] text-[#00401C] disabled:opacity-50 transition-colors"
													title="Auto-generate with AI"
												>
													{generatingField === "objective" ? (
														<span className="inline-block w-4 h-4 border-2 border-[#00401C] border-t-transparent rounded-full animate-spin" />
													) : (
														<Sparkles className="w-4 h-4" />
													)}
												</button>
											</div>
										</div>
									</div>
								</div>
							</div>

							{/* General Instructions */}
							<div className="rounded-xl border border-[#d8e3db] bg-white p-4 space-y-2">
								<label className="block text-sm font-semibold text-[#00401C]">📋 Extra Instructions</label>
								<p className="text-xs text-[#7a9083]">Anything else the AI should always keep in mind when talking to customers.</p>
								<div className="relative">
									<textarea
										className="w-full rounded-lg border border-[#cfddd3] px-3 py-2 pr-11 text-sm min-h-[96px] resize-none focus:outline-none focus:ring-2 focus:ring-[#c8ddcf] transition-shadow"
										value={aiConfig.customInstructions}
										placeholder="e.g. Always mention our free consultation offer. Never promise specific prices."
										onChange={(e) => setAiConfig((prev) => ({ ...prev, customInstructions: e.target.value }))}
									/>
									<div className="absolute right-1.5 top-1.5">
										<button
											type="button"
											onClick={() => handleGenerateField("customInstruction")}
											disabled={!!generatingField}
											className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#f0f6f2] hover:bg-[#e1ece5] text-[#00401C] disabled:opacity-50 transition-colors"
											title="Auto-generate with AI"
										>
											{generatingField === "customInstruction" ? (
												<span className="inline-block w-4 h-4 border-2 border-[#00401C] border-t-transparent rounded-full animate-spin" />
											) : (
												<Sparkles className="w-4 h-4" />
											)}
										</button>
									</div>
								</div>
							</div>

							{/* Advanced Rules Accordion */}
							<div className="rounded-xl border border-[#d8e3db] bg-white overflow-hidden">
								<button
									type="button"
									onClick={() => setShowAdvancedAi((prev) => !prev)}
									className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-[#00401C] hover:bg-[#f8fbf9] transition-colors"
								>
									<span className="flex items-center gap-2">
										⚙️ Advanced Rules <span className="font-normal text-[#7a9083] text-xs">(optional)</span>
									</span>
									<span className={`text-[#7a9083] transition-transform duration-200 ${showAdvancedAi ? "rotate-180" : ""}`}>▾</span>
								</button>

								{showAdvancedAi && (
									<div className="border-t border-[#e8f0eb] p-4 space-y-4">
										{renderListSection(
											"Communication Rules",
											"e.g. Use plain language",
											aiConfig.styleRules,
											"styleRules",
											"Add a rule…",
											"+ Add rule",
											"styleRule",
										)}
										{renderListSection(
											"Things the AI must never do",
											"e.g. Do not make up prices",
											aiConfig.guardrails,
											"guardrails",
											"Add a restriction…",
											"+ Add restriction",
											"guardrail",
										)}
										{renderListSection(
											"When to pass to a real person",
											"e.g. Customer asks for a human",
											aiConfig.handoffTriggers,
											"handoffTriggers",
											"Add a trigger…",
											"+ Add trigger",
											"handoffTrigger",
										)}

										<div className="rounded-xl border border-[#d8e3db] bg-[#f8fbf9] p-3">
											<div className="text-sm font-semibold text-[#00401C] mb-1">Channel-specific Instructions</div>
											<p className="text-xs text-[#7a9083] mb-3">Different instructions per channel (e.g. whatsapp).</p>
											<div className="space-y-2">
												{channelEntries.map((entry, index) => (
													<div key={`channel-${index}`} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
														<input
															className="rounded-lg border border-[#cfddd3] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#c8ddcf]"
															value={entry.key}
															placeholder="Channel (e.g. whatsapp)"
															onChange={(e) => updateChannelInstruction(index, "key", e.target.value)}
														/>
														<div className="flex gap-2">
															<input
																className="w-full rounded-lg border border-[#cfddd3] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#c8ddcf]"
																value={entry.value}
																placeholder="Instruction"
																onChange={(e) => updateChannelInstruction(index, "value", e.target.value)}
															/>
															<button
																type="button"
																className="px-3 rounded-lg border border-[#d9e4dd] text-xs text-[#5f7267] hover:bg-[#f0f6f2] transition-colors shrink-0"
																onClick={() => removeChannelInstruction(index)}
															>
																Remove
															</button>
														</div>
													</div>
												))}
											</div>
											<button
												type="button"
												className="mt-3 rounded-lg border border-[#d9e4dd] px-3 py-2 text-xs text-[#5f7267] hover:bg-[#f0f6f2] transition-colors"
												onClick={addChannelInstruction}
											>
												+ Add channel instruction
											</button>
										</div>
									</div>
								)}
							</div>
						</>
					)}
				</div>
			) : section === "pipeline" ? (
				<CrmPipelineSettings orgId={orgId} />
			) : section === "automation" ? (
				<AutomationSettings orgId={orgId} userId={userId} />
			) : section === "contactMeta" ? (
				<CrmContactMetaSettings orgId={orgId} />
			) : section === "social" ? (
				<div className="rounded-2xl border border-[#d8e3db] bg-white p-4">
					<div className="mb-4">
						<div className="text-lg font-bold text-[#00401C]">Social Connections</div>
						<div className="text-sm text-[#5f7267]">Connect and manage organization social channels in one place.</div>
					</div>
					<SocialConnections />
					<OrganizationIntegrations orgId={orgId} />
				</div>
			) : section === "quickReplies" ? (
				<QuickRepliesSettings orgId={orgId} />
			) : section === "chatWidget" ? (
				<ChatWidgetSettings orgId={orgId} />
			) : (
				<div className="rounded-2xl border border-[#d8e3db] bg-white p-4 text-sm text-[#5f7267]">
					You don&apos;t have access to view any organization settings sections.
				</div>
			)}

			{showPreviewModal ? (
				<div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setShowPreviewModal(false)}>
					<div className="bg-white rounded-2xl p-4 w-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
						<div className="flex items-center justify-between mb-3">
							<div className="text-lg font-bold text-[#00401C]">System Prompt Preview</div>
							<button type="button" className="px-3 py-1.5 rounded-lg border border-[#d9e4dd] text-sm" onClick={() => setShowPreviewModal(false)}>
								Close
							</button>
						</div>
						<textarea readOnly className="w-full border border-[#d8e3db] rounded-xl p-3 min-h-[320px]" value={previewPrompt} />
					</div>
				</div>
			) : null}
		</div>
	)
}

export default OrganizationSettingsPanel
