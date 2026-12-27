// Currency helpers shared by the wallet surfaces.
//
// The wallet is single-balance / single-currency: a wallet operates in the one
// currency resolved for its region (see the backend WalletRegionService). These
// helpers keep the UI's symbols and formatting aligned with that currency instead
// of hardcoding the Nigerian naira.

const CURRENCY_SYMBOLS: Record<string, string> = {
  NGN: "₦", GHS: "GH₵", KES: "KSh", ZAR: "R", UGX: "USh", TZS: "TSh",
  RWF: "FRw", XOF: "CFA", XAF: "FCFA", EGP: "E£", MAD: "MAD", ETB: "Br",
  ZMW: "ZK", MWK: "MK", SLL: "Le", SLE: "Le", GMD: "D", GNF: "FG",
  LRD: "L$", CDF: "FC", MZN: "MT", BIF: "FBu", CVE: "$", NAD: "N$",
  BWP: "P", USD: "$", EUR: "€", GBP: "£",
};

// Currencies Paystack can charge for inline (card/bank) funding. Wallets whose
// region currency is outside this set cannot be funded via Paystack inline; the
// funding UI surfaces that honestly rather than charging a mismatched currency.
export const PAYSTACK_FUNDING_CURRENCIES = ["NGN"];

export const normalizeCurrencyCode = (code?: string | null): string =>
  String(code || "USD").trim().toUpperCase() || "USD";

export const getCurrencySymbol = (code?: string | null): string => {
  const c = normalizeCurrencyCode(code);
  return CURRENCY_SYMBOLS[c] || `${c} `;
};

export const isPaystackFundingCurrency = (code?: string | null): boolean =>
  PAYSTACK_FUNDING_CURRENCIES.includes(normalizeCurrencyCode(code));

/** Format a monetary amount with its currency symbol, e.g. `₦12,500.00`. */
export const formatWalletAmount = (
  amount: number | null | undefined,
  code?: string | null,
): string => {
  const value = Number(amount || 0);
  const currency = normalizeCurrencyCode(code);
  const fractionDigits = ['BHD', 'JOD', 'KWD', 'OMR', 'TND'].includes(currency)
    ? 3
    : ['JPY', 'RWF', 'VND', 'XOF', 'XAF', 'GNF', 'BIF'].includes(currency)
    ? 0
    : 2;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(value);
  } catch {
    return `${getCurrencySymbol(currency)}${value.toLocaleString()}`;
  }
};
