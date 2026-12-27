import React, { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import {
  CalendlyAvailabilityInterval,
  CalendlyAvailabilityRule,
  CalendlyBookingSettings,
  CalendlyEventType,
  useCalendlyEventTypeAvailability,
  useCreateCalendlyAvailability,
  useUpdateCalendlyEventTypeAvailability,
} from "@/hooks/use-calendly";

type Weekday =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

type DayAvailability = {
  wday: Weekday;
  label: string;
  intervals: CalendlyAvailabilityInterval[];
};

interface Props {
  orgId: string;
  eventType?: CalendlyEventType | null;
  onClose: () => void;
  onSaved: (eventTypeUri: string) => void;
}

const WEEKDAYS: Array<{ wday: Weekday; label: string }> = [
  { wday: "monday", label: "Monday" },
  { wday: "tuesday", label: "Tuesday" },
  { wday: "wednesday", label: "Wednesday" },
  { wday: "thursday", label: "Thursday" },
  { wday: "friday", label: "Friday" },
  { wday: "saturday", label: "Saturday" },
  { wday: "sunday", label: "Sunday" },
];

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120];

const ONLINE_PROVIDERS = [
  { value: "custom", label: "Custom meeting link" },
  { value: "google_conference", label: "Google Meet" },
  { value: "zoom_conference", label: "Zoom" },
  { value: "microsoft_teams_conference", label: "Microsoft Teams" },
  { value: "webex_conference", label: "Webex" },
  { value: "gotomeeting_conference", label: "GoTo Meeting" },
] as const;

const COMMON_TIMEZONES = [
  "Africa/Lagos",
  "Africa/Accra",
  "Africa/Cairo",
  "Africa/Johannesburg",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/New_York",
  "America/Toronto",
  "America/Vancouver",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Europe/Berlin",
  "Europe/London",
  "Europe/Paris",
  "UTC",
];

const weekdayDefaults = (): DayAvailability[] =>
  WEEKDAYS.map(({ wday, label }) => ({
    wday,
    label,
    intervals:
      wday === "saturday" || wday === "sunday"
        ? []
        : [{ from: "09:00", to: "17:00" }],
  }));

const scheduleToDays = (rules: CalendlyAvailabilityRule[]): DayAvailability[] =>
  WEEKDAYS.map(({ wday, label }) => {
    const rule = rules.find((item) => item.type === "wday" && item.wday === wday);
    return {
      wday,
      label,
      intervals: Array.isArray(rule?.intervals)
        ? rule!.intervals.map((interval) => ({ ...interval }))
        : [],
    };
  });

const errorMessage = (error: any, fallback: string) => {
  const message = error?.response?.data?.message;
  if (typeof message === "string") return message;
  if (typeof error?.response?.data?.error === "string") return error.response.data.error;
  return error?.message || fallback;
};

