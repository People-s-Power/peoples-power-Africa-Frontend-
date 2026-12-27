// People Power green for the website chat widget. The shared backend stores ExpertHub
// amber (#FDC332) as its schema default, so that value is treated as "not chosen yet".
export const PP_WIDGET_DEFAULT_COLOR = "#0B6E4F"
const LEGACY_DEFAULT_COLOR = "#FDC332"

export function widgetColorOrDefault(color?: string | null): string {
  const value = String(color || "").trim()
  if (!value || value.toUpperCase() === LEGACY_DEFAULT_COLOR) return PP_WIDGET_DEFAULT_COLOR
  return value
}
