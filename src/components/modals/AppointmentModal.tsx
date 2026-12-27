import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { useRouter } from "next/router";
import axios from 'axios';
import { SERVER_URL } from 'utils/constants';
import { useRecoilValue } from 'recoil';
import { UserAtom } from 'atoms/UserAtom';
import { useActiveProfile } from "@/hooks/use-active-profile";
import DatePicker from 'react-date-picker';
import 'react-date-picker/dist/DatePicker.css';
import 'react-calendar/dist/Calendar.css';
import { format, isBefore, startOfDay } from 'date-fns';
import TimezoneSelectField from "@/components/ui/timezone-select-field";
import { getClientTimeZone } from "@/utils/timezone";
import { usePaystackPayment } from "react-paystack";
import {
    formatAppointmentCurrency,
    generateAppointmentPaymentReference,
    PAYSTACK_PUBLIC_KEY,
} from "@/lib/appointment-payment";

const dayMapping = {
    "sunday": 0,
    "sun": 0,
    "monday": 1,
    "mon": 1,
    "tuesday": 2,
    "tue": 2,
    "tues": 2,
    "wednesday": 3,
    "wed": 3,
    "thursday": 4,
    "thu": 4,
    "thur": 4,
    "thurs": 4,
    "friday": 5,
    "fri": 5,
    "saturday": 6,
    "sat": 6,
};

const SLOT_STEP_MINUTES = 30;
const PLATFORM_MEETING_PROVIDER = "experthub";
const APPOINTMENT_MODE_OPTIONS = ["online", "in person", "phone"] as const;

type AppointmentLeadRecipient = {
    name?: string;
    email?: string;
    phone?: string;
    platformUserId?: string;
    whatsappConversationId?: string;
};

type AppointmentModalProps = {
    open: boolean;
    handleClick: any;
    to?: any;
    data?: any;
    opportunityId?: string;
    leadRecipient?: AppointmentLeadRecipient;
    externalChannelAvailability?: {
        email?: boolean;
        sms?: boolean;
        whatsapp?: boolean;
    };
    onBooked?: () => void | Promise<void>;
};

