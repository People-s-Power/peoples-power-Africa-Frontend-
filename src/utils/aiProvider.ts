/** Which AI provider the petition assistant uses. AI_PROVIDER wins; otherwise inferred from the AI_API_KEY format. */
export function provider(): "anthropic" | "openai" {
	const explicit = (process.env.AI_PROVIDER || "").trim().toLowerCase()
	if (explicit === "openai" || explicit === "anthropic") return explicit
	// No AI_PROVIDER set: infer from the key format (OpenAI keys start "sk-", Anthropic keys "sk-ant-")
	const key = (process.env.AI_API_KEY || "").trim()
	return key.startsWith("sk-") && !key.startsWith("sk-ant-") ? "openai" : "anthropic"
}
