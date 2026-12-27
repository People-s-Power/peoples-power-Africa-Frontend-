import React from "react";
import TimezoneSelect, { ITimezone } from "react-timezone-select";

type Props = {
    id?: string;
    label?: string;
    value: string;
    onChange: (tz: string) => void;
    helperText?: string;
    disabled?: boolean;
    placeholder?: string;
    containerClassName?: string;
    labelClassName?: string;
    helperTextClassName?: string;
};

const toTzString = (zone: ITimezone): string => (typeof zone === "string" ? zone : zone?.value);

const TimezoneSelectField = ({
    id,
    label = "Time zone",
    value,
    onChange,
    helperText = "Times will be booked in this time zone.",
    disabled,
    placeholder = "Select time zone…",
    containerClassName,
    labelClassName = "block text-sm font-semibold text-gray-800",
    helperTextClassName = "mt-2 text-xs text-gray-600",
}: Props) => {
    return (
        <div className={containerClassName}>
            {label ? (
                <label htmlFor={id} className={labelClassName}>
                    {label}
                </label>
            ) : null}
            <div className={label ? "mt-2" : ""}>
                <TimezoneSelect
                    inputId={id}
                    value={value || "UTC"}
                    onChange={(zone) => onChange(toTzString(zone))}
                    isDisabled={disabled}
                    placeholder={placeholder}
                    className="text-sm"
                    styles={{
                        control: (base, state) => ({
                            ...base,
                            minHeight: 40,
                            borderRadius: 8,
                            borderColor: state.isFocused ? "#0B6E4F" : "#e5e7eb",
                            boxShadow: state.isFocused ? "0 0 0 2px rgba(11, 110, 79, 0.20)" : "none",
                            "&:hover": { borderColor: state.isFocused ? "#0B6E4F" : "rgba(11, 110, 79, 0.40)" },
                        }),
                        valueContainer: (base) => ({ ...base, padding: "0 10px" }),
                        input: (base) => ({ ...base, margin: 0, padding: 0 }),
                        indicatorsContainer: (base) => ({ ...base, height: 40 }),
                        placeholder: (base) => ({ ...base, color: "#6b7280" }),
                        singleValue: (base) => ({ ...base, color: "#111827" }),
                        menu: (base) => ({ ...base, borderRadius: 12, overflow: "hidden" }),
                        option: (base, state) => ({
                            ...base,
                            fontSize: 13,
                            backgroundColor: state.isSelected
                                ? "rgba(11, 110, 79, 0.16)"
                                : state.isFocused
                                    ? "rgba(11, 110, 79, 0.10)"
                                    : "white",
                            color: "#111827",
                        }),
                    }}
                />
            </div>
            {helperText ? <p className={helperTextClassName}>{helperText}</p> : null}
        </div>
    );
};

export default TimezoneSelectField;
