import React, { useState, useEffect, useMemo } from "react";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import AvailabilityModal from "./modals/AvailabilityModal";
import { useRecoilValue } from "recoil";
import { UserAtom } from "../atoms/UserAtom";
import { useRouter } from "next/router";
import { Calendar, momentLocalizer } from "react-big-calendar"; // optional (can replace with react-big-calendar)
import moment from 'moment'
import 'react-big-calendar/lib/css/react-big-calendar.css';
import axios from 'axios';
import { SERVER_URL } from 'utils/constants';
import { checkAccess } from "@/utils/checkAccess";
import { useWebRTCContext } from "context/WebRTCContext";
import { useActiveProfile } from "@/hooks/use-active-profile";
import AppointmentLinkBuilder from "@/components/crm/AppointmentLinkBuilder";

const localizer = momentLocalizer(moment)

// const GET_USER_APPOINTMENTS = gql`

const AppointmentComp = ({ adminUserAccess }: { adminUserAccess: any }) => {

    const [open, setOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<"appointments" | "calendar" | "links">("appointments");
    const user = useRecoilValue(UserAtom);
    const router = useRouter();
    const { query } = router;
    const { activeProfile } = useActiveProfile();
    const [appointments, setAppointments] = useState<any[]>([]);
    const [stackView, setStackView] = useState<"grid" | "list">("grid");
    const [selectedCalendarEvent, setSelectedCalendarEvent] = useState<any>(null);
    const { startCall, isCalling, inCall } = useWebRTCContext();

    const normalizeId = (v: any) => {
        if (Array.isArray(v)) return v[0] ? String(v[0]) : "";
        if (v === undefined || v === null) return "";
        return String(v);
    };

    const formatTime12h = (t: string) => {
        const m = moment(t.trim(), ["HH:mm", "h:mm A"], true);
        return m.isValid() ? m.format("h:mm A") : t;
    };

    const formatTimeRange12h = (range: string) => {
        if (!range || range === "N/A") return range;
        if (range.includes("-")) {
            return range.split("-").map(formatTime12h).join(" - ");
        }
        return formatTime12h(range);
    };

    const getAppointmentCvUrl = (appointment: any) => {
        const raw =
            appointment?.cvUrl ||
            appointment?.resumeUrl ||
            appointment?.cv?.url ||
            appointment?.cv?.viewUrl ||
            appointment?.cv?.link ||
            appointment?.cv?.publicUrl;
        return typeof raw === "string" ? raw.trim() : "";
    };

    const getAppointmentCvFileName = (appointment: any) => {
        const raw = appointment?.cvFileName || appointment?.cv?.fileName || appointment?.cv?.name;
        return typeof raw === "string" ? raw.trim() : "";
    };

    const actingOrgId = useMemo(() => {
        if (activeProfile?.type === "org" && activeProfile?.id) return String(activeProfile.id);
        return "";
    }, [activeProfile?.id, activeProfile?.type, query.page]);

    const currentUserId = useMemo(() => normalizeId((user as any)?.id || (user as any)?._id), [user]);
    const viewingAsOrg = Boolean(actingOrgId);
    const actorId = viewingAsOrg ? actingOrgId : currentUserId;

    useEffect(() => {
        if (!router.isReady || !viewingAsOrg) return;
        const openAvailability = typeof query.openAvailability === "string"
            ? query.openAvailability
            : Array.isArray(query.openAvailability)
                ? query.openAvailability[0]
                : "";
        if (!["1", "true", "yes"].includes(String(openAvailability).toLowerCase())) return;

        setOpen(true);

        const nextQuery = { ...router.query };
        delete (nextQuery as any).openAvailability;
        router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
    }, [query.openAvailability, router, viewingAsOrg]);

    const getAppointmentWindow = (appointment: any) => {
        const date = String(appointment?.date || "").trim();
        const time = String(appointment?.time || "").trim();
        if (!date) return null;

        const parseOnDate = (t: string) => moment(`${date} ${t}`, "YYYY-MM-DD HH:mm", true);

        if (time && time.includes("-")) {
            const [rawStart, rawEnd] = time.split("-").map((s: string) => s.trim());
            const start = parseOnDate(rawStart);
            const end = parseOnDate(rawEnd);
            if (start.isValid() && end.isValid()) return { start, end };
        }

        const start = time ? parseOnDate(time) : moment(date, "YYYY-MM-DD", true);
        if (!start.isValid()) return null;
        const end = start.clone().add(60, "minutes");
        return { start, end };
    };

    const startPlatformVideoCall = async (appointment: any) => {
        const currentActorId = normalizeId(actorId);
        if (!currentActorId) {
            toast.error("Please sign in to start a call.");
            return;
        }

        const fromId = normalizeId(appointment?.from?._id || appointment?.from?.id || appointment?.fromId || appointment?.from);
        const toId = normalizeId(appointment?.to?._id || appointment?.to?.id || appointment?.toId || appointment?.to);

        const targetId =
            (fromId && fromId !== currentActorId ? fromId : "") ||
            (toId && toId !== currentActorId ? toId : "");

        if (!targetId) {
            toast.error("Unable to start call: missing participant.");
            return;
        }

        const targetName =
            targetId === fromId
                ? String(appointment?.from?.name || "Participant")
                : String(appointment?.to?.name || "Participant");

        try {
            const callerName = String(activeProfile?.name || (user as any)?.name || "People Power org");
            await startCall(targetId, targetName, callerName, "video", viewingAsOrg ? activeProfile?.image : (user as any)?.image);
            toast.info(`Calling ${targetName}…`, { autoClose: 2500 });
        } catch (e) {
            console.error(e);
            const msg = e instanceof Error ? e.message : "";
            toast.error(msg ? `Failed to start the call: ${msg}` : "Failed to start the call.");
        }
    };

    useEffect(() => {
        const fetchAppointments = async () => {
            if (!actorId) {
                setAppointments([]);
                return;
            }

            try {
                const response = await axios.get(`${SERVER_URL}/api/v5/appointments`, viewingAsOrg ? {
                    params: {
                        orgId: actingOrgId,
                        _ts: Date.now(),
                    },
                    headers: {
                        "x-acting-as": `org:${actingOrgId}`,
                    },
                } : {
                    params: {
                        _ts: Date.now(),
                    },
                });

                const normalizedAppointments = Array.isArray(response.data)
                    ? response.data
                    : Array.isArray(response.data?.appointments)
                        ? response.data.appointments
                        : Array.isArray(response.data?.data)
                            ? response.data.data
                            : [];

                setAppointments(normalizedAppointments);
            } catch (error) {
                console.error("Error fetching appointments:", error);
                setAppointments([]);
            }
        };

        fetchAppointments();
    }, [actingOrgId, actorId, viewingAsOrg]);


    const deleteAppointment = async (id: string) => {
        try {
            await axios.delete(`${SERVER_URL}/api/v5/appointments/${id}`, viewingAsOrg ? {
                headers: {
                    "x-acting-as": `org:${actingOrgId}`,
                },
            } : undefined);
            toast.success("Appointment successfully cancelled!");
            // Remove deleted appointment from state
            setAppointments(prev => prev.filter(app => app._id !== id));
        } catch (error) {
            console.error(error);
            toast.error("Failed to cancel appointment");
        }
    };

    const updateAppointmentStatus = async (id: string, status: "SCHEDULED" | "COMPLETED") => {
        try {
            const { data } = await axios.patch(
                `${SERVER_URL}/api/v5/appointments/${id}/status`,
                { status },
                viewingAsOrg
                    ? {
                        headers: {
                            "x-acting-as": `org:${actingOrgId}`,
                        },
                    }
                    : undefined,
            );
            setAppointments((prev) =>
                prev.map((appointment) =>
                    appointment._id === id || appointment.id === id
                        ? { ...appointment, ...(data || {}), status }
                        : appointment,
                ),
            );
            toast.success(status === "COMPLETED" ? "Appointment marked completed." : "Appointment reopened.");
        } catch (error: any) {
            console.error(error);
            toast.error(error?.response?.data?.message || "Failed to update appointment status");
        }
    };

    // Map appointments to calendar events
    const calendarEvents = appointments.map((appointment) => {
        // Defensive: handle missing or malformed time
        let startDateTime, endDateTime;
        if (appointment.time && appointment.time.includes('-')) {
            const [startTime, endTime] = appointment.time.split('-');
            startDateTime = moment(`${appointment.date} ${startTime.trim()}`, 'YYYY-MM-DD HH:mm').toDate();
            endDateTime = moment(`${appointment.date} ${endTime.trim()}`, 'YYYY-MM-DD HH:mm').toDate();
        } else if (appointment.time) {
            startDateTime = moment(`${appointment.date} ${appointment.time.trim()}`, 'YYYY-MM-DD HH:mm').toDate();
            endDateTime = moment(`${appointment.date} ${appointment.time.trim()}`, 'YYYY-MM-DD HH:mm').add(1, 'hours').toDate();
        } else {
            startDateTime = moment(appointment.date, 'YYYY-MM-DD').toDate();
            endDateTime = moment(appointment.date, 'YYYY-MM-DD').add(1, 'hours').toDate();
        }
        // Defensive: ensure we don't read properties of null/undefined for title
        const fromId = normalizeId(appointment?.from?._id || appointment?.from?.id || appointment?.fromId || appointment?.from);
        const fromIsActor = Boolean(actorId) && fromId === actorId;
        const guestName =
            appointment?.guest?.name ||
            appointment?.guestName ||
            appointment?.bookerName ||
            appointment?.externalBooker?.name;
        const otherPartyName = guestName
            ? String(guestName)
            : (fromIsActor ? (appointment.to?.name ?? 'Unknown') : (appointment.from?.name ?? 'Unknown'));
        const modeLabel = appointment.mode ? ` (${appointment.mode})` : '';
        return {
            title: `${otherPartyName}${modeLabel}`,
            start: startDateTime,
            end: endDateTime,
            location: appointment.location,
            status: appointment.status,
            id: appointment._id,
            originalAppointment: appointment,
        };
    });
    // Debug: log calendarEvents
    useEffect(() => {
        if (activeTab === 'calendar') {
            console.log('Calendar Events:', calendarEvents);
        }
    }, [calendarEvents, activeTab]);

    const stats = useMemo(() => {
        const total = appointments.length;
        const cancelled = appointments.filter((a) => a?.status === "CANCELLED").length;
        const upcoming = appointments.filter((a) => {
            if (!a?.date) return false;
            return moment(a.date, "YYYY-MM-DD").endOf("day").isSameOrAfter(moment());
        }).length;
        return { total, cancelled, upcoming };
    }, [appointments]);

    const getExternalBookingUrl = () => {
        if (!actingOrgId) return "";
        if (typeof window === "undefined") return "";
        const orgName = String(activeProfile?.type === "org" ? activeProfile?.name : "").trim();
        const bookingSlug = orgName ? encodeURIComponent(orgName.replace(/\s+/g, "-")) : actingOrgId;
        return `${window.location.origin}/book/${bookingSlug}`;
    };

    const copyExternalBookingLink = async () => {
        const url = getExternalBookingUrl();
        if (!url) {
            toast.error("Missing organization context.");
            return;
        }

        try {
            try {
                const res = await axios.get(`${SERVER_URL}/api/v5/organization/get-availability`, {
                    params: { orgId: actingOrgId },
                });
                const online = res.data?.onlineSettings || {};
                const enabledModes = Array.isArray(res.data?.mode)
                    ? res.data.mode.filter((m: any) => m?.checked).map((m: any) => String(m?.name || "").toLowerCase())
                    : [];
                const onlineEnabled = enabledModes.includes("online");
                const linkType = String(online?.linkType || "").toLowerCase();
                const meetingLink = String(online?.meetingLink || "").trim();

                if (onlineEnabled && linkType === "custom" && !meetingLink) {
                    toast.warning('Online external bookings require "Use my own link" in Availability (Google Meet link, etc.).');
                }
            } catch {
                // non-blocking: still allow copying the link
            }

            if (navigator?.clipboard?.writeText) {
                await navigator.clipboard.writeText(url);
            } else {
                const textarea = document.createElement("textarea");
                textarea.value = url;
                textarea.style.position = "fixed";
                textarea.style.opacity = "0";
                document.body.appendChild(textarea);
                textarea.focus();
                textarea.select();
                document.execCommand("copy");
                document.body.removeChild(textarea);
            }
            toast.success("External booking link copied!");
        } catch (e) {
            console.error(e);
            toast.error("Failed to copy link.");
        }
    };

    const statusClass = (status?: string) => {
        if (status === "CANCELLED") return "bg-red-50 text-red-600 border border-red-200";
        if (status === "COMPLETED") return "bg-emerald-50 text-emerald-700 border border-emerald-200";
        return "bg-[#ecf8f0] text-[#0B6E4F] border border-[#0B6E4F]/40";
    };

    return (
        <>
            <ToastContainer />
            <div className="px-4 flex flex-col lg:flex-row gap-6">

                {/* Left Section: Appointments / Calendar */}
                <div className="flex-1">
                    <div className="rounded-2xl border border-[#0B6E4F]/20 bg-gradient-to-br from-[#ecf8f0] via-white to-white px-4 py-3 sm:px-5 sm:py-4 shadow-sm">
                        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="flex items-center gap-2 rounded-xl border border-[#0B6E4F]/30 bg-white px-3 py-2">
                                    <span className="text-xs text-gray-500">Total</span>
                                    <span className="text-sm font-semibold text-gray-900">{stats.total}</span>
                                </div>
                                <div className="flex items-center gap-2 rounded-xl border border-[#0B6E4F]/30 bg-white px-3 py-2">
                                    <span className="text-xs text-gray-500">Upcoming</span>
                                    <span className="text-sm font-semibold text-gray-900">{stats.upcoming}</span>
                                </div>
                                <div className="flex items-center gap-2 rounded-xl border border-[#0B6E4F]/30 bg-white px-3 py-2">
                                    <span className="text-xs text-gray-500">Cancelled</span>
                                    <span className="text-sm font-semibold text-gray-900">{stats.cancelled}</span>
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="flex items-center gap-2 rounded-full border border-gray-200 bg-white p-1">
                                    <button
                                        onClick={() => setStackView("grid")}
                                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition ${stackView === "grid"
                                            ? "bg-warning text-white shadow-sm"
                                            : "text-gray-600 hover:text-[#0B6E4F]"
                                            }`}
                                    >
                                        Grid
                                    </button>
                                    <button
                                        onClick={() => setStackView("list")}
                                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition ${stackView === "list"
                                            ? "bg-warning text-white shadow-sm"
                                            : "text-gray-600 hover:text-[#0B6E4F]"
                                            }`}
                                    >
                                        List
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>


                    <div className="mt-4 flex flex-wrap items-center gap-3">
                        <button
                            onClick={() => setActiveTab("appointments")}
                            className={`px-4 py-2 rounded-full text-sm font-medium transition ${activeTab === "appointments"
                                ? "bg-warning text-white shadow-sm"
                                : "bg-white text-gray-700 border border-gray-200 hover:border-[#0B6E4F]/40 hover:text-[#0B6E4F]"
                                }`}
                        >
                            Appointments
                        </button>
                        {checkAccess(adminUserAccess, "View Calendar") && (
                            <button
                                onClick={() => setActiveTab("calendar")}
                                className={`px-4 py-2 rounded-full text-sm font-medium transition ${activeTab === "calendar"
                                    ? "bg-warning text-white shadow-sm"
                                    : "bg-white text-gray-700 border border-gray-200 hover:border-[#0B6E4F]/40 hover:text-[#0B6E4F]"
                                    }`}
                            >
                                Calendar
                            </button>
                        )}
                        {viewingAsOrg && checkAccess(adminUserAccess, "Set Availability") && (
                            <button
                                onClick={() => setActiveTab("links")}
                                className={`px-4 py-2 rounded-full text-sm font-medium transition ${activeTab === "links"
                                    ? "bg-warning text-white shadow-sm"
                                    : "bg-white text-gray-700 border border-gray-200 hover:border-[#0B6E4F]/40 hover:text-[#0B6E4F]"
                                    }`}
                            >
                                Booking Links
                            </button>
                        )}
                    </div>

                    {activeTab === "appointments" ? (
                        <div className="mt-4 max-h-[70vh] overflow-y-auto pr-1">
                            <div className={`${stackView === "grid" ? "grid grid-cols-1 lg:grid-cols-2 gap-3" : "grid grid-cols-1 gap-2"}`}>
                                {appointments.length >= 1 ? (
                                    appointments.map((appointment: any) => {
                                        const cvUrl = getAppointmentCvUrl(appointment);
                                        const cvFileName = getAppointmentCvFileName(appointment);

                                        return (
                                            <div
                                                key={appointment._id}
                                                className="group rounded-xl border border-gray-200 bg-white p-3 shadow-sm transition hover:border-[#0B6E4F]/40 hover:shadow-md"
                                            >
                                            <div className="flex justify-between items-start mb-3">
                                                <div className="flex items-center gap-3">
                                                    <img
                                                        className="w-9 h-9 rounded-full object-cover border border-[#0B6E4F]/30"
                                                        src={
                                                            normalizeId(appointment?.from?._id || appointment?.from?.id || appointment?.fromId || appointment?.from) === actorId
                                                                ? (appointment.to?.image ?? "/images/user.png")
                                                                : (appointment.from?.image ?? "/images/user.png")
                                                        }
                                                        alt=""
                                                    />
                                                    <div>
                                                        {(() => {
                                                            const guestName =
                                                                appointment?.guest?.name ||
                                                                appointment?.guestName ||
                                                                appointment?.bookerName ||
                                                                appointment?.externalBooker?.name;
                                                            const guestEmail =
                                                                appointment?.guest?.email ||
                                                                appointment?.guestEmail ||
                                                                appointment?.bookerEmail ||
                                                                appointment?.externalBooker?.email;
                                                            const primaryName = guestName
                                                                ? String(guestName)
                                                                : (normalizeId(appointment?.from?._id || appointment?.from?.id || appointment?.fromId || appointment?.from) === actorId
                                                                    ? (appointment.to?.name ?? 'Unknown')
                                                                    : (appointment.from?.name ?? 'Unknown'));
                                                            return (
                                                                <>
                                                                    <p className="font-semibold text-sm text-gray-900">{primaryName}</p>
                                                                    {guestEmail ? <p className="text-[11px] text-gray-500">{String(guestEmail)}</p> : null}
                                                                </>
                                                            );
                                                        })()}
                                                        <p className="text-[11px] text-gray-500">{appointment.category || "General"}</p>
                                                    </div>
                                                </div>
                                                <div className="flex flex-col items-end gap-1">
                                                    <div className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${statusClass(appointment.status)}`}>
                                                        {appointment.status || "Scheduled"}
                                                    </div>
                                                    {(() => {
                                                        const directionKey = String(appointment?.direction || "").toUpperCase();
                                                        if (directionKey === "BOOKED_BY_ME") {
                                                            return (
                                                                <div className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                                                                    {viewingAsOrg ? "Booked by us" : "Booked by me"}
                                                                </div>
                                                            );
                                                        }
                                                        if (directionKey === "BOOKED_WITH_ME") {
                                                            return (
                                                                <div className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-purple-50 text-purple-700 border border-purple-200">
                                                                    {viewingAsOrg ? "Booked with us" : "Booked with me"}
                                                                </div>
                                                            );
                                                        }

                                                        const fromId = normalizeId(appointment?.from?._id || appointment?.from?.id || appointment?.fromId || appointment?.from);
                                                        const fallbackBookedByMe = Boolean(actorId) && fromId === actorId;
                                                        return (
                                                            <div
                                                                className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${fallbackBookedByMe
                                                                    ? "bg-blue-50 text-blue-700 border border-blue-200"
                                                                    : "bg-purple-50 text-purple-700 border border-purple-200"
                                                                    }`}
                                                            >
                                                                {fallbackBookedByMe
                                                                    ? (viewingAsOrg ? "Booked by us" : "Booked by me")
                                                                    : (viewingAsOrg ? "Booked with us" : "Booked with me")}
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-gray-700">
                                                <div className="rounded-lg bg-gray-50 px-2 py-1.5">
                                                    <p className="text-[10px] text-gray-500">Mode</p>
                                                    <p className="font-medium capitalize">{appointment.mode || "N/A"}</p>
                                                </div>
                                                <div className="rounded-lg bg-gray-50 px-2 py-1.5">
                                                    <p className="text-[10px] text-gray-500">Date</p>
                                                    <p className="font-medium">{appointment.date || "N/A"}</p>
                                                </div>
                                                <div className="rounded-lg bg-gray-50 px-2 py-1.5">
                                                    <p className="text-[10px] text-gray-500">Time</p>
                                                    <p className="font-medium">{formatTimeRange12h(appointment.time || "N/A")}</p>
                                                </div>
                                                <div className="rounded-lg bg-gray-50 px-2 py-1.5">
                                                    <p className="text-[10px] text-gray-500">Location</p>
                                                    <p className="font-medium">{appointment.location || "Online"}</p>
                                                </div>
                                            </div>

                                            {String(appointment.mode || "").toLowerCase() === "online" && (
                                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                                    {(() => {
                                                        const meetingUrl =
                                                            appointment?.meetingUrl ||
                                                            appointment?.meetingLink ||
                                                            appointment?.joinUrl ||
                                                            appointment?.meeting?.joinUrl ||
                                                            appointment?.meeting?.url;
                                                        if (!meetingUrl) {
                                                            const window = getAppointmentWindow(appointment);
                                                            const now = moment();
                                                            const canStart =
                                                                !window ||
                                                                now.isBetween(
                                                                    window.start.clone().subtract(15, "minutes"),
                                                                    window.end.clone().add(30, "minutes"),
                                                                    undefined,
                                                                    "[]"
                                                                );

                                                            return (
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => startPlatformVideoCall(appointment)}
                                                                        disabled={!canStart || isCalling || inCall}
                                                                        className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-medium text-white ${canStart && !isCalling && !inCall ? "bg-warning hover:opacity-90" : "bg-gray-300 cursor-not-allowed"
                                                                            }`}
                                                                        title={
                                                                            inCall
                                                                                ? "You’re already in a call."
                                                                                : isCalling
                                                                                    ? "Call in progress…"
                                                                                    : canStart
                                                                                        ? "Start People Power video call"
                                                                                        : "You can start the call 15 minutes before the appointment time."
                                                                        }
                                                                    >
                                                                        {inCall ? "In call" : isCalling ? "Calling…" : "Start video call"}
                                                                    </button>
                                                                    {!canStart && window?.start?.isValid?.() && (
                                                                        <span className="text-[11px] text-gray-500">
                                                                            Available from {window.start.clone().subtract(15, "minutes").format("h:mm A")}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            );
                                                        }
                                                        return (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => window.open(meetingUrl, "_blank", "noopener,noreferrer")}
                                                                    className="inline-flex items-center gap-2 rounded-full bg-warning px-3 py-1.5 text-[11px] font-medium text-white hover:opacity-90"
                                                                >
                                                                    Join meeting
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={async () => {
                                                                        try {
                                                                            await navigator.clipboard.writeText(String(meetingUrl));
                                                                            toast.success("Meeting link copied!");
                                                                        } catch {
                                                                            toast.error("Failed to copy link");
                                                                        }
                                                                    }}
                                                                    className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-medium text-gray-700 hover:border-[#0B6E4F]/40"
                                                                >
                                                                    Copy link
                                                                </button>
                                                            </>
                                                        );
                                                    })()}
                                                    {cvUrl ? (
                                                        <a
                                                            href={cvUrl}
                                                            target="_blank"
                                                            rel="noreferrer noopener"
                                                            title={cvFileName ? `View CV: ${cvFileName}` : "View CV"}
                                                            className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-medium text-gray-700 hover:border-[#0B6E4F]/40"
                                                        >
                                                            View CV
                                                        </a>
                                                    ) : null}
                                                </div>
                                            )}

                                            {String(appointment.mode || "").toLowerCase() !== "online" && cvUrl ? (
                                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                                    <a
                                                        href={cvUrl}
                                                        target="_blank"
                                                        rel="noreferrer noopener"
                                                        title={cvFileName ? `View CV: ${cvFileName}` : "View CV"}
                                                        className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-medium text-gray-700 hover:border-[#0B6E4F]/40"
                                                    >
                                                        View CV
                                                    </a>
                                                </div>
                                            ) : null}

                                            {(normalizeId(appointment?.from?._id || appointment?.from?.id || appointment?.fromId || appointment?.from) === actorId ||
                                                normalizeId(appointment?.to?._id || appointment?.to?.id || appointment?.toId || appointment?.to) === actorId ||
                                                appointment.from === null) && (
                                                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                                                        <label className="inline-flex items-center gap-2 text-[11px] font-medium text-gray-700">
                                                            <input
                                                                type="checkbox"
                                                                checked={String(appointment.status || "").toUpperCase() === "COMPLETED"}
                                                                onChange={(e) =>
                                                                    updateAppointmentStatus(
                                                                        appointment._id || appointment.id,
                                                                        e.target.checked ? "COMPLETED" : "SCHEDULED",
                                                                    )
                                                                }
                                                                className="h-4 w-4 rounded border-gray-300 accent-emerald-600"
                                                            />
                                                            Appointment completed
                                                        </label>
                                                        <button
                                                            onClick={() => deleteAppointment(appointment._id)}
                                                            className="inline-flex items-center gap-2 text-[11px] font-medium text-red-600 hover:text-red-700"
                                                        >
                                                            <svg
                                                                xmlns="http://www.w3.org/2000/svg"
                                                                width="14"
                                                                height="14"
                                                                fill="currentColor"
                                                                className="bi bi-trash3-fill"
                                                                viewBox="0 0 16 16"
                                                            >
                                                                <path d="M11 1.5v1h3.5a.5.5 0 0 1 0 1h-.538l-.853 10.66A2 2 0 0 1 11.115 16h-6.23a2 2 0 0 1-1.994-1.84L2.038 3.5H1.5a.5.5 0 0 1 0-1H5v-1A1.5 1.5 0 0 1 6.5 0h3A1.5 1.5 0 0 1 11 1.5m-5 0v1h4v-1z" />
                                                            </svg>
                                                            Cancel appointment
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })
                                ) : (
                                    <div className="col-span-full rounded-2xl border border-dashed border-[#0B6E4F]/40 bg-[#ecf8f0] p-6 text-center">
                                        <p className="text-sm text-[#0B6E4F]">No booked appointments yet.</p>
                                        <p className="mt-1 text-xs text-gray-600">Once someone schedules, their appointment will appear here.</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : activeTab === "links" ? (
                        <div className="mt-4">
                            <AppointmentLinkBuilder
                                orgId={actingOrgId}
                                orgName={activeProfile?.type === "org" ? String(activeProfile?.name || "") : undefined}
                            />
                        </div>
                    ) : (
                        <div className="mt-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 shadow-sm">
                            <Calendar
                                style={{ height: "80vh" }}
                                localizer={localizer}
                                events={calendarEvents}
                                startAccessor="start"
                                endAccessor="end"
                                titleAccessor="title"
                                onSelectEvent={(event: any) => setSelectedCalendarEvent(event.originalAppointment)}
                            />
                        </div>
                    )}
                </div>
            </div>

            {/* Availability Modal */}
            {viewingAsOrg ? <AvailabilityModal open={open} handleClick={() => setOpen(false)} /> : null}

            {/* Selected Calendar Event Modal */}
            {selectedCalendarEvent && (
                <div 
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    onClick={() => setSelectedCalendarEvent(null)}
                >
                    <div 
                        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gray-50/80">
                            <h3 className="font-bold text-gray-800">Appointment Details</h3>
                            <button 
                                onClick={() => setSelectedCalendarEvent(null)}
                                className="w-8 h-8 rounded-full bg-gray-200/50 hover:bg-gray-200 flex items-center justify-center text-gray-500 transition-colors"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16"><path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8 2.146 2.854Z"/></svg>
                            </button>
                        </div>
                        <div className="p-5 overflow-y-auto max-h-[80vh]">
                            {(() => {
                                const appointment = selectedCalendarEvent;
                                const cvUrl = getAppointmentCvUrl(appointment);
                                const cvFileName = getAppointmentCvFileName(appointment);
                                
                                return (
                                    <div className="flex flex-col gap-4">
                                        <div className="flex justify-between items-start">
                                            <div className="flex items-center gap-3">
                                                <img
                                                    className="w-12 h-12 rounded-full object-cover border-2 border-[#0B6E4F]/30"
                                                    src={
                                                        normalizeId(appointment?.from?._id || appointment?.from?.id || appointment?.fromId || appointment?.from) === actorId
                                                            ? (appointment.to?.image ?? "/images/user.png")
                                                            : (appointment.from?.image ?? "/images/user.png")
                                                    }
                                                    alt=""
                                                />
                                                <div>
                                                    {(() => {
                                                        const guestName =
                                                            appointment?.guest?.name ||
                                                            appointment?.guestName ||
                                                            appointment?.bookerName ||
                                                            appointment?.externalBooker?.name;
                                                        const guestEmail =
                                                            appointment?.guest?.email ||
                                                            appointment?.guestEmail ||
                                                            appointment?.bookerEmail ||
                                                            appointment?.externalBooker?.email;
                                                        const primaryName = guestName
                                                            ? String(guestName)
                                                            : (normalizeId(appointment?.from?._id || appointment?.from?.id || appointment?.fromId || appointment?.from) === actorId
                                                                ? (appointment.to?.name ?? 'Unknown')
                                                                : (appointment.from?.name ?? 'Unknown'));
                                                        return (
                                                            <>
                                                                <p className="font-bold text-base text-gray-900">{primaryName}</p>
                                                                {guestEmail ? <p className="text-sm text-gray-500">{String(guestEmail)}</p> : null}
                                                            </>
                                                        );
                                                    })()}
                                                    <p className="text-sm font-medium text-[#0B6E4F]">{appointment.category || "General"}</p>
                                                </div>
                                            </div>
                                            <div className="flex flex-col items-end gap-1.5">
                                                <div className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${statusClass(appointment.status)}`}>
                                                    {appointment.status || "Scheduled"}
                                                </div>
                                                {(() => {
                                                    const directionKey = String(appointment?.direction || "").toUpperCase();
                                                    if (directionKey === "BOOKED_BY_ME") {
                                                        return (
                                                            <div className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                                                                {viewingAsOrg ? "Booked by us" : "Booked by me"}
                                                            </div>
                                                        );
                                                    }
                                                    if (directionKey === "BOOKED_WITH_ME") {
                                                        return (
                                                            <div className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-purple-50 text-purple-700 border border-purple-200">
                                                                {viewingAsOrg ? "Booked with us" : "Booked with me"}
                                                            </div>
                                                        );
                                                    }

                                                    const fromId = normalizeId(appointment?.from?._id || appointment?.from?.id || appointment?.fromId || appointment?.from);
                                                    const fallbackBookedByMe = Boolean(actorId) && fromId === actorId;
                                                    return (
                                                        <div
                                                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${fallbackBookedByMe
                                                                ? "bg-blue-50 text-blue-700 border border-blue-200"
                                                                : "bg-purple-50 text-purple-700 border border-purple-200"
                                                                }`}
                                                        >
                                                            {fallbackBookedByMe
                                                                ? (viewingAsOrg ? "Booked by us" : "Booked by me")
                                                                : (viewingAsOrg ? "Booked with us" : "Booked with me")}
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-3 text-sm text-gray-700 mt-2 bg-gray-50 rounded-xl p-3 border border-gray-100">
                                            <div>
                                                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Mode</p>
                                                <p className="font-semibold capitalize mt-0.5">{appointment.mode || "N/A"}</p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Location</p>
                                                <p className="font-semibold mt-0.5">{appointment.location || "Online"}</p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Date</p>
                                                <p className="font-semibold mt-0.5">{appointment.date || "N/A"}</p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Time</p>
                                                <p className="font-semibold mt-0.5">{formatTimeRange12h(appointment.time || "N/A")}</p>
                                            </div>
                                            {appointment.reason && (
                                                <div className="col-span-2 mt-1">
                                                    <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Reason / Notes</p>
                                                    <p className="font-medium mt-0.5 text-gray-600 bg-white p-2 border border-gray-100 rounded-lg">{appointment.reason}</p>
                                                </div>
                                            )}
                                        </div>

                                        {String(appointment.mode || "").toLowerCase() === "online" && (
                                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                                {(() => {
                                                    const meetingUrl =
                                                        appointment?.meetingUrl ||
                                                        appointment?.meetingLink ||
                                                        appointment?.joinUrl ||
                                                        appointment?.meeting?.joinUrl ||
                                                        appointment?.meeting?.url;
                                                    if (!meetingUrl) {
                                                        const window = getAppointmentWindow(appointment);
                                                        const now = moment();
                                                        const canStart =
                                                            !window ||
                                                            now.isBetween(
                                                                window.start.clone().subtract(15, "minutes"),
                                                                window.end.clone().add(30, "minutes"),
                                                                undefined,
                                                                "[]"
                                                            );

                                                        return (
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        startPlatformVideoCall(appointment);
                                                                        setSelectedCalendarEvent(null);
                                                                    }}
                                                                    disabled={!canStart || isCalling || inCall}
                                                                    className={`inline-flex h-9 items-center gap-2 rounded-xl px-4 text-xs font-bold text-white ${canStart && !isCalling && !inCall ? "bg-warning hover:opacity-90 shadow-sm" : "bg-gray-300 cursor-not-allowed"
                                                                        }`}
                                                                >
                                                                    {inCall ? "In call" : isCalling ? "Calling…" : "Start Video Call"}
                                                                </button>
                                                                {!canStart && window?.start?.isValid?.() && (
                                                                    <span className="text-xs text-gray-500 font-medium bg-gray-100 px-3 py-1.5 rounded-lg">
                                                                        Available from {window.start.clone().subtract(15, "minutes").format("h:mm A")}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        );
                                                    }
                                                    return (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() => window.open(meetingUrl, "_blank", "noopener,noreferrer")}
                                                                className="inline-flex h-9 items-center gap-2 rounded-xl bg-warning px-4 text-xs font-bold text-white hover:opacity-90 shadow-sm"
                                                            >
                                                                Join Meeting
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    try {
                                                                        await navigator.clipboard.writeText(String(meetingUrl));
                                                                        toast.success("Meeting link copied!");
                                                                    } catch {
                                                                        toast.error("Failed to copy link");
                                                                    }
                                                                }}
                                                                className="inline-flex h-9 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-xs font-bold text-gray-700 hover:border-[#0B6E4F]/40 hover:bg-gray-50"
                                                            >
                                                                Copy Link
                                                            </button>
                                                        </>
                                                    );
                                                })()}
                                                {cvUrl ? (
                                                    <a
                                                        href={cvUrl}
                                                        target="_blank"
                                                        rel="noreferrer noopener"
                                                        title={cvFileName ? `View CV: ${cvFileName}` : "View CV"}
                                                        className="inline-flex h-9 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-xs font-bold text-gray-700 hover:border-[#0B6E4F]/40 hover:bg-gray-50"
                                                    >
                                                        View CV
                                                    </a>
                                                ) : null}
                                            </div>
                                        )}

                                        {String(appointment.mode || "").toLowerCase() !== "online" && cvUrl ? (
                                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                                <a
                                                    href={cvUrl}
                                                    target="_blank"
                                                    rel="noreferrer noopener"
                                                    title={cvFileName ? `View CV: ${cvFileName}` : "View CV"}
                                                    className="inline-flex h-9 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-xs font-bold text-gray-700 hover:border-[#0B6E4F]/40 hover:bg-gray-50"
                                                >
                                                    View CV
                                                </a>
                                            </div>
                                        ) : null}

                                        {(normalizeId(appointment?.from?._id || appointment?.from?.id || appointment?.fromId || appointment?.from) === actorId ||
                                            normalizeId(appointment?.to?._id || appointment?.to?.id || appointment?.toId || appointment?.to) === actorId ||
                                            appointment.from === null) && (
                                                <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
                                                    <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
                                                        <input
                                                            type="checkbox"
                                                            checked={String(appointment.status || "").toUpperCase() === "COMPLETED"}
                                                            onChange={(e) =>
                                                                updateAppointmentStatus(
                                                                    appointment._id || appointment.id,
                                                                    e.target.checked ? "COMPLETED" : "SCHEDULED",
                                                                )
                                                            }
                                                            className="h-4 w-4 rounded border-gray-300 accent-emerald-600"
                                                        />
                                                        Mark as Completed
                                                    </label>
                                                    <button
                                                        onClick={() => {
                                                            deleteAppointment(appointment._id);
                                                            setSelectedCalendarEvent(null);
                                                        }}
                                                        className="inline-flex items-center gap-2 text-xs font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 px-3 py-1.5 rounded-lg transition-colors"
                                                    >
                                                        <svg
                                                            xmlns="http://www.w3.org/2000/svg"
                                                            width="14"
                                                            height="14"
                                                            fill="currentColor"
                                                            className="bi bi-trash3-fill"
                                                            viewBox="0 0 16 16"
                                                        >
                                                            <path d="M11 1.5v1h3.5a.5.5 0 0 1 0 1h-.538l-.853 10.66A2 2 0 0 1 11.115 16h-6.23a2 2 0 0 1-1.994-1.84L2.038 3.5H1.5a.5.5 0 0 1 0-1H5v-1A1.5 1.5 0 0 1 6.5 0h3A1.5 1.5 0 0 1 11 1.5m-5 0v1h4v-1z" />
                                                        </svg>
                                                        Cancel Appointment
                                                    </button>
                                                </div>
                                            )}
                                    </div>
                                );
                            })()}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default AppointmentComp;
