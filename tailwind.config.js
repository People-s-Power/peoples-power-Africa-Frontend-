module.exports = {
	content: [
		"./src/pages/**/*.{js,ts,jsx,tsx}",
		"./src/components/**/*.{js,ts,jsx,tsx}",
		// Organisation workspace (CRM menu and settings ported from experthubllc.com)
		"./src/workspace/**/*.{js,ts,jsx,tsx}",
		"./src/crm/**/*.{js,ts,jsx,tsx}",
		"./src/automation/**/*.{js,ts,jsx,tsx}",
		"./src/context/**/*.{js,ts,jsx,tsx}",
		"./src/lib/**/*.{js,ts,jsx,tsx}",
		"./src/plugins/**/*.{js,ts,jsx,tsx}",
	],
	// Bootstrap classes People Power already uses: keep Bootstrap's look for them instead of the
	// workspace colour tokens below.
	blocklist: ["text-muted", "text-primary", "text-secondary", "bg-secondary"],
	theme: {
		extend: {
			display: ["group-hover"],
			// Colour tokens for the organisation workspace UI kit (src/components/ui).
			// Values (People Power colours) are in src/styles/workspace.css.
			colors: {
				background: "hsl(var(--background))",
				foreground: "hsl(var(--foreground))",
				card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
				popover: { DEFAULT: "hsl(var(--popover))", foreground: "hsl(var(--popover-foreground))" },
				primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
				secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
				muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
				accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
				destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
				border: "hsl(var(--border))",
				input: "hsl(var(--input))",
				ring: "hsl(var(--ring))",
				chart: {
					1: "hsl(var(--chart-1))",
					2: "hsl(var(--chart-2))",
					3: "hsl(var(--chart-3))",
					4: "hsl(var(--chart-4))",
					5: "hsl(var(--chart-5))",
				},
			},
		},
		screens: {
			sm: { max: "700px" },
			md: "700px",
			lg: "1024px",
			xl: "1280px",
		},
	},
	plugins: [require("@tailwindcss/forms"), require("tailwindcss-animate"), require("@tailwindcss/typography")],
}
