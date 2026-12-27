export const PERMISSION_DENIED_EVENT = "experthub:permission-denied";
let lastPermissionModalAt = 0;

type PermissionDeniedPayload = {
  title?: string;
  message?: string;
};

export function showPermissionDeniedModal(payload?: PermissionDeniedPayload): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  if (now - lastPermissionModalAt < 1200) return;
  lastPermissionModalAt = now;

  const detail: PermissionDeniedPayload = {
    title: payload?.title || "Permission required",
    message:
      payload?.message ||
      "You do not have permission to perform this action. Contact your organization owner or admin if you need access.",
  };

  window.dispatchEvent(new CustomEvent(PERMISSION_DENIED_EVENT, { detail }));
}

export function getPermissionErrorMessage(error: any): string {
  const apiMessage =
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    "";
  const normalized = String(apiMessage).trim();

  if (!normalized) {
    return "You do not have permission to perform this action. Contact your organization owner or admin if you need access.";
  }

  return normalized;
}
