import React, { useState, useEffect, useRef } from "react";
import { Modal } from "rsuite";
import { access } from "utils/access";

/**
 * Permission groups, declared by title.
 *
 * These were index slices into `access`, so adding or removing a single permission
 * shifted every later group: "Settings" was dropping "View Wallet", "CRM / Pipeline"
 * started on it, the automation permissions had fallen out of the modal entirely, and
 * the "Phone" group was listing form permissions while the real phone ones were
 * ungrantable. Titles are resolved against `access` and anything left unclaimed lands in
 * "Other", so a newly added permission can never silently become unreachable again.
 */
const CATEGORY_TITLES: Array<{ name: string; titles: string[] }> = [
    {
        name: "Dashboard",
        titles: ["View Dashboard", "View Post Dashboard", "Tasks Dashboard", "Event Dashboard", "Petitions Dashboard"],
    },
    {
        name: "Posts",
        titles: ["View Content Calendar", "View Posts", "Make Posts", "Edit Posts", "Delete Posts", "View Scheduled Content", "View Published Content"],
    },
    {
        name: "Petitions",
        titles: ["View Petitions", "Make Petitions", "Edit Petitions", "Delete Petitions", "Create Petition Update", "Edit Petition Update", "Delete Petition Update"],
    },
    {
        name: "Events",
        titles: ["View Events", "Create Events", "Edit Events", "Delete Events"],
    },
    {
        name: "Tasks",
        titles: ["View Tasks", "Create Tasks", "Edit Tasks", "Assign Tasks", "Update Task Status"],
    },
    {
        name: "Calendar",
        titles: ["View Appointments", "View Calendar", "Book Appointment", "Edit Appointment", "Delete Appointment", "Set Availability"],
    },
    {
        // Each "View …" permission here opens that whole channel for the organization —
        // there is no per-conversation assignment. "View Phone" covers SMS threads and
        // the phone workspace.
        name: "Messages",
        titles: ["View Messages", "Edit Message", "Delete Message", "Mark Messages Read/Unread", "Block User", "View WhatsApp", "View Email", "View Phone"],
    },
    {
        name: "Team",
        titles: ["View Team Members", "Add Team Member", "Remove Team Member", "Edit Team Member Role"],
    },
    {
        name: "Contacts",
        titles: ["View Contacts", "All Contacts", "Own Contact only", "Add Contacts"],
    },
    {
        name: "Settings",
        titles: ["View General Settings", "View Organization Profile", "View AI Assistant", "Social Connect", "Organization Settings", "View Wallet"],
    },
    {
        name: "CRM / Pipeline",
        titles: ["View Pipeline", "Manage Pipeline", "Add Lead", "Close Lead"],
    },
    {
        name: "CRM / Automation",
        titles: ["View Automation", "Manage Automation"],
    },
    {
        name: "Form Builder",
        titles: ["View form", "Create new form", "Edit form", "Delete form", "Activate form"],
    },
    {
        name: "Phone",
        titles: ["Buy Phone Number", "View dialed and missed calls", "Dial/ Make call"],
    },
];

const buildCategories = () => {
    const byTitle = new Map(access.map((item) => [item.title, item]));
    const claimed = new Set<string>();

    const groups = CATEGORY_TITLES.map(({ name, titles }) => ({
        name,
        items: titles
            .map((title) => {
                const item = byTitle.get(title);
                if (item) claimed.add(title);
                return item;
            })
            .filter(Boolean) as typeof access,
    })).filter((group) => group.items.length > 0);

    const unclaimed = access.filter((item) => !claimed.has(item.title));
    return unclaimed.length ? [...groups, { name: "Other", items: unclaimed }] : groups;
};

const categories = buildCategories();

interface AccessSelectionModalProps {
    open: boolean;
    onClose: () => void;
    onSubmit: (selectedAccess: string[]) => void;
    professionalName?: string;
    loading?: boolean;
    initialAccess?: string[]; // Existing permissions for edit mode
    isEditMode?: boolean; // Whether we're editing or creating
}