const CalendlyAvailabilityModal: React.FC<Props> = ({
  orgId,
  eventType,
  onClose,
  onSaved,
}) => {
  const editingExisting = Boolean(eventType?.uri);
  const detectedTimezone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  }, []);

  const [name, setName] = useState(eventType?.name || "");
  const [description, setDescription] = useState(eventType?.description_plain || "");
  const [duration, setDuration] = useState(eventType?.duration || 30);
  const [timezone, setTimezone] = useState(detectedTimezone);
  const [days, setDays] = useState<DayAvailability[]>(weekdayDefaults);
  const [mode, setMode] = useState<CalendlyBookingSettings["mode"]>("online");
  const [provider, setProvider] = useState<NonNullable<CalendlyBookingSettings["onlineSettings"]>["provider"]>("custom");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [location, setLocation] = useState("");
  const [createLead, setCreateLead] = useState(false);
  const hydratedSchedule = useRef(false);

  const availabilityQuery = useCalendlyEventTypeAvailability(
    orgId,
    eventType?.uri,
    editingExisting,
  );
  const createAvailability = useCreateCalendlyAvailability(orgId);
  const updateAvailability = useUpdateCalendlyEventTypeAvailability(orgId);

  useEffect(() => {
    if (!editingExisting || !availabilityQuery.data || hydratedSchedule.current) return;
    hydratedSchedule.current = true;
    setTimezone(availabilityQuery.data.timezone || detectedTimezone);
    setDays(scheduleToDays(availabilityQuery.data.rules || []));
    const settings = availabilityQuery.data.bookingSettings;
    if (settings) {
      setMode(settings.mode);
      setProvider(settings.onlineSettings?.provider || "custom");
      setMeetingUrl(settings.onlineSettings?.meetingUrl || "");
      setLocation(settings.location || "");
      setCreateLead(settings.crmSettings?.createLead === true);
    }
  }, [availabilityQuery.data, detectedTimezone, editingExisting]);

  const isSaving = createAvailability.isPending || updateAvailability.isPending;

  const toggleDay = (wday: Weekday) => {
    setDays((current) =>
      current.map((day) =>
        day.wday === wday
          ? {
              ...day,
              intervals: day.intervals.length ? [] : [{ from: "09:00", to: "17:00" }],
            }
          : day,
      ),
    );
  };

  const updateInterval = (
    wday: Weekday,
    index: number,
    field: keyof CalendlyAvailabilityInterval,
    value: string,
  ) => {
    setDays((current) =>
      current.map((day) =>
        day.wday === wday
          ? {
              ...day,
              intervals: day.intervals.map((interval, intervalIndex) =>
                intervalIndex === index ? { ...interval, [field]: value } : interval,
              ),
            }
          : day,
      ),
    );
  };

  const addInterval = (wday: Weekday) => {
    setDays((current) =>
      current.map((day) => {
        if (day.wday !== wday) return day;
        const previousEnd = day.intervals[day.intervals.length - 1]?.to || "09:00";
        return {
          ...day,
          intervals: [...day.intervals, { from: previousEnd, to: "17:00" }],
        };
      }),
    );
  };

  const removeInterval = (wday: Weekday, index: number) => {
    setDays((current) =>
      current.map((day) =>
        day.wday === wday
          ? { ...day, intervals: day.intervals.filter((_, intervalIndex) => intervalIndex !== index) }
          : day,
      ),
    );
  };

  const resetToBusinessHours = () => setDays(weekdayDefaults());

  const validate = () => {
    if (!editingExisting && !name.trim()) return "Enter a name for the Calendly event.";
    if (!timezone.trim()) return "Enter a timezone.";
    if (mode === "online" && provider === "custom") {
      try {
        const url = new URL(meetingUrl.trim());
        if (!["http:", "https:"].includes(url.protocol)) throw new Error();
      } catch {
        return "Enter a valid online meeting link starting with https:// or http://.";
      }
    }
    if (mode === "in person" && !location.trim()) return "Enter the in-person meeting location.";
    if (!days.some((day) => day.intervals.length > 0)) {
      return "Select at least one available time range.";
    }

    for (const day of days) {
      const sorted = [...day.intervals].sort((a, b) => a.from.localeCompare(b.from));
      for (let index = 0; index < sorted.length; index += 1) {
        const interval = sorted[index];
        if (!interval.from || !interval.to || interval.from >= interval.to) {
          return `${day.label} has an invalid time range.`;
        }
        if (index > 0 && interval.from < sorted[index - 1].to) {
          return `${day.label} has overlapping time ranges.`;
        }
      }
    }
    return "";
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const validationError = validate();
    if (validationError) {
      toast.error(validationError);
      return;
    }

    const rules = days.map((day) => ({
      type: "wday" as const,
      wday: day.wday,
      intervals: [...day.intervals].sort((a, b) => a.from.localeCompare(b.from)),
    }));
    const bookingSettings: CalendlyBookingSettings = {
      mode,
      ...(mode === "online" ? { onlineSettings: { provider, meetingUrl: provider === "custom" ? meetingUrl.trim() : "" } } : {}),
      ...(mode === "in person" ? { location: location.trim() } : {}),
      crmSettings: { createLead },
    };

    try {
      if (editingExisting && eventType?.uri) {
        await updateAvailability.mutateAsync({
          eventTypeUri: eventType.uri,
          bookingSettings,
          timezone: timezone.trim(),
          rules,
        });
        toast.success(`Availability updated for “${eventType.name}”.`);
        onSaved(eventType.uri);
      } else {
        const result = await createAvailability.mutateAsync({
          name: name.trim(),
          bookingSettings,
          description: description.trim(),
          duration,
          timezone: timezone.trim(),
          rules,
        });
        toast.success(`“${result.eventType.name || name.trim()}” created in Calendly.`);
        onSaved(result.eventType.uri);
      }
    } catch (error: any) {
      toast.error(errorMessage(error, "Could not save Calendly availability."));
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3 sm:p-5">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-gray-100 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B6E4F] text-sm font-bold text-white">
                C
              </span>
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  {editingExisting ? "Edit Calendly availability" : "Create Calendly availability"}
                </h3>
                <p className="text-[11px] text-gray-500">
                  {editingExisting
                    ? `Set the weekly booking hours for ${eventType?.name}.`
                    : "Create a Calendly event and control its weekly booking hours here."}
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
            aria-label="Close availability editor"
          >
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor">
              <path d="M4 4l12 12M16 4L4 16" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4">
          {editingExisting && availabilityQuery.isLoading ? (
            <div className="flex min-h-[330px] flex-col items-center justify-center">
              <div className="mb-3 h-8 w-8 animate-spin rounded-full border-2 border-[#0B6E4F] border-t-transparent" />
              <p className="text-xs text-gray-500">Loading Calendly availability...</p>
            </div>
          ) : editingExisting && availabilityQuery.isError ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center text-center">
              <div className="mb-3 rounded-full bg-red-50 p-3 text-red-500">
                <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="M12 9v4m0 4h.01M10.3 3.7L2.6 17a2 2 0 001.7 3h15.4a2 2 0 001.7-3L13.7 3.7a2 2 0 00-3.4 0z" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <p className="max-w-sm text-sm font-medium text-gray-800">
                {errorMessage(availabilityQuery.error, "Could not load this availability schedule.")}
              </p>
              <button
                type="button"
                onClick={() => availabilityQuery.refetch()}
                className="mt-4 rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Try again
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {!editingExisting && (
                <section className="rounded-xl border border-gray-200 bg-gray-50/60 p-4">
                  <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-gray-500">
                    Event details
                  </h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-gray-700">Event name *</label>
                      <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        maxLength={120}
                        placeholder="e.g. 30 Minute Consultation"
                        className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-[#0B6E4F] focus:ring-1 focus:ring-[#0B6E4F]/20"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-gray-700">Description</label>
                      <textarea
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        rows={2}
                        placeholder="What should clients expect from this meeting?"
                        className="w-full resize-none rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-[#0B6E4F] focus:ring-1 focus:ring-[#0B6E4F]/20"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-xs font-medium text-gray-700">Duration</label>
                      <div className="flex flex-wrap gap-2">
                        {DURATION_OPTIONS.map((option) => (
                          <button
                            key={option}
                            type="button"
                            onClick={() => setDuration(option)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                              duration === option
                                ? "border-[#0B6E4F] bg-blue-50 text-[#0B6E4F]"
                                : "border-gray-200 bg-white text-gray-600 hover:border-blue-300"
                            }`}
                          >
                            {option} min
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              <section className="rounded-xl border border-gray-200 bg-gray-50/60 p-4">
                <h4 className="mb-3 text-sm font-bold text-gray-900">Appointment mode</h4>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Appointment mode">
                  {([{ value: "online", label: "Online" }, { value: "in person", label: "In person" }, { value: "phone", label: "Phone" }] as const).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={mode === option.value}
                      onClick={() => setMode(option.value)}
                      className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${mode === option.value ? "border-[#0B6E4F] bg-blue-50 text-[#0B6E4F]" : "border-gray-200 bg-white text-gray-600 hover:border-blue-300"}`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {mode === "online" && (
                  <div className="mt-4 space-y-3">
                    <h5 className="text-xs font-semibold text-gray-700">Online settings</h5>
                    <div>
                      <label htmlFor="calendly-provider" className="mb-1 block text-xs font-medium text-gray-700">Meeting provider</label>
                      <select
                        id="calendly-provider"
                        value={provider}
                        onChange={(event) => setProvider(event.target.value as typeof provider)}
                        className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#0B6E4F]"
                      >
                        {ONLINE_PROVIDERS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </div>
                    {provider === "custom" ? (
                      <div>
                        <label htmlFor="calendly-meeting-url" className="mb-1 block text-xs font-medium text-gray-700">Meeting link *</label>
                        <input
                          id="calendly-meeting-url"
                          type="url"
                          required
                          value={meetingUrl}
                          onChange={(event) => setMeetingUrl(event.target.value)}
                          placeholder="https://meet.example.com/your-meeting"
                          className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#0B6E4F]"
                        />
                      </div>
                    ) : (
                      <p className="text-xs text-gray-500">Connect this provider in Calendly first. Calendly will generate the meeting link when a client books.</p>
                    )}
                  </div>
                )}
                {mode === "in person" && (
                  <div className="mt-4">
                    <label htmlFor="calendly-location" className="mb-1 block text-xs font-medium text-gray-700">Meeting location *</label>
                    <textarea
                      id="calendly-location"
                      required
                      value={location}
                      onChange={(event) => setLocation(event.target.value)}
                      maxLength={2000}
                      rows={2}
                      placeholder="Enter the address, building, and room"
                      className="w-full resize-none rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#0B6E4F]"
                    />
                  </div>
                )}
                {mode === "phone" && <p className="mt-3 text-xs text-gray-500">Calendly will ask for the client's phone number so you can call them at the booked time.</p>}
              </section>

              <section className="rounded-xl border border-gray-200 p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <label htmlFor="calendly-create-lead" className="text-sm font-bold text-gray-900">Create lead from bookings</label>
                    <p id="calendly-create-lead-help" className="mt-1 text-xs text-gray-500">When enabled, bookings create or update a contact and add a lead to your CRM pipeline. When off, only the appointment is recorded.</p>
                  </div>
                  <button
                    id="calendly-create-lead"
                    type="button"
                    role="switch"
                    aria-checked={createLead}
                    aria-describedby="calendly-create-lead-help"
                    onClick={() => setCreateLead((current) => !current)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F] ${createLead ? "bg-[#0B6E4F]" : "bg-gray-300"}`}
                  >
                    <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${createLead ? "translate-x-5" : ""}`} />
                  </button>
                </div>
              </section>

              <section>
                <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-gray-900">Weekly hours</h4>
                    <p className="text-[11px] text-gray-500">
                      These hours sync to Calendly. Existing date-specific overrides are kept.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={resetToBusinessHours}
                    className="self-start rounded-lg border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-gray-600 hover:bg-gray-50 sm:self-auto"
                  >
                    Use Mon-Fri, 9-5
                  </button>
                </div>

                <div className="mb-3">
                  <label className="mb-1 block text-xs font-medium text-gray-700">Timezone *</label>
                  <input
                    list="calendly-timezones"
                    value={timezone}
                    onChange={(event) => setTimezone(event.target.value)}
                    placeholder="Africa/Lagos"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none transition focus:border-[#0B6E4F] focus:ring-1 focus:ring-[#0B6E4F]/20"
                  />
                  <datalist id="calendly-timezones">
                    {Array.from(new Set([detectedTimezone, ...COMMON_TIMEZONES])).map((zone) => (
                      <option key={zone} value={zone} />
                    ))}
                  </datalist>
                </div>

                <div className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200">
                  {days.map((day) => {
                    const enabled = day.intervals.length > 0;
                    return (
                      <div key={day.wday} className="bg-white px-3 py-3">
                        <div className="flex items-start gap-3">
                          <label className="flex w-28 shrink-0 cursor-pointer items-center gap-2 pt-2">
                            <input
                              type="checkbox"
                              checked={enabled}
                              onChange={() => toggleDay(day.wday)}
                              className="h-4 w-4 rounded border-gray-300 accent-[#0B6E4F]"
                            />
                            <span className={`text-xs font-semibold ${enabled ? "text-gray-800" : "text-gray-400"}`}>
                              {day.label}
                            </span>
                          </label>

                          <div className="min-w-0 flex-1">
                            {!enabled ? (
                              <p className="py-2 text-xs text-gray-400">Unavailable</p>
                            ) : (
                              <div className="space-y-2">
                                {day.intervals.map((interval, index) => (
                                  <div key={`${day.wday}-${index}`} className="flex flex-wrap items-center gap-2">
                                    <input
                                      type="time"
                                      value={interval.from}
                                      onChange={(event) =>
                                        updateInterval(day.wday, index, "from", event.target.value)
                                      }
                                      className="min-w-[112px] flex-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs outline-none focus:border-[#0B6E4F]"
                                    />
                                    <span className="text-xs text-gray-400">to</span>
                                    <input
                                      type="time"
                                      value={interval.to}
                                      onChange={(event) =>
                                        updateInterval(day.wday, index, "to", event.target.value)
                                      }
                                      className="min-w-[112px] flex-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs outline-none focus:border-[#0B6E4F]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => removeInterval(day.wday, index)}
                                      className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-500"
                                      aria-label={`Remove ${day.label} time range`}
                                    >
                                      <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor">
                                        <path d="M4 4l12 12M16 4L4 16" strokeWidth="1.7" strokeLinecap="round" />
                                      </svg>
                                    </button>
                                  </div>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => addInterval(day.wday)}
                                  className="text-[11px] font-semibold text-[#0B6E4F] hover:text-[#095a41]"
                                >
                                  + Add another time range
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </div>

        {(!editingExisting || !availabilityQuery.isError) && (
          <div className="flex items-center justify-between gap-3 border-t border-gray-100 bg-gray-50/70 px-5 py-3.5">
            <p className="hidden text-[10px] text-gray-500 sm:block">
              Saving updates the connected Calendly account immediately.
            </p>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving || (editingExisting && availabilityQuery.isLoading)}
                className="rounded-lg bg-[#0B6E4F] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#095a41] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSaving
                  ? editingExisting
                    ? "Saving..."
                    : "Creating..."
                  : editingExisting
                  ? "Save availability"
                  : "Create availability"}
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
};

export default CalendlyAvailabilityModal;
