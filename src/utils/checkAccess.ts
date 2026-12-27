import { showPermissionDeniedModal } from "@/utils/permission-feedback";
import { access } from "@/utils/access";

type AccessInput = null | string | number | string[] | number[] | { [key: string]: any };
type Callback = (() => void) | undefined;

const normalizeAccessValue = (str: string) => String(str).toLowerCase().trim().replace(/\s+/g, '_');

const permissionAliasMap = access.reduce<Map<string, string[]>>((map, item) => {
    const title = normalizeAccessValue(item.title);
    const key = typeof (item as any).key === "string" && (item as any).key.trim()
        ? normalizeAccessValue((item as any).key)
        : "";

    if (!key) return map;

    map.set(title, Array.from(new Set([...(map.get(title) || []), key])));
    map.set(key, Array.from(new Set([...(map.get(key) || []), title])));
    return map;
}, new Map());

// "View Phone" used to have no entry in `access.ts`, so the only way to reach the SMS
// inbox was to grant the call-log permission and let it alias across. Now that
// "View Phone" is grantable in its own right (key `phone.view_messages`), aliasing it to
// the call-log permissions would let a call-log grant hand over the full SMS history.
const customPermissionAliases: Array<[string, string[]]> = [
    ["delete_appointment", ["appointment.delete"]],
    ["appointment.delete", ["delete_appointment"]],
];

customPermissionAliases.forEach(([source, aliases]) => {
    permissionAliasMap.set(source, Array.from(new Set([...(permissionAliasMap.get(source) || []), ...aliases])));
});

export function checkAccess(
    accessState: AccessInput,
    requiredAccess: AccessInput,
    action?: Callback,
    fallback?: Callback
): boolean {
    // If accessState is explicitly null, treat it as full access (no restrictions)
    if (accessState === null) {
        const noCallbacks = typeof action === 'undefined' && typeof fallback === 'undefined';
        if (!noCallbacks && typeof action === 'function') action();
        return true;
    }
    // Extract permission strings from various possible shapes

    const extractAccessArray = (input: AccessInput): string[] => {
        if (!input && input !== 0) return [];
        if (Array.isArray(input)) return input.map(String);
        if (typeof input === 'string' || typeof input === 'number') return [String(input)];
        if (typeof input === 'object') {
            // Common keys where permissions might live
            if (Array.isArray((input as any).permissions)) return (input as any).permissions;
            if (Array.isArray((input as any).access)) return (input as any).access;
            if (Array.isArray((input as any).roles)) return (input as any).roles;
            // If object is a map of flags, return keys with truthy value
            const flags = Object.keys(input).filter(k => !!input[k]);
            if (flags.length) return flags;
            return [JSON.stringify(input)];
        }
        return [String(input)];
    };

    const expandAliases = (values: string[]): string[] => {
        const expanded = new Set<string>();
        values.forEach((value) => {
            const normalized = normalizeAccessValue(value);
            expanded.add(normalized);
            const aliases = permissionAliasMap.get(normalized) || [];
            aliases.forEach((alias) => expanded.add(alias));
        });
        return Array.from(expanded);
    };

    const accessArr = expandAliases(extractAccessArray(accessState));
    const requiredArr = expandAliases(extractAccessArray(requiredAccess));

    // Check if any required access is present
    const hasAccess = accessArr.some(acc => requiredArr.includes(acc));

    // If no callbacks provided, act as pure boolean checker
    const noCallbacks = typeof action === 'undefined' && typeof fallback === 'undefined';
    if (noCallbacks) return hasAccess;

    if (hasAccess) {
        if (typeof action === 'function') {
            action();
        }
        return true;
    } else {
        if (typeof fallback === 'function') {
            fallback();
        } else {
            showPermissionDeniedModal({
                message: "You do not have permission to perform this action. Contact your organization owner or admin if you need access.",
            });
        }
        return false;
    }
}
