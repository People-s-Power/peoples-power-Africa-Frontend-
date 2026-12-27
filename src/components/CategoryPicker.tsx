import React, { useEffect, useMemo, useState } from "react"
import Select, { components, OptionProps, GroupHeadingProps, MultiValue, StylesConfig } from "react-select"
import {
	ORG_CATEGORIES,
	RECIPIENT_CATEGORIES,
	canonicalSubcategories,
	categoryFor,
	loadCategories,
	ppCategories,
	subcategoryLabel as subLabel,
	subcategoryOptions,
	subscribeTaxonomy,
	taxonomyVersion,
} from "utils/ppCategories"
import { HTTP_URI } from "utils/constants"

/**
 * Loads the admin-managed taxonomy (GET /api/v5/categories?site=peoplespower) once and
 * re-renders when it arrives. Returns a version number to use as a memo dependency.
 * Until then (or if the API fails) the built-in fallback list is used.
 */
export function useCategories(): number {
	const [v, setV] = useState(taxonomyVersion())
	useEffect(() => {
		const off = subscribeTaxonomy(() => setV(taxonomyVersion()))
		loadCategories(HTTP_URI)
		setV(taxonomyVersion())
		return () => {
			off()
		}
	}, [])
	return v
}

/**
 * Category dropdown (click to open the list) + Subcategories dropdown that allows ticking
 * as many as you like (checkboxes, grouped: Human rights / Social causes / ...).
 * The subcategory list is filtered by the chosen category. Used in onboarding, settings,
 * organisation setup, Find NGO/Lawyer and the Messages composer.
 */

export type CategorySelection = { category: string; subcategories: string[] }

type Opt = { value: string; label: string }
type CatOpt = Opt & { hint: string }

type Props = {
	id: string
	value: CategorySelection
	onChange: (next: CategorySelection) => void
	/** Which categories to offer: all, organisation categories, or message recipients. */
	kind?: "all" | "org" | "recipient"
	categoryLabel?: string
	categoryPlaceholder?: string
	subcategoryLabel?: string
	subcategoryPlaceholder?: string
	required?: boolean
	/** Shows a red outline on empty required fields. */
	showErrors?: boolean
	/** Inside a modal: render menus in document.body so they are not clipped. */
	portal?: boolean
	/** Open the category menu on first render (screenshots / deep links). */
	defaultMenuOpen?: "category" | "subcategories"
	compact?: boolean
}

const BRAND = "#0B6E4F"

const CheckOption = (props: OptionProps<Opt, true>) => (
	<components.Option {...props}>
		<span className="flex items-center" style={{ gap: 10 }}>
			<span
				aria-hidden="true"
				className="inline-flex flex-none items-center justify-center rounded-[5px] border-[1.5px]"
				style={{ width: 20, height: 20, borderColor: props.isSelected ? BRAND : "#9ca3af", background: props.isSelected ? BRAND : "#fff" }}
			>
				{props.isSelected && (
					<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
						<path d="M3 8.5l3.2 3L13 4.5" />
					</svg>
				)}
			</span>
			<span className="text-[#00401C]">{props.label}</span>
		</span>
	</components.Option>
)

const CategoryOption = (props: OptionProps<CatOpt, false>) => (
	<components.Option {...props}>
		<span className="block font-semibold text-[#00401C]">{props.data.label}</span>
		<span className="block text-[12.5px] text-gray-600">{props.data.hint}</span>
	</components.Option>
)

