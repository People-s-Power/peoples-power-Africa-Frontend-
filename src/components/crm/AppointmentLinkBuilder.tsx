import { useOrganizationBilling } from '@/hooks/use-organization-billing';
﻿import React, { useState, useRef, useEffect } from "react";
import { toast } from "react-toastify";
import {
  useAppointmentLinks,
  useSaveAppointmentLink,
  useDeleteAppointmentLink,
  AppointmentLink,
} from "@/hooks/use-appointment-links";
import { useCrmPipelines } from "@/hooks/use-crm";
import {
  useCalendlyStatus,
  useCalendlyEventTypes,
  useConnectCalendly,
  CalendlyEventType,
} from "@/hooks/use-calendly";
import CalendlyAvailabilityModal from "@/components/crm/CalendlyAvailabilityModal";

const CalendlyIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="10" fill="#0B6E4F" />
    <path
      d="M15.5 8h-7A1.5 1.5 0 007 9.5v7A1.5 1.5 0 008.5 18h7a1.5 1.5 0 001.5-1.5v-7A1.5 1.5 0 0015.5 8z"
      stroke="#fff"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M14 6.5v3M10 6.5v3M7 11.5h10"
      stroke="#fff"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120];
const DEFAULT_MODES = [
  { name: "Online", checked: true },
  { name: "In Person", checked: false },
  { name: "Phone", checked: false },
];
const DEFAULT_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const emptyLink = (): Partial<AppointmentLink> => ({
  title: "",
  description: "",
  slug: "",
  isActive: true,
  duration: 30,
  slotsPerTime: 1,
  mode: DEFAULT_MODES.map((m) => ({ ...m })),
  onlineSettings: {},
  paymentSettings: { requirePayment: false, paymentAmount: 0, paymentCurrency: "NGN", paymentDescription: "" },
  crmSettings: { createLead: false, pipelineId: null, stageId: null, contactTypeId: null },
  location: "",
  room: "",
  days: [],
});

interface Props {
  orgId: string;
  orgName?: string;
  onBack?: () => void;
}

