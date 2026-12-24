/** AI key for the petition assistant: AI_API_KEY, or the provider-standard OPENAI_API_KEY / ANTHROPIC_API_KEY. */
export function aiKey(): string | undefined {
	const k = (process.env.AI_API_KEY || process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY || "").trim()
	return k || undefined
}

/** Which AI provider the petition assistant uses. AI_PROVIDER wins; otherwise inferred from the key. */
export function provider(): "anthropic" | "openai" {
	const explicit = (process.env.AI_PROVIDER || "").trim().toLowerCase()
	if (explicit === "openai" || explicit === "anthropic") return explicit
	if (!process.env.AI_API_KEY && process.env.OPENAI_API_KEY) return "openai"
	if (!process.env.AI_API_KEY && process.env.ANTHROPIC_API_KEY) return "anthropic"
	// OpenAI keys start "sk-", Anthropic keys "sk-ant-"
	const key = aiKey() || ""
	return key.startsWith("sk-") && !key.startsWith("sk-ant-") ? "openai" : "anthropic"
}
