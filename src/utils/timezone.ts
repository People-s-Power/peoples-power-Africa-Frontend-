export const getClientTimeZone = (): string | undefined => {
    try {
        if (typeof Intl === "undefined") return undefined;
        if (typeof Intl.DateTimeFormat !== "function") return undefined;
        const opts = new Intl.DateTimeFormat().resolvedOptions();
        return typeof opts?.timeZone === "string" ? opts.timeZone : undefined;
    } catch {
        return undefined;
    }
};