const AccessSelectionModal: React.FC<AccessSelectionModalProps> = ({
    open,
    onClose,
    onSubmit,
    professionalName = "Professional",
    loading = false,
    initialAccess = [],
    isEditMode = false,
}) => {
    const [selectedAccess, setSelectedAccess] = useState<string[]>(initialAccess);
    const [selectAll, setSelectAll] = useState(false);
    const initializedRef = useRef(false);

    // Initialize state when modal opens or initial access changes, but only if not already modified
    useEffect(() => {
        if (open && !initializedRef.current) {
            // Map legacy titles to keys if possible
            const mappedAccess = initialAccess.map(val => {
                const found = access.find(a => a.title === val && a.key);
                return found ? (found.key as string) : val;
            });
            setSelectedAccess(mappedAccess);
            setSelectAll(mappedAccess.length === access.length);
            initializedRef.current = true;
            console.log('AccessSelectionModal initialized. initialAccess:', initialAccess, 'mappedAccess:', mappedAccess);
        }
    }, [open, initialAccess]);

    const handleToggleAccess = (item: { title: string; key?: string }) => {
        const identifier = item.key || item.title;
        setSelectedAccess((prev) => {
            const newSelection = prev.includes(identifier)
                ? prev.filter((val) => val !== identifier)
                : [...prev, identifier];

            // Update select all state based on new selection
            setSelectAll(newSelection.length === access.length);
            console.log('Toggled', identifier, 'newSelection:', newSelection);
            return newSelection;
        });
    };

    const handleSelectAll = () => {
        if (selectAll) {
            setSelectedAccess([]);
            setSelectAll(false);
        } else {
            setSelectedAccess(access.map((item: any) => item.key || item.title));
            setSelectAll(true);
        }
    };

    const handleSubmit = () => {
        onSubmit(selectedAccess);
    };

    const handleClose = () => {
        // Reset to initial state on close
        setSelectedAccess(initialAccess);
        setSelectAll(initialAccess.length === access.length);
        // allow initialization next time modal opens
        initializedRef.current = false;
        onClose();
    };

    return (
        <Modal open={open} onClose={handleClose} size="lg">
            <Modal.Header>
                <Modal.Title className="text-xl font-bold">
                    {isEditMode ? "Edit" : "Set"} Access Permissions for {professionalName}
                </Modal.Title>
            </Modal.Header>
            <Modal.Body style={{ padding: 0, overflow: 'hidden' }}>
                <div className="px-6 pt-6 pb-4">
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-800">
                        <p>
                            Select to grant access to your team member
                            {/* {isEditMode
                                ? "Update the permissions for this professional. Changes will take effect immediately."
                                : "Select the permissions you want to grant to this professional. You can modify these later from the admin management page."
                            } */}
                        </p>
                    </div>

                    {/* Select All Checkbox */}
                    <div className="border-b pb-3 mt-4">
                        <div className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 p-2 rounded" onClick={(e) => { e.stopPropagation(); handleSelectAll(); }}>
                            <div className={`w-5 h-5 border rounded flex items-center justify-center ${selectAll ? 'bg-blue-600 border-blue-600' : 'border-gray-300'}`}>
                                {selectAll && <span className="text-white text-sm">✓</span>}
                            </div>
                            <span className="font-semibold text-lg">Select All Permissions</span>
                        </div>
                    </div>
                </div>

                {/* Scrollable Permissions Area */}
                <div className="px-6 overflow-y-auto" style={{ maxHeight: '400px' }}>
                    <div className="space-y-4 pb-4">
                        {categories.map((category, idx) => (
                            <div key={idx} className="border rounded-lg p-4 bg-gray-50">
                                <h3 className="font-semibold text-gray-900 mb-3 text-base">
                                    {category.name}
                                </h3>
                                <div className="space-y-2">
                                    {category.items.map((item, itemIdx) => (
                                        <div
                                            key={itemIdx}
                                            className="flex items-center gap-3 cursor-pointer hover:bg-white p-2 rounded transition-colors"
                                            onClick={(e) => { e.stopPropagation(); handleToggleAccess(item as any); }}
                                        >
                                            <div className={`w-4 h-4 border rounded flex items-center justify-center ${selectedAccess.includes((item as any).key || item.title) ? 'bg-blue-600 border-blue-600' : 'border-gray-300'}`}>
                                                {selectedAccess.includes((item as any).key || item.title) && <span className="text-white text-xs">✓</span>}
                                            </div>
                                            <span className="text-sm text-gray-700">{item.title}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Selected Count - Fixed at bottom */}
                <div className="px-6 pb-6 pt-4 border-t bg-white">
                    <div className="bg-gray-100 rounded-lg p-3 text-sm">
                        <p className="text-gray-700">
                            <span className="font-semibold">{selectedAccess.length}</span> of{" "}
                            <span className="font-semibold">{access.length}</span> permissions selected
                        </p>
                    </div>
                </div>
            </Modal.Body>
            <Modal.Footer>
                <button
                    onClick={handleClose}
                    className="px-4 py-2 bg-gray-200 text-gray-700 rounded hover:bg-gray-300 transition-colors"
                    disabled={loading}
                >
                    Cancel
                </button>
                <button
                    onClick={handleSubmit}
                    className="px-4 py-2 bg-warning text-white ml-3 rounded hover:bg-yellow-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={loading || selectedAccess.length === 0}
                >
                    {loading ? "Saving..." : isEditMode ? "Update Access" : "Grant Access"}
                </button>
            </Modal.Footer>
        </Modal>
    );
};

export default AccessSelectionModal;
