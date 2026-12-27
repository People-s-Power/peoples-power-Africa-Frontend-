import {
  format,
  isToday,
  isYesterday,
  isThisYear,
  differenceInCalendarDays,
} from "date-fns"

/**
 * Returns a context-aware label for a chat message timestamp — identical to
 * WhatsApp's own display rules, but with the date visible for older messages
 * so users are never stuck guessing the month or year.
 *
 *  • Same day           → "14:02"
 *  • Yesterday          → "Yesterday · 14:02"
 *  • Within last 6 days → "Mon · 14:02"
 *  • Same year          → "12 Jan · 14:02"
 *  • Older              → "12 Jan 2024 · 14:02"
 */
export function formatMessageTime(raw: string | number | Date): string {
  const date = raw instanceof Date ? raw : new Date(raw)
  if (isNaN(date.getTime())) return ""

  const timeStr = format(date, "HH:mm")

  if (isToday(date)) return timeStr
  if (isYesterday(date)) return `Yesterday · ${timeStr}`

  const daysAgo = differenceInCalendarDays(new Date(), date)
  if (daysAgo < 7) return `${format(date, "EEE")} · ${timeStr}`

  if (isThisYear(date)) return `${format(date, "d MMM")} · ${timeStr}`

  return `${format(date, "d MMM yyyy")} · ${timeStr}`
}

/**
 * Full verbose label used in tooltips.
 * e.g. "Monday, 12 January 2026 at 14:02"
 */
export function formatMessageTimeFull(raw: string | number | Date): string {
  const date = raw instanceof Date ? raw : new Date(raw)
  if (isNaN(date.getTime())) return ""
  return format(date, "EEEE, d MMMM yyyy 'at' HH:mm")
}
