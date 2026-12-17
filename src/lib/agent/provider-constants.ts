import type { AgentProviderPreset } from "./provider-types";

export const AGENT_SETTINGS_ID = "default";
// Kimi K2.5 and Qwen3 30B were retired from Workers AI (HTTP 410) in November 2026.
export const DEFAULT_CLOUDFLARE_MODEL = "@cf/openai/gpt-oss-120b";
export const PROVIDER_BASE_URLS: Record<Exclude<AgentProviderPreset, "custom">, string> = {
	openai: "https://api.openai.com/v1",
	anthropic: "https://api.anthropic.com/v1",
	openrouter: "https://openrouter.ai/api/v1",
	groq: "https://api.groq.com/openai/v1",
};