const AppointmentLinkBuilder: React.FC<Props> = ({ orgId, orgName, onBack }) => {
  const { currency: billingCurrency, resolved: billingResolved } = useOrganizationBilling(orgId);
  const { data: links = [], isLoading } = useAppointmentLinks(orgId);
  const { data: pipelines = [] } = useCrmPipelines(orgId);
  const saveMutation = useSaveAppointmentLink(orgId);
  const deleteMutation = useDeleteAppointmentLink(orgId);

  // Calendly integration hooks & state
  const { data: calendlyStatus, isLoading: loadingCalendlyStatus } = useCalendlyStatus(orgId);
  const isCalendlyConnected = Boolean(calendlyStatus?.connected);
  const {
    data: calendlyEventTypes = [],
    isLoading: loadingEventTypes,
    refetch: refetchCalendlyEventTypes,
  } = useCalendlyEventTypes(orgId, isCalendlyConnected);
  const connectCalendly = useConnectCalendly();

  const [showCalendlyConnectModal, setShowCalendlyConnectModal] = useState(false);
  const [copiedLinkUrl, setCopiedLinkUrl] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);

  // Create Link Modal State
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createModalStep, setCreateModalStep] = useState<"choose" | "calendly">("choose");
  const [selectedCalendlyUri, setSelectedCalendlyUri] = useState<string>("");
  const [isSavingCalendlyLink, setIsSavingCalendlyLink] = useState(false);
  const [availabilityEditorEvent, setAvailabilityEditorEvent] = useState<
    CalendlyEventType | null | undefined
  >(undefined);

  const primaryCalendlyUrl =
    calendlyStatus?.schedulingUrl ||
    (calendlyEventTypes.length > 0 ? calendlyEventTypes[0].scheduling_url : "");

  const handleCopyCalendlyUrl = (url: string, label = "Calendly booking link") => {
    if (!url) {
      toast.info("No Calendly booking link available.");
      return;
    }
    navigator.clipboard.writeText(url).then(
      () => {
        setCopiedLinkUrl(url);
        toast.success(`${label} copied to clipboard!`);
        setTimeout(() => setCopiedLinkUrl((curr) => (curr === url ? null : curr)), 2500);
      },
      () => toast.error("Failed to copy link"),
    );
  };

  const handleConnectCalendly = async () => {
    try {
      await connectCalendly.mutateAsync({ orgId });
      setShowCalendlyConnectModal(false);
      toast.success("Calendly connected successfully!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to connect Calendly");
    }
  };

  const handleCalendlyAvailabilitySaved = (eventTypeUri: string) => {
    setAvailabilityEditorEvent(undefined);
    setSelectedCalendlyUri(eventTypeUri);
    void refetchCalendlyEventTypes();
  };

  const isCalendlyLink = (link: AppointmentLink) => {
    return (
      link.onlineSettings?.meetingProvider === "calendly" ||
      link.onlineSettings?.linkType === "calendly" ||
      link.location === "Calendly" ||
      Boolean(link.onlineSettings?.meetingLink?.includes("calendly.com"))
    );
  };

  const openCreateModal = () => {
    setCreateModalStep("choose");
    setSelectedCalendlyUri(
      calendlyEventTypes[0]?.uri || (calendlyStatus?.schedulingUrl ? "__main__" : "")
    );
    setCreateModalOpen(true);
  };

  const [editing, setEditing] = useState<Partial<AppointmentLink> | null>(null);
  const [useCustomDays, setUseCustomDays] = useState(false);
  const [paymentAmountInput, setPaymentAmountInput] = useState("");

  const startCreate = () => {
    setEditing(emptyLink());
    setUseCustomDays(false);
    setPaymentAmountInput("");
  };

  const handleAddCalendlyLink = async () => {
    if (!selectedCalendlyUri) {
      toast.info("Please select a Calendly meeting link.");
      return;
    }

    setIsSavingCalendlyLink(true);
    try {
      let title = "";
      let schedulingUrl = "";
      let duration = 30;
      let description = "";

      if (selectedCalendlyUri === "__main__" && calendlyStatus?.schedulingUrl) {
        title = calendlyStatus.userName ? `${calendlyStatus.userName}'s Calendly` : "Calendly Booking";
        schedulingUrl = calendlyStatus.schedulingUrl;
        duration = 30;
        description = "Main Calendly booking page";
      } else {
        const found = calendlyEventTypes.find((et) => et.uri === selectedCalendlyUri);
        if (!found) {
          toast.error("Selected link not found");
          return;
        }
        title = found.name;
        schedulingUrl = found.scheduling_url;
        duration = found.duration || 30;
        description = found.description_plain || "Calendly meeting link";
      }

      const existingSlugs = new Set((links || []).map((l) => l.slug));
      let baseSlug = autoSlug(title) || "calendly-meeting";
      let slug = baseSlug;
      let counter = 1;
      while (existingSlugs.has(slug)) {
        slug = `${baseSlug}-${counter}`;
        counter++;
      }

      const payload: Partial<AppointmentLink> = {
        title,
        description,
        slug,
        isActive: true,
        duration,
        slotsPerTime: 1,
        mode: [{ name: "Online", checked: true }],
        onlineSettings: {
          enabled: true,
          linkType: "calendly",
          meetingProvider: "calendly",
          meetingLink: schedulingUrl,
        },
        paymentSettings: {
          requirePayment: false,
          paymentAmount: 0,
          paymentCurrency: billingCurrency,
          paymentDescription: "",
        },
        crmSettings: {
          createLead: true,
          pipelineId: null,
          stageId: null,
          contactTypeId: null,
        },
        location: "Calendly",
        room: "",
        days: [],
      };

      await saveMutation.mutateAsync(payload);
      toast.success(`"${title}" added to your booking links!`);
      setCreateModalOpen(false);
      setSelectedCalendlyUri("");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to add Calendly link");
    } finally {
      setIsSavingCalendlyLink(false);
    }
  };

  const startEdit = (link: AppointmentLink) => {
    const paymentAmount = Number(link.paymentSettings?.paymentAmount || 0);
    setEditing({
      ...link,
      crmSettings: {
        createLead: Boolean(link.crmSettings?.createLead),
        pipelineId: link.crmSettings?.pipelineId || null,
        stageId: link.crmSettings?.stageId || null,
        contactTypeId: link.crmSettings?.contactTypeId || null,
      },
    });
    setUseCustomDays(Array.isArray(link.days) && link.days.length > 0);
    setPaymentAmountInput(paymentAmount > 0 ? String(paymentAmount) : "");
  };

  const cancelEdit = () => {
    setEditing(null);
    setPaymentAmountInput("");
  };

  const updateField = <K extends keyof AppointmentLink>(key: K, value: AppointmentLink[K]) => {
    if (!editing) return;
    setEditing((prev) => ({ ...prev, [key]: value }));
  };

  const autoSlug = (title: string) =>
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

  const handlePaymentAmountChange = (value: string) => {
    const normalized = value.replace(/,/g, "").trim();
    if (!/^\d*\.?\d*$/.test(normalized)) return;

    setPaymentAmountInput(normalized);
    updateField("paymentSettings", {
      ...editing?.paymentSettings,
      paymentAmount: normalized === "" || normalized === "." ? undefined : Number(normalized),
    });
  };

  const handleSave = async () => {
    if (!billingResolved) { toast.error("Organization billing settings are still loading"); return; }
    if (editing?.paymentSettings?.requirePayment && editing.paymentSettings.paymentCurrency !== billingCurrency) { toast.error(`Review and re-price this legacy link in ${billingCurrency} before saving`); return; }
    if (!editing?.title?.trim()) {
      toast.error("Title is required");
      return;
    }
    try {
      const onlineChecked = Array.isArray(editing.mode)
        ? editing.mode.some((m) => m?.checked && String(m?.name || "").toLowerCase() === "online")
        : false;
      const linkType = editing.onlineSettings?.linkType || "auto";
      const payload = {
        ...editing,
        slug: editing.slug?.trim() || autoSlug(editing.title!),
        days: useCustomDays ? editing.days : [],
        onlineSettings: {
          ...editing.onlineSettings,
          enabled: onlineChecked,
          linkType,
          meetingProvider: linkType === "custom" ? "" : (editing.onlineSettings?.meetingProvider || "experthub"),
          meetingLink: linkType === "custom" ? (editing.onlineSettings?.meetingLink || "").trim() : "",
        },
        paymentSettings: {
          ...editing.paymentSettings,
          paymentAmount: editing.paymentSettings?.requirePayment
            ? Number(editing.paymentSettings?.paymentAmount || 0)
            : 0,
        },
      };
      await saveMutation.mutateAsync(payload);
      toast.success(editing._id ? "Booking link updated!" : "Booking link created!");
      setEditing(null);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || "Failed to save");
    }
  };

  const handleDelete = async (link: AppointmentLink) => {
    if (!confirm(`Delete "${link.title}"?`)) return;
    try {
      await deleteMutation.mutateAsync(link._id);
      toast.success("Booking link deleted");
    } catch (e: any) {
      toast.error(e?.response?.data?.message || "Failed to delete");
    }
  };

  const copyLink = (link: AppointmentLink) => {
    if (isCalendlyLink(link)) {
      const url = link.onlineSettings?.meetingLink || primaryCalendlyUrl;
      if (!url) {
        toast.error("No Calendly URL found for this link");
        return;
      }
      navigator.clipboard.writeText(url).then(
        () => {
          setCopiedLinkId(link._id);
          toast.success("Calendly booking link copied!");
          setTimeout(() => setCopiedLinkId((curr) => (curr === link._id ? null : curr)), 2500);
        },
        () => toast.error("Failed to copy link"),
      );
      return;
    }

    const slug = encodeURIComponent(orgName?.replace(/\s+/g, "-") || orgId);
    const url = `${window.location.origin}/book/${slug}?link=${link.slug}`;
    navigator.clipboard.writeText(url).then(
      () => {
        setCopiedLinkId(link._id);
        toast.success("Booking link copied!");
        setTimeout(() => setCopiedLinkId((curr) => (curr === link._id ? null : curr)), 2500);
      },
      () => toast.error("Failed to copy"),
    );
  };

  // ─── List View ───────────────────────────────────────────────────────
  if (!editing) {
    return (
      <div className="space-y-4">
        {/* Header Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                onClick={onBack}
                className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 hover:border-[#0B6E4F]/40 transition"
              >
                ← Back
              </button>
            )}
            <div>
              <h2 className="text-lg font-semibold text-gray-900">Booking Links</h2>
              <p className="text-xs text-gray-500">
                Create and manage booking links for your organization
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openCreateModal}
              className="bg-warning text-white px-4 py-2 rounded-lg text-sm font-semibold shadow-sm hover:opacity-90 transition whitespace-nowrap"
            >
              + Create Link
            </button>
          </div>
        </div>

        {/* Custom and Calendly Booking Links Grid */}
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#0B6E4F] border-t-transparent" />
          </div>
        ) : links.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#0B6E4F]/40 bg-[#ecf8f0] p-10 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-white shadow-sm border border-[#0B6E4F]/20">
              <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor" className="text-[#0B6E4F]">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
            </div>
            <p className="text-sm font-medium text-[#0B6E4F]">No booking links yet</p>
            <p className="mt-1 text-xs text-gray-600">
              Create your first booking link using Calendly or the custom booking builder.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 bg-warning text-white px-5 py-2 rounded-lg text-sm font-semibold shadow-sm hover:opacity-90 transition"
            >
              + Create Link
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {links.map((link) => {
              const isCalendly = isCalendlyLink(link);
              const isCopied = copiedLinkId === link._id;

              return (
                <div
                  key={link._id}
                  className={`group relative rounded-xl border bg-white p-4 shadow-sm transition hover:shadow-md ${
                    isCalendly
                      ? "border-blue-200/80 hover:border-[#0B6E4F]/70"
                      : "border-gray-200 hover:border-[#0B6E4F]/40"
                  }`}
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1 min-w-0 pr-2">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-gray-900 truncate">
                          {link.title}
                        </h3>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            link.isActive
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-gray-100 text-gray-500 border border-gray-200"
                          }`}
                        >
                          {link.isActive ? "Active" : "Inactive"}
                        </span>
                      </div>
                      {link.description && (
                        <p className="mt-0.5 text-xs text-gray-500 truncate">
                          {link.description}
                        </p>
                      )}
                    </div>

                    {/* TOP RIGHT OF CARD: Calendly icon with badge so it is clearly distinguishable */}
                    {isCalendly && (
                      <div
                        className="shrink-0 flex items-center gap-1.5 rounded-full bg-blue-50 border border-[#0B6E4F]/30 px-2.5 py-1 shadow-2xs"
                        title="Calendly Booking Link"
                      >
                        <CalendlyIcon className="w-3.5 h-3.5" />
                        <span className="text-[10px] font-bold text-[#0B6E4F] uppercase tracking-wider">
                          Calendly
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px] mb-3">
                    <div className="rounded-lg bg-gray-50 px-2 py-1.5">
                      <p className="text-[10px] text-gray-400">Duration</p>
                      <p className="font-medium text-gray-700">{link.duration}min</p>
                    </div>
                    <div className="rounded-lg bg-gray-50 px-2 py-1.5">
                      <p className="text-[10px] text-gray-400">Modes</p>
                      <p className="font-medium text-gray-700 truncate">
                        {isCalendly
                          ? "Online (Calendly)"
                          : (link.mode || [])
                              .filter((m) => m.checked)
                              .map((m) => m.name)
                              .join(", ") || "Inherit"}
                      </p>
                    </div>
                    <div className="rounded-lg bg-gray-50 px-2 py-1.5">
                      <p className="text-[10px] text-gray-400">Fee</p>
                      <p className="font-medium text-gray-700">
                        {link.paymentSettings?.requirePayment
                          ? `${link.paymentSettings.paymentCurrency || billingCurrency} ${link.paymentSettings.paymentAmount || 0}`
                          : "Free"}
                      </p>
                    </div>
                  </div>

                  <div className="mb-3 rounded-lg bg-gray-50 px-2 py-1.5 text-[11px]">
                    <p className="text-[10px] text-gray-400">CRM routing</p>
                    <p className="font-medium text-gray-700">
                      {isCalendly
                        ? "Create lead from booking • Auto-sync"
                        : link.crmSettings?.createLead
                        ? "Create lead from booking"
                        : "Contact only"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyLink(link)}
                      className={`flex-1 rounded-lg border px-3 py-1.5 text-[11px] font-medium transition ${
                        isCopied
                          ? "border-emerald-400 bg-emerald-50 text-emerald-700 font-semibold"
                          : isCalendly
                          ? "border-blue-200 bg-white text-gray-700 hover:border-[#0B6E4F] hover:text-[#0B6E4F]"
                          : "border-gray-200 bg-white text-gray-700 hover:border-[#0B6E4F]/40 hover:text-[#0B6E4F]"
                      }`}
                    >
                      {isCopied ? "✓ Copied!" : "Copy Link"}
                    </button>
                    {isCalendly ? (
                      <a
                        href={link.onlineSettings?.meetingLink}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="flex-1 text-center rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-medium text-gray-700 hover:border-blue-400 hover:text-[#0B6E4F] transition"
                        title="Open in Calendly"
                      >
                        ↗ Open
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startEdit(link)}
                        className="flex-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-medium text-gray-700 hover:border-[#0B6E4F]/40 hover:text-[#0B6E4F] transition"
                      >
                        Edit
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(link)}
                      className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-[11px] font-medium text-red-600 hover:bg-red-50 transition"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Create Link Modal */}
        {createModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="relative w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl transition-all">
              {createModalStep === "choose" ? (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-lg font-bold text-gray-900">Create a Booking Link</h3>
                    <button
                      type="button"
                      onClick={() => setCreateModalOpen(false)}
                      className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition"
                    >
                      ✕
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 mb-5">
                    Select how you want clients to book appointments with your organization.
                  </p>

                  <div className="space-y-3">
                    {/* Option 1: Calendly */}
                    <button
                      type="button"
                      onClick={() => {
                        if (!isCalendlyConnected) {
                          // Not connected - show connect prompt first
                          setCreateModalStep("calendly");
                          return;
                        }
                        // Connected - close this modal and open the availability form directly
                        setCreateModalOpen(false);
                        setAvailabilityEditorEvent(null);
                      }}
                      className="w-full text-left rounded-xl border-2 border-gray-100 bg-white p-4 transition hover:border-[#0B6E4F] hover:bg-blue-50/40 group focus:outline-none"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 border border-blue-100 text-[#0B6E4F]">
                          <CalendlyIcon className="w-6 h-6" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <h4 className="text-sm font-bold text-gray-900 group-hover:text-[#0B6E4F] transition">
                              Calendly
                            </h4>
                            {isCalendlyConnected ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                Connected
                              </span>
                            ) : (
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 border border-amber-200">
                                Connect Required
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-gray-500 leading-relaxed">
                            Select an existing meeting link from your Calendly account. Bookings automatically sync into your CRM pipeline and calendar.
                          </p>
                        </div>
                      </div>
                    </button>

                    {/* Option 2: People Power Custom Booking */}
                    <button
                      type="button"
                      onClick={() => {
                        setCreateModalOpen(false);
                        startCreate();
                      }}
                      className="w-full text-left rounded-xl border-2 border-gray-100 bg-white p-4 transition hover:border-[#0B6E4F] hover:bg-amber-50/30 group focus:outline-none"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 border border-amber-100 text-[#0B6E4F]">
                          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <h4 className="text-sm font-bold text-gray-900 group-hover:text-[#0B6E4F] transition">
                              People Power Custom Booking
                            </h4>
                            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">
                              Custom Builder
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-gray-500 leading-relaxed">
                            Create a custom booking link from scratch with tailored availability days, modes (Online, In-Person, Phone), booking fees, and CRM pipeline routing.
                          </p>
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              ) : (
                /* Step 2: Calendly Meeting Selection */
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCreateModalStep("choose")}
                        className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition"
                        title="Back to options"
                      >
                        ←
                      </button>
                      <h3 className="text-base font-bold text-gray-900">Select Calendly Meeting Link</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCreateModalOpen(false)}
                      className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition"
                    >
                      ✕
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 mb-4 pl-6">
                    Pick a meeting link from your Calendly account to add to your organization booking links.
                  </p>

                  {!isCalendlyConnected ? (
                    <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-5 text-center">
                      <CalendlyIcon className="w-10 h-10 mx-auto mb-2 text-[#0B6E4F]" />
                      <h4 className="text-sm font-semibold text-gray-900 mb-1">Connect Calendly Account</h4>
                      <p className="text-xs text-gray-600 mb-4 max-w-sm mx-auto">
                        Connect your organization’s Calendly account to load your active meeting links.
                      </p>
                      <button
                        type="button"
                        onClick={handleConnectCalendly}
                        disabled={connectCalendly.isPending}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#0B6E4F] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#095a41] transition disabled:opacity-50"
                      >
                        {connectCalendly.isPending ? "Connecting..." : "Connect Calendly Now"}
                      </button>
                    </div>
                  ) : loadingEventTypes ? (
                    <div className="flex flex-col items-center justify-center py-10">
                      <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#0B6E4F] border-t-transparent mb-2" />
                      <p className="text-xs text-gray-500">Loading your Calendly event links...</p>
                    </div>
                  ) : (
                    <div>
                      {/* Section header with Create Availability CTA */}
                      <div className="flex items-center justify-between mb-3">
                        <p className="text-[11px] text-gray-500">
                          {calendlyEventTypes.length > 0
                            ? `${calendlyEventTypes.length} schedule${calendlyEventTypes.length !== 1 ? 's' : ''} found`
                            : 'No schedules yet'}
                        </p>
                        <button
                          type="button"
                          onClick={() => setAvailabilityEditorEvent(null)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B6E4F] bg-blue-50/60 px-3 py-1.5 text-[11px] font-semibold text-[#0B6E4F] hover:bg-blue-100 transition"
                        >
                          <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="none" stroke="currentColor">
                            <path d="M10 4v12M4 10h12" strokeWidth="2" strokeLinecap="round" />
                          </svg>
                          Create Availability
                        </button>
                      </div>

                      <div className="max-h-64 overflow-y-auto space-y-2 pr-1 mb-5">
                        {/* Main Page Option */}
                        {calendlyStatus?.schedulingUrl && (
                          <label
                            onClick={() => setSelectedCalendlyUri("__main__")}
                            className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition ${
                              selectedCalendlyUri === "__main__"
                                ? "border-[#0B6E4F] bg-blue-50/60 ring-1 ring-[#0B6E4F]"
                                : "border-gray-200 bg-white hover:bg-gray-50"
                            }`}
                          >
                            <input
                              type="radio"
                              name="calendly-link"
                              checked={selectedCalendlyUri === "__main__"}
                              onChange={() => setSelectedCalendlyUri("__main__")}
                              className="mt-1 h-4 w-4 text-[#0B6E4F] focus:ring-[#0B6E4F]"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-gray-900 truncate">
                                  Main Scheduling Page
                                </span>
                                <span className="rounded bg-blue-100 text-blue-800 px-1.5 py-0.5 text-[10px] font-medium">
                                  All Events
                                </span>
                              </div>
                              <p className="text-[11px] text-gray-500 font-mono truncate mt-0.5">
                                {calendlyStatus.schedulingUrl}
                              </p>
                            </div>
                          </label>
                        )}

                        {/* Event Types */}
                        {calendlyEventTypes.length === 0 && !calendlyStatus?.schedulingUrl ? (
                          <div className="rounded-xl border border-dashed border-blue-200 bg-blue-50/40 p-5 text-center">
                            <svg className="w-8 h-8 mx-auto mb-2 text-[#0B6E4F]/40" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                            <p className="text-xs text-gray-500 mb-2">No Calendly schedules found.</p>
                            <button
                              type="button"
                              onClick={() => setAvailabilityEditorEvent(null)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B6E4F] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#095a41] transition"
                            >
                              <svg className="w-3 h-3" viewBox="0 0 20 20" fill="none" stroke="currentColor">
                                <path d="M10 4v12M4 10h12" strokeWidth="2" strokeLinecap="round" />
                              </svg>
                              Create your first availability
                            </button>
                          </div>
                        ) : (
                          calendlyEventTypes.map((et) => {
                            const isSelected = selectedCalendlyUri === et.uri;
                            const isAlreadyAdded = (links || []).some(
                              (l) => l.onlineSettings?.meetingLink === et.scheduling_url
                            );

                            return (
                              <div
                                key={et.uri}
                                className={`rounded-xl border p-3 transition ${
                                  isSelected
                                    ? "border-[#0B6E4F] bg-blue-50/60 ring-1 ring-[#0B6E4F]"
                                    : "border-gray-200 bg-white hover:bg-gray-50"
                                }`}
                              >
                                <label className="flex items-start gap-3 cursor-pointer" onClick={() => setSelectedCalendlyUri(et.uri)}>
                                  <input
                                    type="radio"
                                    name="calendly-link"
                                    checked={isSelected}
                                    onChange={() => setSelectedCalendlyUri(et.uri)}
                                    className="mt-1 h-4 w-4 text-[#0B6E4F] focus:ring-[#0B6E4F]"
                                  />
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between mb-0.5">
                                      <span className="text-xs font-bold text-gray-900 truncate">
                                        {et.name}
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        <span className="rounded bg-gray-100 text-gray-700 px-1.5 py-0.5 text-[10px] font-medium">
                                          ⏱ {et.duration}m
                                        </span>
                                        {isAlreadyAdded && (
                                          <span className="rounded bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 text-[9px] font-semibold">
                                            Added
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <p className="text-[11px] text-gray-500 font-mono truncate">
                                      {et.scheduling_url}
                                    </p>
                                  </div>
                                </label>
                                {/* Per-event edit availability button */}
                                {isSelected && (
                                  <div className="mt-2 pt-2 border-t border-blue-100 flex justify-end">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setAvailabilityEditorEvent(et);
                                      }}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B6E4F]/30 bg-white px-2.5 py-1 text-[10px] font-semibold text-[#0B6E4F] hover:bg-blue-50 transition"
                                    >
                                      <svg className="w-3 h-3" viewBox="0 0 20 20" fill="none" stroke="currentColor">
                                        <path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                                      </svg>
                                      Edit Availability
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                        <button
                          type="button"
                          onClick={() => setCreateModalStep("choose")}
                          className="rounded-lg border border-gray-200 px-3.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 transition"
                        >
                          Back
                        </button>
                        <button
                          type="button"
                          onClick={handleAddCalendlyLink}
                          disabled={!selectedCalendlyUri || isSavingCalendlyLink}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B6E4F] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#095a41] transition disabled:opacity-50"
                        >
                          {isSavingCalendlyLink ? "Adding..." : "Add to Booking Links"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Connect Calendly Modal */}
        {showCalendlyConnectModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <CalendlyIcon className="w-6 h-6 text-[#0B6E4F]" />
                  <h3 className="text-base font-semibold text-gray-900">Connect Calendly</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCalendlyConnectModal(false)}
                  className="text-gray-400 hover:text-gray-600 rounded-lg p-1 text-sm"
                >
                  ✕
                </button>
              </div>

              <p className="text-xs text-gray-600 mb-4 leading-relaxed">
                Connect your organization’s Calendly account to easily copy and send booking links to clients.
                When clients schedule through Calendly, appointments will automatically appear in your
                Organization Calendar and CRM pipeline.
              </p>

              <div className="rounded-xl bg-blue-50 border border-blue-100 p-3 mb-5">
                <ul className="text-xs text-blue-900 space-y-1.5 list-disc list-inside">
                  <li>One-click copy for all active Calendly event types</li>
                  <li>Instant synchronization of scheduled meetings</li>
                  <li>Automatic CRM lead and contact association</li>
                </ul>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCalendlyConnectModal(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConnectCalendly}
                  disabled={connectCalendly.isPending}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0B6E4F] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#095a41] transition disabled:opacity-50"
                >
                  {connectCalendly.isPending ? "Connecting..." : "Connect Calendly Account"}
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Calendly Availability Editor Modal */}
        {availabilityEditorEvent !== undefined && (
          <CalendlyAvailabilityModal
            orgId={orgId}
            eventType={availabilityEditorEvent}
            onClose={() => setAvailabilityEditorEvent(undefined)}
            onSaved={handleCalendlyAvailabilitySaved}
          />
        )}
      </div>
    );
  }

  // ─── Edit/Create Form ────────────────────────────────────────────────
  const modeChecked = (name: string) =>
    (editing.mode || []).find((m) => m.name.toLowerCase() === name.toLowerCase())?.checked ?? false;

  const toggleMode = (name: string) => {
    const current = editing.mode || DEFAULT_MODES.map((m) => ({ ...m }));
    updateField(
      "mode",
      current.map((m) =>
        m.name.toLowerCase() === name.toLowerCase() ? { ...m, checked: !m.checked } : m,
      ),
    );
  };

  const customDays = Array.isArray(editing.days) ? editing.days : [];
  const pipelineList = Array.isArray(pipelines) ? pipelines : [];
  const selectedPipeline = pipelineList.find((pipeline: any) => pipeline.id === editing.crmSettings?.pipelineId);
  const selectedStageExists = Boolean(
    selectedPipeline?.stages?.some((stage: any) => stage.id === editing.crmSettings?.stageId),
  );

  const toggleDay = (day: string) => {
    const exists = customDays.find((d) => d.day.toLowerCase() === day.toLowerCase());
    if (exists) {
      updateField(
        "days",
        customDays.map((d) =>
          d.day.toLowerCase() === day.toLowerCase() ? { ...d, checked: !d.checked } : d,
        ),
      );
    } else {
      updateField("days", [
        ...customDays,
        { day, checked: true, startTime: "09:00", endTime: "17:00" },
      ]);
    }
  };

  const updateDayTime = (day: string, field: "startTime" | "endTime", value: string) => {
    updateField(
      "days",
      customDays.map((d) =>
        d.day.toLowerCase() === day.toLowerCase() ? { ...d, [field]: value } : d,
      ),
    );
  };

  const getDayData = (day: string) =>
    customDays.find((d) => d.day.toLowerCase() === day.toLowerCase());

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={cancelEdit}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 hover:border-[#0B6E4F]/40 transition"
          >
            ← Back
          </button>
          <h2 className="text-lg font-semibold text-gray-900">
            {editing._id ? "Edit Booking Link" : "New Booking Link"}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={cancelEdit}
            className="px-4 py-2 rounded-lg text-sm border border-gray-200 text-gray-700 hover:bg-gray-50 transition"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saveMutation.isPending}
            className="bg-warning text-white px-5 py-2 rounded-lg text-sm font-medium shadow-sm hover:opacity-90 transition disabled:opacity-50"
          >
            {saveMutation.isPending ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left Column: Basic + Modes */}
        <div className="space-y-4">
          {/* Basic Info */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Basic Info</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Title *</label>
                <input
                  type="text"
                  value={editing.title || ""}
                  onChange={(e) => {
                    updateField("title", e.target.value);
                    if (!editing._id && !editing.slug) {
                      updateField("slug", autoSlug(e.target.value));
                    }
                  }}
                  placeholder="e.g. 30 Minute Discovery Call"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Description</label>
                <textarea
                  value={editing.description || ""}
                  onChange={(e) => updateField("description", e.target.value)}
                  placeholder="Brief description for your clients"
                  rows={2}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition resize-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">URL Slug</label>
                <div className="flex items-center rounded-lg border border-gray-200 overflow-hidden">
                  <span className="bg-gray-50 px-3 py-2 text-xs text-gray-400 border-r border-gray-200 shrink-0">
                    /book/…?link=
                  </span>
                  <input
                    type="text"
                    value={editing.slug || ""}
                    onChange={(e) =>
                      updateField(
                        "slug",
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9-]/g, "-")
                          .replace(/-+/g, "-"),
                      )
                    }
                    className="flex-1 px-3 py-2 text-sm focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-gray-600">Active</label>
                <button
                  type="button"
                  onClick={() => updateField("isActive", !editing.isActive)}
                  className={`relative h-6 w-11 rounded-full transition ${
                    editing.isActive ? "bg-warning" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      editing.isActive ? "translate-x-5" : ""
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Duration & Slots */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Duration & Capacity</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Duration</label>
                <div className="flex flex-wrap gap-2">
                  {DURATION_OPTIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => updateField("duration", d)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        editing.duration === d
                          ? "bg-warning text-white shadow-sm"
                          : "border border-gray-200 text-gray-700 hover:border-[#0B6E4F]/40"
                      }`}
                    >
                      {d}min
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Slots per time (max concurrent bookings)
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={editing.slotsPerTime || 1}
                  onChange={(e) => updateField("slotsPerTime", Math.max(1, Number(e.target.value) || 1))}
                  className="w-24 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition"
                />
              </div>
            </div>
          </div>

          {/* Modes */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Appointment Modes</h3>
            <div className="space-y-2">
              {["Online", "In Person", "Phone"].map((name) => (
                <label
                  key={name}
                  className="flex items-center gap-3 rounded-lg border border-gray-200 px-3 py-2.5 cursor-pointer hover:border-[#0B6E4F]/40 transition"
                >
                  <input
                    type="checkbox"
                    checked={modeChecked(name)}
                    onChange={() => toggleMode(name)}
                    className="h-4 w-4 accent-[#0B6E4F] rounded"
                  />
                  <span className="text-sm text-gray-700">{name}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Online + Payment + Location + Availability */}
        <div className="space-y-4">
          {/* Online Settings */}
          {modeChecked("Online") && (
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Online Settings</h3>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Link Type</label>
                  <div className="flex gap-2">
                    {["auto", "custom"].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() =>
                          updateField("onlineSettings", {
                            ...editing.onlineSettings,
                            linkType: t,
                          })
                        }
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition capitalize ${
                          (editing.onlineSettings?.linkType || "auto") === t
                            ? "bg-warning text-white shadow-sm"
                            : "border border-gray-200 text-gray-700 hover:border-[#0B6E4F]/40"
                        }`}
                      >
                        {t === "auto" ? "Platform (People Power)" : "Custom Link"}
                      </button>
                    ))}
                  </div>
                </div>
                {editing.onlineSettings?.linkType === "custom" && (
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Meeting Link
                    </label>
                    <input
                      type="url"
                      value={editing.onlineSettings?.meetingLink || ""}
                      onChange={(e) =>
                        updateField("onlineSettings", {
                          ...editing.onlineSettings,
                          meetingLink: e.target.value,
                        })
                      }
                      placeholder="https://meet.google.com/..."
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition"
                    />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Buffer (min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editing.onlineSettings?.meetingBuffer || 0}
                      onChange={(e) =>
                        updateField("onlineSettings", {
                          ...editing.onlineSettings,
                          meetingBuffer: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Notice Period (min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editing.onlineSettings?.noticePeriod || 0}
                      onChange={(e) =>
                        updateField("onlineSettings", {
                          ...editing.onlineSettings,
                          noticePeriod: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Payment */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Payment</h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-gray-600">Require payment</label>
                <button
                  type="button"
                  onClick={() =>
                    updateField("paymentSettings", {
                      ...editing.paymentSettings,
                      requirePayment: !editing.paymentSettings?.requirePayment,
                    })
                  }
                  className={`relative h-6 w-11 rounded-full transition ${
                    editing.paymentSettings?.requirePayment ? "bg-warning" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      editing.paymentSettings?.requirePayment ? "translate-x-5" : ""
                    }`}
                  />
                </button>
              </div>
              {editing.paymentSettings?.requirePayment && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">
                        Amount
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={paymentAmountInput}
                        onChange={(e) => handlePaymentAmountChange(e.target.value)}
                        placeholder="Enter amount"
                        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">
                        Currency
                      </label>
                      <select
                        value={editing.paymentSettings?.paymentCurrency || billingCurrency}
                        disabled
                        onChange={(e) =>
                          updateField("paymentSettings", {
                            ...editing.paymentSettings,
                            paymentCurrency: e.target.value,
                          })
                        }
                        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition"
                      >
                        <option value={billingCurrency}>{billingCurrency}</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Payment Description
                    </label>
                    <input
                      type="text"
                      value={editing.paymentSettings?.paymentDescription || ""}
                      onChange={(e) =>
                        updateField("paymentSettings", {
                          ...editing.paymentSettings,
                          paymentDescription: e.target.value,
                        })
                      }
                      placeholder="e.g. Consultation fee"
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition"
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Location */}
          {modeChecked("In Person") && (
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Location</h3>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Address</label>
                  <input
                    type="text"
                    value={editing.location || ""}
                    onChange={(e) => updateField("location", e.target.value)}
                    placeholder="e.g. 123 Main St, Lagos"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Room</label>
                  <input
                    type="text"
                    value={editing.room || ""}
                    onChange={(e) => updateField("room", e.target.value)}
                    placeholder="e.g. Conference Room A"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">CRM Routing</h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-gray-600">Create lead from bookings</label>
                <button
                  type="button"
                  onClick={() =>
                    updateField("crmSettings", {
                      ...editing.crmSettings,
                      createLead: !editing.crmSettings?.createLead,
                    })
                  }
                  className={`relative h-6 w-11 rounded-full transition ${
                    editing.crmSettings?.createLead ? "bg-warning" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      editing.crmSettings?.createLead ? "translate-x-5" : ""
                    }`}
                  />
                </button>
              </div>

              {editing.crmSettings?.createLead && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Pipeline</label>
                    <select
                      value={editing.crmSettings?.pipelineId || ""}
                      onChange={(e) =>
                        updateField("crmSettings", {
                          ...editing.crmSettings,
                          pipelineId: e.target.value || null,
                          stageId: null,
                          contactTypeId: e.target.value || null,
                        })
                      }
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition"
                    >
                      <option value="">Select pipeline</option>
                      {pipelineList.map((pipeline: any) => (
                        <option key={pipeline.id} value={pipeline.id}>
                          {pipeline.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Appointment stage</label>
                    <select
                      value={editing.crmSettings?.stageId || ""}
                      disabled={!selectedPipeline}
                      onChange={(e) =>
                        updateField("crmSettings", {
                          ...editing.crmSettings,
                          stageId: e.target.value || null,
                        })
                      }
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F] transition disabled:bg-gray-50"
                    >
                      <option value="">Use first stage if missing</option>
                      {(selectedPipeline?.stages || []).map((stage: any) => (
                        <option key={stage.id} value={stage.id}>
                          {stage.name}
                        </option>
                      ))}
                    </select>
                    {editing.crmSettings?.stageId && !selectedStageExists ? (
                      <p className="mt-1 text-[11px] text-amber-700">
                        This saved stage is no longer in the selected pipeline. New leads will use the first stage.
                      </p>
                    ) : (
                      <p className="mt-1 text-[11px] text-gray-500">
                        Bookings always create or update the contact. Lead creation uses this route.
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Availability */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Availability</h3>
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="availabilityType"
                    checked={!useCustomDays}
                    onChange={() => {
                      setUseCustomDays(false);
                      updateField("days", []);
                    }}
                    className="accent-[#0B6E4F]"
                  />
                  <span className="text-sm text-gray-700">Use organization availability</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="availabilityType"
                    checked={useCustomDays}
                    onChange={() => setUseCustomDays(true)}
                    className="accent-[#0B6E4F]"
                  />
                  <span className="text-sm text-gray-700">Custom for this link</span>
                </label>
              </div>
              {useCustomDays && (
                <div className="space-y-2">
                  {DEFAULT_DAYS.map((day) => {
                    const dayData = getDayData(day);
                    const isChecked = dayData?.checked ?? false;
                    return (
                      <div key={day} className="flex items-center gap-3">
                        <label className="flex items-center gap-2 w-28 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleDay(day)}
                            className="h-4 w-4 accent-[#0B6E4F] rounded"
                          />
                          <span className="text-xs text-gray-700">{day}</span>
                        </label>
                        {isChecked && (
                          <div className="flex items-center gap-2">
                            <input
                              type="time"
                              value={dayData?.startTime || "09:00"}
                              onChange={(e) => updateDayTime(day, "startTime", e.target.value)}
                              className="rounded border border-gray-200 px-2 py-1 text-xs focus:outline-none focus:border-[#0B6E4F]"
                            />
                            <span className="text-xs text-gray-400">to</span>
                            <input
                              type="time"
                              value={dayData?.endTime || "17:00"}
                              onChange={(e) => updateDayTime(day, "endTime", e.target.value)}
                              className="rounded border border-gray-200 px-2 py-1 text-xs focus:outline-none focus:border-[#0B6E4F]"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AppointmentLinkBuilder;
