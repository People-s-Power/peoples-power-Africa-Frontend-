import React from "react"
import { useRouter } from "next/router"
import { MailOpen, MessageCircleMore, MessageSquareText, Inbox, Send, MessageCircle, Lock } from "lucide-react"

type ChannelId = "messages" | "whatsapp" | "emails" | "sms" | "all" | "telegram" | "facebook" | "instagram" | "twitter"

interface MessagingTabsProps {
  enableExternalChannels?: boolean
  orgIdForExternalChannels?: string
  activeTab?: ChannelId
  onTabChange?: (tabId: ChannelId) => void
  disableRouting?: boolean
  showWhatsApp?: boolean
  showEmail?: boolean
  showSms?: boolean
  showTelegram?: boolean
  showFacebook?: boolean
  showInstagram?: boolean
  showTwitter?: boolean
  showMessaging?: boolean
  showOmnichannel?: boolean
  whatsappUnreadCount?: number
  omnichannelUnreadCount?: number
  nativeUnreadCount?: number
  smsUnreadCount?: number
  emailUnreadCount?: number
  telegramUnreadCount?: number
  facebookUnreadCount?: number
  instagramUnreadCount?: number
  twitterUnreadCount?: number
  /** Channels that aren't on the subscription plan (only passed when enforcement is on). */
  lockedTabs?: string[]
}

const WhatsAppIcon = ({ active }: { active: boolean }) => (
  <svg viewBox="0 0 32 32" className="h-4 w-4" aria-hidden="true">
    <path
      fill={active ? "#25D366" : "#4b5d53"}
      d="M19.11 17.36c-.26-.13-1.53-.76-1.77-.84-.24-.09-.41-.13-.59.13-.17.26-.67.84-.82 1.02-.15.17-.3.2-.56.07-.26-.13-1.09-.4-2.08-1.29-.77-.68-1.29-1.52-1.44-1.78-.15-.26-.02-.4.11-.53.12-.12.26-.3.39-.45.13-.15.17-.26.26-.43.09-.17.04-.33-.02-.46-.07-.13-.59-1.42-.8-1.95-.21-.5-.42-.43-.59-.43h-.5c-.17 0-.46.07-.7.33-.24.26-.92.9-.92 2.19s.94 2.54 1.07 2.72c.13.17 1.84 2.81 4.46 3.94.62.27 1.11.43 1.49.55.63.2 1.2.17 1.65.1.5-.08 1.53-.63 1.75-1.24.22-.61.22-1.13.15-1.24-.06-.11-.24-.17-.5-.3Z"
    />
    <path
      fill={active ? "#25D366" : "#4b5d53"}
      d="M16 3.2A12.8 12.8 0 0 0 5.06 22.5L3.2 28.8l6.46-1.7A12.8 12.8 0 1 0 16 3.2Zm0 23.27a10.36 10.36 0 0 1-5.28-1.44l-.38-.22-3.83 1 1.02-3.73-.25-.39A10.35 10.35 0 1 1 16 26.47Z"
    />
  </svg>
)

const channelMeta = {
  all: { label: "All", icon: Inbox, accent: "from-[#ff6b6b] to-[#ffb8b8]" },
  messages: { label: "People Power Chat", icon: MessageCircleMore, accent: "from-[#0B6E4F] to-[#7fe39a]" },
  whatsapp: { label: "WhatsApp", accent: "from-[#25D366] to-[#8bf0b3]" },
  emails: { label: "Email", icon: MailOpen, accent: "from-[#3578e5] to-[#8eb8ff]" },
  sms: { label: "SMS", icon: MessageSquareText, accent: "from-[#6c47ff] to-[#b39dff]" },
  telegram: { label: "Telegram", icon: Send, accent: "from-[#2AABEE] to-[#8fd6f7]" },
  facebook: { label: "Messenger", icon: MessageCircle, accent: "from-[#1877F2] to-[#8fbcfa]" },
  instagram: { label: "Instagram", icon: MessageCircle, accent: "from-[#E1306C] to-[#f5a3c3]" },
  twitter: { label: "X (Twitter)", icon: Send, accent: "from-[#000000] to-[#6b7280]" },
} as const

const CHANNEL_ROUTES: Record<ChannelId, string> = {
  all: "/messages?channel=all",
  messages: "/messages?channel=messages",
  whatsapp: "/whatsapp",
  emails: "/emails",
  sms: "/sms",
  telegram: "/telegram",
  facebook: "/facebook",
  instagram: "/instagram",
  twitter: "/twitter",
}

// Routes whose org context is passed as ?orgId= rather than the legacy ?page=.
const ORG_ID_QUERY_ROUTES = new Set(["/whatsapp", "/telegram", "/facebook", "/instagram", "/twitter"])

