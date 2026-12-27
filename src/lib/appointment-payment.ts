export const PAYSTACK_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_PAYSTACK_PK || "";

export const generateAppointmentPaymentReference = (
  orgId: string,
  appointmentId: string,
) =>
  `appt-${String(orgId || "").slice(-8)}-${String(appointmentId || "").slice(-8)}-${Date.now()}`;

const CURRENCY_SYMBOLS: Record<string, string> = {
  NGN: "₦", USD: "$", GBP: "£", EUR: "€", GHS: "GH₵",
  ZAR: "R", KES: "KSh", CAD: "C$", AUD: "A$", INR: "₹",
  JPY: "¥", SGD: "S$", AED: "د.إ", BRL: "R$", CHF: "CHF",
  SEK: "kr", NOK: "kr", DKK: "kr", PLN: "zł", CZK: "Kč",
  HUF: "Ft", RON: "lei", MXN: "Mex$", MYR: "RM", THB: "฿",
  HKD: "HK$", NZD: "NZ$", IDR: "Rp",
};

export const formatAppointmentCurrency = (
  currency: string,
  amount: number,
) => {
  const code = String(currency || "NGN").toUpperCase();
  const value = Number(amount || 0);

  // Try Intl first for locale-aware formatting
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: code === "JPY" ? 0 : 2,
      maximumFractionDigits: code === "JPY" ? 0 : 2,
    }).format(value);
  } catch {
    // Fallback for unknown currency codes
    const symbol = CURRENCY_SYMBOLS[code] || code;
    return `${symbol}${value.toLocaleString()}`;
  }
};
