import { useOrganizationBilling } from '@/hooks/use-organization-billing';
import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { useRecoilValue } from 'recoil';
import { UserAtom } from '../../atoms/UserAtom';
import { SERVER_URL } from 'utils/constants';
import { useRouter } from 'next/router';

const PLATFORM_MEETING_PROVIDER = "experthub";
const SUPPORTED_AUTO_PROVIDERS = [PLATFORM_MEETING_PROVIDER];

const Availability = ({ open, handleClick }: { open: boolean, handleClick: () => void }) => {
    const [steps, setSteps] = useState(0);
    const [location, setLocation] = useState('');
    const [room, setRoom] = useState('');
    const user = useRecoilValue(UserAtom);
    const [loading, setLoading] = useState(false);
    const [isEdit, setIsEdit] = useState(false);
    const router = useRouter();
    const { query } = router;
  const { currency: billingCurrency } = useOrganizationBilling(String(router.query.page || ""));

    const DEFAULT_MODE = [
        { name: 'online', checked: false },
        { name: 'in person', checked: false },
        { name: 'phone', checked: false }
    ];

    const normalizeMode = (incoming: any) => {
        const normalizeName = (value: unknown) => {
            const raw = String(value || "").trim().toLowerCase();
            if (raw === "in_person" || raw === "in-person" || raw === "inperson") return "in person";
            return raw;
        };
        const selected = new Set<string>();
        const byName: Record<string, any> = {};

        if (Array.isArray(incoming)) {
            for (const item of incoming.filter(Boolean)) {
                if (typeof item === "string") {
                    const key = normalizeName(item);
                    if (key) selected.add(key);
                } else if (item && typeof item === "object") {
                    const key = normalizeName((item as any).name ?? (item as any).mode ?? (item as any).type);
                    if (!key) continue;
                    byName[key] = item;
                    if ((item as any).checked !== false) selected.add(key);
                }
            }
        }
        return DEFAULT_MODE.map((def) => ({
            ...def,
            ...byName[def.name],
            name: def.name,
            checked: selected.has(def.name),
        }));
    };

    const [mode, setMode] = useState(() => normalizeMode([]));
    
    // Flat conditional flags for cleaner JSX and reliable parser behavior
    const isOnlineEnabled = useMemo(() => mode.find(m => m.name === 'online')?.checked ?? false, [mode]);
    const isInPersonEnabled = useMemo(() => mode.find(m => m.name === 'in person')?.checked ?? false, [mode]);
    const isPhoneEnabled = useMemo(() => mode.find(m => m.name === 'phone')?.checked ?? false, [mode]);

    const [onlineSetup, setOnlineSetup] = useState({
        method: "auto",
        provider: PLATFORM_MEETING_PROVIDER,
        allowedProviders: [PLATFORM_MEETING_PROVIDER] as string[],
        allowAttendeeToHost: false,
        meetingLink: "",
        durationMinutes: 60,
        bufferMinutes: 10,
        noticeHours: 2,
    });
    const [paymentSettings, setPaymentSettings] = useState({
        requirePayment: false,
        paymentAmount: 0,
        paymentCurrency: billingCurrency,
        paymentDescription: "",
    });
    const [slotsPerTime, setSlotsPerTime] = useState(1);

    const parseTimeParts = (value?: string) => {
        if (!value) return null;
        const match = value.trim().match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/);
        if (!match) return null;
        const hour = Number(match[1]);
        const minute = Number(match[2]);
        if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
        return { hour, minute };
    };

    const normalizeTimeForInput = (value?: string) => {
        const parts = parseTimeParts(value);
        if (!parts) return "";
        return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
    };

    const DEFAULT_DAYS = [
        { day: "Sunday", startTime: "", endTime: "", checked: false, windows: [] as any[], slotMode: "window" as const },
        { day: "Monday", startTime: "", endTime: "", checked: false, windows: [] as any[], slotMode: "window" as const },
        { day: "Tuesday", startTime: "", endTime: "", checked: false, windows: [] as any[], slotMode: "window" as const },
        { day: "Wednesday", startTime: "", endTime: "", checked: false, windows: [] as any[], slotMode: "window" as const },
        { day: "Thursday", startTime: "", endTime: "", checked: false, windows: [] as any[], slotMode: "window" as const },
        { day: "Friday", startTime: "", endTime: "", checked: false, windows: [] as any[], slotMode: "window" as const },
        { day: "Saturday", startTime: "", endTime: "", checked: false, windows: [] as any[], slotMode: "window" as const },
    ];

    const mergeDaysWithDefaults = (incoming: any) => {
        const incomingDays = Array.isArray(incoming) ? incoming : [];
        const byKey = new Map(incomingDays.map((d: any) => [String(d?.day || "").toLowerCase(), d]));
        return DEFAULT_DAYS.map((def) => {
            const existing = byKey.get(def.day.toLowerCase());
            const windows = Array.isArray(existing?.windows || existing?.timeWindows)
                ? (existing?.windows || existing?.timeWindows).map((w: any) => ({
                    startTime: normalizeTimeForInput(w?.startTime),
                    endTime: normalizeTimeForInput(w?.endTime),
                })).filter((w: any) => w.startTime && w.endTime)
                : [];
            return {
                ...def,
                ...existing,
                day: def.day,
                checked: !!existing?.checked,
                startTime: normalizeTimeForInput(existing?.startTime),
                endTime: normalizeTimeForInput(existing?.endTime),
                windows,
                slotMode: existing?.slotMode === "windows" || windows.length > 0 ? "windows" : "window",
            };
        });
    };

    const [days, setDays] = useState(() => mergeDaysWithDefaults([]));
    const [windowDrafts, setWindowDrafts] = useState<Record<number, { startTime: string; endTime: string }>>({});

    useEffect(() => {
        const pageId = String(query.page || '');
        if (user?.id && pageId) {
            axios.get(`${SERVER_URL}/api/v5/organization/get-availability`, {
                params: { orgId: pageId },
                headers: { "x-acting-as": `org:${pageId}` },
            }).then(res => {
                const data = res.data;
                if (data && Object.keys(data).length > 0) {
                    setIsEdit(true);
                    setLocation(data.location || "");
                    setRoom(data.room || "");
                    setMode(normalizeMode(data.mode));
                    const os = data.onlineSettings || {};
                    setOnlineSetup({
                        method: os.linkType === "custom" || os.meetingLink ? "custom" : "auto",
                        provider: os.meetingProvider || PLATFORM_MEETING_PROVIDER,
                        allowedProviders: Array.isArray(os.allowedProviders) ? os.allowedProviders : [PLATFORM_MEETING_PROVIDER],
                        allowAttendeeToHost: !!os.allowAttendeeToHost,
                        meetingLink: os.meetingLink || "",
                        durationMinutes: os.meetingDuration || 60,
                        bufferMinutes: os.meetingBuffer || 10,
                        noticeHours: (os.noticePeriod || 120) / 60,
                    });
                    const ps = data.paymentSettings || {};
                    setPaymentSettings({
                        requirePayment: !!ps.requirePayment,
                        paymentAmount: Number(ps.paymentAmount) || 0,
                        paymentCurrency: ps.paymentCurrency || billingCurrency,
                        paymentDescription: ps.paymentDescription || "",
                    });
                    setSlotsPerTime(Number(data.slotsPerTime) || 1);
                    setDays(mergeDaysWithDefaults(data.days));
                }
            }).catch(() => {
                setIsEdit(false);
            });
        }
    }, [user?.id, query.page]);

    const submitAvailability = async () => {
        const orgId = String(query.page || '');
        if (!orgId) return toast.error("Organization context missing");
        if (paymentSettings.requirePayment && paymentSettings.paymentAmount <= 0) {
            return toast.error("Enter a valid appointment payment amount.");
        }

        try {
            setLoading(true);
            const payload = {
                orgId,
                days: days.map(d => ({
                    ...d,
                    startTime: d.slotMode === "window" ? normalizeTimeForInput(d.startTime) : undefined,
                    endTime: d.slotMode === "window" ? normalizeTimeForInput(d.endTime) : undefined,
                    windows: d.slotMode === "windows" ? d.windows : [],
                })),
                mode,
                location,
                room,
                onlineSettings: {
                    enabled: isOnlineEnabled,
                    linkType: onlineSetup.method,
                    meetingProvider: onlineSetup.method === "auto" ? onlineSetup.provider : "",
                    allowedProviders: onlineSetup.method === "auto" ? onlineSetup.allowedProviders : [],
                    allowAttendeeToHost: onlineSetup.allowAttendeeToHost,
                    meetingLink: onlineSetup.method === "custom" ? onlineSetup.meetingLink.trim() : "",
                    meetingDuration: onlineSetup.durationMinutes,
                    meetingBuffer: onlineSetup.bufferMinutes,
                    noticePeriod: onlineSetup.noticeHours * 60,
                },
                paymentSettings,
                slotsPerTime,
            };
            const endpoint = isEdit ? "edit-availability" : "set-availability";
            await axios.post(`${SERVER_URL}/api/v5/organization/${endpoint}`, payload, {
                headers: { "x-acting-as": `org:${orgId}` },
            });
            toast.success("Availability saved!");
            handleClick();
        } catch (err: any) {
            toast.error(err?.response?.data?.message || "Failed to save availability");
        } finally {
            setLoading(false);
        }
    };

    const handleModeToggle = (index: number) => {
        setMode(prev => prev.map((m, i) => i === index ? { ...m, checked: !m.checked } : m));
    };

    const handleDayToggle = (index: number) => {
        setDays(prev => prev.map((d, i) => i === index ? { ...d, checked: !d.checked } : d));
    };

    const handleDayChange = (index: number, updates: any) => {
        setDays(prev => prev.map((d, i) => i === index ? { ...d, ...updates } : d));
    };

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
            <div onClick={handleClick} className="absolute inset-0 bg-black/50" />
            
            <div className="relative flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-warning/20 bg-gradient-to-br from-[#fffefc] to-white shadow-2xl">
                {/* Header */}
                <div className="flex items-center justify-between border-b bg-white px-6 py-4">
                    <div>
                        <h3 className="text-lg font-bold text-gray-900">Appointment Settings</h3>
                        <p className="text-xs text-gray-500">Configure how and when clients can book you.</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <button onClick={() => setSteps(0)} className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${steps === 0 ? "bg-warning text-white" : "bg-gray-100 text-gray-600"}`}>1. Mode</button>
                        <button onClick={() => setSteps(1)} className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${steps === 1 ? "bg-warning text-white" : "bg-gray-100 text-gray-600"}`}>2. Times</button>
                        <button onClick={handleClick} className="ml-2 text-gray-400 hover:text-gray-600 text-xl">×</button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-6">
                    <ToastContainer position="top-center" />
                    
                    {steps === 0 && (
                        <div className="space-y-6">
                            <div className="grid gap-4 md:grid-cols-3">
                                {mode.map((m, idx) => (
                                    <label key={m.name} className={`flex cursor-pointer flex-col gap-2 rounded-xl border p-4 transition ${m.checked ? "border-warning bg-warning/5" : "border-gray-100 hover:border-warning/30"}`}>
                                        <div className="flex items-center justify-between">
                                            <span className="text-sm font-bold capitalize text-gray-800">{m.name}</span>
                                            <input type="checkbox" checked={m.checked} onChange={() => handleModeToggle(idx)} className="h-4 w-4 rounded border-gray-300 accent-warning" />
                                        </div>
                                        <p className="text-[11px] text-gray-500">Enable {m.name} appointments for your clients.</p>
                                    </label>
                                ))}
                            </div>

                            {isOnlineEnabled && (
                                <div className="space-y-4 rounded-2xl border border-warning/10 bg-white p-5 shadow-sm">
                                    <div className="flex items-center justify-between border-b pb-3">
                                        <span className="text-sm font-bold text-gray-900">Online Meeting Provider</span>
                                        <div className="flex gap-2">
                                            <button onClick={() => setOnlineSetup(p => ({ ...p, method: 'auto' }))} className={`rounded-lg px-3 py-1 text-[11px] font-bold transition ${onlineSetup.method === 'auto' ? 'bg-warning text-white' : 'bg-gray-100 text-gray-500'}`}>People Power Video</button>
                                            <button onClick={() => setOnlineSetup(p => ({ ...p, method: 'custom' }))} className={`rounded-lg px-3 py-1 text-[11px] font-bold transition ${onlineSetup.method === 'custom' ? 'bg-warning text-white' : 'bg-gray-100 text-gray-500'}`}>My Own Link</button>
                                        </div>
                                    </div>

                                    {onlineSetup.method === 'custom' && (
                                        <div>
                                            <label className="mb-1 block text-[11px] font-bold text-gray-600 uppercase">Meeting Link</label>
                                            <input type="url" value={onlineSetup.meetingLink} onChange={e => setOnlineSetup(p => ({ ...p, meetingLink: e.target.value }))} className="w-full rounded-lg border border-gray-200 p-2.5 text-sm focus:border-warning focus:ring-0" placeholder="https://zoom.us/j/..." />
                                        </div>
                                    )}

                                    <div className="grid grid-cols-3 gap-4">
                                        <div>
                                            <label className="mb-1 block text-[11px] font-bold text-gray-600 uppercase">Duration</label>
                                            <select value={onlineSetup.durationMinutes} onChange={e => setOnlineSetup(p => ({ ...p, durationMinutes: Number(e.target.value) }))} className="w-full rounded-lg border border-gray-200 text-sm">
                                                {[30, 45, 60, 90].map(m => <option key={m} value={m}>{m}m</option>)}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="mb-1 block text-[11px] font-bold text-gray-600 uppercase">Buffer</label>
                                            <select value={onlineSetup.bufferMinutes} onChange={e => setOnlineSetup(p => ({ ...p, bufferMinutes: Number(e.target.value) }))} className="w-full rounded-lg border border-gray-200 text-sm">
                                                {[0, 5, 10, 15].map(m => <option key={m} value={m}>{m}m</option>)}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="mb-1 block text-[11px] font-bold text-gray-600 uppercase">Min. Notice</label>
                                            <select value={onlineSetup.noticeHours} onChange={e => setOnlineSetup(p => ({ ...p, noticeHours: Number(e.target.value) }))} className="w-full rounded-lg border border-gray-200 text-sm">
                                                {[1, 2, 6, 12, 24].map(h => <option key={h} value={h}>{h}h</option>)}
                                            </select>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {isInPersonEnabled && (
                                <div className="grid grid-cols-2 gap-4 rounded-2xl border border-warning/10 bg-white p-5 shadow-sm">
                                    <div className="col-span-2 border-b pb-2 mb-2">
                                        <span className="text-sm font-bold text-gray-900">In-Person Details</span>
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[11px] font-bold text-gray-600 uppercase">Location Name</label>
                                        <input type="text" value={location} onChange={e => setLocation(e.target.value)} className="w-full rounded-lg border border-gray-200 p-2.5 text-sm" placeholder="Main Office" />
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[11px] font-bold text-gray-600 uppercase">Room/Suite</label>
                                        <input type="text" value={room} onChange={e => setRoom(e.target.value)} className="w-full rounded-lg border border-gray-200 p-2.5 text-sm" placeholder="Room 402" />
                                    </div>
                                </div>
                            )}

                            <div className="space-y-4 rounded-2xl border border-warning/10 bg-white p-5 shadow-sm">
                                <div className="flex items-center justify-between border-b pb-3">
                                    <div>
                                        <span className="text-sm font-bold text-gray-900">Appointment Payments</span>
                                        <p className="text-[11px] text-gray-500">Collect a consultation fee before the booking is confirmed.</p>
                                    </div>
                                    <label className="flex items-center gap-2 text-xs font-semibold text-gray-600">
                                        <span>Require payment</span>
                                        <input
                                            type="checkbox"
                                            checked={paymentSettings.requirePayment}
                                            onChange={(e) => setPaymentSettings((prev) => ({ ...prev, requirePayment: e.target.checked }))}
                                            className="h-4 w-4 rounded border-gray-300 accent-warning"
                                        />
                                    </label>
                                </div>

                                {paymentSettings.requirePayment && (
                                    <div className="grid gap-4 md:grid-cols-2">
                                        <div>
                                            <label className="mb-1 block text-[11px] font-bold text-gray-600 uppercase">Amount ({billingCurrency})</label>
                                            <input
                                                type="number"
                                                min="0"
                                                value={paymentSettings.paymentAmount || ""}
                                                onChange={(e) => setPaymentSettings((prev) => ({ ...prev, paymentAmount: Number(e.target.value) }))}
                                                className="w-full rounded-lg border border-gray-200 p-2.5 text-sm focus:border-warning focus:ring-0"
                                                placeholder="5000"
                                            />
                                        </div>
                                        <div>
                                            <label className="mb-1 block text-[11px] font-bold text-gray-600 uppercase">Description</label>
                                            <input
                                                type="text"
                                                value={paymentSettings.paymentDescription}
                                                onChange={(e) => setPaymentSettings((prev) => ({ ...prev, paymentDescription: e.target.value }))}
                                                className="w-full rounded-lg border border-gray-200 p-2.5 text-sm focus:border-warning focus:ring-0"
                                                placeholder="Consultation fee"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="flex justify-end pt-4">
                                <button onClick={() => setSteps(1)} className="rounded-xl bg-warning px-8 py-3 font-bold text-white shadow-lg hover:opacity-90 active:scale-95 transition-all">Next: Set Times</button>
                            </div>
                        </div>
                    )}

                    {steps === 1 && (
                        <div className="space-y-6">
                            <div className="flex items-center justify-between rounded-2xl bg-gray-50 p-4">
                                <div>
                                    <span className="text-sm font-bold text-gray-900">Concurrent Slots</span>
                                    <p className="text-[11px] text-gray-500">How many people can book the same time cell?</p>
                                </div>
                                <input type="number" min="1" max="50" value={slotsPerTime} onChange={e => setSlotsPerTime(Number(e.target.value))} className="w-20 rounded-lg border border-gray-200 p-2 text-center text-sm font-bold focus:border-warning" />
                            </div>

                            <div className="space-y-2">
                                {days.map((d, idx) => (
                                    <div key={d.day} className={`flex items-center justify-between rounded-xl border p-3 transition ${d.checked ? "border-warning/30 bg-warning/5" : "border-gray-50"}`}>
                                        <div className="flex w-32 items-center gap-3">
                                            <input type="checkbox" checked={d.checked} onChange={() => handleDayToggle(idx)} className="h-4 w-4 rounded accent-warning" />
                                            <span className="text-sm font-bold text-gray-700">{d.day}</span>
                                        </div>
                                        
                                        {d.checked && (
                                            <div className="flex flex-1 items-center justify-end gap-3">
                                                <input type="time" value={d.startTime} onChange={e => handleDayChange(idx, { startTime: e.target.value })} className="rounded-lg border border-gray-200 p-1.5 text-xs focus:border-warning" />
                                                <span className="text-gray-400">to</span>
                                                <input type="time" value={d.endTime} onChange={e => handleDayChange(idx, { endTime: e.target.value })} className="rounded-lg border border-gray-200 p-1.5 text-xs focus:border-warning" />
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>

                            <div className="flex justify-between pt-6 border-t">
                                <button onClick={() => setSteps(0)} className="font-bold text-gray-500 hover:text-gray-700">← Back</button>
                                <button onClick={submitAvailability} disabled={loading} className="rounded-xl bg-warning px-10 py-3 font-bold text-white shadow-lg hover:opacity-90 active:scale-95 disabled:opacity-50 transition-all">{loading ? "Saving..." : "Save Availability"}</button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default Availability;
