import { title } from "process";

export const access = [
    // 1. Dashboard
    { title: "View Dashboard", checked: false },
    { title: "View Post Dashboard", checked: false },
    { title: "Tasks Dashboard", checked: false },
    { title: "Event Dashboard", checked: false },
    { title: "Petitions Dashboard", checked: false },

    // 2. Manage Content - Posts
    { title: "View Content Calendar", checked: false },
    { title: "View Posts", checked: false },
    { title: "Make Posts", checked: false },
    { title: "Edit Posts", checked: false },
    { title: "Delete Posts", checked: false },
    { title: "View Scheduled Content", checked: false },
    { title: "View Published Content", checked: false },

    // 2b. Manage Content - Petitions
    { title: "View Petitions", checked: false },
    { title: "Make Petitions", checked: false },
    { title: "Edit Petitions", checked: false },
    { title: "Delete Petitions", checked: false },
    { title: "Create Petition Update", checked: false },
    { title: "Edit Petition Update", checked: false },
    { title: "Delete Petition Update", checked: false },

    // 2c. Manage Content - Events
    { title: "View Events", checked: false },
    { title: "Create Events", checked: false },
    { title: "Edit Events", checked: false },
    { title: "Delete Events", checked: false },

    // 3. Tasks
    { title: "View Tasks", checked: false },
    { title: "Create Tasks", checked: false },
    { title: "Edit Tasks", checked: false },
    { title: "Assign Tasks", checked: false },
    { title: "Update Task Status", checked: false },

    // 4. Calendar
    { title: "View Appointments", checked: false },
    { title: "View Calendar", checked: false },
    { title: "Book Appointment", checked: false },
    { title: "Edit Appointment", checked: false },
    { title: "Delete Appointment", key: "appointment.delete", checked: false },
    { title: "Set Availability", checked: false },

    // 5. Message
    // Each entry unlocks a whole channel org-wide. There is no per-conversation
    // assignment: a member granted "View Messages" sees every native conversation the
    // organization has, and likewise per channel.
    { title: "View Messages", checked: false },
    { title: "Edit Message", checked: false },
    { title: "Delete Message", checked: false },
    { title: "Mark Messages Read/Unread", checked: false },
    { title: "Block User", checked: false },
    { title: "View WhatsApp", checked: false },
    { title: "View Email", checked: false },
    { title: "View Phone", key: "phone.view_messages", checked: false },
    { title: "View Telegram", checked: false },
    { title: "View Facebook Messenger", checked: false },
    { title: "View Instagram DM", checked: false },
    { title: "View Twitter DM", checked: false },

    // 6. Team
    { title: "View Team Members", checked: false },
    { title: "Add Team Member", checked: false },
    { title: "Remove Team Member", checked: false },
    { title: "Edit Team Member Role", checked: false },

    // 7. Contacts
    { title: "View Contacts", key: "crm.opportunity.view", checked: false },
    { title: "All Contacts", checked: false },
    { title: "Own Contact only", checked: false },
    { title: "Add Contacts", key: "crm.contact.manage", checked: false },

    // Settings
    { title: 'View General Settings', checked: false },
    { title: 'View Organization Profile', checked: false },
    { title: "View AI Assistant", checked: false },
    { title: 'Social Connect', checked: false },
    { title: 'Organization Settings', checked: false },
    { title: 'View Wallet', checked: false },

    // 8. CRM / Pipeline
    { title: 'View Pipeline', key: "crm.pipeline.view", checked: false },
    { title: 'Manage Pipeline', key: "crm.pipeline.manage", checked: false },
    { title: 'Add Lead', key: "crm.opportunity.edit", checked: false },
    { title: 'Close Lead', key: "crm.opportunity.close", checked: false },

    // 8b. CRM / Automation
    { title: 'View Automation', key: "crm.automation.view", checked: false },
    { title: 'Manage Automation', key: "crm.automation.manage", checked: false },

    // 9. Form Builder
    { title: "View form", key: "form.view", checked: false },
    { title: "Create new form", key: "form.create", checked: false },
    { title: "Edit form", key: "form.edit", checked: false },
    { title: "Delete form", key: "form.delete", checked: false },
    { title: "Activate form", key: "form.activate", checked: false },

    // 10. Phone
    { title: "Buy Phone Number", key: "phone.buy", checked: false },
    { title: "View dialed and missed calls", key: "phone.view_calls", checked: false },
    { title: "Dial/ Make call", key: "phone.dial", checked: false },
];
