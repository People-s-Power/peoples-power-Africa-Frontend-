/**
 * Phone numbers for any country (People Power is global): the member picks a country (calling code) and types the
 * number the way they normally would. Numbers that start with + (or 00) are taken as international as typed.
 */
import { COUNTRIES, Country, findCountry } from "utils/countries"

const byCode = (c?: Country | string | null): Country | undefined =>
	!c ? undefined : typeof c === "string" ? COUNTRIES.find((x) => x.code === c.toUpperCase()) || findCountry(c) : c

/**
 * E.164 from what the member typed. With a country: "0803 123 4567" (NG) -> +2348031234567, "(555) 123-4567" (US)
 * -> +15551234567; the calling code typed without + ("234803...") is recognised too. Without a country and without
 * a leading +, returns "" (we can't know the country).
 */
export function toE164(raw: string, country?: Country | string | null): string {
	const s = String(raw || "").replace(/[\s().-]/g, "")
	if (!s) return ""
	if (s.startsWith("+")) return "+" + s.slice(1).replace(/\D/g, "")
	if (s.startsWith("00")) return "+" + s.slice(2).replace(/\D/g, "")
	const c = byCode(country)
	if (!c) return ""
	let d = s.replace(/\D/g, "")
	const fits = (n: number) => !c.lengths.length || c.lengths.includes(n)
	if (d.startsWith(c.dial) && d.length > c.dial.length + 3 && c.lengths.length && fits(d.length - c.dial.length)) return "+" + d
	if (c.trunk && d.startsWith(c.trunk) && fits(d.length - c.trunk.length)) d = d.slice(c.trunk.length)
	return "+" + c.dial + d
}

/** The country whose calling code an E.164 number starts with (longest match; the picked country wins a tie, e.g. +1). */
export function countryOfNumber(e164: string, preferred?: Country | string | null): Country | undefined {
	const d = String(e164 || "").replace(/^\+/, "")
	const pref = byCode(preferred)
	if (pref && d.startsWith(pref.dial)) return pref
	let best: Country | undefined
	for (const c of COUNTRIES) if (d.startsWith(c.dial) && (!best || c.dial.length > best.dial.length)) best = c
	return best
}

/** "" when the number looks dialable, else a short message. Generic rule: + and 8-15 digits; per-country length check. */
export function phoneProblem(e164: string, country?: Country | string | null): string {
	if (!e164) return byCode(country) ? "Enter your mobile number." : "Choose your country, or start the number with + and the country code."
	if (!/^\+\d{8,15}$/.test(e164)) return "Enter a valid mobile number."
	const c = countryOfNumber(e164, country)
	if (!c) return "Check the country code."
	const national = e164.slice(1 + c.dial.length)
	if (c.lengths.length && !c.lengths.includes(national.length)) return `That number doesn't look right for ${c.name}. Check the number of digits.`
	// Nigerian mobile numbers are +234 7/8/9 + 9 digits (fixed lines can't receive SMS).
	if (c.code === "NG" && !/^\+234[789]\d{9}$/.test(e164)) return "Enter a Nigerian mobile number, e.g. 0803 123 4567."
	return ""
}
