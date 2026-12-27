import withWorkspaceProviders from "@/workspace/withWorkspaceProviders"
import React, { Fragment, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import axios from "axios";
import Head from "next/head";
import FrontLayout from "layout/FrontLayout";
import Calendar from "react-calendar";
import "react-calendar/dist/Calendar.css";
import { format, isBefore, startOfDay } from "date-fns";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { SERVER_URL } from "utils/constants";
import { GET_ORGANIZATION } from "@/workspace/apollo/queries/orgQuery";
import { print } from "graphql";
import { buildGoogleCalendarTemplateUrl } from "utils/calendarLinks";
import TimezoneSelectField from "@/components/ui/timezone-select-field";
import { getClientTimeZone } from "@/utils/timezone";
import { usePaystackPayment } from "react-paystack";
import {
    formatAppointmentCurrency,
    generateAppointmentPaymentReference,
    PAYSTACK_PUBLIC_KEY,
} from "@/lib/appointment-payment";
import { LocationProvider, useLocation, BILLING_COUNTRIES } from "@/context/LocationContext";

const SLOT_STEP_MINUTES = 30;

const dayMapping: Record<string, number> = {
    sunday: 0,
    sun: 0,
    monday: 1,
    mon: 1,
    tuesday: 2,
    tue: 2,
    tues: 2,
    wednesday: 3,
    wed: 3,
    thursday: 4,
    thu: 4,
    thur: 4,
    thurs: 4,
    friday: 5,
    fri: 5,
    saturday: 6,
    sat: 6,
};

const normalizeAvailabilityDays = (raw: any) => {
    if (!Array.isArray(raw)) return [];
    return raw.map((day) => ({
        ...day,
        day: typeof day?.day === "string" ? day.day.trim().toLowerCase() : day?.day,
        checked: Boolean(day?.checked),
    }));
};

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

const formatTime12h = (timeStr: string) => {
    if (!timeStr) return "";
    const [h, m] = timeStr.split(":").map(Number);
    const period = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    return `${h12}:${String(m).padStart(2, "0")} ${period}`;
};
const getDayKey = (isoDate: string) => {
    const dateObj = new Date(`${isoDate}T00:00:00`);
    const dayIndex = dateObj.getDay();
    const match = Object.entries(dayMapping).find(([, idx]) => idx === dayIndex);
    return match ? match[0] : undefined;
};

const BOOKING_STEPS = [
    {
        id: "details",
        title: "Details",
        description: "Who is booking and why",
    },
    {
        id: "schedule",
        title: "Schedule",
        description: "Pick a date and time",
    },
    {
        id: "review",
        title: "Review",
        description: "Confirm and finish",
    },
];

const ExternalBookingPage = () => {
    const router = useRouter();
    const orgId = useMemo(() => {
        const raw = router.query.orgId;
        if (typeof raw === "string") return raw;
        if (Array.isArray(raw)) return raw[0] ? String(raw[0]) : "";
        return "";
    }, [router.query.orgId]);

    const linkSlug = useMemo(() => {
        const raw = router.query.link;
        if (typeof raw === "string") return raw;
        if (Array.isArray(raw)) return raw[0] ? String(raw[0]) : "";
        return "";
    }, [router.query.link]);

    const [linkDoc, setLinkDoc] = useState<any>(null);

    const [org, setOrg] = useState<any>(null);
    const [avatarBroken, setAvatarBroken] = useState(false);
    const [availability, setAvailability] = useState<any>(null);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState<string>("");


    const [guestName, setGuestName] = useState("");
    const [guestEmail, setGuestEmail] = useState("");
    const [guestPhone, setGuestPhone] = useState("");
    const [category, setCategory] = useState("");
    const [reason, setReason] = useState("");
    const [cvFileName, setCvFileName] = useState("");
    const [cvMimeType, setCvMimeType] = useState("");
    const [cvDataUrl, setCvDataUrl] = useState<string>("");
    const [mode, setMode] = useState<string>("");
    const [date, setDate] = useState("");
    const [time, setTime] = useState("");
    const [availableSlots, setAvailableSlots] = useState<string[]>([]);
    const [dateError, setDateError] = useState<string>("");

    const groupedSlots = useMemo(() => {
        const groups: { morning: string[]; afternoon: string[]; evening: string[] } = {
            morning: [],
            afternoon: [],
            evening: [],
        };
        if (!Array.isArray(availableSlots)) return groups;
        for (const slot of availableSlots) {
            const parts = slot.split(":");
            const h = parseInt(parts[0], 10);
            if (Number.isNaN(h)) continue;
            if (h < 12) {
                groups.morning.push(slot);
            } else if (h < 17) {
                groups.afternoon.push(slot);
            } else {
                groups.evening.push(slot);
            }
        }
        return groups;
    }, [availableSlots]);
    const [submitting, setSubmitting] = useState(false);
    const [created, setCreated] = useState<any>(null);
    const [selectedTimezone, setSelectedTimezone] = useState<string>("");
    const [pendingPayment, setPendingPayment] = useState<any>(null);
    const [bookingStep, setBookingStep] = useState(0);
    const { country: detectedCountry, loading: locationLoading } = useLocation();
    const [billingCountry, setBillingCountry] = useState<string>("");

    const todayStart = useMemo(() => startOfDay(new Date()), []);

    useEffect(() => {
        setSelectedTimezone(getClientTimeZone() || "UTC");
    }, []);

    useEffect(() => {
        if (detectedCountry && !billingCountry) {
            setBillingCountry(detectedCountry);
        }
    }, [detectedCountry, billingCountry]);

    useEffect(() => {
        if (!orgId) return;
        let cancelled = false;

        const load = async () => {
            try {
                setLoading(true);
                setLoadError("");
                setOrg(null);
                setAvailability(null);
                setBookingStep(0);

                const [orgRes, availabilityRes] = await Promise.all([
                    axios.post(`${SERVER_URL}/graphql`, {
                        query: print(GET_ORGANIZATION),
                        variables: { ID: orgId },
                    }),
                    axios.get(`${SERVER_URL}/api/v5/organization/get-availability`, {
                        params: { orgId },
                    }),
                ]);

                if (cancelled) return;
                setOrg(orgRes.data?.data?.getOrganzation ?? null);
                
                let finalAvailability = availabilityRes.data ?? null;
                let loadedLinkDoc = null;

                if (linkSlug) {
                    try {
                        const linkRes = await axios.get(`${SERVER_URL}/api/v5/appointments/links/public/${encodeURIComponent(linkSlug)}`);
                        if (linkRes.data) {
                            loadedLinkDoc = linkRes.data;
                            if (!finalAvailability) finalAvailability = {};
                            if (loadedLinkDoc.days && loadedLinkDoc.days.length > 0) finalAvailability.days = loadedLinkDoc.days;
                            if (loadedLinkDoc.mode && loadedLinkDoc.mode.length > 0) finalAvailability.mode = loadedLinkDoc.mode;
                            if (loadedLinkDoc.onlineSettings && Object.keys(loadedLinkDoc.onlineSettings).length > 0) finalAvailability.onlineSettings = loadedLinkDoc.onlineSettings;
                            if (loadedLinkDoc.paymentSettings && Object.keys(loadedLinkDoc.paymentSettings).length > 0) finalAvailability.paymentSettings = loadedLinkDoc.paymentSettings;
                            if (loadedLinkDoc.slotsPerTime) finalAvailability.slotsPerTime = loadedLinkDoc.slotsPerTime;
                            
                            if (loadedLinkDoc.duration) {
                                finalAvailability.onlineSettings = {
                                    ...(finalAvailability.onlineSettings || {}),
                                    meetingDuration: loadedLinkDoc.duration
                                };
                            }
                        }
                    } catch (err) {
                        console.error("Failed to load appointment link:", err);
                    }
                }

                setAvailability(finalAvailability);
                setLinkDoc(loadedLinkDoc);
            } catch (e: any) {
                console.error(e);
                if (cancelled) return;
                setLoadError("Could not load this organization’s booking page.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        load();
        return () => {
            cancelled = true;
        };
    }, [orgId, linkSlug]);

    const normalizedDays = useMemo(() => normalizeAvailabilityDays(availability?.days), [availability?.days]);
    const allowedDayIndexes = useMemo(() => {
        if (!normalizedDays.length) return [];
        return normalizedDays
            .filter((d: any) => d?.checked)
            .map((d: any) => dayMapping[String(d.day)])
            .filter((d: any) => typeof d === "number");
    }, [normalizedDays]);
    const hasCheckedDays = useMemo(() => normalizedDays.some((d: any) => d?.checked), [normalizedDays]);

    const enabledModes = useMemo(() => {
        const raw = availability?.mode;
        if (!Array.isArray(raw)) return [];
        return raw.filter((m: any) => m?.checked).map((m: any) => String(m?.name || "").toLowerCase());
    }, [availability?.mode]);

    const onlineSettings = availability?.onlineSettings || {};
    const paymentSettings = availability?.paymentSettings || {};
    const appointmentPaymentRequired = !!paymentSettings?.requirePayment && Number(paymentSettings?.paymentAmount) > 0;
    const onlineEnabled = enabledModes.includes("online") && (linkDoc ? true : onlineSettings?.enabled !== false);
    const onlineLinkType = String(onlineSettings?.linkType || "").toLowerCase();
    const onlineMeetingLink = String(onlineSettings?.meetingLink || "").trim();
    const onlineMeetingProvider = String(onlineSettings?.meetingProvider || "").trim().toLowerCase();
    const onlineDurationMinutes = typeof onlineSettings?.meetingDuration === "number" ? onlineSettings.meetingDuration : 60;

    const inPersonEnabled = enabledModes.includes("in person");
    const phoneEnabled = enabledModes.includes("phone");

    useEffect(() => {
        if (!enabledModes.length) return;
        if (!mode) {
            setMode(enabledModes.includes("online") ? "online" : enabledModes[0]);
        }
    }, [enabledModes, mode]);

    useEffect(() => {
        setDateError("");
        if (!date || !normalizedDays.length) {
            setAvailableSlots([]);
            return;
        }

        const dayKey = getDayKey(date);
        const dayConfig = normalizedDays.find((d: any) => d?.day === dayKey);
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
        if (time && !slots.includes(time)) setTime("");
    }, [date, normalizedDays, time]);

    const onlineExternalSupported = useMemo(() => {
        if (!onlineEnabled) return false;
        if (onlineLinkType === "custom") return Boolean(onlineMeetingLink);
        return !onlineLinkType || onlineLinkType === "auto";
    }, [onlineEnabled, onlineLinkType, onlineMeetingLink]);

    const meetingLocation = useMemo(() => {
        if (mode === "online") return onlineMeetingLink || (onlineExternalSupported ? "People Power video call" : "");
        if (mode === "in person") {
            const base = String(availability?.location || "").trim();
            const room = String(availability?.room || "").trim();
            return [base, room].filter(Boolean).join(", ");
        }
        if (mode === "phone") return String(org?.phone || "").trim();
        return "";
    }, [availability?.location, availability?.room, mode, onlineExternalSupported, onlineMeetingLink, org?.phone]);

    const canSubmit = useMemo(() => {
        if (!orgId) return false;
        if (!guestName.trim()) return false;
        if (!guestEmail.trim()) return false;
        if (!guestPhone.trim()) return false;
        if (!mode) return false;
        if (!category) return false;
        if (category === "Job Interview" && !cvDataUrl) return false;
        if (!date) return false;
        if (!time) return false;
        if (dateError) return false;
        if (mode === "online" && !onlineExternalSupported) return false;
        return true;
    }, [orgId, guestName, guestEmail, guestPhone, mode, category, cvDataUrl, date, time, dateError, onlineExternalSupported]);

    const detailsStepComplete = useMemo(() => {
        if (!guestName.trim()) return false;
        if (!guestEmail.trim()) return false;
        if (!guestPhone.trim()) return false;
        if (!mode) return false;
        if (!category) return false;
        if (category === "Job Interview" && !cvDataUrl) return false;
        if (mode === "online" && !onlineExternalSupported) return false;
        return true;
    }, [category, cvDataUrl, guestEmail, guestName, guestPhone, mode, onlineExternalSupported]);

    const scheduleStepComplete = useMemo(() => {
        return Boolean(date && time && !dateError);
    }, [date, dateError, time]);

    const currentBookingStep = Math.min(Math.max(bookingStep, 0), BOOKING_STEPS.length - 1);

    const goToNextStep = () => {
        setBookingStep((step) => Math.min(step + 1, BOOKING_STEPS.length - 1));
    };

    const goToPreviousStep = () => {
        setBookingStep((step) => Math.max(step - 1, 0));
    };

    const paystackConfig = useMemo(() => ({
        reference: pendingPayment?.reference || new Date().getTime().toString(),
        email: pendingPayment?.email || guestEmail || "customer@peoplespower.live",
        amount: Math.round(Number(pendingPayment?.paymentAmount || 0) * 100),
        publicKey: PAYSTACK_PUBLIC_KEY,
        metadata: {
            type: "appointment_booking",
            appointmentId: pendingPayment?.appointmentId || "",
            orgId: pendingPayment?.orgId || orgId || "",
            source: "external-booking-form",
            purpose: pendingPayment?.paymentDescription || "Appointment booking",
            name: guestName || "Guest",
        },
    }), [guestEmail, guestName, orgId, pendingPayment]);
    const initializePayment = usePaystackPayment(paystackConfig as any);

    useEffect(() => {
        if (category !== "Job Interview") {
            setCvFileName("");
            setCvMimeType("");
            setCvDataUrl("");
        }
    }, [category]);

    useEffect(() => {
        if (!pendingPayment && !created) {
            setBookingStep((step) => Math.min(step, BOOKING_STEPS.length - 1));
        }
    }, [created, pendingPayment]);

    const runExternalCrmConvert = async (
        bookingPayload: any,
        createdAppointment: any,
        startAtLocalValue: string,
    ) => {
        try {
            const appointmentRef =
                createdAppointment?._id ||
                createdAppointment?.id ||
                `${orgId}:${bookingPayload.date}:${bookingPayload.time}`;
            const startAt = createdAppointment?.startAtLocal || startAtLocalValue;
            const dueAt = startAt
                ? new Date(startAt).toISOString()
                : new Date(Date.now() + 24 * 60 * 60_000).toISOString();
            const { crmConvert } = await import("@/crm/crm-api");
            await crmConvert(orgId, {
                orgId,
                title: `Appointment: ${guestName.trim() || "Guest"} (${category})`,
                nextStep: {
                    type: "appointment",
                    summary: "Attend discovery call",
                    owedBy: "us",
                    dueAt,
                },
                stakeholders: [
                    {
                        name: guestName.trim() || "Guest",
                        email: guestEmail.trim() || undefined,
                        phone: guestPhone.trim() || undefined,
                        role: "champion",
                        isPrimary: true,
                    },
                ],
                conversationLink: {
                    channel: "appointment",
                    externalThreadId: String(appointmentRef),
                    metadata: {
                        source: "external-booking-form",
                        category,
                        reason,
                        date: bookingPayload.date,
                        time: bookingPayload.time,
                        mode: bookingPayload.mode,
                        meetingUrl: onlineMeetingLink || undefined,
                    },
                },
            });
        } catch (e) {
            console.debug("[CRM] auto-convert skipped/failed", e);
        }
    };

    const confirmExternalAppointmentPayment = async (reference: any) => {
        if (!pendingPayment?.appointmentId) return;
        const res = await axios.post(`${SERVER_URL}/api/v5/appointments/confirm-payment-external`, {
            appointmentId: pendingPayment.appointmentId,
            reference: reference?.reference || pendingPayment.reference,
        });
        const createdAppointment = res.data?.appointment || res.data;
        setCreated(createdAppointment || pendingPayment.bookingPayload);
        await runExternalCrmConvert(
            pendingPayment.bookingPayload,
            createdAppointment,
            pendingPayment.startAtLocal,
        );
        toast.success("Payment successful. Appointment confirmed!");
        setPendingPayment(null);
    };

    const submit = async () => {
        try {
            if (!canSubmit) {
                toast.error("Please complete the form.");
                return;
            }
            setSubmitting(true);

            const tz = selectedTimezone || getClientTimeZone();
            const startAtLocal = `${date}T${time}:00`;
            const durationMinutes = mode === "online" ? onlineDurationMinutes : 60;

            const payload = {
                orgId,
                mode,
                category,
                reason: reason || undefined,
                cv: category === "Job Interview" && cvDataUrl
                    ? {
                        fileName: cvFileName,
                        mimeType: cvMimeType,
                        dataUrl: cvDataUrl,
                    }
                    : undefined,
                date,
                time,
                timezone: tz || undefined,
                startAtLocal,
                durationMinutes,
                meetingUrl: mode === "online" ? onlineMeetingLink : undefined,
                meetingProvider: mode === "online" && onlineLinkType !== "custom" ? (onlineMeetingProvider || "experthub") : undefined,
                createMeetingLink: mode === "online" && onlineLinkType !== "custom" ? false : undefined,
                location: mode === "in person" ? meetingLocation : undefined,
                phone: mode === "phone" ? guestPhone || undefined : undefined,
                appointmentLinkId: linkDoc?._id || undefined,
                guest: {
                    name: guestName.trim(),
                    email: guestEmail.trim(),
                    phone: guestPhone.trim(),
                },
                source: "external-booking-form",
                country: billingCountry || undefined,
            };

            if (appointmentPaymentRequired) {
                const res = await axios.post(`${SERVER_URL}/api/v5/appointments/initiate-payment-external`, payload);
                const payment = res.data?.payment || {};
                const appointment = res.data?.appointment || {};
                if (!['NGN', 'USD'].includes(String(payment.paymentCurrency || '')) || !['paystack', 'stripe'].includes(String(payment.gateway || ''))) {
                    throw new Error('Payment details are unavailable. Please contact the organization before paying.');
                }
                setPendingPayment({
                    appointmentId: payment.appointmentId || appointment?._id || appointment?.id,
                    orgId,
                    email: guestEmail.trim() || "customer@peoplespower.live",
                    paymentAmount: Number(payment.paymentAmount || 0),
                    paymentCurrency: payment.paymentCurrency,
                    paymentDescription: payment.paymentDescription || "Appointment booking fee",
                    gateway: payment.gateway,
                    checkoutUrl: payment.checkoutUrl || "",
                    holdExpiresAt: payment.holdExpiresAt || null,
                    reference: generateAppointmentPaymentReference(
                        String(orgId || ""),
                        String(payment.appointmentId || appointment?._id || appointment?.id || ""),
                    ),
                    bookingPayload: payload,
                    startAtLocal,
                });
                toast.info("Appointment slot reserved. Complete payment to confirm it.");
                if (String(payment.gateway || "").toLowerCase() === "stripe" && payment.checkoutUrl) {
                    window.location.href = String(payment.checkoutUrl);
                }
                return;
            }

            const url = `${SERVER_URL}/api/v5/appointments/book-external`;
            const res = await axios.post(url, payload);

            const createdAppointment = res.data?.appointment || res.data?.data || res.data;
            setCreated(createdAppointment || { ...payload });
            toast.success("Appointment booked!");
            await runExternalCrmConvert(payload, createdAppointment, startAtLocal);
        } catch (e: any) {
            console.error(e);
            const status = e?.response?.status;
            const serverMsg =
                e?.response?.data?.message ||
                e?.response?.data?.error ||
                (typeof e?.response?.data === "string" ? e.response.data : null);
            toast.error(serverMsg ? String(serverMsg) : (status ? `Booking failed (HTTP ${status})` : "Booking failed."));
        } finally {
            setSubmitting(false);
        }
    };

    const calendarLink = useMemo(() => {
        if (!created?.date || !created?.time) return "";
        const start = new Date(`${created.date}T${created.time}:00`);
        const durationMinutes = typeof created?.durationMinutes === "number" ? created.durationMinutes : onlineDurationMinutes;
        const end = new Date(start.getTime() + durationMinutes * 60_000);
        const tz = created?.timezone || selectedTimezone || getClientTimeZone();
        const orgName = String(org?.name || "Organization");
        const title = `Appointment with ${orgName}`;
        const detailsParts = [
            created?.reason ? `Reason: ${String(created.reason)}` : "",
            created?.category ? `Category: ${String(created.category)}` : "",
            created?.meetingUrl ? `Join link: ${String(created.meetingUrl)}` : "",
        ].filter(Boolean);
        return buildGoogleCalendarTemplateUrl({
            title,
            start,
            end,
            details: detailsParts.join("\n"),
            location: meetingLocation || created?.meetingUrl || "",
            timezone: tz,
        });
    }, [created, meetingLocation, onlineDurationMinutes, org?.name, selectedTimezone]);

    const orgDisplayName = useMemo(() => {
        if (linkDoc?.title?.trim()) return linkDoc.title.trim();
        const fromApi = String(org?.name || "").trim();
        if (fromApi) return fromApi;
        if (!orgId) return "Book an appointment";
        try {
            return decodeURIComponent(orgId);
        } catch {
            return orgId;
        }
    }, [org?.name, orgId, linkDoc]);

    const pageDescription = useMemo(() => {
        if (linkDoc?.description?.trim()) return linkDoc.description.trim();
        return "Secure your appointment slot in minutes.";
    }, [linkDoc]);

    const orgAvatarUrl = useMemo(() => {
        const pickStringUrl = (value: any) => {
            if (!value) return "";
            if (typeof value === "string") return value.trim();
            if (typeof value === "object") {
                const candidate =
                    value?.url ??
                    value?.secure_url ??
                    value?.location ??
                    value?.path ??
                    value?.key ??
                    value?.src ??
                    "";
                if (typeof candidate === "string") return candidate.trim();
            }
            return "";
        };

        const image = pickStringUrl(org?.image) || pickStringUrl(org?.avatar) || pickStringUrl(org?.logo) || pickStringUrl(org?.profileImage);
        const cover = pickStringUrl(org?.coverImage);
        return image || cover || "";
    }, [org?.avatar, org?.coverImage, org?.image, org?.logo, org?.profileImage]);

    const orgAvatarSrc = useMemo(() => {
        if (avatarBroken) return "";
        const raw = String(orgAvatarUrl || "").trim();
        if (!raw) return "";
        if (raw.startsWith("data:")) return raw;
        if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
        if (raw.startsWith("//")) return `https:${raw}`;
        const base = String(SERVER_URL || "").replace(/\/+$/, "");
        const path = raw.startsWith("/") ? raw : `/${raw}`;
        return base ? `${base}${path}` : raw;
    }, [avatarBroken, orgAvatarUrl]);

    useEffect(() => {
        setAvatarBroken(false);
    }, [orgAvatarUrl]);

    const orgInitials = useMemo(() => {
        const cleaned = orgDisplayName.replace(/\s+/g, " ").trim();
        if (!cleaned) return "EH";
        const parts = cleaned.split(" ").filter(Boolean);
        const first = parts[0]?.[0] || "";
        const second = (parts[1]?.[0] || parts[0]?.[1] || "").toString();
        return `${String(first).toUpperCase()}${String(second).toUpperCase()}`.slice(0, 2) || "EH";
    }, [orgDisplayName]);

    const bookingModeLabel =
        mode === "online" ? "Online" : mode === "in person" ? "In person" : mode === "phone" ? "Phone" : "Not selected";
    const bookingReasonLabel = category || "Not selected";
    const bookingDateLabel = date ? format(new Date(`${date}T00:00:00`), "EEE, MMM d, yyyy") : "Not selected";
    const bookingTimeLabel = time ? formatTime12h(time) : "Not selected";
    const paymentGatewayLabel =
        String(pendingPayment?.gateway || "paystack").toLowerCase() === "stripe" ? "Pay with Stripe" : "Pay with Paystack";

    const detailsStepContent = (
        <div className="space-y-4">
            <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-800 tracking-tight">Tell us who is booking</h2>
                <p className="text-xs text-slate-500 mt-0.5">Provide your basic contact information and the purpose of your appointment.</p>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Full name</label>
                    <div className="relative rounded-xl border border-slate-200 bg-white transition-all duration-200 focus-within:border-[#00401C] focus-within:ring-4 focus-within:ring-[#00401C]/5 hover:border-slate-300">
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                            </svg>
                        </div>
                        <input
                            className="block w-full border-0 bg-transparent pl-10 pr-4 py-3 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-0"
                            value={guestName}
                            onChange={(e) => setGuestName(e.target.value)}
                            placeholder="Jane Doe"
                        />
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Email Address</label>
                    <div className="relative rounded-xl border border-slate-200 bg-white transition-all duration-200 focus-within:border-[#00401C] focus-within:ring-4 focus-within:ring-[#00401C]/5 hover:border-slate-300">
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                            </svg>
                        </div>
                        <input
                            className="block w-full border-0 bg-transparent pl-10 pr-4 py-3 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-0"
                            value={guestEmail}
                            onChange={(e) => setGuestEmail(e.target.value)}
                            placeholder="jane@email.com"
                            type="email"
                        />
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Phone number</label>
                    <div className="relative rounded-xl border border-slate-200 bg-white transition-all duration-200 focus-within:border-[#00401C] focus-within:ring-4 focus-within:ring-[#00401C]/5 hover:border-slate-300">
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                            </svg>
                        </div>
                        <input
                            className="block w-full border-0 bg-transparent pl-10 pr-4 py-3 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-0"
                            value={guestPhone}
                            onChange={(e) => setGuestPhone(e.target.value)}
                            placeholder="+234..."
                            required
                        />
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Booking mode</label>
                    <div className="relative rounded-xl border border-slate-200 bg-white transition-all duration-200 focus-within:border-[#00401C] focus-within:ring-4 focus-within:ring-[#00401C]/5 hover:border-slate-300">
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                            {mode === "online" ? (
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                </svg>
                            ) : mode === "in person" ? (
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                </svg>
                            ) : (
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                                </svg>
                            )}
                        </div>
                        <select
                            className="block w-full border-0 bg-transparent pl-10 pr-10 py-3 text-sm text-slate-900 outline-none focus:ring-0 appearance-none cursor-pointer"
                            value={mode}
                            onChange={(e) => setMode(e.target.value)}
                        >
                            {enabledModes.includes("online") ? (
                                <option value="online" disabled={!onlineExternalSupported}>
                                    Online{onlineExternalSupported ? "" : " (not available)"}
                                </option>
                            ) : null}
                            {inPersonEnabled ? <option value="in person">In person</option> : null}
                            {phoneEnabled ? <option value="phone">Phone</option> : null}
                        </select>
                        <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                            </svg>
                        </div>
                    </div>
                    {mode === "online" && !onlineExternalSupported ? (
                        <p className="mt-1 text-xs text-amber-600 flex items-center gap-1">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                            </svg>
                            Online booking requires an organization custom link.
                        </p>
                    ) : null}
                </div>
            </div>

            {mode === "in person" && meetingLocation ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 transition-all hover:bg-slate-50">
                    <div className="flex gap-3">
                        <div className="text-slate-400 shrink-0 mt-0.5">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                        </div>
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Meeting Location</p>
                            <p className="mt-1 text-sm font-medium text-slate-800">{meetingLocation}</p>
                        </div>
                    </div>
                </div>
            ) : null}

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
                <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Reason for Booking</label>
                    <div className="relative rounded-xl border border-slate-200 bg-white transition-all duration-200 focus-within:border-[#00401C] focus-within:ring-4 focus-within:ring-[#00401C]/5 hover:border-slate-300">
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                        </div>
                        <select
                            className="block w-full border-0 bg-transparent pl-10 pr-10 py-3 text-sm text-slate-900 outline-none focus:ring-0 appearance-none cursor-pointer"
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                        >
                            <option value="" className="hidden">
                                Select a reason
                            </option>
                            <option value="Consultation">Consultation</option>
                            <option value="General Enquiries">General Enquiries</option>
                            <option value="Job Interview">Job Interview</option>
                            <option value="Others">Others</option>
                        </select>
                        <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                            </svg>
                        </div>
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Additional information</label>
                    <div className="relative rounded-xl border border-slate-200 bg-white transition-all duration-200 focus-within:border-[#00401C] focus-within:ring-4 focus-within:ring-[#00401C]/5 hover:border-slate-300">
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                        </div>
                        <input
                            className="block w-full border-0 bg-transparent pl-10 pr-4 py-3 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-0"
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="Optional note for the host"
                        />
                    </div>
                </div>
            </div>

            {category === "Job Interview" ? (
                <div className="rounded-2xl border border-dashed border-emerald-200 bg-emerald-50/20 p-6 transition-all hover:bg-emerald-50/40">
                    <div className="flex flex-col items-center justify-center text-center gap-4">
                        <div className="rounded-full bg-emerald-100 p-3 text-[#00401C]">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                            </svg>
                        </div>
                        <div className="max-w-xs">
                            <p className="text-sm font-semibold text-slate-800">Upload your CV / Resume</p>
                            <p className="mt-1 text-xs text-slate-500">PDF, DOC, or DOCX formats are accepted up to 5MB.</p>
                        </div>
                        <div className="relative">
                            <input
                                type="file"
                                id="cv-upload-input"
                                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                className="sr-only"
                                onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) {
                                        setCvFileName("");
                                        setCvMimeType("");
                                        setCvDataUrl("");
                                        return;
                                    }

                                    const maxBytes = 5 * 1024 * 1024;
                                    if (file.size > maxBytes) {
                                        toast.error("CV file is too large (max 5MB).");
                                        e.target.value = "";
                                        return;
                                    }

                                    const name = file.name || "";
                                    const ext = name.split(".").pop()?.toLowerCase() || "";
                                    const allowedExt = ["pdf", "doc", "docx"];
                                    const allowedMime = [
                                        "application/pdf",
                                        "application/msword",
                                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                                    ];
                                    const mimeOk = !file.type ? true : allowedMime.includes(file.type);
                                    const extOk = allowedExt.includes(ext);
                                    if (!extOk || !mimeOk) {
                                        toast.error("Invalid CV file type. Please upload PDF, DOC, or DOCX.");
                                        e.target.value = "";
                                        return;
                                    }

                                    const reader = new FileReader();
                                    reader.onload = () => {
                                        const result = typeof reader.result === "string" ? reader.result : "";
                                        if (!result) {
                                            toast.error("Failed to read file.");
                                            return;
                                        }
                                        setCvFileName(file.name);
                                        setCvMimeType(file.type || "");
                                        setCvDataUrl(result);
                                    };
                                    reader.onerror = () => {
                                        toast.error("Failed to read file.");
                                    };
                                    reader.readAsDataURL(file);
                                }}
                            />
                            <label
                                htmlFor="cv-upload-input"
                                className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-[#00401C] px-4 py-2.5 text-xs font-semibold text-white shadow transition-all hover:bg-[#095a41] active:scale-95"
                            >
                                Choose File
                            </label>
                        </div>

                        {cvFileName ? (
                            <div className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-white px-4 py-2.5 text-xs text-slate-700 shadow-sm">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-emerald-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                </svg>
                                <span className="truncate max-w-[200px] font-medium" title={cvFileName}>
                                    {cvFileName}
                                </span>
                                <button
                                    type="button"
                                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                                    onClick={() => {
                                        setCvFileName("");
                                        setCvMimeType("");
                                        setCvDataUrl("");
                                        const input = document.getElementById("cv-upload-input") as HTMLInputElement;
                                        if (input) input.value = "";
                                    }}
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                    </svg>
                                </button>
                            </div>
                        ) : null}
                    </div>
                </div>
            ) : null}
        </div>
    );

    const scheduleStepContent = (
        <div className="space-y-4">
            <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-800 tracking-tight">Pick a date and time</h2>
                <p className="text-xs text-slate-500 mt-0.5">Choose a timezone to align the available times to your local schedule.</p>
            </div>

            <div className="space-y-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                    </svg>
                    Timezone
                </label>
                <div className="rounded-xl border border-slate-200 bg-white p-1 hover:border-slate-300 transition-all duration-200">
                    <TimezoneSelectField
                        id="external-booking-timezone"
                        value={selectedTimezone || "UTC"}
                        onChange={setSelectedTimezone}
                        helperText="All session times below adapt to your selected timezone."
                    />
                </div>
            </div>

            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
                    <div className="flex items-center gap-2 mb-4 border-b border-slate-100 pb-3">
                        <div className="text-slate-400">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                            </svg>
                        </div>
                        <div>
                            <p className="text-sm font-semibold text-slate-900">Select a Date</p>
                            <p className="text-xs text-slate-500">Pick an active day on the calendar.</p>
                        </div>
                    </div>
                    <div className="overflow-x-auto flex justify-center">
                        <Calendar
                            onChange={(value) => {
                                if (!value || Array.isArray(value)) {
                                    setDate("");
                                    return;
                                }
                                setDate(format(value, "yyyy-MM-dd"));
                            }}
                            value={date ? new Date(`${date}T00:00:00`) : null}
                            className="appointment-calendar appointment-calendar--compact appointment-calendar--borderless"
                            minDate={todayStart}
                            next2Label={null}
                            prev2Label={null}
                            showNeighboringMonth={false}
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
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm flex flex-col">
                    <div className="flex items-center gap-2 mb-4 border-b border-slate-100 pb-3">
                        <div className="text-slate-400">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                        </div>
                        <div>
                            <p className="text-sm font-semibold text-slate-900">Available Times</p>
                            <p className="text-xs text-slate-500">Pick your preferred slot.</p>
                        </div>
                    </div>

                    <div className="flex-1 rounded-xl bg-slate-50/50 p-3 border border-slate-100 max-h-[320px] overflow-y-auto custom-scrollbar space-y-4">
                        {dateError ? (
                            <div className="text-center py-6 text-sm text-amber-700 font-medium">
                                {dateError}
                            </div>
                        ) : availableSlots.length > 0 ? (
                            <div className="space-y-4">
                                {groupedSlots.morning.length > 0 && (
                                    <div className="space-y-2">
                                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                            <svg className="h-3.5 w-3.5 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m0-12.728l.707.707m12.728 12.728l.707-.707M12 8a4 4 0 100 8 4 4 0 000-8z" />
                                            </svg>
                                            Morning
                                        </p>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                            {groupedSlots.morning.map((slot) => (
                                                <button
                                                    key={slot}
                                                    type="button"
                                                    onClick={() => setTime(slot)}
                                                    className={`rounded-lg border py-2 px-1 text-[11px] font-semibold transition-all duration-200 transform hover:scale-[1.02] active:scale-[0.98] text-center ${
                                                        time === slot
                                                            ? "border-[#00401C] bg-[#00401C] text-white shadow-sm"
                                                            : "border-slate-200 bg-white text-slate-700 hover:border-[#00401C]/40 hover:bg-[#00401C]/5 hover:text-[#00401C]"
                                                    }`}
                                                >
                                                    {formatTime12h(slot)}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {groupedSlots.afternoon.length > 0 && (
                                    <div className="space-y-2">
                                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                            <svg className="h-3.5 w-3.5 text-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m0-12.728l.707.707m12.728 12.728l.707-.707M12 8a4 4 0 100 8 4 4 0 000-8z" />
                                            </svg>
                                            Afternoon
                                        </p>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                            {groupedSlots.afternoon.map((slot) => (
                                                <button
                                                    key={slot}
                                                    type="button"
                                                    onClick={() => setTime(slot)}
                                                    className={`rounded-lg border py-2 px-1 text-[11px] font-semibold transition-all duration-200 transform hover:scale-[1.02] active:scale-[0.98] text-center ${
                                                        time === slot
                                                            ? "border-[#00401C] bg-[#00401C] text-white shadow-sm"
                                                            : "border-slate-200 bg-white text-slate-700 hover:border-[#00401C]/40 hover:bg-[#00401C]/5 hover:text-[#00401C]"
                                                    }`}
                                                >
                                                    {formatTime12h(slot)}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {groupedSlots.evening.length > 0 && (
                                    <div className="space-y-2">
                                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                            <svg className="h-3.5 w-3.5 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                                            </svg>
                                            Evening
                                        </p>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                            {groupedSlots.evening.map((slot) => (
                                                <button
                                                    key={slot}
                                                    type="button"
                                                    onClick={() => setTime(slot)}
                                                    className={`rounded-lg border py-2 px-1 text-[11px] font-semibold transition-all duration-200 transform hover:scale-[1.02] active:scale-[0.98] text-center ${
                                                        time === slot
                                                            ? "border-[#00401C] bg-[#00401C] text-white shadow-sm"
                                                            : "border-slate-200 bg-white text-slate-700 hover:border-[#00401C]/40 hover:bg-[#00401C]/5 hover:text-[#00401C]"
                                                    }`}
                                                >
                                                    {formatTime12h(slot)}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center text-center py-10 px-4 text-slate-500">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-slate-300 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                                </svg>
                                <p className="text-sm font-medium text-slate-600">No Date Selected</p>
                                <p className="text-xs text-slate-400 mt-1 max-w-[180px]">Select a date from the calendar to view available slots.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );

    const reviewStepContent = (
        <div className="space-y-4">
            <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-800 tracking-tight">Review your appointment</h2>
                <p className="text-xs text-slate-500 mt-0.5">Ensure everything is correct before confirming your reservation.</p>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
                <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm space-y-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-50 pb-2">
                        Contact Details
                    </h3>
                    <div className="space-y-3 text-sm">
                        <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-50">
                            <span className="text-slate-500 font-medium">Name</span>
                            <span className="font-semibold text-slate-900">{guestName.trim() || "Not set"}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-50">
                            <span className="text-slate-500 font-medium">Email</span>
                            <span className="font-semibold text-slate-900 truncate max-w-[180px]" title={guestEmail.trim()}>{guestEmail.trim() || "Not set"}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 py-1.5">
                            <span className="text-slate-500 font-medium">Phone</span>
                            <span className="font-semibold text-slate-900">{guestPhone.trim() || "Not set"}</span>
                        </div>
                    </div>
                </div>

                <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm space-y-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-50 pb-2">
                        Appointment Info
                    </h3>
                    <div className="space-y-3 text-sm">
                        <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-50">
                            <span className="text-slate-500 font-medium">Mode</span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                                {bookingModeLabel}
                            </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-50">
                            <span className="text-slate-500 font-medium">Reason</span>
                            <span className="font-semibold text-slate-900">{bookingReasonLabel}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-50">
                            <span className="text-slate-500 font-medium">Date</span>
                            <span className="font-semibold text-slate-900">{bookingDateLabel}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 py-1.5">
                            <span className="text-slate-500 font-medium">Time</span>
                            <span className="font-semibold text-slate-900">{bookingTimeLabel}</span>
                        </div>
                    </div>
                </div>
            </div>

            {appointmentPaymentRequired ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/30 p-5 shadow-sm space-y-4">
                    <div className="flex gap-3">
                        <div className="text-amber-600 shrink-0">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                            </svg>
                        </div>
                        <div>
                            <h4 className="text-sm font-bold text-amber-900">Payment required to secure booking</h4>
                            <p className="text-xs text-amber-700 mt-0.5">
                                {pendingPayment?.paymentDescription || "The checkout amount is confirmed in your billing currency before payment."}
                            </p>
                        </div>
                    </div>

                    <div className="space-y-1.5 pt-2">
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Billing Country</label>
                        <div className="relative rounded-xl border border-slate-200 bg-white transition-all duration-200 focus-within:border-[#00401C] focus-within:ring-4 focus-within:ring-[#00401C]/5 hover:border-slate-300 max-w-sm">
                            <select
                                className="block w-full border-0 bg-transparent pl-4 pr-10 py-2.5 text-sm text-slate-900 outline-none focus:ring-0 appearance-none cursor-pointer"
                                value={billingCountry}
                                onChange={(e) => setBillingCountry(e.target.value)}
                            >
                                <option value="">{locationLoading ? "Detecting..." : "Select your country"}</option>
                                {BILLING_COUNTRIES.map((c) => (
                                    <option key={c.code} value={c.code}>
                                        {c.name}
                                    </option>
                                ))}
                            </select>
                            <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                                </svg>
                            </div>
                        </div>
                        <p className="text-[10px] text-slate-400">Required to activate regional payment methods.</p>
                    </div>
                </div>
            ) : (
                <div className="rounded-2xl border border-slate-100 bg-slate-50/50 p-4 text-xs text-slate-500 flex items-center gap-2">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-slate-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    No payment is required for this booking. Confirm to complete.
                </div>
            )}
        </div>
    );

    return (
        <Fragment>
            <Head>
                <title>{orgDisplayName ? `Book | ${orgDisplayName}` : "Book Appointment"}</title>
            </Head>
            <FrontLayout showFooter={false} showHeader={false} msg={false}><>
                <ToastContainer />
                <div className="min-h-[100svh] bg-slate-50/60 relative py-4 px-3 sm:py-6">
                    {/* Decorative Blurs */}
                    <div className="absolute inset-0 -z-10 overflow-hidden">
                        <div className="absolute left-[15%] top-[10%] h-[30rem] w-[30rem] rounded-full bg-emerald-500/[0.03] blur-[120px]" />
                        <div className="absolute right-[15%] bottom-[15%] h-[30rem] w-[30rem] rounded-full bg-yellow-500/[0.02] blur-[120px]" />
                    </div>

                    <div className="mx-auto flex min-h-[calc(100svh-4rem)] w-full max-w-5xl flex-col gap-4">
                        {/* Elegant Header Card */}
                        <header className="overflow-hidden rounded-2xl border border-slate-200/60 bg-white p-4 sm:p-5 shadow-sm">
                            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                                <div className="flex items-center gap-4">
                                    {orgAvatarSrc ? (
                                        <img
                                            className="h-14 w-14 rounded-2xl border border-slate-100 bg-slate-50 object-cover shadow-sm shrink-0"
                                            alt=""
                                            src={orgAvatarSrc}
                                            loading="eager"
                                            decoding="async"
                                            onError={() => setAvatarBroken(true)}
                                        />
                                    ) : (
                                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50/50 text-base font-bold text-[#00401C] shadow-sm shrink-0">
                                            {orgInitials}
                                        </div>
                                    )}
                                    <div className="min-w-0">
                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                                            Booking Page
                                        </span>
                                        <h1 className="mt-1 truncate text-xl font-bold text-slate-800 tracking-tight sm:text-2xl">{orgDisplayName}</h1>
                                        <p className="text-xs text-slate-500 mt-0.5">{pageDescription}</p>
                                    </div>
                                </div>

                                <div className="w-full max-w-md lg:ml-auto" />
                            </div>
                        </header>

                        {/* Main Grid */}
                        <div className="grid flex-1 gap-4 items-start">
                            <section className="overflow-hidden rounded-2xl border border-slate-200/60 bg-white p-4 sm:p-5 shadow-sm">
                                {/* Slim Flow Progress */}
                                {!loading && !loadError && enabledModes.length > 0 && !created && !pendingPayment && (
                                    <div className="mb-5 pb-4 border-b border-slate-100">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-2 mb-2">
                                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                                {BOOKING_STEPS.map((step, index) => {
                                                    const isActive = index === currentBookingStep;
                                                    const isDone = index < currentBookingStep;
                                                    return (
                                                        <button
                                                            key={step.id}
                                                            type="button"
                                                            disabled={index > currentBookingStep}
                                                            onClick={() => { if (index <= currentBookingStep) setBookingStep(index); }}
                                                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all duration-200 ${
                                                                isActive
                                                                    ? "bg-[#00401C] text-white"
                                                                    : isDone
                                                                        ? "bg-emerald-100 text-emerald-800 cursor-pointer hover:bg-emerald-200"
                                                                        : "bg-slate-100 text-slate-400 cursor-not-allowed"
                                                            }`}
                                                        >
                                                            <span className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
                                                                isActive ? "bg-white/20" : isDone ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-400"
                                                            }`}>
                                                                {isDone ? (
                                                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                                    </svg>
                                                                ) : index + 1}
                                                            </span>
                                                            {step.title}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider shrink-0">
                                                {currentBookingStep + 1} / {BOOKING_STEPS.length}
                                            </span>
                                        </div>
                                        <div className="h-1 rounded-full bg-slate-100">
                                            <div
                                                className="h-1 rounded-full bg-[#00401C] transition-all duration-500"
                                                style={{ width: `${((currentBookingStep + 1) / BOOKING_STEPS.length) * 100}%` }}
                                            />
                                        </div>
                                    </div>
                                )}

                                {loading ? (
                                    <div className="flex flex-col items-center justify-center py-16 text-slate-500">
                                        <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#00401C]" />
                                        <p className="mt-4 text-sm font-semibold text-slate-600">Retrieving details...</p>
                                    </div>
                                ) : loadError ? (
                                    <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-5 text-center">
                                        <p className="text-sm font-semibold text-amber-800">{loadError}</p>
                                    </div>
                                ) : !enabledModes.length ? (
                                    <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-5 text-center">
                                        <p className="text-sm font-semibold text-amber-800">This organization has not configured availability yet.</p>
                                    </div>
                                ) : onlineEnabled && !onlineExternalSupported ? (
                                    <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-5 text-center space-y-2">
                                        <p className="text-sm font-semibold text-amber-800">Online bookings are temporarily unavailable for external guests.</p>
                                        <p className="text-xs text-amber-600">Please reach out to the organization to update their booking preferences.</p>
                                    </div>
                                ) : pendingPayment ? (
                                    <div className="rounded-xl border border-amber-200 bg-amber-50/30 p-6 space-y-6">
                                        <div>
                                            <h3 className="text-base font-bold text-slate-800">Payment Pending</h3>
                                            <p className="text-xs text-slate-500 mt-0.5">Please finalize payment to secure the selected date/time slot.</p>
                                        </div>

                                        <div className="rounded-2xl bg-white p-5 border border-slate-100 flex flex-col items-center justify-center text-center shadow-sm">
                                            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Due</span>
                                            <span className="text-3xl font-extrabold text-slate-850 mt-1">
                                                {formatAppointmentCurrency(pendingPayment.paymentCurrency, pendingPayment.paymentAmount)}
                                            </span>
                                            <span className="text-[10px] text-slate-400 mt-1.5">{pendingPayment.paymentDescription || "Secure Checkout Session"}</span>
                                        </div>

                                        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-3 border-t border-slate-100 pt-4">
                                            <button
                                                type="button"
                                                className="w-full sm:w-auto inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 transition"
                                                onClick={() => setPendingPayment(null)}
                                            >
                                                Back
                                            </button>
                                            <button
                                                type="button"
                                                className="w-full sm:w-auto inline-flex h-11 items-center justify-center rounded-xl bg-[#00401C] px-6 text-sm font-semibold text-white shadow-md shadow-[#00401C]/10 hover:bg-[#095a41] active:scale-95 transition"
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
                                                                      await confirmExternalAppointmentPayment(reference);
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
                                                          ))}
                                            >
                                                {paymentGatewayLabel}
                                            </button>
                                        </div>
                                    </div>
                                ) : created ? (
                                    <div className="rounded-2xl border border-emerald-100 bg-emerald-50/20 p-6 text-center space-y-6">
                                        <div className="flex flex-col items-center">
                                            <div className="rounded-full bg-emerald-100 p-3.5 text-emerald-800 shadow-sm animate-bounce">
                                                <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                                </svg>
                                            </div>
                                            <h3 className="text-xl font-bold text-slate-800 mt-4">Booking Confirmed!</h3>
                                            <p className="text-sm text-slate-600 mt-1.5 max-w-sm mx-auto">
                                                Your appointment is set and your host has been notified. Check your email for full details.
                                            </p>
                                        </div>

                                        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-3 border-t border-slate-100/50 pt-5">
                                            {calendarLink ? (
                                                <a
                                                    className="w-full sm:w-auto inline-flex h-10 items-center justify-center rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white shadow hover:opacity-95 active:scale-95 transition"
                                                    href={calendarLink}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                >
                                                    Add to Google Calendar
                                                </a>
                                            ) : null}
                                            <button
                                                type="button"
                                                className="w-full sm:w-auto inline-flex h-10 items-center justify-center rounded-xl border border-emerald-200 bg-white px-5 text-xs font-semibold text-emerald-850 hover:bg-emerald-50 active:scale-95 transition"
                                                onClick={() => {
                                                    setCreated(null);
                                                    setReason("");
                                                    setCategory("");
                                                    setDate("");
                                                    setTime("");
                                                    setBookingStep(0);
                                                }}
                                            >
                                                Book Another
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <form
                                        className="space-y-6"
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            if (currentBookingStep === 0) {
                                                if (!detailsStepComplete) {
                                                    toast.error("Complete the first step before continuing.");
                                                    return;
                                                }
                                                goToNextStep();
                                                return;
                                            }
                                            if (currentBookingStep === 1) {
                                                if (!scheduleStepComplete) {
                                                    toast.error("Choose a valid date and time first.");
                                                    return;
                                                }
                                                goToNextStep();
                                                return;
                                            }
                                            submit();
                                        }}
                                    >
                                        <div className="space-y-4">
                                            {currentBookingStep === 0 ? detailsStepContent : null}
                                            {currentBookingStep === 1 ? scheduleStepContent : null}
                                            {currentBookingStep === 2 ? reviewStepContent : null}
                                        </div>

                                        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
                                            <button
                                                type="button"
                                                className="w-full sm:w-auto inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-55"
                                                onClick={goToPreviousStep}
                                                disabled={currentBookingStep === 0}
                                            >
                                                Back
                                            </button>
                                            {currentBookingStep < 2 ? (
                                                <button
                                                    type="submit"
                                                    className="w-full sm:w-auto inline-flex h-11 items-center justify-center rounded-xl bg-[#00401C] px-6 text-sm font-semibold text-white shadow hover:bg-[#095a41] active:scale-95 transition-all"
                                                >
                                                    Continue
                                                </button>
                                            ) : (
                                                <button
                                                    type="submit"
                                                    disabled={!canSubmit || submitting}
                                                    className="w-full sm:w-auto inline-flex h-11 items-center justify-center rounded-xl bg-[#00401C] px-6 text-sm font-semibold text-white shadow hover:bg-[#095a41] active:scale-95 disabled:cursor-not-allowed disabled:opacity-55 transition-all"
                                                >
                                                    {submitting ? "Booking..." : appointmentPaymentRequired ? "Proceed to Payment" : "Book Appointment"}
                                                </button>
                                            )}
                                        </div>
                                    </form>
                                )}
                            </section>
                            {/* Sidebar Summary — commented out; booking block is now full-width */}
                        </div>
                    </div>
                </div>
            </></FrontLayout>
        </Fragment>
    );
};

const ExternalBookingPageWrapper = (): JSX.Element => (
    <LocationProvider>
        <ExternalBookingPage />
    </LocationProvider>
);

export default withWorkspaceProviders(ExternalBookingPageWrapper);

