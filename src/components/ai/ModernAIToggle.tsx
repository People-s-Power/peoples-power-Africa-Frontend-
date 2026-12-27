import React from "react"

interface ModernAIToggleProps {
  enabled: boolean
  onToggle: (enabled: boolean) => void
  label?: string
  description?: string
  disabled?: boolean
}

/**
 * Modern AI Toggle Switch — iOS/Material-inspired pill toggle.
 * Replaces the old button-based toggle with a sleek animated switch.
 */
export const ModernAIToggle: React.FC<ModernAIToggleProps> = ({
  enabled,
  onToggle,
  label = "Auto-reply",
  description,
  disabled = false,
}) => {
  return (
    <label className={`group flex items-center justify-between gap-4 ${disabled ? "opacity-50" : ""}`}>
      <div className="min-w-0">
        <span className="block text-sm font-semibold text-[#00401C]">{label}</span>
        {description && (
          <span className="block text-xs text-[#5f7267]">{description}</span>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        disabled={disabled}
        onClick={() => onToggle(!enabled)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-all duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4285f4] focus-visible:ring-offset-2 ${
          enabled
            ? "bg-[#4285f4] shadow-[0_2px_8px_rgba(66,133,244,0.35)]"
            : "bg-[#d8e3db] shadow-none"
        }`}
      >
        <span
          className={`inline-flex h-5 w-5 items-center justify-center rounded-full bg-white shadow-md transition-transform duration-200 ease-in-out ${
            enabled ? "translate-x-6" : "translate-x-1"
          }`}
        >
          {enabled ? (
            <svg className="h-3 w-3 text-[#4285f4]" fill="currentColor" viewBox="0 0 20 20">
              <path
                fillRule="evenodd"
                d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                clipRule="evenodd"
              />
            </svg>
          ) : (
            <svg className="h-3 w-3 text-[#8a9b91]" fill="currentColor" viewBox="0 0 20 20">
              <path
                fillRule="evenodd"
                d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a 1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
          )}
        </span>
      </button>
    </label>
  )
}