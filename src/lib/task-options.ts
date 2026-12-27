export const TASK_PRIORITY_OPTIONS = [
  { label: "Low", value: "LOW" },
  { label: "Medium", value: "MEDIUM" },
  { label: "High", value: "HIGH" },
]

export const TASK_ACTION_OPTIONS = [
  { label: "Call now", value: "Call now" },
  { label: "Follow up", value: "Follow up" },
  { label: "Schedule Appointment", value: "Schedule Appointment" },
  { label: "Send message", value: "Send message" },
  { label: "Send SMS", value: "Send SMS" },
  { label: "DM WhatsApp", value: "DM WhatsApp" },
  { label: "Attend a meeting", value: "Attend a meeting" },
]

export const getPriorityClasses = (priority?: string) => {
  switch (priority) {
    case "HIGH":
      return "bg-red-100 text-red-700"
    case "LOW":
      return "bg-emerald-100 text-emerald-700"
    default:
      return "bg-amber-100 text-amber-700"
  }
}