export default function CategoryPicker({
	id,
	value,
	onChange,
	kind = "all",
	categoryLabel = "Category",
	categoryPlaceholder = "Choose a category",
	subcategoryLabel = "Subcategories",
	subcategoryPlaceholder = "Choose one or more",
	required,
	showErrors,
	portal,
	defaultMenuOpen,
	compact,
}: Props): JSX.Element {
	const version = useCategories()
	const catOptions: CatOpt[] = useMemo(() => {
		const list = kind === "org" ? ORG_CATEGORIES() : kind === "recipient" ? RECIPIENT_CATEGORIES() : ppCategories()
		return list.map((c) => ({ value: c.value, label: c.label, hint: c.hint }))
	}, [kind, version])
	const cat = categoryFor(value.category)
	const groups = useMemo(() => subcategoryOptions(value.category), [value.category, version])
	const flat = groups.flatMap((g) => g.options)
	const selectedSubs = flat.filter((o) => value.subcategories.includes(o.value))
	const catOption = catOptions.find((o) => o.value === cat?.value) || null

	const styles: StylesConfig<any, any> = {
		control: (base, s) => ({
			...base,
			minHeight: compact ? 42 : 48,
			borderRadius: 12,
			borderColor: showErrors && required && !s.hasValue ? "#b3261e" : s.isFocused ? "#18C73E" : "#d1d5db",
			boxShadow: s.isFocused ? "0 0 0 4px rgba(24,199,62,0.18)" : "none",
			"&:hover": { borderColor: "#18C73E" },
			fontSize: 16,
			cursor: "pointer",
		}),
		option: (base, s) => ({ ...base, fontSize: 15, color: "#00401C", padding: "10px 12px", backgroundColor: s.isFocused ? "#effaf2" : s.isSelected && !s.isMulti ? "#d9f6e0" : "#fff", cursor: "pointer" }),
		groupHeading: (base) => ({ ...base, fontSize: 12, fontWeight: 700, color: BRAND, letterSpacing: "0.04em" }),
		multiValue: (base) => ({ ...base, borderRadius: 999, backgroundColor: "#e8f9ec" }),
		multiValueLabel: (base) => ({ ...base, color: "#00401C", fontSize: 13.5, padding: "3px 4px 3px 10px" }),
		multiValueRemove: (base) => ({ ...base, borderRadius: 999, color: BRAND, ":hover": { backgroundColor: "#c9efd4", color: "#095a41" } }),
		placeholder: (base) => ({ ...base, color: "#6b7280" }),
		singleValue: (base) => ({ ...base, color: "#00401C" }),
		menu: (base) => ({ ...base, borderRadius: 12, overflow: "hidden", zIndex: 60 }),
		menuList: (base) => ({ ...base, maxHeight: 320 }),
		menuPortal: (base) => ({ ...base, zIndex: 2000 }),
	}

	const toggleGroup = (groupLabel: string) => {
		const g = groups.find((x) => x.label === groupLabel)
		if (!g) return
		const all = g.options.every((o) => value.subcategories.includes(o.value))
		const next = all ? value.subcategories.filter((v) => !g.options.some((o) => o.value === v)) : [...value.subcategories, ...g.options.map((o) => o.value).filter((v) => !value.subcategories.includes(v))]
		onChange({ category: value.category, subcategories: next })
	}

	const GroupHeading = (props: GroupHeadingProps<Opt, true>) => {
		const g = groups.find((x) => x.label === props.data.label)
		const all = !!g && g.options.every((o) => value.subcategories.includes(o.value))
		return (
			<components.GroupHeading {...props}>
				<span className="flex items-center justify-between" style={{ gap: 8 }}>
					<span className="text-[12px] font-bold uppercase tracking-[0.04em] text-[#0B6E4F]">{props.data.label}</span>
					<button
						type="button"
						onMouseDown={(e) => {
							e.preventDefault()
							e.stopPropagation()
							toggleGroup(String(props.data.label))
						}}
						className="rounded-full border-[1px] border-[#0B6E4F] bg-white px-[8px] py-[1px] text-[11px] font-semibold normal-case text-[#0B6E4F]"
					>
						{all ? "Clear group" : "Select all"}
					</button>
				</span>
			</components.GroupHeading>
		)
	}

	const portalTarget = portal && typeof document !== "undefined" ? document.body : undefined

	return (
		<div className="pp-category-picker">
			<div className="mb-[14px]">
				<label htmlFor={`${id}-category`} className="mb-1.5 block text-[14px] font-semibold text-[#1f2d24]">
					{categoryLabel} {required && <span className="text-[#b3261e]">*</span>}
				</label>
				<Select<CatOpt, false>
					inputId={`${id}-category`}
					instanceId={`${id}-category`}
					options={catOptions}
					value={catOption}
					isSearchable={false}
					placeholder={categoryPlaceholder}
					components={{ Option: CategoryOption }}
					defaultMenuIsOpen={defaultMenuOpen === "category"}
					menuPlacement="auto"
					menuPortalTarget={portalTarget}
					styles={styles}
					onChange={(o) => {
						const next = o?.value || ""
						// Keep the subcategories that also exist under the new category.
						onChange({ category: next, subcategories: canonicalSubcategories(value.subcategories, next) })
					}}
					aria-label={categoryLabel}
				/>
			</div>
			<div>
				<label htmlFor={`${id}-subs`} className="mb-1.5 block text-[14px] font-semibold text-[#1f2d24]">
					{subcategoryLabel} {required && <span className="text-[#b3261e]">*</span>}{" "}
					<span className="font-normal text-gray-500">{selectedSubs.length ? `(${selectedSubs.length} selected)` : "(choose as many as you like)"}</span>
				</label>
				<Select<Opt, true>
					inputId={`${id}-subs`}
					instanceId={`${id}-subs`}
					isMulti
					options={groups}
					value={selectedSubs}
					isDisabled={!cat}
					closeMenuOnSelect={false}
					hideSelectedOptions={false}
					isClearable
					placeholder={cat ? subcategoryPlaceholder : "Choose a category first"}
					components={{ Option: CheckOption, GroupHeading }}
					defaultMenuIsOpen={defaultMenuOpen === "subcategories"}
					menuPlacement="auto"
					menuPortalTarget={portalTarget}
					styles={styles}
					noOptionsMessage={() => "No subcategories for this category yet"}
					onChange={(list: MultiValue<Opt>) => onChange({ category: value.category, subcategories: list.map((o) => o.value) })}
					aria-label={subcategoryLabel}
				/>
			</div>
		</div>
	)
}

/** Small read-only tags (category + subcategories) for inbox rows, profiles and cards. */
export function CategoryTags({ category, subcategories, max = 3, size = "sm" }: { category?: string; subcategories?: string[]; max?: number; size?: "sm" | "xs" }): JSX.Element | null {
	useCategories()
	const cat = categoryFor(category)
	const subs = canonicalSubcategories(subcategories)
	if (!cat && !subs.length) return null
	const shown = subs.slice(0, max)
	const fs = size === "xs" ? "text-[11px]" : "text-[12px]"
	return (
		<span className="inline-flex flex-wrap items-center" style={{ gap: 4 }}>
			{cat && <span className={`rounded-full bg-[#0B6E4F] px-[8px] py-[1px] font-semibold text-white ${fs}`}>{cat.short}</span>}
			{shown.map((s) => (
				<span key={s} className={`rounded-full border-[1px] border-[#bfe8cc] bg-[#effaf2] px-[8px] py-[1px] text-[#00401C] ${fs}`}>
					{subLabel(s)}
				</span>
			))}
			{subs.length > max && <span className={`text-gray-500 ${fs}`}>+{subs.length - max}</span>}
		</span>
	)
}
