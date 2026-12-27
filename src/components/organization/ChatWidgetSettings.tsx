import React, { useEffect, useState } from "react"
import axios from "axios"
import { toast } from "react-toastify"
import { Check, Copy, Eye, EyeOff, Globe, MessageSquare, Palette, Sliders, ToggleRight } from "lucide-react"
import { SERVER_URL, TOKEN_NAME } from "utils/constants"
import jscookie from "js-cookie"
import { PP_WIDGET_DEFAULT_COLOR, widgetColorOrDefault } from "@/lib/widget-color"
const BASE_URL = process.env.BASE_URL || "https://peoplespower.live"


interface WidgetConfig {
  enabled: boolean
  primaryColor: string
  welcomeMessage: string
  headerTitle: string
  position: "left" | "right"
  allowAttachments: boolean
}

interface ChatWidgetSettingsProps {
  orgId: string
}

export const ChatWidgetSettings = ({ orgId }: ChatWidgetSettingsProps) => {
  const [orgSlug, setOrgSlug] = useState<string | null>(null)
  const [orgName, setOrgName] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showPreview, setShowPreview] = useState(true)

  const [config, setConfig] = useState<WidgetConfig>({
    enabled: false,
    primaryColor: PP_WIDGET_DEFAULT_COLOR,
    welcomeMessage: "Hi! How can we help you today?",
    headerTitle: "",
    position: "right",
    allowAttachments: false,
  })

  const token = typeof window !== "undefined" ? jscookie.get(TOKEN_NAME) : null
  useEffect(() => {
    if (!orgId) return
    fetchOrgAndConfig()
  }, [orgId])

  async function fetchOrgAndConfig() {
    setLoading(true)
    try {
      const { data } = await axios.post(`${SERVER_URL}/graphql`, {
        query: `
          query getOrganzation($ID: ID!) {
            getOrganzation(id: $ID) {
              _id
              name
              slug
              chatWidgetConfig {
                enabled
                primaryColor
                welcomeMessage
                headerTitle
                position
                allowAttachments
              }
            }
          }
        `,
        variables: { ID: orgId }
      }, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const org = data?.data?.getOrganzation
      let slug: string | null = org?.slug || null
      if (!slug) {
        // Older organisations have no slug yet; the backend creates one on request.
        try {
          const { data: settings } = await axios.get(
            `${SERVER_URL}/api/v5/chat-widget/${orgId}/settings`,
            { headers: { Authorization: `Bearer ${token}` } },
          )
          slug = settings?.slug || null
        } catch {
          slug = null
        }
      }
      setOrgSlug(slug)
      setOrgName(org?.name || "Your Organization")

      const cfg = org?.chatWidgetConfig
      if (cfg) {
        setConfig({
          enabled: cfg.enabled ?? false,
          primaryColor: widgetColorOrDefault(cfg.primaryColor),
          welcomeMessage: cfg.welcomeMessage || "Hi! How can we help you today?",
          headerTitle: cfg.headerTitle || "",
          position: cfg.position || "right",
          allowAttachments: cfg.allowAttachments ?? false,
        })
      }
    } catch {
      toast.error("Failed to load organization data")
    } finally {
      setLoading(false)
    }
  }

  async function saveConfig() {
    if (!orgId) return
    setSaving(true)
    try {
      const { data: saved } = await axios.put(
        `${SERVER_URL}/api/v5/chat-widget/${orgId}/settings`,
        config,
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (saved?.slug && !orgSlug) setOrgSlug(saved.slug)
      toast.success("Widget settings saved!")
    } catch {
      toast.error("Failed to save settings")
    } finally {
      setSaving(false)
    }
  }

  function copySnippet() {
    if (!orgSlug) return
    const snippet = `<script>\n  window.__PP_WIDGET_ORG__ = '${orgSlug}';\n</script>\n<script src="${BASE_URL}/widget.js" async></script>`
    navigator.clipboard.writeText(snippet).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    })
  }

  const embedSnippet = orgSlug
    ? `<script>\n  window.__PP_WIDGET_ORG__ = '${orgSlug}';\n</script>\n<script src="${BASE_URL}/widget.js" async></script>`
    : ""

  const previewSrc = orgSlug ? `${BASE_URL}/embed/${orgSlug}?preview=1` : null

  if (loading) {
    return (
      <div className="flex py-12 items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-yellow-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-[#5f7267] text-sm">Loading widget settings…</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="mb-4">
        <h2 className="text-lg font-bold text-[#00401C]">Chat Widget</h2>
        <p className="text-sm text-[#5f7267]">Configure and embed a native chat bubble on your external website.</p>
      </div>

      <div className="flex flex-col xl:flex-row gap-6">
        {/* ── Left: Settings Panel ── */}
        <div className="flex-1 min-w-0 space-y-6">
          {/* Enable Toggle */}
          <div className="bg-white rounded-2xl shadow-sm border border-[#d8e3db] p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#00401C] flex items-center gap-2">
                  <ToggleRight size={18} className="text-[#5f7267]" /> Widget Status
                </h3>
                <p className="text-sm text-[#5f7267] mt-0.5">Visitors see the chat bubble when this is on</p>
              </div>
              <button
                onClick={() => setConfig(c => ({ ...c, enabled: !c.enabled }))}
                className={`relative inline-flex h-8 w-14 items-center rounded-full transition-colors duration-200 focus:outline-none ${config.enabled ? "bg-green-500" : "bg-[#e3ece5]"}`}
                role="switch"
                aria-checked={config.enabled}
              >
                <span className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-md transition-transform duration-200 ${config.enabled ? "translate-x-7" : "translate-x-1"}`} />
              </button>
            </div>
            {config.enabled && (
              <div className="mt-4 flex items-center gap-2 bg-green-50 text-green-700 text-xs font-semibold px-3 py-2 rounded-lg border border-green-100">
                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                Widget is live — visitors can now chat with you
              </div>
            )}
          </div>

          {/* Appearance */}
          <div className="bg-white rounded-2xl shadow-sm border border-[#d8e3db] p-6 space-y-5">
            <h3 className="text-base font-bold text-[#00401C] flex items-center gap-2">
              <Palette size={18} className="text-[#5f7267]" /> Appearance
            </h3>

            <div>
              <label className="block text-sm font-semibold text-[#00401C] mb-2">Brand Color</label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={config.primaryColor}
                  onChange={(e) => setConfig(c => ({ ...c, primaryColor: e.target.value }))}
                  className="w-12 h-10 rounded-lg border border-[#cfddd3] cursor-pointer p-0.5"
                />
                <input
                  type="text"
                  value={config.primaryColor}
                  onChange={(e) => {
                    if (/^#[0-9A-Fa-f]{0,6}$/.test(e.target.value)) {
                      setConfig(c => ({ ...c, primaryColor: e.target.value }))
                    }
                  }}
                  className="w-32 px-3 py-2 rounded-xl border border-[#cfddd3] text-sm font-mono focus:outline-none focus:border-[#b8d0c2]"
                />
                <div className="flex gap-2 flex-wrap">
                  {[PP_WIDGET_DEFAULT_COLOR, "#18C73E", "#6366f1", "#10b981", "#ef4444", "#3b82f6", "#8b5cf6", "#f97316"].map(c => (
                    <button
                      key={c}
                      onClick={() => setConfig(cfg => ({ ...cfg, primaryColor: c }))}
                      className="w-7 h-7 rounded-full border-2 transition-transform hover:scale-110"
                      style={{
                        background: c,
                        borderColor: config.primaryColor === c ? "#111" : "transparent",
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#00401C] mb-1.5">Header Title</label>
              <input
                type="text"
                value={config.headerTitle}
                onChange={(e) => setConfig(c => ({ ...c, headerTitle: e.target.value }))}
                placeholder={`Defaults to "${orgName}"`}
                className="w-full px-4 py-2.5 rounded-xl border border-[#cfddd3] text-sm focus:outline-none focus:border-[#b8d0c2]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#00401C] mb-1.5">Bubble Position</label>
              <div className="flex gap-3">
                {(["right", "left"] as const).map((pos) => (
                  <button
                    key={pos}
                    onClick={() => setConfig(c => ({ ...c, position: pos }))}
                    className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border-2 transition-colors capitalize ${config.position === pos ? "border-yellow-400 bg-yellow-50 text-gray-900" : "border-[#cfddd3] text-[#5f7267] hover:border-[#b8d0c2]"}`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Content */}
          <div className="bg-white rounded-2xl shadow-sm border border-[#d8e3db] p-6 space-y-5">
            <h3 className="text-base font-bold text-[#00401C] flex items-center gap-2">
              <Sliders size={18} className="text-[#5f7267]" /> Content
            </h3>

            <div>
              <label className="block text-sm font-semibold text-[#00401C] mb-1.5">Welcome Message</label>
              <textarea
                value={config.welcomeMessage}
                onChange={(e) => setConfig(c => ({ ...c, welcomeMessage: e.target.value }))}
                rows={3}
                className="w-full px-4 py-2.5 rounded-xl border border-[#cfddd3] text-sm focus:outline-none focus:border-[#b8d0c2] resize-none"
                placeholder="Hi! How can we help you today?"
              />
            </div>
          </div>

          {/* Save */}
          <button
            onClick={saveConfig}
            disabled={saving}
            className="w-full py-3.5 rounded-2xl font-bold text-base transition-all hover:shadow-lg disabled:opacity-60"
            style={{ background: config.primaryColor, color: isLight(config.primaryColor) ? "#000" : "#fff" }}
          >
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>

        {/* ── Right: Preview + Embed Code ── */}
        <div className="xl:w-[400px] flex-shrink-0 space-y-6">

          {/* Live Preview */}
          <div className="bg-white rounded-2xl shadow-sm border border-[#d8e3db] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#e3ece5] flex items-center justify-between bg-[#f8fbf9]">
              <h3 className="text-sm font-bold text-[#00401C] flex items-center gap-2">
                <Globe size={16} className="text-[#5f7267]" /> Live Preview
              </h3>
              <button
                onClick={() => setShowPreview(v => !v)}
                className="text-[#5f7267] hover:text-[#00401C] transition-colors"
              >
                {showPreview ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            {showPreview && (
              <div className="relative" style={{ height: 480 }}>
                {previewSrc ? (
                  <iframe
                    key={JSON.stringify(config)} // re-render on config changes
                    src={previewSrc}
                    title="Widget preview"
                    className="w-full h-full border-none"
                    style={{ colorScheme: "normal" }}
                  />
                ) : (
                  <div className="flex items-center justify-center h-full text-[#5f7267] text-sm bg-[#fcfefd]">
                    Save the widget settings to create your organisation link and see a preview
                  </div>
                )}

                {/* Floating bubble mockup overlay */}
                <div
                  className="absolute bottom-4 right-4 w-12 h-12 rounded-full flex items-center justify-center shadow-lg pointer-events-none"
                  style={{ background: config.primaryColor }}
                >
                  <MessageSquare size={22} color={isLight(config.primaryColor) ? "#000" : "#fff"} />
                </div>
              </div>
            )}
          </div>

          {/* Embed Code */}
          <div className="bg-white rounded-2xl shadow-sm border border-[#d8e3db] p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#00401C]">Embed Code</h3>
            <p className="text-xs text-[#5f7267]">Paste this snippet before the closing <code className="bg-[#e3ece5] px-1 py-0.5 rounded text-[#00401C]">{`</body>`}</code> tag on your website.</p>

            {orgSlug ? (
              <>
                <div className="relative">
                  <pre className="bg-gray-950 text-green-400 text-xs rounded-xl p-4 overflow-x-auto font-mono leading-relaxed whitespace-pre-wrap">
                    {embedSnippet}
                  </pre>
                  <button
                    onClick={copySnippet}
                    className="absolute top-3 right-3 w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                    title="Copy snippet"
                  >
                    {copied ? <Check size={14} className="text-green-400" /> : <Copy size={14} className="text-gray-300" />}
                  </button>
                </div>

                <button
                  onClick={copySnippet}
                  className="w-full py-2.5 rounded-xl text-sm font-semibold border-2 border-[#d8e3db] text-[#00401C] hover:border-[#b8d0c2] hover:bg-[#f8fbf9] transition-all flex items-center justify-center gap-2"
                >
                  {copied ? (
                    <><Check size={15} className="text-green-500" /> Copied!</>
                  ) : (
                    <><Copy size={15} /> Copy Snippet</>
                  )}
                </button>
              </>
            ) : (
              <div className="bg-amber-50 border border-amber-100 rounded-xl p-4 text-xs text-amber-700">
                Your organisation does not have a public link yet. Click Save Changes to create one, then copy the snippet.
              </div>
            )}
          </div>

          {/* Instructions */}
          <div className="bg-white rounded-2xl shadow-sm border border-[#d8e3db] p-5">
            <h3 className="text-sm font-bold text-[#00401C] mb-3">How it works</h3>
            <ol className="space-y-3 text-xs text-[#5f7267]">
              {[
                "Enable the widget and customize your colors and welcome message.",
                "Copy the embed snippet above.",
                "Paste it before the closing </body> tag on any website.",
                "Website visitors see your chat bubble and can message you directly in your People Power inbox.",
              ].map((step, i) => (
                <li key={i} className="flex gap-3">
                  <span
                    className="flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
                    style={{ background: config.primaryColor }}
                  >
                    {i + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  )
}

function isLight(hex: string): boolean {
  try {
    const c = hex.replace("#", "")
    const r = parseInt(c.substring(0, 2), 16)
    const g = parseInt(c.substring(2, 4), 16)
    const b = parseInt(c.substring(4, 6), 16)
    return (r * 299 + g * 587 + b * 114) / 1000 > 150
  } catch {
    return true
  }
}
