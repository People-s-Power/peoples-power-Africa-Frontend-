import React, { createContext, useContext, useEffect, useState } from "react";

type LocationState = {
    country: string;
    countryName: string;
    loading: boolean;
    setCountry: (iso2: string, name?: string) => void;
};

const LocationContext = createContext<LocationState>({
    country: "",
    countryName: "",
    loading: true,
    setCountry: () => {},
});

export const useLocation = () => useContext(LocationContext);

const COUNTRY_NAMES: Record<string, string> = {
    ng: "Nigeria", gh: "Ghana", za: "South Africa", ke: "Kenya",
    us: "United States", gb: "United Kingdom", ca: "Canada",
    au: "Australia", de: "Germany", fr: "France", in: "India",
    br: "Brazil", jp: "Japan", sg: "Singapore", ae: "UAE",
    nl: "Netherlands", se: "Sweden", ch: "Switzerland", es: "Spain",
    it: "Italy", pt: "Portugal", pl: "Poland", ie: "Ireland",
    at: "Austria", be: "Belgium", dk: "Denmark", fi: "Finland",
    no: "Norway", nz: "New Zealand", mx: "Mexico", hk: "Hong Kong",
    my: "Malaysia", th: "Thailand", id: "Indonesia", ro: "Romania",
    cz: "Czech Republic", hu: "Hungary", bg: "Bulgaria", hr: "Croatia",
    cy: "Cyprus", ee: "Estonia", gr: "Greece", lv: "Latvia",
    lt: "Lithuania", lu: "Luxembourg", mt: "Malta", sk: "Slovakia",
    si: "Slovenia",
};

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [country, setCountryRaw] = useState("");
    const [countryName, setCountryName] = useState("");
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch("https://ipapi.co/json/", { signal: AbortSignal.timeout(4000) });
                const data = await res.json();
                if (cancelled) return;
                const iso = String(data?.country_code || "").toLowerCase();
                if (iso) {
                    setCountryRaw(iso);
                    setCountryName(data?.country_name || COUNTRY_NAMES[iso] || iso.toUpperCase());
                }
            } catch {
                // Silently fail — user can still manually select
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    const setCountry = (iso2: string, name?: string) => {
        const normalized = iso2.toLowerCase().trim();
        setCountryRaw(normalized);
        setCountryName(name || COUNTRY_NAMES[normalized] || normalized.toUpperCase());
    };

    return (
        <LocationContext.Provider value={{ country, countryName, loading, setCountry }}>
            {children}
        </LocationContext.Provider>
    );
};

export const BILLING_COUNTRIES = [
    { code: "ng", name: "Nigeria" },
    { code: "gh", name: "Ghana" },
    { code: "za", name: "South Africa" },
    { code: "ke", name: "Kenya" },
    { code: "us", name: "United States" },
    { code: "gb", name: "United Kingdom" },
    { code: "ca", name: "Canada" },
    { code: "au", name: "Australia" },
    { code: "de", name: "Germany" },
    { code: "fr", name: "France" },
    { code: "in", name: "India" },
    { code: "br", name: "Brazil" },
    { code: "jp", name: "Japan" },
    { code: "sg", name: "Singapore" },
    { code: "ae", name: "UAE" },
    { code: "nl", name: "Netherlands" },
    { code: "se", name: "Sweden" },
    { code: "ch", name: "Switzerland" },
    { code: "es", name: "Spain" },
    { code: "it", name: "Italy" },
    { code: "pt", name: "Portugal" },
    { code: "pl", name: "Poland" },
    { code: "ie", name: "Ireland" },
    { code: "at", name: "Austria" },
    { code: "be", name: "Belgium" },
    { code: "dk", name: "Denmark" },
    { code: "fi", name: "Finland" },
    { code: "no", name: "Norway" },
    { code: "nz", name: "New Zealand" },
    { code: "mx", name: "Mexico" },
    { code: "hk", name: "Hong Kong" },
    { code: "my", name: "Malaysia" },
    { code: "th", name: "Thailand" },
    { code: "id", name: "Indonesia" },
    { code: "ro", name: "Romania" },
    { code: "cz", name: "Czech Republic" },
    { code: "hu", name: "Hungary" },
].sort((a, b) => a.name.localeCompare(b.name));
