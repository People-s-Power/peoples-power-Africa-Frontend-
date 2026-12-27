type CalendarTemplateInput = {
    title: string;
    start: Date;
    end: Date;
    details?: string;
    location?: string;
    timezone?: string;
};

const pad2 = (n: number) => String(n).padStart(2, "0");

const formatGoogleCalendarUtc = (d: Date) => {
    // YYYYMMDDTHHMMSSZ
    return (
        `${d.getUTCFullYear()}` +
        `${pad2(d.getUTCMonth() + 1)}` +
        `${pad2(d.getUTCDate())}` +
        `T` +
        `${pad2(d.getUTCHours())}` +
        `${pad2(d.getUTCMinutes())}` +
        `${pad2(d.getUTCSeconds())}` +
        `Z`
    );
};

export const buildGoogleCalendarTemplateUrl = (input: CalendarTemplateInput) => {
    const params = new URLSearchParams();
    params.set("action", "TEMPLATE");
    params.set("text", input.title);
    params.set("dates", `${formatGoogleCalendarUtc(input.start)}/${formatGoogleCalendarUtc(input.end)}`);
    if (input.details) params.set("details", input.details);
    if (input.location) params.set("location", input.location);
    if (input.timezone) params.set("ctz", input.timezone);

    return `https://calendar.google.com/calendar/render?${params.toString()}`;
};