const buildTabs = (props: MessagingTabsProps): Array<{ id: ChannelId; label: string }> => {
  const { showMessaging, showWhatsApp, showEmail, showSms, showOmnichannel, enableExternalChannels, showTelegram, showFacebook, showInstagram, showTwitter } = props
  const tabs: Array<{ id: ChannelId; label: string }> = []

  const showIf = (explicit: boolean | undefined) => explicit === true || (explicit !== false && enableExternalChannels)

  if (showIf(showOmnichannel)) tabs.push({ id: "all", label: channelMeta.all.label })
  if (showMessaging !== false) tabs.push({ id: "messages", label: channelMeta.messages.label })
  if (showIf(showWhatsApp)) tabs.push({ id: "whatsapp", label: channelMeta.whatsapp.label })
  if (showIf(showEmail)) tabs.push({ id: "emails", label: channelMeta.emails.label })
  if (showIf(showSms)) tabs.push({ id: "sms", label: channelMeta.sms.label })
  if (showIf(showTelegram)) tabs.push({ id: "telegram", label: channelMeta.telegram.label })
  if (showIf(showFacebook)) tabs.push({ id: "facebook", label: channelMeta.facebook.label })
  if (showIf(showInstagram)) tabs.push({ id: "instagram", label: channelMeta.instagram.label })
  if (showIf(showTwitter)) tabs.push({ id: "twitter", label: channelMeta.twitter.label })

  return tabs
}

export function MessagingTabs(props: MessagingTabsProps): JSX.Element {
  const {
    enableExternalChannels = false,
    orgIdForExternalChannels,
    activeTab,
    onTabChange,
    disableRouting = false,
    showOmnichannel,
    whatsappUnreadCount = 0,
    omnichannelUnreadCount = 0,
    nativeUnreadCount = 0,
    smsUnreadCount = 0,
    emailUnreadCount = 0,
    telegramUnreadCount = 0,
    facebookUnreadCount = 0,
    instagramUnreadCount = 0,
    twitterUnreadCount = 0,
    lockedTabs = [],
  } = props
  const router = useRouter()
  const tabs = buildTabs(props)

  const resolvedActiveTab = (() => {
    if (activeTab) return activeTab
    const byPath = (Object.keys(CHANNEL_ROUTES) as ChannelId[]).find(
      (id) => id !== "all" && id !== "messages" && router.pathname.includes(CHANNEL_ROUTES[id]),
    )
    if (byPath) return byPath
    return (showOmnichannel === true || (showOmnichannel !== false && enableExternalChannels)) ? "all" : "messages"
  })()

  const appendOrgContext = (basePath: string, fullPath: string) => {
    if (!orgIdForExternalChannels) return fullPath
    const queryKey = ORG_ID_QUERY_ROUTES.has(basePath) ? "orgId" : "page"
    const query = new URLSearchParams({ [queryKey]: orgIdForExternalChannels }).toString()
    return `${basePath}?${query}`
  }

  const handleTabClick = (tabId: ChannelId) => {
    if (disableRouting) {
      onTabChange?.(tabId)
      return
    }
    const fullPath = CHANNEL_ROUTES[tabId]
    const basePath = fullPath.split("?")[0]
    router.push(appendOrgContext(basePath, fullPath))
  }

  const badgeFor = (id: ChannelId) => {
    switch (id) {
      case "whatsapp": return whatsappUnreadCount
      case "all": return omnichannelUnreadCount
      case "messages": return nativeUnreadCount
      case "sms": return smsUnreadCount
      case "emails": return emailUnreadCount
      case "telegram": return telegramUnreadCount
      case "facebook": return facebookUnreadCount
      case "instagram": return instagramUnreadCount
      case "twitter": return twitterUnreadCount
      default: return 0
    }
  }

  return (
    <div className="flex flex-nowrap items-center justify-start md:justify-end gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((tab) => {
        const isActive = resolvedActiveTab === tab.id
        const meta = channelMeta[tab.id]
        const Icon = tab.id !== "whatsapp" ? (meta as any).icon : null
        const badgeCount = badgeFor(tab.id)
        const showUnreadBadge = badgeCount > 0
        const isLocked = lockedTabs.includes(tab.id)

        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleTabClick(tab.id)}
            title={isLocked ? `${tab.label} isn't on your plan` : undefined}
            className={`group inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-sm font-medium transition-all ${isActive
                ? "bg-white text-[#00401C] shadow-sm ring-1 ring-[#d8e3db]"
                : "bg-transparent text-[#5f7267] hover:bg-white/80 hover:text-[#00401C]"
              }`}
          >
            <span
              className={`inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br ${meta.accent} ${isActive ? "opacity-100" : "opacity-80"
                } shadow-sm`}
            >
              <div className="relative flex items-center justify-center w-full h-full">
                {tab.id === "whatsapp" ? (
                  <WhatsAppIcon active={isActive} />
                ) : Icon ? (
                  <Icon className="h-4 w-4 text-white" strokeWidth={2} />
                ) : null}
                {showUnreadBadge ? (
                  <span className="absolute -right-2 -top-2 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white shadow">
                    {badgeCount > 99 ? "99+" : badgeCount}
                  </span>
                ) : null}
              </div>
            </span>
            <span className="whitespace-nowrap">{tab.label}</span>
            {isLocked ? <Lock className="h-3.5 w-3.5 text-[#8a6d1a]" aria-label="Not on your plan" /> : null}
          </button>
        )
      })}
    </div>
  )
}
