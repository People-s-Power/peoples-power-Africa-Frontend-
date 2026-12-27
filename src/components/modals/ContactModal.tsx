import axios from "axios"
import React, { useEffect, useRef, useState } from "react"
import { Modal } from "rsuite"
import Select from "react-select"

interface ContactModalProps {
    open: boolean
    onClose: () => void
    onSave: (contact: any) => void
    initial?: any
    orgId: string
}
 
const ContactModal: React.FC<ContactModalProps> = ({ open, onClose, onSave, initial, orgId }) => {
    const [tags, setTags] = useState<{ _id: string; name: string }[]>([]);
    const [selectedTags, setSelectedTags] = useState<string[]>([]);
    const [contactTypes, setContactTypes] = useState<{ _id: string; altId?: string; name: string }[]>([]);
    const [selectedType, setSelectedType] = useState<string>("");
    const [errors, setErrors] = useState<Record<string, string>>({});
    const isInitializingRef = useRef(false);

    useEffect(() => {
        if (orgId && open) {
            axios.get(`/CRM/tags?orgId=${orgId}`)
                .then(res => res.data)
                .then(data => {
                    console.log('Fetched tags response:', data);
                    setTags(Array.isArray(data) ? data : []);
                })
                .catch(() => setTags([]));

            axios.get(`/crm/pipelines?orgId=${orgId}`, { headers: { "x-acting-as": `org:${orgId}` } })
                .then(res => res.data)
                .then(data => {
                    const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.pipelines) ? data.pipelines : []
                    setContactTypes(
                        list
                            .map((p: any) => {
                                const id = String(p?.id || "")
                                const _id = String(p?._id || "")
                                const primaryId = String(id || _id || "")
                                const altId = id && _id && id !== _id ? _id : ""
                                return { _id: primaryId, altId: altId || undefined, name: String(p?.name || "").trim() }
                            })
                            .filter((p: any) => Boolean(p._id) && Boolean(p.name)),
                    );
                })
                .catch(() => setContactTypes([]));
        }
    }, [orgId, open]);

    useEffect(() => {
        if (!initial?.type || contactTypes.length === 0) return
        const rawType = String(initial.type || "")
        const match = contactTypes.find((t) => t._id === rawType || t.altId === rawType || t.name.toLowerCase() === rawType.toLowerCase())
        if (match && selectedType !== match._id) setSelectedType(match._id)
    }, [initial?.type, contactTypes, selectedType]);

    const [form, setForm] = useState({
        firstName: "",
        surname: "",
        email: "",
        phone: "",
        organization: "",
        country: "",
        city: "",
        location: "",
        residential: "",
        dob: "",
        business: "",
        customFields: null as any
    })

    // Country and city data
    const [countries, setCountries] = useState<{ name: string }[]>([]);
    const [cities, setCities] = useState<string[]>([]);
    const [locations, setLocations] = useState<string[]>([]);

    // Fetch countries on mount
    useEffect(() => {
        axios.get('https://countriesnow.space/api/v0.1/countries/positions')
            .then(res => {
                if (Array.isArray(res.data.data)) {
                    setCountries(res.data.data.map((c: any) => ({ name: c.name })));
                }
            })
            .catch(() => setCountries([]));
    }, []);

    // Fetch cities when country changes
    useEffect(() => {
        if (form.country) {
            axios.post('https://countriesnow.space/api/v0.1/countries/cities', { country: form.country })
                .then(res => {
                    if (Array.isArray(res.data.data)) {
                        setCities(res.data.data);
                    }
                })
                .catch(() => setCities([]));
        } else {
            setCities([]);
        }
        // Don't reset city during initialization
        if (!isInitializingRef.current) {
            setForm(f => ({ ...f, city: '', location: '' }));
        } else {
            isInitializingRef.current = false;
        }
    }, [form.country]);

    // Example locations for demo (replace with real API if needed)
    useEffect(() => {
        if (form.city) {
            // Demo: just use city name as only location
            setLocations([form.city]);
        } else {
            setLocations([]);
        }
        setForm(f => ({ ...f, location: '' }));
    }, [form.city]);

    useEffect(() => {
        if (initial) {
            // Parse location if it exists and has a comma (e.g., "Port Harcourt, Nigeria")
            let country = initial.country || "";
            let city = initial.city || "";

            if (initial.location && initial.location.includes(",")) {
                const [parsedCity, parsedCountry] = initial.location.split(",").map((s: string) => s.trim());
                city = parsedCity || city;
                country = parsedCountry || country;
            }

            isInitializingRef.current = true;
            setForm({
                firstName: initial.firstName || "",
                surname: initial.surname || "",
                email: initial.emailAddress || initial.email || "",
                phone: initial.phoneNumber || initial.phone || "",
                organization: initial.nameOfOrganization || initial.organization || "",
                country: country,
                city: city,
                location: initial.location || "",
                residential: initial.residentialAddress || "",
                dob: initial.dateOfBirth || "",
                business: initial.businessAddress || "",
                customFields: (() => {
                    if (!initial.customFields) return null;
                    try {
                        return typeof initial.customFields === 'string' ? JSON.parse(initial.customFields) : initial.customFields;
                    } catch (e) {
                        console.error('Failed to parse customFields:', e);
                        return null;
                    }
                })(),
            })
            setSelectedType(String(initial.type || ""))
            const initialTags = Array.isArray(initial.tags) ? initial.tags : initial.tag ? [initial.tag] : []
            const tagIds = initialTags.map((t: any) => typeof t === "object" ? (t?._id || t?.id) : t).filter(Boolean)
            setSelectedTags(tagIds)
            setErrors({})
        } else if (!open) {
            setForm({
                firstName: "",
                surname: "",
                email: "",
                phone: "",
                organization: "",
                country: "",
                city: "",
                location: "",
                residential: "",
                dob: "",
                business: "",
                customFields: null
            })
            setSelectedType("")
            setSelectedTags([])
            setErrors({})
        }
    }, [initial, open])

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        let { name, value } = e.target

        if (name === "dob") {
            // Remove non-digits
            const digits = value.replace(/\D/g, "");
            if (digits.length <= 2) {
                value = digits;
            } else {
                value = `${digits.slice(0, 2)}-${digits.slice(2, 4)}`;
            }
        }

        setForm({ ...form, [name]: value })
        if (errors[name]) {
            setErrors((prev) => {
                const next = { ...prev }
                delete next[name]
                return next
            })
        }
    }

    const handleTagChange = (selectedOptions: any) => {
        setSelectedTags(selectedOptions ? selectedOptions.map((opt: any) => opt.value) : []);
    };

    const handleTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        setSelectedType(e.target.value);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        const nextErrors: Record<string, string> = {}
        const requiredFields: Array<keyof typeof form> = ["firstName", "surname", "email", "phone", "country", "city", "dob"]

        requiredFields.forEach((key) => {
            if (!String(form[key] || "").trim()) nextErrors[String(key)] = "Required"
        })

        if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
            nextErrors.email = "Enter a valid email"
        }

        if (form.dob && !/^(0[1-9]|[12][0-9]|3[01])-(0[1-9]|1[0-2])$/.test(form.dob)) {
            nextErrors.dob = "Use format DD-MM"
        }

        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors)
            const firstInvalid = Object.keys(nextErrors)[0]
            const el = document.querySelector(`[name="${firstInvalid}"]`) as HTMLElement | null
            el?.focus?.()
            return
        }

        // Find tag and type objects
        const selectedTagObjects = tags.filter(tag => selectedTags.includes(tag._id));
        const typeObj = contactTypes.find(type => type._id === selectedType);

        onSave({
            ...form,
            tags: selectedTagObjects.map(t => t.name),
            type: typeObj ? typeObj.name : ""
        });
        onClose();
        setForm({
            firstName: "",
            surname: "",
            email: "",
            phone: "",
            organization: "",
            country: "",
            city: "",
            location: "",
            residential: "",
            dob: "",
            business: "",
            customFields: null
        });
        setSelectedTags([]);
        setSelectedType("");
        setErrors({})
    };

    const fieldClass = (name: keyof typeof form) =>
        `w-full rounded-xl border px-4 py-2.5 text-sm outline-none transition ${errors[String(name)] ? "border-red-400 ring-2 ring-red-100 focus:border-red-500 focus:ring-red-200" : "focus:ring-2 focus:ring-[#b8d0c2] focus:border-transparent"}`

    const controlClass = "w-full rounded-xl border px-4 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-[#b8d0c2] focus:border-transparent"

    return (
        <Modal open={open} onClose={onClose} size="sm">
            <Modal.Header>
                <Modal.Title>{initial ? "Edit Contact" : "Add New Contact"}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                <form className="space-y-4" onSubmit={handleSubmit}>
                    <div className="flex gap-4">
                        <div className="flex-1">
                            <label className="block text-sm font-medium mb-1">First Name</label>
                            <input name="firstName" value={form.firstName} onChange={handleChange} type="text" className={fieldClass("firstName")} placeholder="First Name" aria-invalid={!!errors.firstName} />
                            {errors.firstName ? <p className="mt-1 text-xs text-red-600">{errors.firstName}</p> : null}
                        </div>
                        <div className="flex-1">
                            <label className="block text-sm font-medium mb-1">Surname</label>
                            <input name="surname" value={form.surname} onChange={handleChange} type="text" className={fieldClass("surname")} placeholder="Surname" aria-invalid={!!errors.surname} />
                            {errors.surname ? <p className="mt-1 text-xs text-red-600">{errors.surname}</p> : null}
                        </div>
                    </div>
                    <div className="flex gap-4">
                        <div className="flex-1">
                            <label className="block text-sm font-medium mb-1">Email Address</label>
                            <input name="email" value={form.email} onChange={handleChange} type="email" className={fieldClass("email")} placeholder="Email Address" aria-invalid={!!errors.email} />
                            {errors.email ? <p className="mt-1 text-xs text-red-600">{errors.email}</p> : null}
                        </div>
                        <div className="flex-1">
                            <label className="block text-sm font-medium mb-1">Phone Number</label>
                            <input name="phone" value={form.phone} onChange={handleChange} type="tel" className={fieldClass("phone")} placeholder="Phone Number" aria-invalid={!!errors.phone} />
                            {errors.phone ? <p className="mt-1 text-xs text-red-600">{errors.phone}</p> : null}
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium mb-1">Name of Organization</label>
                        <input name="organization" value={form.organization} onChange={handleChange} type="text" className={fieldClass("organization")} placeholder="Organization Name" />
                    </div>
                    <div className="flex gap-4">
                        <div className="flex-1">
                            <label className="block text-sm font-medium mb-1">Country</label>
                            <select
                                name="country"
                                value={form.country}
                                onChange={handleChange}
                                className={fieldClass("country")}
                                aria-invalid={!!errors.country}
                            >
                                <option value="">Select country</option>
                                {countries.map(c => (
                                    <option key={c.name} value={c.name}>{c.name}</option>
                                ))}
                            </select>
                            {errors.country ? <p className="mt-1 text-xs text-red-600">{errors.country}</p> : null}
                        </div>
                        <div className="flex-1">
                            <label className="block text-sm font-medium mb-1">City</label>
                            <select
                                name="city"
                                value={form.city}
                                onChange={handleChange}
                                className={fieldClass("city")}
                                disabled={!form.country}
                                aria-invalid={!!errors.city}
                            >
                                <option value="">Select city</option>
                                {cities.map(city => (
                                    <option key={city} value={city}>{city}</option>
                                ))}
                            </select>
                            {errors.city ? <p className="mt-1 text-xs text-red-600">{errors.city}</p> : null}
                        </div>
                        {/* <div className="flex-1">
                            <label className="block text-sm font-medium mb-1">Location <span className="text-xs">(optional)</span></label>
                            <select
                                name="location"
                                value={form.location}
                                onChange={handleChange}
                                className={fieldClass("location")}
                                disabled={!form.city}
                            >
                                <option value="">Select location</option>
                                {locations.map(loc => (
                                    <option key={loc} value={loc}>{loc}</option>
                                ))}
                            </select>
                        </div> */}
                    </div>
                    <div className="flex gap-4">
                        <div className="flex-1">
                            <label className="block text-sm font-medium mb-1">Residential Address <span className="text-xs">(optional)</span></label>
                            <input name="residential" value={form.residential} onChange={handleChange} type="text" className={fieldClass("residential")} placeholder="Residential Address" />
                        </div>
                        <div className="flex-1">
                            <label className="block text-sm font-medium mb-1">Date of Birth (Day & Month)</label>
                            <input
                                name="dob"
                                value={form.dob}
                                onChange={handleChange}
                                type="text"
                                className={fieldClass("dob")}
                                placeholder="DD-MM"
                                pattern="^(0[1-9]|[12][0-9]|3[01])-(0[1-9]|1[0-2])$"
                                maxLength={5}
                                title="Format: DD-MM (e.g., 25-03)"
                                aria-invalid={!!errors.dob}
                            />
                            {errors.dob ? <p className="mt-1 text-xs text-red-600">{errors.dob}</p> : null}
                        </div>
                    </div>
                    <div className="flex gap-4">
                        <div className="flex-1">
                            <label className="block text-sm font-medium mb-1">Business Address <span className="text-xs">(optional)</span></label>
                            <input name="business" value={form.business} onChange={handleChange} type="text" className={fieldClass("business")} placeholder="Business Address" />
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium mb-1">Tags</label>
                        <Select
                            isMulti
                            name="tags"
                            options={tags.map(tag => ({ value: tag._id, label: tag.name }))}
                            className="basic-multi-select"
                            classNamePrefix="select"
                            value={tags
                                .filter(tag => selectedTags.includes(tag._id))
                                .map(tag => ({ value: tag._id, label: tag.name }))
                            }
                            onChange={handleTagChange}
                            placeholder="Select tags..."
                            styles={{
                                control: (base) => ({
                                    ...base,
                                    borderRadius: '0.75rem',
                                    padding: '2px',
                                    borderColor: '#d8e3db',
                                    '&:hover': {
                                        borderColor: '#b8d0c2'
                                    }
                                }),
                                multiValue: (base) => ({
                                    ...base,
                                    backgroundColor: '#f0f4f1',
                                    borderRadius: '9999px',
                                    padding: '2px 8px'
                                }),
                                multiValueLabel: (base) => ({
                                    ...base,
                                    color: '#00401C',
                                    fontSize: '0.75rem',
                                    fontWeight: '500'
                                }),
                                multiValueRemove: (base) => ({
                                    ...base,
                                    color: '#5f7267',
                                    '&:hover': {
                                        backgroundColor: 'transparent',
                                        color: '#ef4444'
                                    }
                                })
                            }}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium mb-1">Contact Type</label>
                        <select
                            className={controlClass}
                            value={selectedType}
                            onChange={handleTypeChange}
                        >
                            <option className="hidden" value="">Select a contact type</option>
                            {contactTypes.map(tag => (
                                <option key={tag._id} value={tag._id}>{tag.name}</option>
                            ))}
                        </select>
                    </div>

                    {form.customFields && Object.keys(form.customFields).length > 0 && (
                        <div className="pt-6 border-t mt-6">
                            <div className="flex items-center gap-2 mb-4">
                                <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center">
                                    <i className="fas fa-file-alt text-blue-500 text-xs"></i>
                                </div>
                                <h4 className="text-sm font-bold text-gray-900 tracking-tight">Form Submission Data</h4>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                {Object.entries(form.customFields).map(([key, val]: any) => (
                                    <div key={key} className="bg-gray-50/50 p-3 rounded-xl border border-gray-100 hover:border-blue-100 transition-colors">
                                        <span className="block text-[10px] uppercase font-bold text-gray-400 mb-1 tracking-wider">{key}</span>
                                        <span className="block text-sm text-gray-700 font-medium break-words">
                                            {typeof val === 'string' && val.startsWith('http') ? (
                                                <a href={val} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline flex items-center gap-1">
                                                    View Attachment <i className="fas fa-external-link-alt text-[10px]"></i>
                                                </a>
                                            ) : String(val)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div>
                        <button type="submit" className="w-full rounded-xl bg-[#00401C] text-white font-semibold py-2.5">{initial ? "Update Contact" : "Save Contact"}</button>
                    </div>
                </form>
            </Modal.Body>
        </Modal>
    )
}

export default ContactModal