const AppointmentModal = ({
    open,
    handleClick,
    to,
    data,
    opportunityId,
    leadRecipient,
    externalChannelAvailability,
    onBooked,
}: AppointmentModalProps) => {
    // helper to normalize id values (string | string[] | number | undefined) to string
    const normalizeId = (v: any) => {
        if (Array.isArray(v)) return v[0] ? String(v[0]) : '';
        if (v === undefined || v === null) return '';
        return String(v);
    }
    const { activeProfile } = useActiveProfile();
    const actingOrgId = useMemo(() => {
        if (activeProfile?.type === "org" && activeProfile?.id) return normalizeId(activeProfile.id);
        return "";
    }, [activeProfile?.id, activeProfile?.type]);
    const [steps, setSteps] = useState(0)
    const [location, setLocation] = useState(data?.location || '')
    const [room, setRoom] = useState(data?.room || '')
    const [mode, setMode] = useState(data?.mode || "")
    const [category, setCategory] = useState(data?.category || "")
    const [reason, setReason] = useState(data?.reason || "")
    const [date, setDate] = useState(data?.date || "")
    const [time, setTime] = useState(data?.time || "")
    const [loading, setLoading] = useState(false);
    const [phone, setPhone] = useState("");
    const router = useRouter()
    const user = useRecoilValue(UserAtom);
    const normalizedToId = useMemo(() => normalizeId(to), [to]);
    const availabilityOwnerOrgId = normalizedToId;

    const [meetingHost, setMeetingHost] = useState<"me" | "them">("them");
    const [meetingProvider, setMeetingProvider] = useState<string>("");

    const [availabilityData, setAvailabilityData] = useState<any>();
    const [availabilityLoading, setAvailabilityLoading] = useState(false);
    const [availabilityLoadError, setAvailabilityLoadError] = useState<string>("");
    const [availableSlots, setAvailableSlots] = useState<string[]>([]);
    const [dateError, setDateError] = useState<string>("");
    const todayStart = startOfDay(new Date());
    const isEditing = Boolean(data);
    const [selectedTimezone, setSelectedTimezone] = useState<string>("");
    const [pendingPayment, setPendingPayment] = useState<any>(null);
    const [selectedExternalChannels, setSelectedExternalChannels] = useState<Array<"email" | "sms" | "whatsapp">>([]);
    const selectionDraftRef = useRef({
        category: "",
        reason: "",
        date: "",
        time: "",
        mode: "",
    });

    const normalizedOpportunityId = useMemo(() => normalizeId(opportunityId), [opportunityId]);
    const isLeadAttachmentFlow = Boolean(normalizedOpportunityId);
    const paymentSettings = availabilityData?.paymentSettings || {};
    const appointmentPaymentRequired = !isLeadAttachmentFlow && !!paymentSettings?.requirePayment && Number(paymentSettings?.paymentAmount) > 0;
    const isPlatformLeadRecipient = isLeadAttachmentFlow && Boolean(String(leadRecipient?.platformUserId || "").trim());
    const isExternalLeadRecipient = isLeadAttachmentFlow && !String(leadRecipient?.platformUserId || "").trim();
    const availableExternalChannels = useMemo(() => {
        if (!isExternalLeadRecipient) return [] as Array<"email" | "sms" | "whatsapp">;
        const channels: Array<"email" | "sms" | "whatsapp"> = [];
        if (externalChannelAvailability?.email && String(leadRecipient?.email || "").trim()) channels.push("email");
        if (externalChannelAvailability?.sms && String(leadRecipient?.phone || "").trim()) channels.push("sms");
        if (
            externalChannelAvailability?.whatsapp &&
            String(leadRecipient?.phone || "").trim() &&
            String(leadRecipient?.whatsappConversationId || "").trim()
        ) {
            channels.push("whatsapp");
        }
        return channels;
    }, [externalChannelAvailability?.email, externalChannelAvailability?.sms, externalChannelAvailability?.whatsapp, isExternalLeadRecipient, leadRecipient?.email, leadRecipient?.phone, leadRecipient?.whatsappConversationId]);

    const paystackConfig = useMemo(() => ({
        reference: pendingPayment?.reference || new Date().getTime().toString(),
        email: pendingPayment?.email || user?.email || "customer@peoplespower.live",
        amount: Math.round(Number(pendingPayment?.paymentAmount || 0) * 100),
        publicKey: PAYSTACK_PUBLIC_KEY,
        metadata: {
            type: "appointment_booking",
            appointmentId: pendingPayment?.appointmentId || "",
            orgId: pendingPayment?.orgId || "",
            source: "internal-appointment-modal",
            purpose: pendingPayment?.paymentDescription || "Appointment booking",
            name: user?.name || "Appointment Booker",
        },
    }), [pendingPayment, user?.email, user?.name]);
    const initializePayment = usePaystackPayment(paystackConfig as any);

    useEffect(() => {
        if (!open) return;
        setSteps(0);
        setSelectedTimezone(String(data?.timezone || getClientTimeZone() || "UTC"));
        setSelectedExternalChannels([]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, data?.timezone]);

    useEffect(() => {
        selectionDraftRef.current = { category, reason, date, time, mode };
    }, [category, reason, date, time, mode]);

    useEffect(() => {
        setSelectedExternalChannels((current) => current.filter((channel) => availableExternalChannels.includes(channel)));
    }, [availableExternalChannels]);

    const parseTimeToMinutes = (value?: string) => {
        if (!value) return null;
        const parts = value.split(":").map((p) => parseInt(p, 10));
        if (parts.some((n) => Number.isNaN(n))) return null;
        const [h, m] = parts;
        return h * 60 + (m || 0);
    };

    const minutesToTime = (minutes: number) => {
        const h = Math.floor(minutes / 60);
        const m = minutes % 60;
        return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    };

    const getDayName = (inputDate: string) => {
        const dateObj = new Date(`${inputDate}T00:00:00`);
        const dayIndex = dateObj.getDay();
        const match = Object.entries(dayMapping).find(([, idx]) => idx === dayIndex);
        return match ? match[0] : undefined;
    };

    const normalizeAvailabilityDays = (raw: any) => {
        if (!Array.isArray(raw)) return [];
        return raw.map((day) => ({
            ...day,
            day: typeof day?.day === "string" ? day.day.trim().toLowerCase() : day?.day,
            checked: Boolean(day?.checked),
        }));
    };

    const normalizedDays = useMemo(() => normalizeAvailabilityDays(availabilityData?.days), [availabilityData]);

    const allowedDayIndexes = useMemo(() => {
        if (!normalizedDays.length) return [];
        return normalizedDays
            .filter((d: any) => d?.checked)
            .map((d: any) => dayMapping[String(d.day) as keyof typeof dayMapping])
            .filter((d: any) => typeof d === "number");
    }, [normalizedDays]);

    const hasCheckedDays = useMemo(() => normalizedDays.some((d: any) => d?.checked), [normalizedDays]);

    const handleDateChange = (value: Date | null) => {
        if (!value) {
            selectionDraftRef.current.date = "";
            setDate("");
            return;
        }
        const selected = startOfDay(value);
        if (isBefore(selected, todayStart)) {
            selectionDraftRef.current.date = "";
            setDate("");
            setDateError("Please choose a future date.");
            return;
        }
        const nextDate = format(selected, "yyyy-MM-dd");
        selectionDraftRef.current.date = nextDate;
        setDate(nextDate);
    };

    useEffect(() => {
        if (availabilityOwnerOrgId) {
            setAvailabilityLoading(true);
            setAvailabilityLoadError("");
            axios.get(`${SERVER_URL}/api/v5/organization/get-availability`, {
                params: { orgId: availabilityOwnerOrgId },
                ...(actingOrgId
                    ? {
                        headers: {
                            "x-acting-as": `org:${actingOrgId}`,
                        },
                    }
                    : {}),
            })
                .then(res => {
                    setAvailabilityData(res.data);
                })
                .catch(err => {
                    console.log(err);
                    setAvailabilityLoadError("Could not load this organization's availability.");
                })
                .finally(() => {
                    setAvailabilityLoading(false);
                });
        } else {
            setAvailabilityData(undefined);
            setAvailabilityLoading(false);
        }
    }, [actingOrgId, availabilityOwnerOrgId])

    const rawAvailabilityModes: string[] = useMemo(() => {
        const raw = availabilityData?.mode;
        const normalizeName = (value: unknown) => {
            const v = String(value || "").trim().toLowerCase();
            if (!v) return "";
            if (v === "in_person" || v === "in-person" || v === "inperson") return "in person";
            return v;
        };
        if (typeof raw === "string") {
            const trimmed = raw.trim();
            if (
                (trimmed.startsWith("[") && trimmed.endsWith("]")) ||
                (trimmed.startsWith("{") && trimmed.endsWith("}"))
            ) {
                try {
                    const parsed = JSON.parse(trimmed);
                    if (Array.isArray(parsed)) {
                        return parsed
                            .filter((m: any) => (typeof m === "string" ? true : Boolean(m?.checked ?? true)))
                            .map((m: any) => (typeof m === "string" ? m : m?.name))
                            .map((name: any) => normalizeName(name))
                            .filter(Boolean);
                    }
                    if (parsed && typeof parsed === "object") {
                        return Object.entries(parsed)
                            .filter(([, v]) => Boolean(v))
                            .map(([k]) => normalizeName(k))
                            .filter(Boolean);
                    }
                } catch {
                    // fall through
                }
            }
            const v = normalizeName(trimmed);
            return v ? [v] : [];
        }
        if (Array.isArray(raw)) {
            const list = raw
                .filter((m: any) => Boolean(m?.checked))
                .map((m: any) => String(m?.name || "").trim().toLowerCase())
                .filter(Boolean);
            if (list.length) return list.map((m) => normalizeName(m)).filter(Boolean);
        }

        // Backend sometimes returns `mode: []` even though other fields indicate what's enabled.
        const inferred: string[] = [];
        const online = availabilityData?.onlineSettings;
        const onlineEnabledExplicit = online?.enabled === true;
        const hasOnlineConfig =
            Boolean(online?.meetingLink) ||
            Boolean(online?.linkType) ||
            Boolean(online?.meetingProvider) ||
            Array.isArray(online?.allowedProviders) ||
            typeof online?.meetingDuration === "number" ||
            typeof online?.meetingBuffer === "number";
        if (onlineEnabledExplicit || hasOnlineConfig) inferred.push("online");
        if (availabilityData?.location || availabilityData?.room) inferred.push("in person");
        return inferred.map((m) => normalizeName(m)).filter(Boolean);
        return [];
    }, [availabilityData]);

    const resolvedOrgMode = useMemo(() => {
        const unique = Array.from(new Set(rawAvailabilityModes));
        const priority = ["online", "in person", "phone"];
        return priority.find((p) => unique.includes(p)) || unique[0] || "";
    }, [rawAvailabilityModes]);

    useEffect(() => {
        setLocation(data?.location || "");
        setRoom(data?.room || "");
        setMode(data?.mode || "");
        setCategory(data?.category || "");
        setReason(data?.reason || "");
        setDate(data?.date || "");
        setTime(data?.time || "");
    }, [data]);

    useEffect(() => {
        if (isEditing) return;
        if (mode) return;
        setMode(resolvedOrgMode || "online");
    }, [isEditing, mode, resolvedOrgMode]);

    const runInternalCrmConvert = async (payload: any, appointmentRef?: string) => {
        if (normalizedOpportunityId) return;
        try {
            const referenceId =
                appointmentRef ||
                `${payload.to}:${payload.date}:${payload.time}:${payload.from}`;
            const dueAt = payload.startAtLocal
                ? new Date(payload.startAtLocal).toISOString()
                : new Date(Date.now() + 24 * 60 * 60_000).toISOString();
            const { crmConvert } = await import("@/crm/crm-api");
            await crmConvert(String(payload.to), {
                orgId: String(payload.to),
                title: `Appointment: ${payload.category || "Booking"}`,
                nextStep: {
                    type: "appointment",
                    summary: "Attend discovery call",
                    owedBy: "us",
                    dueAt,
                },
                conversationLink: {
                    channel: "appointment",
                    externalThreadId: String(referenceId),
                    metadata: {
                        source: "in-app-appointment-modal",
                        category: payload.category,
                        reason: payload.reason,
                        date: payload.date,
                        time: payload.time,
                        mode: payload.mode,
                    },
                },
            });
        } catch (e) {
            console.debug("[CRM] auto-convert skipped/failed", e);
        }
    };

    const confirmInternalAppointmentPayment = async (reference: any) => {
        if (!pendingPayment?.appointmentId) return;
        const bookingAsOrg = Boolean(actingOrgId);
        const url = `${SERVER_URL}/api/v5/appointments/confirm-payment`;
        const res = await axios.post(
            url,
            {
                appointmentId: pendingPayment.appointmentId,
                reference: reference?.reference || pendingPayment.reference,
            },
            bookingAsOrg
                ? {
                    headers: {
                        "x-acting-as": `org:${actingOrgId}`,
                    },
                }
                : undefined,
        );
        const confirmedAppointment = res.data?.appointment || res.data;
        await runInternalCrmConvert(
            pendingPayment.bookingPayload,
            confirmedAppointment?._id || confirmedAppointment?.id || pendingPayment.appointmentId,
        );
        toast.success("Payment successful. Appointment confirmed!");
        setPendingPayment(null);
        await onBooked?.();
        handleClick();
    };

    const bookAppointment = async (appointmentData: any) => {
        try {
            if (!user?.id) {
                toast.error("Please sign in to book an appointment.");
                return;
            }
            const authUserId = normalizeId(user?.id);
            const bookingAsOrg = Boolean(actingOrgId);
            const actorId = bookingAsOrg ? actingOrgId : authUserId;
            if (!actorId) {
                toast.error("Missing booking actor.");
                return;
            }
            setLoading(true);
            // `to` is always the org being booked (modal `to` prop)
            const otherPartyId = normalizedToId || normalizeId(appointmentData.to);
            if (!otherPartyId) {
                toast.error("Missing booking target (to).");
                return;
            }
            const hostId = meetingHost === "me" ? actorId : otherPartyId;
            const tz = selectedTimezone || getClientTimeZone();
            const durationMinutes =
                typeof onlineSettings?.meetingDuration === "number" ? onlineSettings.meetingDuration : (appointmentData.duration ?? 60);
            const draft = selectionDraftRef.current;
            const effectiveCategory = appointmentData?.category || draft.category || "Enquiries";
            const effectiveReason = appointmentData?.reason ?? draft.reason ?? "";
            const effectiveDate = appointmentData?.date || draft.date || "";
            const effectiveTime = appointmentData?.time || draft.time || "";
            const effectiveMode = String(appointmentData?.mode || draft.mode || mode || resolvedOrgMode || "").toLowerCase();
            const startAtLocal = effectiveDate && effectiveTime ? `${effectiveDate}T${effectiveTime}:00` : undefined;
            const selectedMeetingProvider =
                effectiveMode === "online" && onlineLinkType !== "custom"
                    ? String(meetingProvider || onlineProvider || PLATFORM_MEETING_PROVIDER)
                    : "";
            const isPlatformMeetingProvider = selectedMeetingProvider.toLowerCase() === PLATFORM_MEETING_PROVIDER;

            const payload = {
                ...appointmentData,
                category: effectiveCategory,
                reason: effectiveReason,
                date: effectiveDate,
                time: effectiveTime,
                mode: effectiveMode || undefined,
                // backend overwrites `from` anyway; keep it explicit for clarity
                from: actorId,
                // `to` must be the org being booked
                to: otherPartyId,
                phone: phone || undefined,
                country: user?.country || undefined,
                meetingHostId: effectiveMode === "online" ? hostId : undefined,
                meetingProvider: effectiveMode === "online" && onlineLinkType !== "custom" ? selectedMeetingProvider : undefined,
                createMeetingLink: effectiveMode === "online" && onlineLinkType !== "custom" ? !isPlatformMeetingProvider : undefined,
                timezone: tz || undefined,
                startAtLocal: startAtLocal || undefined,
                durationMinutes: startAtLocal ? durationMinutes : undefined,
                opportunityId: normalizedOpportunityId || undefined,
                externalNotificationChannels: isExternalLeadRecipient ? selectedExternalChannels : undefined,
                whatsappConversationId: isExternalLeadRecipient ? String(leadRecipient?.whatsappConversationId || "").trim() || undefined : undefined,
            };

            if (!payload.from || !payload.to) {
                toast.error('Missing required participant ids (from/to)');
                return;
            }
            if (!payload.mode) {
                toast.error('Appointment mode is not configured for this organization yet.');
                return;
            }
            if (!payload.category) {
                toast.error('Please select an appointment category');
                return;
            }
            if (!payload.date) {
                toast.error('Please select a date');
                return;
            }
            if (!payload.time) {
                toast.error('Please select a time slot');
                return;
            }
            if (payload.mode === "online") {
                if (!payload.meetingHostId) {
                    toast.error("Please choose who hosts the online meeting.");
                    return;
                }
                if (onlineLinkType !== "custom" && !payload.meetingProvider) {
                    toast.error("Please select a meeting provider.");
                    return;
                }
            }
            if (payload.date && payload.time) {
                const selectedDateTime = new Date(`${payload.date}T${payload.time}`);
                if (Number.isFinite(selectedDateTime.getTime()) && selectedDateTime < new Date()) {
                    toast.error('Please choose a future time');
                    return;
                }
            }
            if (availabilityData?.days?.length && availableSlots.length === 0) {
                toast.error('No available time slots for the selected date');
                return;
            }
            if (availableSlots.length > 0 && !availableSlots.includes(payload.time)) {
                toast.error('Selected time is outside availability. Please choose a listed slot.');
                return;
            }
            if (payload.mode === "phone" && !phone) {
                toast.error('Please provide a phone number for phone appointments');
                return;
            }
            if (isExternalLeadRecipient && selectedExternalChannels.length === 0) {
                toast.error("Select at least one notification channel for this lead.");
                return;
            }
            if (dateError) {
                toast.error(dateError);
                return;
            }

            const requestConfig = bookingAsOrg ? {
                headers: {
                    "x-acting-as": `org:${actingOrgId}`,
                },
            } : undefined;

            if (appointmentPaymentRequired) {
                const response = await axios.post(
                    `${SERVER_URL}/api/v5/appointments/initiate-payment`,
                    payload,
                    requestConfig,
                );
                const payment = response.data?.payment || {};
                const appointment = response.data?.appointment || {};
                setPendingPayment({
                    appointmentId: payment.appointmentId || appointment?._id || appointment?.id,
                    orgId: payload.to,
                    email: user?.email || "customer@peoplespower.live",
                    paymentAmount: Number(payment.paymentAmount || 0),
                    paymentCurrency: payment.paymentCurrency || "NGN",
                    paymentDescription: payment.paymentDescription || "Appointment booking fee",
                    gateway: payment.gateway || "paystack",
                    checkoutUrl: payment.checkoutUrl || "",
                    holdExpiresAt: payment.holdExpiresAt || null,
                    reference: generateAppointmentPaymentReference(
                        String(payload.to || ""),
                        String(payment.appointmentId || appointment?._id || appointment?.id || ""),
                    ),
                    bookingPayload: payload,
                });
                toast.info("Appointment slot reserved. Complete payment to confirm it.");
                if (String(payment.gateway || "").toLowerCase() === "stripe" && payment.checkoutUrl) {
                    window.location.href = String(payment.checkoutUrl);
                }
                return;
            }

            const url = `${SERVER_URL}/api/v5/appointments/book`;
            console.debug("[AppointmentModal] booking appointment", { url, payload });
            await axios.post(url, payload, requestConfig);
            toast.success('Appointment booked successfully!');
            await runInternalCrmConvert(payload);
            await onBooked?.();
            handleClick();
        } catch (error: any) {
            const status = error?.response?.status;
            const serverMsg =
                error?.response?.data?.message ||
                error?.response?.data?.error ||
                (typeof error?.response?.data === "string" ? error.response.data : null);
            const clientMsg = error?.message;
            console.error("[AppointmentModal] booking failed", { status, serverMsg, clientMsg, error });
            toast.error(serverMsg ? String(serverMsg) : (status ? `Failed to book appointment (HTTP ${status})` : 'Failed to book appointment'));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        setDateError("");
        if (!date || !availabilityData?.days?.length) {
            setAvailableSlots([]);
            return;
        }

        const dayName = getDayName(date);
        const dayConfig = normalizedDays.find((d: any) => d?.day === dayName);
        if (!dayConfig || !dayConfig.checked) {
            setAvailableSlots([]);
            setDateError("No availability for the selected day.");
            return;
        }

        const normalizeSlotForUi = (value: any) => {
            const trimmed = String(value || "").trim();
            const match = trimmed.match(/\b\d{2}:\d{2}\b/);
            return match ? match[0] : "";
        };
        const rawSlots = dayConfig?.slots || dayConfig?.timeSlots || dayConfig?.availableTimes;
        if (Array.isArray(rawSlots) && rawSlots.length > 0) {
            const slots = Array.from(new Set(rawSlots.map(normalizeSlotForUi).filter(Boolean))).sort();
            if (slots.length === 0) {
                setAvailableSlots([]);
                setDateError("Availability is not configured with valid time slots.");
                return;
            }
            setAvailableSlots(slots);
            if (time && !slots.includes(time)) setTime("");
            return;
        }

        const rawWindows = dayConfig?.windows || dayConfig?.timeWindows || dayConfig?.availabilityWindows;
        if (Array.isArray(rawWindows) && rawWindows.length > 0) {
            const slots: string[] = [];
            for (const w of rawWindows) {
                const startMinutes = parseTimeToMinutes(normalizeSlotForUi(w?.startTime));
                const endMinutes = parseTimeToMinutes(normalizeSlotForUi(w?.endTime));
                if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) continue;
                for (let m = startMinutes; m + SLOT_STEP_MINUTES <= endMinutes; m += SLOT_STEP_MINUTES) {
                    slots.push(minutesToTime(m));
                }
            }
            const unique = Array.from(new Set(slots)).sort();
            if (unique.length === 0) {
                setAvailableSlots([]);
                setDateError("Availability is not configured with valid time windows.");
                return;
            }
            setAvailableSlots(unique);
            if (time && !unique.includes(time)) setTime("");
            return;
        }

        const startMinutes = parseTimeToMinutes(dayConfig.startTime);
        const endMinutes = parseTimeToMinutes(dayConfig.endTime);
        if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
            setAvailableSlots([]);
            setDateError("Availability is not configured with a valid time window.");
            return;
        }

        const slots: string[] = [];
        for (let m = startMinutes; m + SLOT_STEP_MINUTES <= endMinutes; m += SLOT_STEP_MINUTES) {
            slots.push(minutesToTime(m));
        }
        setAvailableSlots(slots);
        if (time && !slots.includes(time)) {
            setTime("");
        }
    }, [date, availabilityData, normalizedDays, time])

    const availabilitySummary = useMemo(() => {
        if (!availabilityData?.days?.length) return null;
        const activeDays = availabilityData.days.filter((d: any) => d?.checked);
        return activeDays.map((d: any) => `${d.day} ${d.startTime || "--"}-${d.endTime || "--"}`).join(", ");
    }, [availabilityData]);
    const canAdvanceToTime = Boolean(mode);
    const canSubmitBooking = Boolean(mode && date && time && !loading);

    const onlineSettings = availabilityData?.onlineSettings || {};
    const onlineLinkType = (onlineSettings?.linkType || "").toLowerCase();
    const onlineProvider = onlineSettings?.meetingProvider || "";
    const onlineAllowedProviders: string[] = Array.isArray(onlineSettings?.allowedProviders)
        ? onlineSettings.allowedProviders.filter(Boolean)
        : onlineProvider
            ? [onlineProvider]
            : [];
    const normalizedAllowedProviders = onlineAllowedProviders.map((p) => String(p).toLowerCase());
    const platformAutoEnabled =
        onlineLinkType === "auto" && normalizedAllowedProviders.includes(PLATFORM_MEETING_PROVIDER);
    const platformOnly =
        onlineLinkType === "auto" &&
        onlineAllowedProviders.length === 1 &&
        String(onlineAllowedProviders[0]).toLowerCase() === PLATFORM_MEETING_PROVIDER;
    const allowAttendeeToHost = onlineSettings?.allowAttendeeToHost !== false;
    const onlineDuration = onlineSettings?.meetingDuration;
    const onlineBuffer = onlineSettings?.meetingBuffer;
    const onlineNoticeMinutes = onlineSettings?.noticePeriod;
    const onlineNoticeHours = typeof onlineNoticeMinutes === "number" ? onlineNoticeMinutes / 60 : undefined;
    const onlineLinkHint =
        onlineLinkType === "custom" && onlineSettings?.meetingLink
            ? "Host link provided."
            : "Link shared after booking.";

    useEffect(() => {
        if (mode !== "online") return;

        if (platformAutoEnabled) {
            setMeetingHost("them");
        }

        if (!allowAttendeeToHost) {
            setMeetingHost("them");
        }

        if (onlineLinkType !== "custom") {
            const nextProvider =
                (meetingProvider && onlineAllowedProviders.includes(meetingProvider) && meetingProvider) ||
                (onlineProvider && onlineAllowedProviders.includes(onlineProvider) && onlineProvider) ||
                onlineAllowedProviders[0] ||
                PLATFORM_MEETING_PROVIDER;
            setMeetingProvider(platformAutoEnabled ? PLATFORM_MEETING_PROVIDER : nextProvider);
        } else {
            setMeetingProvider("");
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, allowAttendeeToHost, onlineLinkType, onlineProvider, availabilityData]);

    const prettyMode = (value?: string) => {
        const v = String(value || "").trim().toLowerCase();
        if (!v) return "";
        return v === "in person" ? "In person" : `${v.charAt(0).toUpperCase()}${v.slice(1)}`;
    };

    const handleUpdateAvailability = () => {
        const targetOrgId = normalizedToId || availabilityOwnerOrgId;
        if (!targetOrgId) {
            toast.error("Organization context is missing.");
            return;
        }
        handleClick();
        router.push({
            pathname: "/mycamp",
            query: {
                page: targetOrgId,
                tab: "appointment",
                openAvailability: "1",
            },
        });
    };

    return (
        open ? (
                <div className="fixed inset-0 z-[120] flex items-center justify-center pt-24 pb-6">
                {/* Backdrop */}
                <div onClick={() => handleClick()} className="absolute inset-0 bg-black opacity-50" />
                {/* Modal Panel */}
                <div className="relative bg-[#F8F7F4] rounded-xl shadow-2xl w-full max-w-2xl mx-4 lg:mx-0 overflow-hidden flex flex-col max-h-[calc(100vh-120px)]">
                    {/* Header */}
                    <div className="flex items-center justify-between px-6 py-4 border-b bg-white">
                        <div className="flex gap-8 items-end">
                            <button
                                onClick={() => setSteps(0)}
                                className={`pb-2 ${steps === 0 ? 'text-[#111827] border-b-2 border-warning font-medium' : 'text-gray-600 hover:text-gray-800'}`}
                            >
                                Appointment
                            </button>
                            <button
                                onClick={() => setSteps(1)}
                                className={`pb-2 ${steps === 1 ? 'text-[#111827] border-b-2 border-warning font-medium' : 'text-gray-600 hover:text-gray-800'}`}
                            >
                                Available Time
                            </button>
                        </div>
                        <button
                            onClick={() => handleClick()}
                            aria-label="Close appointment modal"
                            className="text-gray-600 hover:text-gray-800 rounded p-2"
                        >
                            ×
                        </button>
                    </div>
                    {/* Body */}
                    <div className="p-6 lg:p-8 overflow-y-auto flex-1">
                        {pendingPayment ? (
                            <div className="space-y-6">
                                <div className="rounded-xl border border-[#0B6E4F]/20 bg-white p-5 shadow-sm">
                                    <p className="text-sm font-semibold text-gray-900">Payment required before confirmation</p>
                                    <p className="mt-2 text-sm text-gray-600">
                                        {pendingPayment.paymentDescription || "Complete payment to confirm this appointment."}
                                    </p>
                                    <div className="mt-4 rounded-lg bg-[#ecf8f0] px-4 py-3 text-lg font-bold text-[#0B6E4F]">
                                        {formatAppointmentCurrency(pendingPayment.paymentCurrency, pendingPayment.paymentAmount)}
                                    </div>
                                    {pendingPayment.holdExpiresAt && (
                                        <p className="mt-3 text-xs text-amber-700">
                                            This slot is held temporarily while you complete payment.
                                        </p>
                                    )}
                                </div>
                                <div className="flex justify-end gap-3">
                                    <button
                                        onClick={() => setPendingPayment(null)}
                                        className="px-4 py-2 rounded-md border"
                                    >
                                        Back
                                    </button>
                                    <button
                                        onClick={() =>
                                            (String(pendingPayment?.gateway || "paystack").toLowerCase() === "stripe"
                                                ? (() => {
                                                    if (pendingPayment?.checkoutUrl) {
                                                        window.location.href = String(pendingPayment.checkoutUrl);
                                                        return;
                                                    }
                                                    toast.error("Stripe checkout URL is missing.");
                                                })()
                                                : initializePayment(
                                                async (reference: any) => {
                                                    try {
                                                        await confirmInternalAppointmentPayment(reference);
                                                    } catch (error: any) {
                                                        const serverMsg =
                                                            error?.response?.data?.message ||
                                                            error?.response?.data?.error ||
                                                            error?.message ||
                                                            "Payment verification failed.";
                                                        toast.error(String(serverMsg));
                                                    }
                                                },
                                                () => {
                                                    toast.info("Payment window closed. The slot remains reserved briefly.");
                                                },
                                            ))
                                        }
                                        disabled={loading}
                                        className="px-4 py-2 rounded-md bg-warning text-white hover:bg-warning/90"
                                    >
                                        {String(pendingPayment?.gateway || "paystack").toLowerCase() === "stripe" ? "Pay with Stripe" : "Pay with Paystack"}
                                    </button>
                                </div>
                            </div>
                        ) : (
                        (() => {
                            switch (steps) {
                                case 0:
                                    return (
                                        <div className="space-y-6">
                                            {availabilitySummary && (
                                                <div className="rounded-md border border-[#e7e5e4] bg-white p-3 text-sm text-gray-700">
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div>
                                                            <p className="font-semibold text-gray-800">Current availability</p>
                                                            <p className="mt-1">{availabilitySummary}</p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={handleUpdateAvailability}
                                                            className="rounded-md border border-[#0B6E4F]/30 bg-[#ecf8f0] px-3 py-2 text-xs font-semibold text-[#0B6E4F] transition hover:border-[#0B6E4F] hover:bg-[#ffefc7]"
                                                        >
                                                            Update availability
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                            <div>
                                                <label className="block mb-2 font-semibold">Appointment Mode</label>
                                                <div className="w-full border rounded-md p-3 bg-white space-y-3">
                                                    <select
                                                        value={mode}
                                                        onChange={(e) => setMode(String(e.target.value || "").toLowerCase())}
                                                        className="h-10 w-full rounded-md border border-gray-200 bg-white px-3 text-sm focus:border-[#0B6E4F] focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/20"
                                                    >
                                                        <option value="">Select appointment mode</option>
                                                        {APPOINTMENT_MODE_OPTIONS.map((option) => (
                                                            <option key={option} value={option}>
                                                                {prettyMode(option)}
                                                            </option>
                                                        ))}
                                                    </select>

                                                    {availabilityLoading ? (
                                                        <p className="text-sm text-gray-600">Loading organization appointment settings...</p>
                                                    ) : availabilityLoadError ? (
                                                        <p className="text-sm text-amber-700">{availabilityLoadError}</p>
                                                    ) : (
                                                        <div className="space-y-1">
                                                            <p className="text-xs text-gray-500">
                                                                The booking mode can be chosen here independently of the organization&apos;s saved availability mode.
                                                            </p>
                                                            {resolvedOrgMode ? (
                                                                <p className="text-[11px] text-gray-500">
                                                                    Saved default: <span className="font-medium text-gray-700">{prettyMode(resolvedOrgMode)}</span>
                                                                </p>
                                                            ) : null}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                            {mode === "online" && (
                                                <div className="rounded-md border border-[#e7e5e4] bg-white p-3 text-sm text-gray-700">
                                                    <p className="font-semibold text-gray-800">Online session details</p>
                                                    <div className="mt-2 grid grid-cols-1 gap-2 text-xs text-gray-600 sm:grid-cols-2">
                                                        <div>
                                                            Provider:{" "}
                                                            <span className="font-medium text-gray-800 capitalize">
                                                                {onlineLinkType !== "custom"
                                                                    ? (platformOnly ? "People Power" : (meetingProvider || onlineProvider || "People Power"))
                                                                    : (onlineProvider || "N/A")}
                                                            </span>
                                                        </div>
                                                        {typeof onlineDuration === "number" && (
                                                            <div>Default duration: <span className="font-medium text-gray-800">{onlineDuration} mins</span></div>
                                                        )}
                                                        {typeof onlineBuffer === "number" && (
                                                            <div>Buffer: <span className="font-medium text-gray-800">{onlineBuffer} mins</span></div>
                                                        )}
                                                        {typeof onlineNoticeHours === "number" && (
                                                            <div>Notice: <span className="font-medium text-gray-800">{onlineNoticeHours} hrs</span></div>
                                                        )}
                                                        <div className="sm:col-span-2">Meeting link: <span className="font-medium text-gray-800">{onlineLinkHint}</span></div>
                                                    </div>

                                                    {((onlineLinkType !== "custom" &&
                                                        (platformOnly ||
                                                            !meetingProvider ||
                                                            meetingProvider === PLATFORM_MEETING_PROVIDER ||
                                                            !onlineAllowedProviders.length)) ||
                                                        isLeadAttachmentFlow) ? (
                                                        <div className="mt-3 rounded-md border border-[#0B6E4F]/20 bg-[#ecf8f0] p-3 text-xs text-gray-700">
                                                            <p className="font-medium text-gray-900">
                                                                {onlineLinkType === "custom"
                                                                    ? "This booking will use the organization's saved online meeting link."
                                                                    : "This appointment uses the built-in People Power video call."}
                                                            </p>
                                                            <p className="mt-1">
                                                                At the scheduled time, open your appointments list and click “Start call” to ring the other person.
                                                            </p>
                                                        </div>
                                                    ) : (
                                                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                                                        <div>
                                                            <label className="mb-2 block text-xs font-medium text-gray-600">Who hosts the meeting?</label>
                                                            <div className="grid grid-cols-2 gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setMeetingHost("me")}
                                                                    disabled={!allowAttendeeToHost || !user?.id}
                                                                    className={`rounded-md border px-3 py-2 text-xs font-medium transition ${
                                                                        meetingHost === "me"
                                                                            ? "border-warning bg-warning text-white"
                                                                            : "border-gray-200 bg-white text-gray-700 hover:border-[#0B6E4F]/40"
                                                                    } ${!allowAttendeeToHost || !user?.id ? "cursor-not-allowed opacity-50" : ""}`}
                                                                >
                                                                    Me
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setMeetingHost("them")}
                                                                    className={`rounded-md border px-3 py-2 text-xs font-medium transition ${
                                                                        meetingHost === "them"
                                                                            ? "border-warning bg-warning text-white"
                                                                            : "border-gray-200 bg-white text-gray-700 hover:border-[#0B6E4F]/40"
                                                                    }`}
                                                                >
                                                                    Them
                                                                </button>
                                                            </div>
                                                            {!allowAttendeeToHost && (
                                                                <p className="mt-1 text-[11px] text-gray-500">
                                                                    Host controls online meetings by default. Enable &quot;Allow the booker to host&quot; in availability to change this.
                                                                </p>
                                                            )}
                                                            {allowAttendeeToHost && meetingHost === "me" && (
                                                                <p className="mt-1 text-[11px] text-amber-700">
                                                                    If you host, you must have the selected provider connected in Integrations; otherwise booking may fail.
                                                                </p>
                                                            )}
                                                        </div>

                                                        {onlineLinkType !== "custom" && (
                                                            <div>
                                                                <label className="mb-2 block text-xs font-medium text-gray-600">Meeting provider</label>
                                                                <select
                                                                    value={meetingProvider}
                                                                    onChange={(e) => setMeetingProvider(e.target.value)}
                                                                    className="h-10 w-full rounded-md border border-gray-200 bg-white px-3 text-xs focus:border-[#0B6E4F] focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/20"
                                                                >
                                                                    <option value="">Select provider</option>
                                                                    {onlineAllowedProviders.map((p) => (
                                                                        <option key={p} value={p} className="capitalize">
                                                                            {p}
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                                {!onlineAllowedProviders.length && (
                                                                    <p className="mt-1 text-[11px] text-amber-700">
                                                                        No providers configured for auto-generated links. Ask the host to update availability.
                                                                    </p>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                    )}
                                                </div>
                                            )}
                                            {mode === 'phone' && (
                                                <div>
                                                    <label className="block mb-2 font-semibold">Enter Your Phone Number</label>
                                                    <input className="w-full border rounded-md p-3 bg-white" value={phone} onChange={(e) => setPhone(e.target.value)} type="number" />
                                                </div>
                                            )}
                                            {mode === "in person" && availabilityData?.location && (
                                                <div className="rounded-md border border-[#e7e5e4] bg-white p-3 text-sm text-gray-700">
                                                    <p className="font-semibold text-gray-800">Location</p>
                                                    <p>{availabilityData.location}{availabilityData.room ? `, ${availabilityData.room}` : ""}</p>
                                                </div>
                                            )}
                                            {isPlatformLeadRecipient && (
                                                <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div>
                                                            <p className="font-semibold">Lead is on People Power</p>
                                                            <p className="mt-1 text-xs text-emerald-700">
                                                                Appointment details will be sent through the platform for this lead.
                                                            </p>
                                                        </div>
                                                        <div className="text-right text-[11px] text-emerald-700">
                                                            <p>{leadRecipient?.name || "Lead"}</p>
                                                            {leadRecipient?.email && <p>{leadRecipient.email}</p>}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                            {isExternalLeadRecipient && (
                                                <div className="rounded-md border border-[#e7e5e4] bg-white p-4 text-sm text-gray-700">
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div>
                                                            <p className="font-semibold text-gray-800">Lead is not on People Power</p>
                                                            <p className="mt-1 text-xs text-gray-500">
                                                                Choose how to send the appointment booking notice and details to this lead.
                                                            </p>
                                                        </div>
                                                        <div className="text-right text-[11px] text-gray-500">
                                                            <p>{leadRecipient?.name || "Lead"}</p>
                                                            {leadRecipient?.email && <p>{leadRecipient.email}</p>}
                                                            {leadRecipient?.phone && <p>{leadRecipient.phone}</p>}
                                                        </div>
                                                    </div>
                                                    <div className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
                                                        The selected channel(s) will receive the appointment date, time, mode, and joining or location details.
                                                    </div>
                                                    {availableExternalChannels.length > 0 ? (
                                                        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                                                            {availableExternalChannels.map((channel) => {
                                                                const checked = selectedExternalChannels.includes(channel);
                                                                const label = channel === "sms" ? "SMS" : channel === "whatsapp" ? "WhatsApp" : "Email";
                                                                return (
                                                                    <label
                                                                        key={channel}
                                                                        className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 transition ${
                                                                            checked
                                                                                ? "border-warning bg-[#ecf8f0] text-[#7a5600]"
                                                                                : "border-gray-200 bg-white text-gray-700 hover:border-[#0B6E4F]/40"
                                                                        }`}
                                                                    >
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={checked}
                                                                            onChange={(event) => {
                                                                                setSelectedExternalChannels((current) =>
                                                                                    event.target.checked
                                                                                        ? Array.from(new Set([...current, channel]))
                                                                                        : current.filter((entry) => entry !== channel),
                                                                                );
                                                                            }}
                                                                        />
                                                                        <span className="text-sm font-medium">{label}</span>
                                                                    </label>
                                                                );
                                                            })}
                                                        </div>
                                                    ) : (
                                                        <p className="mt-3 text-xs text-amber-700">
                                                            No external notification channels are currently available for this lead. Add an email address, phone number, or an existing WhatsApp conversation first.
                                                        </p>
                                                    )}
                                                </div>
                                            )}
                                            <div>
                                                <label className="block mb-2 font-semibold">Appointment Category</label>
                                                <select
                                                    value={category}
                                                    onChange={(e) => {
                                                        selectionDraftRef.current.category = e.target.value;
                                                        setCategory(e.target.value);
                                                    }}
                                                    className="w-full border rounded-md p-3 bg-white"
                                                >
                                                    <option className="hidden" value="">Select Category</option>
                                                    <option value="Mentorhsip">Mentorhsip</option>
                                                    <option value="Classes">Classes</option>
                                                    <option value="Enquiries">Enquiries</option>
                                                </select>
                                                <p className="mt-1 text-xs text-gray-500">Optional. Defaults to Enquiries if left blank.</p>
                                            </div>
                                            <div>
                                                <label className="block mb-2 font-semibold">Reason for Appointment</label>
                                                <textarea
                                                    value={reason}
                                                    onChange={(e) => {
                                                        selectionDraftRef.current.reason = e.target.value;
                                                        setReason(e.target.value);
                                                    }}
                                                    className="h-20 w-full border rounded-md p-3 bg-white"
                                                />
                                            </div>
                                            <div className="flex justify-end gap-3 mt-6">
                                                <button onClick={() => handleClick()} className="px-4 py-2 rounded-md border">Cancel</button>
                                                <button
                                                    onClick={() => setSteps(1)}
                                                    disabled={!canAdvanceToTime}
                                                    className={`px-4 py-2 rounded-md text-white ${canAdvanceToTime ? "bg-warning hover:bg-warning/90" : "bg-gray-300 cursor-not-allowed"}`}
                                                >
                                                    Next
                                                </button>
                                            </div>
                                        </div>
                                    );
                                case 1:
                                    return (
                                        <div className="space-y-6">
                                            <p className="font-bold">Select an available date and time for this appointment</p>
                                            <TimezoneSelectField
                                                id="internal-booking-timezone"
                                                value={selectedTimezone || "UTC"}
                                                onChange={setSelectedTimezone}
                                                helperText="Choose your time zone before selecting a slot."
                                                labelClassName="block mb-2 font-semibold"
                                                helperTextClassName="mt-1 text-xs text-gray-600"
                                            />
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <div>
                                                    <label className="block mb-2 font-semibold">Date</label>
                                                    <DatePicker
                                                        onChange={handleDateChange}
                                                        value={date ? new Date(`${date}T00:00:00`) : null}
                                                        className="w-full"
                                                        calendarClassName="appointment-calendar"
                                                        format="y-MM-dd"
                                                        minDate={todayStart}
                                                        tileDisabled={({ date: tileDate, view }) => {
                                                            if (view !== "month") return false;
                                                            const tileDay = tileDate.getDay();
                                                            if (isBefore(startOfDay(tileDate), todayStart)) return true;
                                                            if (!hasCheckedDays) return false;
                                                            if (allowedDayIndexes.length === 0) return true;
                                                            return !allowedDayIndexes.includes(tileDay);
                                                        }}
                                                        tileClassName={({ date: tileDate, view }) => {
                                                            if (view !== "month") return "";
                                                            const tileDay = tileDate.getDay();
                                                            if (isBefore(startOfDay(tileDate), todayStart)) return "calendar-day-unavailable";
                                                            if (!hasCheckedDays) return "";
                                                            if (allowedDayIndexes.length === 0) return "calendar-day-unavailable";
                                                            return allowedDayIndexes.includes(tileDay) ? "" : "calendar-day-unavailable";
                                                        }}
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block mb-2 font-semibold">Time</label>
                                                    {availableSlots.length > 0 ? (
                                                        <div className="grid grid-cols-2 gap-2">
                                                            {availableSlots.map((slot) => (
                                                                <button
                                                                    key={slot}
                                                                    type="button"
                                                                    onClick={() => {
                                                                        selectionDraftRef.current.time = slot;
                                                                        setTime(slot);
                                                                    }}
                                                                    className={`rounded-md border px-3 py-2 text-sm transition ${
                                                                        time === slot
                                                                            ? "border-warning bg-warning text-white"
                                                                            : "border-[#e7e5e4] bg-white text-[#2d2a26] hover:bg-[#f9f6ee]"
                                                                    }`}
                                                                >
                                                                    {slot}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <p className="text-sm text-gray-600">No slots yet. Pick a different date.</p>
                                                    )}
                                                </div>
                                            </div>
                                            {time && (
                                                <div className="rounded-md border border-[#0B6E4F]/20 bg-[#ecf8f0] px-3 py-2 text-sm text-[#7a5600]">
                                                    Selected slot: {date ? `${date} at ${time}` : time}
                                                </div>
                                            )}
                                            {dateError && (
                                                <p className="text-sm text-red-600">{dateError}</p>
                                            )}
                                            {!dateError && date && availableSlots.length === 0 && (
                                                <p className="text-sm text-gray-600">No available time slots for the selected date.</p>
                                            )}
                                            {!hasCheckedDays && (
                                                <p className="text-sm text-amber-700">Availability has not been configured yet. All days are selectable.</p>
                                            )}
                                            {appointmentPaymentRequired && (
                                                <div className="rounded-md border border-[#0B6E4F]/20 bg-[#ecf8f0] p-3 text-sm text-[#0B6E4F]">
                                                    Payment required: {pendingPayment ? formatAppointmentCurrency(pendingPayment.paymentCurrency, pendingPayment.paymentAmount) : "Your checkout amount is confirmed before payment"}
                                                </div>
                                            )}
                                            <div className="flex justify-end gap-3 mt-6">
                                                <button onClick={() => handleClick()} className="px-4 py-2 rounded-md border">Cancel</button>
                                                <button
                                                    onClick={() => bookAppointment({ category, date, time, reason, duration: 60, mode, to: normalizedToId })}
                                                    disabled={!canSubmitBooking}
                                                    className={`px-4 py-2 rounded-md text-white ${canSubmitBooking ? "bg-warning hover:bg-warning/90" : "bg-gray-300 cursor-not-allowed"}`}
                                                >
                                                    {loading
                                                        ? (data ? 'Editing...' : 'Booking...')
                                                        : appointmentPaymentRequired
                                                            ? 'Proceed to Payment'
                                                            : (data ? 'Edit Appointment' : 'Book Appointment')}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                case 2:
                                    return (
                                        <div className="space-y-6">
                                            <label className="block mb-2 font-semibold">Appointment Location</label>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <input onChange={(e) => setLocation(e.target.value)} value={location} className="w-full border rounded-md p-3 bg-white" placeholder="Place where this Event will be held" type="text" />
                                                <input value={room} onChange={(e) => setRoom(e.target.value)} className="w-full border rounded-md p-3 bg-white" placeholder="Room No." type="text" />
                                            </div>
                                            <div className="flex justify-end gap-3 mt-6">
                                                <button onClick={() => handleClick()} className="px-4 py-2 rounded-md border">Cancel</button>
                                                <button
                                                    onClick={() => bookAppointment({ category, date, time, reason, duration: 60, mode, to: normalizedToId })}
                                                    disabled={!mode}
                                                    className={`px-4 py-2 rounded-md text-white ${mode ? "bg-[#18C73E]" : "bg-gray-300 cursor-not-allowed"}`}
                                                >
                                                    {loading ? (data ? 'Editing...' : 'Booking...') : (data ? 'Edit Appointment' : 'Book Appointment')}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                default:
                                    return null;
                            }
                        })()
                        )}
                    </div>
                </div>
            </div>
        ) : null
    );
}

export default AppointmentModal;
